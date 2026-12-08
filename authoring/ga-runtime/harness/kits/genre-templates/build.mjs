import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { productionFiles } from './production.mjs';
import { compileRules } from './_shared/build-rules.mjs';
import { discoverTemplates, syncTemplateReadme, templateRoot as here, templateSlug as slug } from './registry.mjs';
import { isPackageBodyPath } from '../../cli/lib/package-layout.mjs';
import { publishDirectory } from './_shared/publish-dir.mjs';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (file) => readFileSync(file, 'utf8');
const readShared = (name) => read(path.join(here, '_shared', name));
const parse = (file) => JSON.parse(read(file));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const integers = { type: 'integer' };
const boolean = { type: 'boolean' };
const array = (items) => ({ type: 'array', items });
const object = (properties) => ({ type: 'object', properties });
const schema = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, integers]));
const defaultPalette = (value) => Object.fromEntries(
  'sky surface ink accent on-accent danger success mid night ground'.split(' ').map((name, i) => [name, value[i]]));
const definitions = {
  'room-management': {
    title: 'Room Management', workflow: 'management-sim', dimension: '2.5d', style: 'paper-cut',
    camera: 'Three-quarter cutaway with three live stations along the front',
    palette: ['#f1ce9b', '#fff3d1', '#322c33', '#983f34', '#ffffff', '#852c34', '#3f705e', '#c48e72', '#564053', '#b88356'],
    capability: 'deadline-service', goal: 'Sequence service operations while work consumes the shift budget.',
    action: 'station-0', actions: ['station-0', 'station-1', 'station-2', 'wait'], phases: ['opening', 'rush', 'closing'],
    observation: { ...schema('round good bad target time guest part'), queue: array(array(integers)) },
    knowledge: ['Complete the steps of an order in sequence before the deadline.',
      'Working a station out of order consumes time and cannot finish the ticket.'],
  },
  'card-roguelite': {
    title: 'Card Roguelite', workflow: 'roguelite-run', dimension: '2d', style: 'woodcut',
    camera: 'Side-on encounter with route above the characters and a fan below',
    palette: ['#a6bec0', '#fff2d4', '#233b46', '#8f3929', '#ffffff', '#802d3d', '#3f6656', '#6e9295', '#283c51', '#b39368'],
    capability: 'intent-conditioned-response', goal: 'Read a visible threat, preserve health, and draft useful tools for a multi-stage route.',
    action: 'card-0', actions: ['card-0', 'card-1', 'card-2', 'card-3', 'route-0', 'route-1', 'draft-0', 'draft-1', 'wait'],
    phases: ['opening', 'ascent', 'finale'],
    observation: { ...schema('round good bad target enemy hp intent beat path hazard banked energy draw discard'), mode: { enum: ['route', 'fight', 'reward'] },
      hand: array(integers), deck: array(integers), relic: array(integers) },
    knowledge: ['The right tool addresses the announced hazard and prevents its counterstrike.',
      'Using another tool in that same window leaves the hazard free to push back.'],
  },
  'builder-sandbox': {
    title: 'Builder Sandbox', workflow: 'builder-route', dimension: '2d', style: 'blueprint',
    camera: 'Top-down work board showing candidate links and the finished path',
    palette: ['#f3e9be', '#fcf5dc', '#26493d', '#27624d', '#ffffff', '#8e302e', '#34694d', '#8aa477', '#354f39', '#b0bc82'],
    capability: 'budgeted-network-planning', goal: 'Find a connected route that satisfies terrain requirements within a cost budget.',
    action: 'place-1-0', actions: [0, 1, 2].flatMap((r) => [0, 1].map((k) => `place-${r}-${k}`)).concat('undo', 'test', 'next', 'wait'),
    phases: ['opening', 'commission', 'handover'],
    observation: { ...schema('round good bad target cost weak moves budget tolerance stars'), board: array(array(integers)),
      path: array(object(schema('row kind'))), review: boolean },
    knowledge: ['Weak pieces cannot safely cover every marked stretch in a connected route.',
      'Using a light piece on a marked stretch can make the whole route fail its simulation.'],
    additionalKnowledge: ['A submitted route must reach the destination within the total cost budget.',
      'Spend the budget before finishing the route, or submit it when a connection still has a gap.'],
  },
};
async function loadMaterializer(manifest) {
  const { id, modulePath, materializer: entry } = manifest;
  try {
    // These three packages share the original materializer in this module.
    if (modulePath === fileURLToPath(import.meta.url) &&
        Object.hasOwn(definitions, id) && entry.export === 'legacyPackageFiles') {
      return legacyPackageFiles;
    }
    if (modulePath === fileURLToPath(import.meta.url)) throw new Error('materializer cannot import the builder');
    const module = await import(pathToFileURL(modulePath));
    if (typeof module[entry.export] !== 'function') {
      throw new Error(`${entry.module} does not export a function named ${entry.export}`);
    }
    return module[entry.export];
  } catch (error) {
    throw new Error(`harness/kits/genre-templates/${id}/template.json: ${error.message}`, { cause: error });
  }
}

