import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { act } from './agents/informed.mjs';
import { compileRules, validateRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = path.resolve(root, '../../../..');
const languages = ['en', 'zh-CN'];
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const fromRepo = (file) => readFileSync(path.join(repo, file), 'utf8');
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const slug = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const text = (value) => typeof value === 'string' && !!value.trim();
const pairs = (names, values) => Object.fromEntries(names.map((key, i) => [key, values[i]]));
const actions = ['cut-50', 'cut-25', 'hold', 'hike-25', 'hike-50', 'say-tighten', 'say-steady', 'say-ease', 'no-comment'];
const first = 'hike-25';
const next = 'say-tighten';
const capability = 'lagged-stabilisation';
const knowledgeGoal = 'Read the delayed instrument effects and steer the site inside the handover limits.';
const tutorial = { version: 1, goal: 'goal', steps: [
  { action: first, prompt: 'first', confirm: 'confirm' },
  { action: next, prompt: 'next', confirm: 'openingDone' },
] };

function validateTheme(theme, news) {
  if (!slug(theme.id) || !slug(theme.pack) || !text(theme.world) || !text(theme.art?.camera) ||
      !['orchard', 'kiln', 'observatory'].includes(theme.art.scene) ||
      !['rotor', 'wheel', 'baffle'].includes(theme.art.instrument) ||
      !['flag', 'bell', 'lamp'].includes(theme.art.signal) ||
      !['flat', 'hatch', 'pixel'].includes(theme.art.texture)) {
    throw new Error('Theme needs an ID, style pack, site and valid world-art slots');
  }
  for (const locale of languages) {
    const copy = theme.locales?.[locale];
    const keys = ['title', 'site', 'goal', 'reading', 'strain', 'instrument', 'first', 'confirm', 'next', 'openingDone'];
    if (!keys.every((key) => text(copy?.[key])) || !news.every((id) => text(copy?.news?.[id])) ||
        Object.keys(copy.news).length !== news.length) {
      throw new Error('Theme needs complete site and incident copy in ' + locale);
    }
  }
}

function styleFiles(theme) {
  const relative = 'harness/kits/style-packs/' + theme.pack + '/';
  const pack = JSON.parse(fromRepo(relative + 'pack.json'));
  if (!['2d', '2.5d'].includes(pack.dimension) || !pack.engines.includes('plain')) throw new Error('Choose a Canvas-compatible 2D style pack');
  const { palette, type, spacing, radii, border, shadow } = pack.tokens;
  const names = ['small', 'body', 'label', 'title', 'display'];
  const spaces = ['xs', 'sm', 'md', 'lg', 'xl'];
  const css = {
    ...Object.fromEntries(Object.entries(palette).map(([name, color]) => ['ga-' + name, color])),
    ...pairs(names.map((name) => 'ga-type-' + name), type.scale.map((n) => n + 'px')),
    ...pairs(spaces.map((name) => 'ga-space-' + name), spacing.map((n) => n + 'px')),
    'ga-font': type.serif ? 'Georgia, "Songti SC", serif' :
      theme.art.texture === 'pixel' ? '"Courier New", "PingFang SC", monospace' : 'system-ui, "PingFang SC", sans-serif',
    'ga-weight': type.weight, 'ga-border': border + 'px', 'ga-shadow': shadow,
    'ga-radius-action': radii[0] + 'px', 'ga-radius-edge': radii[1] + 'px', 'ga-type-readable': '18px',
    'ga-fast': pack.motion.fastMs + 'ms', 'ga-idle': pack.motion.idleMs + 'ms', 'ga-ease': pack.motion.ease,
  };
  const variables = Object.entries(css).map(([key, value]) => `  --${key}: ${value};`).join('\n');
  return {
    css: `:root {\n${variables}\n}\n` + fromRepo('harness/kits/style-packs/_shared/kit.css') + '\n' + fromRepo(relative + 'theme.css'),
    look: { dimension: pack.dimension, style: pack.style, stylisation: pack.description.en,
      palette: Object.values(palette), camera: theme.art.camera, conceit: theme.world },
    preview: { pack: pack.id, version: pack.version, status: 'preview' },
  };
}

function declaration(config, news) {
  const number = { type: 'number' };
  const bounded = (minimum, maximum) => ({ type: 'number', minimum, maximum });
  const period = { type: 'integer', minimum: 1, maximum: Math.max(...config.tiers.map(({ periods }) => periods)) };
  const readings = ['reading', 'core', 'strain', 'expectations', 'tolerance', 'target', 'strainTarget',
    'strainCap', 'trustFloor', 'neutral', 'activity'];
  return {
    version: 1,
    observationSpace: { type: 'object', properties: {
      period, periods: period, stage: { enum: ['decide', 'press'] },
      instrument: bounded(config.instrument.min, config.instrument.max), ...pairs(readings, readings.map(() => number)),
      credibility: bounded(0, 100), promise: { enum: ['none', 'tighten', 'steady', 'ease'] }, news: { enum: news },
      pipe: { type: 'array', items: bounded(-0.5, 0.5), maxItems: config.dynamics.lag.at(-1).turns + 1 },
      projection: { type: 'object', properties: { reading: number, strain: number } },
    } },
    actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
    seats: { mode: 'turn', ids: ['player'] },
    tasks: { difficulties: [0, 1, 2, 3], defaultDifficulty: config.defaultTier, scenarios: ['solo'],
      splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
        showcase: { from: 700000, to: 709999 } } },
    capabilities: [{ id: capability, description: knowledgeGoal, eval: { split: 'heldout', scenario: 'solo',
      metrics: ['success', 'score', 'credibility'] }, leakCheck: 'Change future incidents, seed and RNG without changing the public view.' }],
  };
}

