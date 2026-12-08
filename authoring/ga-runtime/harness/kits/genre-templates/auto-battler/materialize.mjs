import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const styles = fileURLToPath(new URL('../../style-packs/', import.meta.url));
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languages = ['zh-CN', 'en'];
const packs = ['ink-and-paper', 'flat-vector', 'bold-comic'];
const worldArt = ['depot', 'mill', 'press'];
const camera = 'Parallel cutaway tracks with clearly separate work posts and handoff bays.';
const capability = 'budgeted-line-formation';
const objective = 'Draft and place a crew to sustain serial throughput under a deadline and a hire budget.';
const integers = { type: 'integer' };
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({ type: 'object', properties });
const ints = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, integers]));
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const parse = (file) => JSON.parse(read(file));
const asText = (value) => typeof value === 'string' && value.trim().length > 0;
const onPack = (file) => readFileSync(path.join(styles, file), 'utf8');
const sequence = ['hire-1', 'place-1', 'hire-2', 'place-2', 'hire-3', 'place-0', 'release'];
const fixed = [
  'agents/informed.mjs', 'agents/policy.mjs', 'build-rules.mjs',
  'design/knowledge.json', 'design/levels.json', 'design/domain.md', 'design/design.md', 'design/playtest.md', 'design/provenance.md', 'design/strategy.md',
  'env-card.md', 'requirements.json', 'game/assets/manifest.json',
  ...['draw.js', 'ga-kernel.js', 'scene.js', 'scene.css', 'shell.js', 'shell.css', 'sound.js', 'tutorial.css', 'tutorial.mjs']
    .map((file) => 'game/' + file),
];

function packPreview(pack) {
  const tokens = pack.tokens;
  const roles = Object.fromEntries(Object.entries(tokens.palette).map(([key, value]) => ['ga-' + key, value]));
  const font = tokens.type.serif ? 'Georgia, "Songti SC", serif' : 'system-ui, "PingFang SC", sans-serif';
  const scale = Object.fromEntries(['small', 'body', 'label', 'title', 'display']
    .map((size, i) => ['ga-type-' + size, tokens.type.scale[i] + 'px']));
  const spaces = Object.fromEntries(['xs', 'sm', 'md', 'lg', 'xl']
    .map((size, i) => ['ga-space-' + size, tokens.spacing[i] + 'px']));
  const variables = {
    ...roles, ...scale, ...spaces,
    'ga-pack': pack.id, 'ga-font': font, 'ga-weight': tokens.type.weight,
    'ga-type-readable': 'max(var(--ga-type-body), 18px)',
    'ga-border': tokens.border + 'px', 'ga-radius-action': tokens.radii[0] + 'px',
    'ga-radius-edge': tokens.radii[1] + 'px', 'ga-shadow': tokens.shadow,
    'ga-fast': pack.motion.fastMs + 'ms', 'ga-ease': pack.motion.ease, 'ga-idle': pack.motion.idleMs + 'ms',
    'cue-wave': 'triangle',
  };
  return ':root {\n' + Object.entries(variables).map(([key, value]) => `  --${key}: ${value};\n`).join('') + '}\n' +
    onPack('_shared/kit.css') + '\n' + onPack(pack.id + '/theme.css');
}

function validate(config, theme, options) {
  const count = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
  const vector = (items, length, ok) => Array.isArray(items) && items.length === length && items.every(ok);
  const triple = (items, ok) => vector(items, 3, ok);
  const work = (n) => count(n, 1, 16);
  const role = (n) => count(n, 0, 3);
  const stock = (n) => count(n, 0, 15);
  if (config.family !== 'auto-battler' || config.rounds !== 6 || !count(config.browserTier, 0, 2) ||
      !triple(config.targets, (n) => count(n, 1, config.rounds)) ||
      !vector(config.crew, 4, (crew) => crew && stock(crew.cost) && triple(crew.rate, work)) ||
      config.crew[3].cost !== 0 || !triple(config.opening, work) ||
      !triple(config.openingMarket, role) || config.openingMarket.join(',') !== '1,2,3' ||
      !Array.isArray(config.loads) || !config.loads.length || !config.loads.every((row) => triple(row, work)) ||
      !triple(config.variance, (row) => Array.isArray(row) && row.length && row.every((n) => count(n, -3, 4))) ||
      !triple(config.budget, stock) || config.budget[0] < config.crew[1].cost + config.crew[2].cost ||
      !triple(config.batch, (n) => count(n, 3, 12)) || !triple(config.bays, (row) => vector(row, 2, (n) => count(n, 1, 3))) ||
      !triple(config.clock, (n) => count(n, 10, 35)) ||
      !(config.clock[0] > config.clock[1] && config.clock[1] > config.clock[2]) ||
      !Array.isArray(config.rivals) || !config.rivals.length || !config.rivals.every((row) => triple(row, role)) ||
      !triple(config.headStart, (row) => triple(row, (n) => count(n, 0, 8)))) {
    throw new Error('Invalid auto-battler input. Check the six heats, crew, work, credits and tier tables.');
  }
  if (!slug.test(options.id ?? theme.id) || !asText(theme.world) || !packs.includes(theme.pack) ||
      !worldArt.includes(theme.art?.scene) ||
      !languages.every((lang) => {
        const copy = theme.locales?.[lang];
        return copy && triple(copy.posts, asText) && vector(copy.crew, 4, asText) &&
          ['title', 'goal', 'first', 'confirm', 'nextPrompt'].every((key) => asText(copy[key]));
      }) || [options.title, options.titleZh].some((title) => title !== undefined && !asText(title))) {
    throw new Error('The theme needs an id, domain, pack, art slot and complete en and zh-CN copy.');
  }
}