const discovered = new Map(await Promise.all(discoverTemplates().map(async (manifest) =>
  [manifest.id, { ...manifest, files: await loadMaterializer(manifest) }])));
const standard = Object.keys(definitions).filter((id) => discovered.has(id));
export const templates = Object.freeze([...standard, ...[...discovered.keys()].filter((id) => !standard.includes(id))]);

function firstLookKey(family, name, authoredTitles, config, locales, nextAction) {
  const hints = {
    'room-management': {
      en: { about: 'Running a bakery', first: 'first workstation', next: 'second workstation' },
      'zh-CN': { about: '经营面包店', first: '第一个工位', next: '第二个工位' },
    },
    'card-roguelite': {
      en: { about: 'Mountain rescue', first: 'first tool card', next: 'match a card to the next hazard' },
      'zh-CN': { about: '山路救援', first: '第一张工具牌', next: '用对应的牌应对下一处险情' },
    },
    'builder-sandbox': {
      en: { about: 'Lighting park paths', first: 'middle socket', next: 'red socket' },
      'zh-CN': { about: '给公园路灯接线', first: '中间的接点', next: '红色接点' },
    },
  }[family];
  const nextIndex = family === 'builder-sandbox' ? 1 : Number(nextAction.at(-1));
  const target = config.targets[config.browserTier];
  return Object.fromEntries(Object.entries(locales).map(([lang, copy]) => {
    const local = hints[lang];
    const about = [copy.title, authoredTitles[lang]];
    if (name === 'default') about.push(local.about);
    const goal = copy.goal.replaceAll('{target}', target).replaceAll('{rounds}', config.rounds);
    return [lang, {
      about: [...new Set(about)], goal: [goal],
      firstAction: [copy.objects[0], local.first], confirmed: [copy.confirm],
      nextAction: [copy.objects[nextIndex] ?? copy.objects[0], local.next],
    }];
  }));
}