function animationCases(kernelSource, rulesSource) {
  const context = createContext({ window: {} });
  runInContext(kernelSource + '\n' + rulesSource, context);
  const { GAKernel, GAME_RULES: rules } = context.window;
  const game = GAKernel(rules);
  const seed = 1;
  const prefix = [];
  const seen = new Map();
  game.api.reset(seed);
  while (game.api.status() === 'playing') {
    const phase = game.api.phase();
    const legal = game.api.legalActions();
    for (const { id: action, idle } of legal) {
      const id = phase + '-' + action;
      if (!idle && !seen.has(id)) seen.set(id, { id, seed, prefix: [...prefix], action });
    }
    const id = act({ observation: rules.env.observe(game.S), legal });
    if (!game.api.step(id)) throw new Error('Cannot build the animation replay: ' + id);
    prefix.push(id);
  }
  return [...seen.values()];
}

export function policyFiles(name = 'default', options = {}) {
  if (!slug(name) || (options.id !== undefined && !slug(options.id)) ||
      [options.title, options.titleZh].some((title) => title !== undefined && !text(title))) throw new Error('Use a theme slug and valid ID and titles');
  const theme = JSON.parse(read((name === 'default' ? '' : 'themes/' + name + '/') + 'theme.json'));
  if (options.style !== undefined) theme.pack = options.style;
  const config = validateRules(JSON.parse(read('rules/' + name + '.json')));
  const news = ['open', 'quiet', ...config.incidents.events.flatMap(({ id, tail }) => tail ? [id, tail.id] : [id])];
  validateTheme(theme, news);
  const common = JSON.parse(read('copy.json'));
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...common[lang], ...theme.locales[lang] }]));
  locales.en.title = options.title ?? locales.en.title;
  locales['zh-CN'].title = options.titleZh ?? locales['zh-CN'].title;
  const env = declaration(config, news);
  const { css, look, preview } = styleFiles(theme);
  const domain = read('rules/domain.js');
  const rules = compileRules(config, domain);
  const kernel = fromRepo('harness/kits/genre-templates/_shared/ga-kernel.js');
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, titleZh: locales['zh-CN'].title, version: '0.1.0',
    template: 'policy-turns', entry: 'game/index.html', engine: 'plain',
    genre: 'Turn-based policy management sim', workflow: 'management-sim', domain: config.domain,
    knowledgeGoal, minutes: 5, viewport: { width: 1280, height: 800 }, platforms: ['desktop', 'phone'],
    art: { line: 'code' }, look, templateStyle: preview,
    i18n: { locales: languages, default: 'en', dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    onboarding: { firstAction: first }, anim: { cases: animationCases(kernel, rules) },
    firstlook: Object.fromEntries(languages.map((lang) => {
      const copy = locales[lang];
      return [lang, { about: [copy.title, copy.site], goal: [copy.goal], firstAction: [copy.first, copy.controls[first]],
        confirmed: [copy.confirm], nextAction: [copy.next, copy.controls[next]] }];
    })),
    baselines: { informed: 'agents/informed.mjs' },
    env,
  };
  const sharedGame = ['ga-kernel.js', 'sound.js', 'shell.css', 'tutorial.css'];
  const files = ['game/index.html', 'game/shell.js', 'game/scene.js', 'game/scene.css', 'design/domain.md',
    'design/knowledge.json', 'design/references.md', 'requirements.json', 'env-card.md', 'build-rules.mjs', 'agents/informed.mjs'];
  const beats = config.phases.map((id, i) => ({
    id, kind: ['teach', 'practise', 'practise', 'climax'][i], intendedDifficulty: [1, 2, 2, 3][i],
    rules: ['K1', 'K2', 'K3'], goal: knowledgeGoal,
  }));
  return {
    ...Object.fromEntries(files.map((file) => [file, read(file)])),
    ...Object.fromEntries(sharedGame.map((file) => ['game/' + file, fromRepo('harness/kits/genre-templates/_shared/' + file)])),
    'game/env-runtime.mjs': fromRepo('harness/agent-api/js/env-runtime.mjs'),
    'game/tutorial.mjs': fromRepo('harness/skills/ga-ux-flow/kit/tutorial.mjs'),
    'game/graybox.css': css, 'game/assets/manifest.json': json({ assets: [] }),
    'game/presentation.js': 'export default ' + json({ theme: theme.art, manifest: { id: manifest.id, version: manifest.version, env }, tutorial }),
    'game/rules.js': rules, 'game/data/rules.json': json(config), 'game/data/domain.source.txt': domain,
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    'ga.json': json(manifest),
    'theme.json': json({ ...theme, id: manifest.id, locales: Object.fromEntries(languages.map((lang) =>
      [lang, { ...theme.locales[lang], title: locales[lang].title }])) }),
    'design/levels.json': json({ version: 1, beats, sessionMinutes: 5 }),
  };
}

function write(root, files) {
  for (const [file, body] of Object.entries(files)) {
    const target = path.join(root, file);
    if (existsSync(target) && readFileSync(target, 'utf8') === body) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, body);
  }
}

export function materialize(name, destination, options = {}) {
  const files = policyFiles(name, options);
  const target = path.resolve(destination);
  if (existsSync(target)) throw new Error(target + ' already exists');
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-policy-'));
  try {
    write(staging, files);
    publishDirectory(staging, target);
  } finally { rmSync(staging, { recursive: true, force: true }); }
  return target;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [name, destination] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(name)) {
    runTemplateBuildCommand('policy-turns', name);
  } else if (name && destination) console.log(materialize(name, destination));
  else throw new Error('Usage: materialize.mjs <theme> <new-directory> | --sync-default | --check');
}
