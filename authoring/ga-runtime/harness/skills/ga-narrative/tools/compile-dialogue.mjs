import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Compiler } from '../vendor/inkjs/ink-full.mjs';
import { inkLicense } from '../../../../scripts/third-party-notices.mjs';

const requiredLocales = ['zh-CN', 'en'];
const controls = ['life.skip', 'dialogue.next'];
const id = '[a-z][a-z0-9_-]*';
const suffix = `${id}(?:\\.${id})*`;
const linePattern = new RegExp(
  `^(dialogue\\.line\\.${suffix})\\s+# speaker:(${id})(?:\\s+# to:(${id}))?\\s+# expression:(${id})$`,
);
const condition = '[a-zA-Z0-9_ !<>=&|+*/%\\-]+';
const choicePattern = new RegExp(
  `^\\*\\s+(?:\\{${condition}\\}\\s+)?\\[(dialogue\\.choice\\.${suffix})\\s+# action:(${id})\\]\\s+-> DONE$`,
);
const conditionalBlock = new RegExp(`^\\{${condition}:$`);
const variable = /^VAR ([a-z][a-z0-9_]*) = (?:true|false|-?\d+)$/;
const knotPattern = /^=== ([a-z][a-z0-9_]*) ===$/;
const storyExpression = '(?:[a-zA-Z0-9_ !<>=&|+*/%()\\-]|"[a-zA-Z0-9_-]*")+';
const storyVariable = /^VAR ([a-z][a-z0-9_]*) = (?:true|false|-?\d+|"[a-z0-9_-]*")$/;
const scenePattern = new RegExp(`^scene\\.(${id})$`);
const storyChoice = new RegExp(
  `^[*+]\\s+(?:\\{${storyExpression}\\}\\s+)?\\[(dialogue\\.choice\\.${suffix})\\s+# action:(${id})( # silence:true)?\\]\\s+-> (?:[a-z][a-z0-9_]*|DONE|END)$`,
);
const storyInstruction = new RegExp(
  `^(?:-> (?:[a-z][a-z0-9_]*|DONE|END)|~ [a-z][a-z0-9_]* = ${storyExpression}|\\{${storyExpression}:|})$`,
);
const readText = (url) => readFile(url, 'utf8');
const upstream = (name) => new URL(`../vendor/inkjs/${name}`, import.meta.url);

// Lint the project conventions and extract every locale key, including conditional content.
// Ink itself parses and executes the script.
export function compileDialogue(source, tables, casting, runtime) {
  const keys = new Set(controls);
  const signatures = new Map();
  const knots = new Set();
  const variables = new Set();
  let knot = null;
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const fail = (message) => { throw new Error(`dialogue.ink:${index + 1}: ${message}`); };
    const declared = line.match(runtime ? storyVariable : variable);
    const heading = line.match(knotPattern);
    if (declared && !knot) {
      if (variables.has(declared[1])) fail(`duplicate variable ${declared[1]}`);
      variables.add(declared[1]);
      continue;
    }
    if (heading) {
      knot = heading[1];
      if (knots.has(knot)) fail(`duplicate knot ${knot}`);
      knots.add(knot);
      continue;
    }
    if (line === '-> DONE' || (knot && (runtime
      ? storyInstruction.test(line) || scenePattern.test(line)
      : conditionalBlock.test(line) || line === '}'))) continue;
    const spoken = line.match(linePattern);
    const choice = line.match(runtime ? storyChoice : choicePattern);
    if (!knot || (!spoken && !choice)) fail('expected a knot, condition, localized line or tagged choice');
    const key = (spoken ?? choice)[1];
    const signature = JSON.stringify((spoken ?? choice).slice(2));
    if (keys.has(key) && !runtime) fail(`duplicate locale key ${key}`);
    if (keys.has(key) && signatures.get(key) !== signature) fail(`duplicate locale key ${key} with conflicting metadata`);
    keys.add(key);
    signatures.set(key, signature);
    if (spoken) {
      const [, , speaker, recipient, expression] = spoken;
      if (!Object.hasOwn(casting, speaker)) fail(`unknown speaker ${speaker}`);
      if (recipient && !Object.hasOwn(casting, recipient)) fail(`unknown recipient ${recipient}`);
      if (!casting[speaker].expressions?.includes(expression)) {
        fail(`unknown portrait expression ${speaker}.${expression}`);
      }
    }
  }
  if (!knots.size) throw new Error('dialogue.ink: expected at least one knot');
  for (const locale of new Set([...requiredLocales, ...Object.keys(tables)])) {
    const table = tables[locale] ?? {};
    const missing = [...keys].filter((key) => typeof table[key] !== 'string' || !table[key].trim());
    if (missing.length) throw new Error(`${locale}: missing dialogue translations: ${missing.join(', ')}`);
  }
  const compiler = new Compiler(source);
  let story;
  try {
    story = compiler.Compile();
  } catch (error) {
    if (!compiler.errors.length) throw error;
  }
  const problems = [...compiler.errors, ...compiler.warnings];
  if (problems.length) throw new Error(problems.join('\n'));
  const result = { story: story.ToJson(), variables: [...variables], knots: [...knots] };
  if (runtime) result.runtime = storyConfig(runtime, story, variables, knots, casting);
  return result;
}

