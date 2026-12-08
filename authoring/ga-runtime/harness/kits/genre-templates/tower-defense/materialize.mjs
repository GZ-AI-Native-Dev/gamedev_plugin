import { runTemplateBuildCommand } from '../registry.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { compileRules } from '../_shared/build-rules.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const langIds = ['zh-CN', 'en'];
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const read = (file) => readFileSync(file, 'utf8');
const parse = (file) => JSON.parse(read(file));
const shared = (file) => read(path.join(repo, 'harness/kits/genre-templates/_shared', file));
const integer = { type: 'integer' };
const array = (items) => ({ type: 'array', items });
const capability = 'finite-throughput-coverage';
const goal = 'Place complementary stations in reach of moving loads and budget upgrades for arrival bursts.';
const firstAction = 'place-0-0';
const launch = 'launch';
const phases = ['opening', 'surge', 'mixed'];

function validate(config, theme, pack) {
  const { rounds, browserTier, loads, travel, layouts, sites, scripted, targets, funds, grants, tools } = config;
  const positive = (n) => Number.isInteger(n) && n > 0;
  const point = (pair) => pair?.length === 2 && pair.every((n) => Number.isFinite(n) && n >= 0 && n <= 100);
  const validRoute = (route) => route.length > 1 && route.every((p, i) =>
    point(p) && (!i || p[0] !== route[i - 1][0] || p[1] !== route[i - 1][1]));
  if (pack.dimension !== '2d' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id) ||
      !['mill', 'parcel', 'quarry'].includes(theme.look) ||
      !langIds.every((lang) => theme.locales[lang]?.first && theme.locales[lang]?.title &&
        Object.keys(theme.locales.en).every((key) => Object.hasOwn(theme.locales[lang], key)))) {
    throw new Error('Tower defense needs a 2D pack, a supported art slot and complete en/zh-CN copy');
  }
  const three = (values, test) => values.length === 3 && values.every(test);
  const total = loads.reduce((sum, n) => sum + n, 0);
  const sample = ([at, lane, kind], i, wave) => Number.isInteger(at) && at >= 0 &&
    (!i || at >= wave[i - 1][0]) && [0, 1].includes(lane) && [0, 1].includes(kind);
  if (!positive(rounds) || rounds < 9 || !positive(travel) || travel > 30 ||
      ![0, 1, 2].includes(browserTier) || !three(targets, (n) => positive(n) && n <= total) ||
      targets.some((n, i) => i > 0 && n <= targets[i - 1]) || !three(funds, positive) ||
      loads.length !== rounds || !loads.every(positive) || grants.length !== rounds - 1 || !grants.every(positive) ||
      config.gaps.length !== rounds || !config.gaps.every(positive) || !positive(config.tickMs) ||
      sites.length < 2 || !sites.every(point) || config.surcharges.length !== sites.length ||
      !config.surcharges.every((cost) => Number.isInteger(cost) && cost >= 0) ||
      layouts.length < 2 || !layouts.every((layout) => layout.length === 2 && layout.every(validRoute)) ||
      scripted.length !== 3 || !scripted.every((wave, i) => wave.length === loads[i] && wave.every(sample)) ||
      tools.length !== 2 || !tools.every(({ price, upgrade, range, boost, cycles }) =>
        [price, upgrade, range, boost].every(positive) && cycles.length === 2 && cycles.every(positive) && cycles[0] > cycles[1]) ||
      scripted[0].some(([, lane, kind]) => lane !== 0 || kind !== 0)) {
    throw new Error('Tower defense needs two valid routes and roles, three scripted waves, bounded travel and three ordered quotas');
  }
}