function firstLook(locales, config) {
  return Object.fromEntries(languages.map((lang) => {
    const copy = locales[lang];
    return [lang, {
      about: [copy.title, copy.subtitle],
      goal: [copy.goal.replaceAll('{target}', config.targets[config.browserTier]).replaceAll('{rounds}', config.rounds)],
      firstAction: [copy.first, copy.crew[1]],
      confirmed: [copy.confirm],
      nextAction: [copy.nextPrompt, copy.posts[1]],
    }];
  }));
}

function manifest(config, theme, pack, locales, options) {
  const actions = ['hire-0', 'hire-1', 'hire-2', 'hire-3', 'place-0', 'place-1', 'place-2', 'release', 'next', 'wait'];
  const caseFor = (prefix, action) => ({ id: 'opening-' + action, seed: 1, prefix, action });
  return {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', pipeline: 2,
    template: 'auto-battler', engine: 'plain', workflow: 'turn-strategy', genre: 'Auto-battler',
    entry: 'game/index.html', domain: theme.world, knowledgeGoal: objective, minutes: 3,
    viewport: { width: 1280, height: 800 },
    look: {
      style: pack.style, dimension: pack.dimension, stylisation: pack.description.en,
      camera, palette: Object.values(pack.tokens.palette), conceit: theme.world,
    },
    art: { line: 'code', staging: { cases: [
      { id: 'hire', actor: 'dispatcher', seed: 1, prefix: [], action: 'hire-1' },
      { id: 'place', actor: 'dispatcher', seed: 1, prefix: ['hire-1'], action: 'place-1' },
      { id: 'release', actor: 'dispatcher', seed: 1, prefix: sequence.slice(0, 6), action: 'release' },
    ] } },
    templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    anim: { cases: [
      ...['hire-1', 'hire-2', 'hire-3'].map((id) => caseFor([], id)),
      ...['place-0', 'place-1', 'place-2'].map((id) => caseFor(['hire-1'], id)),
      caseFor(sequence.slice(0, 6), 'release'),
      caseFor(sequence, 'next'),
    ] },
    onboarding: { firstAction: 'hire-1' },
    firstlook: firstLook(locales, config),
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      observationSpace: obj({
        ...ints('round good bad target cash pick'),
        line: arr(integers), mode: { enum: ['hire', 'place', 'ready', 'review'] }, history: arr(integers),
        card: obj({ ...ints('budget ticks delay'), jobs: arr(arr(integers)), market: arr(integers), bays: arr(integers), rival: arr(integers) }),
      }),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: objective,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'heat wins', 'deliveries'] },
        leakCheck: 'Reverse future heats and their station loads and change the hidden RNG.' }],
    },
  };
}

export function autoBattlerFiles(name = 'default', options = {}) {
  if (!slug.test(name) || name !== 'default' && !existsSync(path.join(root, 'themes', name, 'theme.json'))) {
    throw new Error('Choose an auto-battler theme: default, mill, press');
  }
  const theme = parse(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  if (options.style !== undefined) theme.pack = options.style;
  const config = parse('rules/' + name + '.json');
  validate(config, theme, options);
  const pack = JSON.parse(onPack(theme.pack + '/pack.json'));
  const gameplay = parse('gameplay-copy.json');
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...gameplay[lang], ...theme.locales[lang] }]));
  locales.en.title = options.title ?? locales.en.title;
  locales['zh-CN'].title = options.titleZh ?? locales['zh-CN'].title;

  const common = read('rules/flow.js');
  const domain = read('rules/domain.js');
  const guide = { version: 1, goal: 'goal', steps: [
    { action: 'hire-1', prompt: 'first', confirm: 'confirm' },
    { action: 'place-1', prompt: 'nextPrompt', confirm: 'openingDone' },
  ] };
  return {
    ...Object.fromEntries(fixed.map((file) => [file, read(file)])),
    'theme.json': json(theme),
    'ga.json': json(manifest(config, theme, pack, locales, options)),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': common, 'game/data/domain.source.txt': domain,
    'game/rules.js': compileRules(config, common, domain),
    'game/presentation.js': 'export default ' + json({ tutorial: guide }),
    'game/art-settings.js': 'export default ' + json(theme.art),
    'game/index.html': read('game/index.html').replace(/<html lang="zh-CN"[^>]*>/, `<html lang="zh-CN" data-pack="${pack.id}">`),
    'game/graybox.css': packPreview(pack),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}

function write(files, target) {
  for (const [relative, contents] of Object.entries(files)) {
    const file = path.join(target, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    if (!existsSync(file) || readFileSync(file, 'utf8') !== contents) writeFileSync(file, contents);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, destination] = process.argv.slice(2);
  if (['--sync-default'].includes(name)) {
    runTemplateBuildCommand('auto-battler', name);
  } else if (destination) {
    const files = autoBattlerFiles(name);
    const target = path.resolve(destination);
    if (existsSync(target)) throw new Error(target + ' already exists');
    mkdirSync(path.dirname(target), { recursive: true });
    const stage = mkdtempSync(path.join(path.dirname(target), '.auto-battler-'));
    try {
      write(files, stage);
      publishDirectory(stage, target);
    } finally { rmSync(stage, { recursive: true, force: true }); }
    console.log(target);
  } else {
    console.error('Usage: materialize.mjs <default|mill|press> <new-directory> | --sync-default');
    process.exitCode = 2;
  }
}