function storyConfig(config, story, variables, knots, casting) {
  const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
  if (!record(config) || !knots.has(config.start) || Object.keys(config).some(
    (key) => !['start', 'items', 'memory'].includes(key),
  )) throw new Error('dialogue-runtime.json: expected a declared start knot, items and memory');
  const { items = {}, memory = {} } = config;
  if (!record(items) || !record(memory)) throw new Error('dialogue-runtime.json: items and memory must be objects');
  const actors = Object.keys(casting).sort();
  const ownerVars = new Set();
  for (const [item, name] of Object.entries(items)) {
    const owner = variables.has(name) ? story.variablesState.$(name) : null;
    if (!new RegExp(`^${id}$`).test(item) || ownerVars.has(name) || (owner !== '' && !actors.includes(owner))) {
      throw new Error(`dialogue-runtime.json: item ${item} needs its own owner variable with a cast ID or an empty string`);
    }
    ownerVars.add(name);
  }
  const memoryVars = new Set();
  for (const [actor, names] of Object.entries(memory)) {
    if (!actors.includes(actor) || !Array.isArray(names) || !names.length) {
      throw new Error(`dialogue-runtime.json: memory needs a cast ID and flags for ${actor}`);
    }
    for (const name of names) {
      if (!variables.has(name) || memoryVars.has(name) || typeof story.variablesState.$(name) !== 'boolean') {
        throw new Error(`dialogue-runtime.json: memory flag ${name} must be a boolean declared once`);
      }
      memoryVars.add(name);
    }
  }
  return { start: config.start, items, memory, actors };
}

export async function buildDialogueRules(root, { check = false } = {}) {
  const game = path.join(root, 'game');
  const manifest = JSON.parse(await readText(path.join(root, 'ga.json')));
  const { locales, dir = 'game/i18n' } = manifest.i18n ?? {};
  if (!Array.isArray(locales) || requiredLocales.some((locale) => !locales.includes(locale))
    || locales.some((locale) => typeof locale !== 'string' || !/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(locale))
    || typeof dir !== 'string' || dir.split('/').some((part) => !part || part === '.' || part === '..' || /[\\:\0]/.test(part))) {
    throw new Error('ga.json i18n must declare zh-CN, en and a package-relative locale directory');
  }
  const data = (name) => readText(path.join(game, 'data', name));
  const [source, rules, castJson, runtime, localesData, storyOptions] = await Promise.all([
    data('dialogue.ink'), data('rules.source.js'), data('dialogue-casting.json'),
    readText(upstream('ink.js')),
    Promise.all(locales.map(async (locale) => [
      locale, JSON.parse(await readText(path.join(root, dir, `${locale}.json`))),
    ])),
    data('dialogue-runtime.json').then((contents) => ({ config: JSON.parse(contents) }), (error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }),
  ]);
  if (storyOptions && !storyOptions.config) throw new Error('dialogue-runtime.json: expected a configuration object');
  const { story, variables, knots, runtime: config } = compileDialogue(
    source, Object.fromEntries(localesData), JSON.parse(castJson), storyOptions?.config,
  );
  const adapter = await readText(new URL(config
    ? '../kit/story-runtime.js' : '../../ga-build/kit/life/dialogue-rules.js', import.meta.url));
  const program = config
    ? createHash('sha256').update(JSON.stringify({ story, variables, config, adapter, runtime })).digest('hex')
    : null;
  const init = config
    ? `const storyRuntime = makeStoryRuntime(ink.Story, ${story}, ${JSON.stringify(variables)}, ${JSON.stringify(config)}, "${program}");`
    : `const dialogue = makeDialogueRules(ink.Story, ${story}, ${JSON.stringify(variables)}, ${JSON.stringify(knots)});`;
  const rulesText = `// Generated by ga-narrative/compile-dialogue.mjs. Edit game/data/ instead.
// Contains the pinned dialogue runtime 2.4.0. See the adjacent vendor licence.
(() => {
const ink = (() => {
  const exports = {};
  const module = { exports };
${runtime.replace(/^\/\/# sourceMappingURL=.*$/m, '')}
  return exports;
})();
${adapter}
${init}
${rules}
})();
`;
  const files = [
    [path.join(game, 'rules.js'), rulesText],
    [path.join(game, 'vendor', 'inkjs-LICENSE.md'), inkLicense],
  ];
  for (const [file, contents] of files) {
    if (check) {
      const actual = await readText(file).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (actual !== contents) throw new Error(`${path.relative(root, file)} is out of date; rebuild dialogue rules`);
    } else {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, contents);
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [root, ...flags] = process.argv.slice(2);
  try {
    if (!root || flags.some((flag) => flag !== '--check')) {
      throw new Error('Usage: node compile-dialogue.mjs <gameDir> [--check]');
    }
    await buildDialogueRules(root, { check: flags.includes('--check') });
    console.log(flags.includes('--check') ? 'Dialogue rules are current.' : 'Compiled dialogue into game/rules.js.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