function styleFiles(theme, def) {
  const pack = theme.pack ? parse(path.join(repo, 'harness/kits/style-packs', theme.pack, 'pack.json')) : null;
  const tokens = pack?.tokens ?? { palette: defaultPalette(def.palette), type: { family: 'system-ui', weight: 500 },
    spacing: [4, 7, 11, 20, 32], radii: [7, 5], border: 2, shadow: '3px 3px 0 var(--ga-ink)' };
  const palette = tokens.palette;
  const scale = tokens.type.scale ?? [14, 16, 22, 34, 62];
  const settings = {
    'ga-pack': pack?.id || 'template-default',
    ...Object.fromEntries(Object.entries(palette).map(([role, val]) => ['ga-' + role, val])),
    'ga-font': tokens.type.serif ? 'Georgia, "Songti SC", serif' : pack?.id === 'monochrome-dither'
      ? '"Courier New", "PingFang SC", monospace' : 'system-ui, "PingFang SC", sans-serif',
    'ga-weight': tokens.type.weight, 'ga-border': tokens.border + 'px',
    ...Object.fromEntries(scale.map((size, i) => ['ga-type-' + ['small', 'body', 'label', 'title', 'display'][i], size + 'px'])),
    'ga-type-readable': 'max(var(--ga-type-body), 18px)', 'ga-idle': '1800ms',
    'ga-radius-action': tokens.radii[0] + 'px', 'ga-radius-edge': tokens.radii[1] + 'px',
    'ga-shadow': tokens.shadow, 'ga-fast': (pack?.motion?.fastMs ?? 125) + 'ms',
    'ga-ease': pack?.motion?.ease ?? 'ease-out', 'cue-wave': pack?.id === 'cozy-pixel' ? 'square' : 'triangle',
    ...Object.fromEntries(tokens.spacing.map((value, i) => ['ga-space-' + ['xs', 'sm', 'md', 'lg', 'xl'][i], value + 'px'])),
  };
  const preview = pack ? read(path.join(repo, 'harness/kits/style-packs', pack.id, 'theme.css')) : '';
  const css = ':root {\n' + Object.entries(settings).map(([key, value]) => `  --${key}: ${value};`).join('\n') + '\n}\n' +
    read(path.join(repo, 'harness/kits/style-packs', '_shared', 'kit.css')) + '\n' + preview;
  return { css, pack, look: { style: pack?.style || def.style, dimension: pack?.dimension || def.dimension,
    stylisation: pack?.description.en || def.title, camera: def.camera,
    palette: Object.values(palette), conceit: theme.world } };
}

function validateTheme(theme, config) {
  const { family } = config;
  const room = family === 'room-management';
  const card = family === 'card-roguelite';
  const objects = room ? 3 : card ? 4 : 2;
  const text = (value) => typeof value === 'string' && value.trim();
  const textList = (list, count) => Array.isArray(list) && list.length === count && list.every(text);
  const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const validKeys = (lang) => {
    const copy = theme.locales?.[lang];
    return copy && textList(copy.objects, objects) && textList(copy.names, objects) &&
      ['title', 'goal', 'first', 'confirm', 'next', ...(room || card ? [] : ['tip'])].every((key) => text(copy[key]));
  };
  if (!slug.test(theme.id) || !text(theme.world) || !textList(theme.art?.symbols, objects) ||
      !['en', 'zh-CN'].every(validKeys)) {
    throw new Error('Theme needs an ID, world, art symbols and complete en/zh-CN text for this genre');
  }
  if (!integer(config.rounds, 8, 24) || !integer(config.browserTier, 0, 2) ||
      config.targets?.length !== 3 || !config.targets.every((goal) => integer(goal, 1, config.rounds * (room ? 3 : 1)))) {
    throw new Error('Rules need a valid run length, browser tier and three reachable targets');
  }
  if (room && (!Array.isArray(config.recipes) || config.recipes.length < 3 ||
      !config.recipes.every((recipe) => Array.isArray(recipe) && recipe.length === 2 && recipe.every((slot) => integer(slot, 0, 2))) ||
      config.recipes[0].join() !== '0,1' || !textList(theme.art.props, 3) || !textList(theme.art.clothes, 3))) {
    throw new Error('Room needs three recipes starting with [0,1], three props and three cast colours');
  }
  if (card && (config.counters?.length !== 4 || new Set(config.counters).size !== 4 ||
      !config.counters.every((id) => integer(id, 0, 3)) || config.counters[0] !== 0 || config.counters[2] === 1)) {
    throw new Error('Card counters must map each hazard to a unique card and preserve distinct opening prompts');
  }
  if (!room && !card && (!integer(config.length, 3, 6) || !Number.isFinite(config.roughness) ||
      config.roughness < 0 || config.roughness > 1)) {
    throw new Error('Builder needs three to six columns and roughness between zero and one');
  }
}