export function towerDefenseFiles(root, config, theme, options = {}) {
  const from = (file) => read(path.join(root, file));
  const pack = parse(path.join(repo, 'harness/kits/style-packs', theme.pack, 'pack.json'));
  validate(config, theme, pack);
  const locals = Object.fromEntries(langIds.map((lang) => [lang, { ...theme.locales[lang] }]));
  locals.en.title = options.title ?? locals.en.title;
  locals['zh-CN'].title = options.titleZh ?? locals['zh-CN'].title;
  const firstlook = Object.fromEntries(langIds.map((lang) => {
    const l = locals[lang];
    return [lang, {
      about: [l.title, l.subtitle], goal: [l.goal.replaceAll('{target}', config.targets[config.browserTier])],
      firstAction: [l.first], confirmed: [l.confirm], nextAction: [l.next, l.launch],
    }];
  }));
  const plan = {
    version: 1, goal: 'goal', steps: [
      { action: firstAction, prompt: 'first', confirm: 'confirm' },
      { action: launch, prompt: 'next', confirm: 'openingDone' },
    ],
  };
  const actions = config.sites.flatMap((_, site) => ['place-' + site + '-0', 'place-' + site + '-1', 'upgrade-' + site])
    .concat(launch, 'wait', 'next');
  const obs = Object.fromEntries('round good bad target funds'.split(' ').map((key) => [key, integer]));
  const manifest = {
    id: options.id ?? theme.id, title: locals.en.title, template: 'tower-defense',
    version: '0.1.0', pipeline: 2, engine: 'plain', entry: 'game/index.html', genre: 'Tower Defense',
    workflow: 'tower-defense', domain: theme.world, knowledgeGoal: goal, minutes: 2,
    viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, stylisation: pack.description.en, camera: theme.camera,
      palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code', staging: { cases: [
      { id: 'fit-station', actor: 'shift-lead', seed: 1, prefix: [], action: firstAction },
      { id: 'start-belt', actor: 'shift-lead', seed: 1, prefix: [firstAction], action: launch },
    ] } }, style: { pack: pack.id }, stylePackFidelity: true,
    onboarding: { firstAction },
    firstlook,
    anim: { cases: [
      { id: 'fit-upper', seed: 1, prefix: [], action: firstAction },
      { id: 'fit-lower', seed: 1, prefix: [], action: 'place-1-0' },
      { id: 'opening-wave', seed: 1, prefix: [firstAction], action: launch },
    ] },
    i18n: { default: 'zh-CN', locales: langIds, dir: 'game/i18n', switchKeys: ['language'],
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: { version: 1,
      observationSpace: { type: 'object', properties: { ...obs, review: { type: 'boolean' },
        wave: array(array(integer)), stations: array(array(integer)), coverage: array(array(array(array(integer)))) } },
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['caught', 'leaked', 'success'] },
        leakCheck: 'Flip private future-wave lanes and types and change the RNG without changing the current observation.' }] },
  };
  const { section, ...source } = theme.source;
  const skill = { id: 'K1', kind: 'skill', sourceId: source.id, section, dependsOn: [],
    statement: theme.statement, misconception: 'Fit a device with zero useful coverage or send a batch through while a good fit is affordable.',
    accuracy: 'simplified', boundary: 'simplified', boundaryNote: theme.boundary,
    verification: 'Replay the upper-feed opening without a tower, then with the same tower on the upper and the lower bend. Compare what crosses the outlet. In the mixed stage, compare the two station roles and an upgraded station on identical arrivals.',
  };
  const requirements = { version: 1, frozen: true,
    ruleSources: [{ ...source, scope: 'public' }],
    requirements: [
      { id: 'R1', source: 'template',
        text: 'The upper bend accepts the first station and makes its route coverage available.',
        check: { kind: 'state', seed: 1, script: [firstAction], expect: 'st === "playing" && s.turn === 1 && s.ok && s.stations[0][0] === 0' } },
      { id: 'R2', source: 'template', text: 'The chosen position changes the number caught in the same wave.',
        check: { kind: 'state', seed: 1, script: [firstAction, launch], expect: `s.good === ${config.scripted[0].length} && s.bad === 0` } },
      { id: 'R3', source: 'template',
        text: 'A player reaches the last wave, reads the result and restarts from the opening.', check: { kind: 'play' } },
      { id: 'R4', source: 'template',
        text: 'The pack and the functional playfield read in the four opening views.', check: { kind: 'visual' } },
    ] };
  const levels = { version: 1, sessionMinutes: 2, beats: phases.map((id, i) => ({
    id, kind: ['teach', 'practise', 'climax'][i], intendedDifficulty: [1, 2, 4][i], rules: ['K1'],
    newConcepts: [['Reach and matching'], ['Capacity under surges'], []][i], goal,
  })), turnPressure: { turnPath: ['round'], pressurePath: ['pressure'], checkpoints: [
    { turn: 0, intendedDifficulty: 1 }, { turn: 2, intendedDifficulty: 2 }, { turn: 7, intendedDifficulty: 4 },
  ] } };
  const stylePack = pinnedStyleFiles(repo, pack);
  const sceneCSS = from('game/scene.css') + (theme.look === 'parcel' ? '\n' + from('themes/parcel/narrow.css') : '');
  const html = shared('index.html')
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-pack="' + pack.id + '">')
    .replace('<link rel="stylesheet" href="graybox.css" data-ga-graybox>', '<link rel="stylesheet" href="style-pack/entry.css" data-ga-style>')
    .replace('<p class="goal"', '<p class="subtitle" data-ga-copy="subtitle"></p>\n      <p class="goal"');
  const common = shared('environment.js');
  const flow = from('rules/flow.mjs');
  const domain = flow.replaceAll(/^export function /gm, 'function ') + '\n' + from('rules/domain.js');
  return {
    ...stylePack.files,
    'ga.json': json(manifest), 'theme.json': json(theme), 'requirements.json': json(requirements),
    'design/knowledge.json': json({ version: 1, rules: [skill] }), 'design/levels.json': json(levels),
    'design/art.md': from('design/art.md'), 'design/references.md': from('design/references.md'),
    'design/flow.md': from('design/flow.md'), 'env-card.md': from('env-card.md'),
    'build-rules.mjs': shared('build-rules.mjs'),
    'game/index.html': html, 'game/flow.mjs': flow, 'game/rules.js': compileRules(config, common, domain),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': common, 'game/data/domain.source.txt': domain,
    'game/assets/manifest.json': json({ assets: stylePack.assets }),
    'game/ga-kernel.js': shared('ga-kernel.js'), 'game/sound.js': shared('sound.js'),
    'game/shell.css': shared('shell.css'), 'game/tutorial.css': shared('tutorial.css'),
    'game/shell.js': from('game/shell.js'), 'game/scene.js': from('game/scene.js'), 'game/scene.css': sceneCSS,
    'game/art.js': from('game/art.js'),
    'game/tutorial.mjs': from('game/tutorial.mjs'),
    'game/presentation.js': 'export default ' + json({ tutorial: plan }),
    'game/art-settings.js': 'export default ' + json({ look: theme.look }),
    ...Object.fromEntries(langIds.map((lang) => ['game/i18n/' + lang + '.json', json(locals[lang])])),
    'agents/policy.mjs': from('agents/policy.mjs'), 'agents/informed.mjs': shared('informed.mjs'),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [mode] = process.argv.slice(2);
  if (!['--sync-default', '--check'].includes(mode)) throw new Error('Use ' + ['--sync-default', '--check'].join(' or '));
  runTemplateBuildCommand('tower-defense', mode);
}