function packageFiles(family, name, options) {
  const manifest = discovered.get(family);
  if (!manifest) throw new Error(`Choose a template: ${templates.join(', ')}`);
  name ??= manifest.defaultTheme;
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  if (options.style !== undefined && options.style !== '' && !slug.test(options.style)) {
    throw new Error('Style must be a pack slug');
  }
  if (options.id !== undefined && !slug.test(options.id)) throw new Error('Game id must be a lowercase slug');
  if ([options.title, options.titleZh].some((value) => value !== undefined &&
      (typeof value !== 'string' || !value.trim()))) throw new Error('Title must be nonempty');
  const root = path.join(here, family);
  const args = {
    family, name, root, options, styleFiles, repo, dependencies: { compile: compileRules, readShared, repo },
    get theme() {
      const source = parse(path.join(root, ...(name === 'default' ? [] : ['themes', name]), 'theme.json'));
      if (options.style !== undefined) source.pack = options.style;
      return source;
    },
    get rules() { return parse(path.join(root, 'rules', name + '.json')); },
    get config() { return { ...this.rules, family }; },
  };
  const files = manifest.files(...(manifest.materializer.args ?? ['name', 'options']).map((arg) => args[arg]));
  if (!files || !Object.hasOwn(files, 'ga.json')) throw new Error(`${family}/${name}: materializer must return a package file map`);
  const manifestData = JSON.parse(files['ga.json']);
  if (typeof manifestData.entry !== 'string' || !Object.hasOwn(files, manifestData.entry) ||
      !isPackageBodyPath(manifestData.entry, manifestData)) {
    throw new Error(`${family}/${name}: materializer must emit the declared browser entry`);
  }
  for (const [file, content] of Object.entries(files)) {
    if (/[\\:]/.test(file) || file.split('/').some((part) => !part || part === '.' || part === '..') ||
        (typeof content !== 'string' && !Buffer.isBuffer(content))) {
      throw new Error(`${family}/${name}: invalid package output ${file}`);
    }
  }
  return files;
}

export function legacyPackageFiles(family, name, root, config, theme, options) {
  const def = definitions[family];
  validateTheme(theme, config);
  const domain = read(path.join(root, 'rules/domain.js'));
  const common = readShared('environment.js');
  const copy = JSON.parse(readShared('copy.json'));
  const { css, pack, look } = styleFiles(theme, def);
  const langs = ['zh-CN', 'en'];
  const authoredTitles = Object.fromEntries(langs.map((lang) => [lang, theme.locales[lang].title]));
  if (options.title) theme.locales.en.title = options.title;
  if (options.titleZh) theme.locales['zh-CN'].title = options.titleZh;
  const uxKit = path.join(repo, 'harness/skills/ga-ux-flow/kit');
  const lines = name === 'default' ? parse(path.join(repo, 'harness/skills/ga-narrative/line-sets', family + '.json')) : null;
  const { locales: lineCopy, ...cues } = lines ?? {};
  const nextAction = family === 'card-roguelite' ? 'card-' + ((config.counters[2] + 3) % 4) :
    family === 'room-management' ? 'station-1' : 'place-1-1';
  const locales = Object.fromEntries(langs.map((lang) => [lang, { ...copy[lang], ...theme.locales[lang], ...lineCopy?.[lang] }]));
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: def.action, prompt: 'first', confirm: 'confirm' },
    { action: nextAction, prompt: 'next', confirm: 'openingDone' },
  ] };
  const animCases = def.actions.filter((id) => family === 'room-management' ? id.startsWith('station-') :
    family === 'card-roguelite' ? /^card-[0-2]$/.test(id) : ['place-1-0', 'place-1-1', 'place-2-0'].includes(id))
    .map((action) => ({ id: 'opening-' + action, seed: 1, prefix: [], action }));
  if (family === 'card-roguelite') animCases.push({ id: 'opening-card-3', seed: 1, prefix: [def.action], action: 'card-3' });
  if (family === 'builder-sandbox') {
    const addCase = (phase, action, prefix) => animCases.push({ id: phase + '-' + action, seed: 1, prefix, action });
    const opening = new Set(animCases.map(({ action }) => action));
    const placements = def.actions.filter((id) => id.startsWith('place-'));
    for (const action of [...placements, 'undo', 'test'].filter((id) => !opening.has(id))) {
      addCase('opening', action, [def.action]);
    }
    const review = [def.action, 'test'];
    addCase('commission', 'next', review);
    for (const action of placements) addCase('commission', action, [...review, 'next']);
    for (const action of ['undo', 'test']) addCase('commission', action, [...review, 'next', def.action]);
  }
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', engine: 'plain', genre: def.title,
    workflow: def.workflow, entry: 'game/index.html', domain: theme.world, knowledgeGoal: def.goal, minutes: 10,
    viewport: { width: 1280, height: 800 },
    look, art: { line: 'code' },
    ...(pack && { templateStyle: { pack: pack.id, version: pack.version, status: 'preview' } }),
    onboarding: { firstAction: def.action },
    ...(theme.runCard && { runCard: { copy: Object.fromEntries(langs.map((lang) =>
      [lang, { title: locales[lang].title, ...theme.runCard[lang] }])) } }),
    firstlook: firstLookKey(family, name, authoredTitles, config, locales, nextAction),
    anim: { cases: animCases },
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: { version: 1, observationSpace: object(def.observation),
      actionSpace: Object.fromEntries(def.actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: 2, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: def.capability, description: def.goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'successful rounds'] },
        leakCheck: 'Change unrevealed future rounds and RNG while keeping the current round visible.' }],
    },
  };
  const knowledge = { version: 1, rules: [def.knowledge, def.additionalKnowledge].filter(Boolean)
    .map(([statement, misconception], i) => ({ id: 'K' + (i + 1), kind: 'skill', statement, misconception,
      source: 'Package game/data/domain.source.txt and game/data/rules.json. The simulation uses discrete, simplified units.',
      accuracy: 'simplified', dependsOn: [] })) };
  const levels = def.phases.map((id, i) => ({ id, kind: ['teach', 'practise', 'climax'][i],
    intendedDifficulty: [1, 1, 3][i],
    newConcepts: i ? [] : knowledge.rules.map((rule) => rule.statement),
    rules: knowledge.rules.map((rule) => rule.id), goal: def.goal }));
  const env = `# ${manifest.title}\n\n${def.goal}\n\nUse \`ga env\` or \`ga arena\`. Three tiers change the board or the margin for error. The observation includes the current round and excludes future rounds and RNG. The rules-based verifier compares successful rounds with the displayed goal after the full run.\n`;
  const requirements = { version: 1, frozen: true, requirements: [
    { id: 'R1', source: 'template',
      text: 'The named first action advances the live rules and succeeds.',
      check: { kind: 'state', seed: 1, script: [def.action], expect: 'st === "playing" && s.turn === 1 && s.ok' } },
    { id: 'R2', source: 'template',
      text: 'A newcomer can understand the goal and first action on the opening screen in both locales.',
      check: { kind: 'visual' } },
    { id: 'R3', source: 'template',
      text: 'Play on both screen sizes, reach an ending, and resume a paused run.',
      check: { kind: 'play' } },
  ] };
  const rules = compileRules(config, common, domain);
  const files = {
    ...productionFiles({ config, manifest, theme, levels, knowledge, rules, kernel: readShared('ga-kernel.js') }),
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'env-card.md': env, 'build-rules.mjs': readShared('build-rules.mjs'),
    'theme.json': json(theme),
    'design/levels.json': json({ version: 1, beats: levels, sessionMinutes: 10 }),
    'design/knowledge.json': json(knowledge),
    'game/index.html': readShared('index.html').replace('<html lang="zh-CN">', `<html lang="zh-CN" data-pack="${pack?.id || 'template-default'}">`),
    'game/assets/manifest.json': json({ version: 1, assets: [] }),
    'game/graybox.css': css,
    'game/tutorial.mjs': read(path.join(uxKit, 'tutorial.mjs')),
    'game/tutorial.css': readShared('tutorial.css'),
    'game/cast.js': readShared('cast.js'),
    'game/presentation.js': `export default ${JSON.stringify({ tutorial, cues: lines ? cues : null })};\n`,
    'game/art-settings.js': `export default ${JSON.stringify({ slots: theme.art, pack: theme.pack })};\n`,
    'game/rules.js': rules,
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': common, 'game/data/domain.source.txt': domain,
    'agents/informed.mjs': readShared('informed.mjs'),
    'agents/policy.mjs': readShared('policy.mjs'),
    ...Object.fromEntries(langs.map((lang) => [`game/i18n/${lang}.json`, json(locales[lang])])),
    ...Object.fromEntries(['ga-kernel.js', 'shell.js', 'shell.css', 'sound.js', 'draw.js'].map((file) => [`game/${file}`, readShared(file)])),
    ...Object.fromEntries(['scene.js', 'scene.css'].map((file) => [`game/${file}`, read(path.join(root, 'game', file))])),
  };
  return files;
}
const sameFile = (file, content) => existsSync(file) && readFileSync(file).equals(Buffer.from(content));
const write = (root, files) => {
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    if (sameFile(target, content)) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
};

export function materializeTemplate(family, target, options = {}) {
  const files = packageFiles(family, options.theme, options);
  const manifest = JSON.parse(files['ga.json']);
  const body = Object.fromEntries(Object.entries(files).filter(([file]) => isPackageBodyPath(file, manifest)));
  target = path.resolve(target);
  if (existsSync(target)) throw new Error(`${target} already exists`);
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-template-'));
  try {
    write(staging, body);
    publishDirectory(staging, target);
  } finally { rmSync(staging, { recursive: true, force: true }); }
  return target;
}

export function templateFromSourceDirectory(dir) {
  if (!existsSync(dir)) return undefined;
  const real = realpathSync(dir);
  const family = path.basename(real);
  return path.dirname(real) === realpathSync(here) && discovered.has(family) ? family : undefined;
}

function scratchDirectory(prefix) {
  const parent = path.resolve('.ga-tmp');
  mkdirSync(parent, { recursive: true });
  return mkdtempSync(path.join(parent, prefix));
}

// Keep the preview in the workspace so run-card reproduction commands can use it.
export function materializeTemplatePreview(family) {
  const parent = scratchDirectory('template-preview-');
  try {
    return materializeTemplate(family, path.join(parent, family));
  } catch (error) {
    rmSync(parent, { recursive: true, force: true });
    throw error;
  }
}

export function buildTemplateDefaults({ check, family } = {}) {
  const selected = family === undefined ? [...discovered.values()] : [discovered.get(family)];
  if (!selected[0]) throw new Error(`Unknown template: ${family}`);
  const defaults = new Map();
  let count = 0;
  for (const { id, defaultTheme, themes } of selected) {
    for (const { id: name } of themes) {
      try {
        const files = packageFiles(id, name, {});
        if (name === defaultTheme && !check) defaults.set(id, files);
        count++;
      } catch (error) {
        throw new Error(`harness/kits/genre-templates/${id}/template.json: cannot build theme ${name}: ${error.message}`, { cause: error });
      }
    }
  }
  if (check) return `${count} themes from ${selected.length} genre templates built successfully`;
  const destination = scratchDirectory('genre-templates-');
  try {
    for (const [id, files] of defaults) write(path.join(destination, id), files);
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
  return destination;
}

function main(args) {
  const [family, name, dest] = args;
  if (args.length === 1 && (family === '--sync-defaults' || family === '--check')) {
    console.log(buildTemplateDefaults({ check: family === '--check' }));
  } else if (family === '--readme' && (args.length === 1 || (args.length === 2 && name === '--check'))) {
    console.log(syncTemplateReadme(templates.map((id) => discovered.get(id)), name === '--check'));
  } else if (args.length === 3 && !family.startsWith('--')) {
    console.log(materializeTemplate(family, dest, { theme: name }));
  } else {
    console.error('Usage: node harness/kits/genre-templates/build.mjs <template> <theme> <new-directory> | --sync-defaults | --check | --readme [--check]');
    process.exitCode = 2;
  }
}

const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
