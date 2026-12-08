import { readFileSync } from 'node:fs';
import path from 'node:path';

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const read = (file) => readFileSync(file, 'utf8');
const integer = { type: 'integer' };
const pair = { type: 'array', minItems: 2, maxItems: 2, items: integer };
const object = (properties) => ({ type: 'object', properties });
const machineState = { enum: ['off', 'run', 'empty', 'full'] };
const quantities = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, integer]));
const actions = ['feed', 'process-0', 'process-1', 'ship-0', 'ship-1', 'press-boost', 'dock-boost', 'wait'];
const languages = ['zh-CN', 'en'];
const phases = ['opening', 'cross-load', 'last-pickup'];
const definition = {
  title: 'Production Chain', dimension: '2d', camera: 'Top-down cutaway across a fork, two lines and two buyer docks.',
  goal: 'Balance a finite production line and deliver the requested grades before pickup at a profit.',
};
const flowSource = {
  id: 'finite-line', publisher: 'Eurandom', version: 'Bierbooms, Adan and van Vuuren, Report 2010044 (2010)',
  url: 'https://pure.tue.nl/ws/files/3222567/694464.pdf', scope: 'public',
  summary: 'Station rates and the state of finite buffers determine blocking, starvation and line throughput.',
};
const observationSpace = object({
  ...quantities('round good bad target missFee press dock raw deadline'),
  pressure: { type: 'number', minimum: 0, maximum: 1 },
  feedOn: { type: 'boolean' }, primed: { type: 'boolean' },
  stock: pair, shipped: pair, remaining: pair, rates: pair, trucks: pair, prices: pair,
  flow: object({ ...quantities('draw make send'), press: machineState, dock: machineState, feed: machineState }),
});
const text = (value) => typeof value === 'string' && value.trim();
const inRange = (min, max) => (n) => Number.isSafeInteger(n) && n >= min && n <= max;
const list = (values, count, accept) => Array.isArray(values) && values.length === count && values.every(accept);
const rising = (values) => values.every((n, i) => !i || n > values[i - 1]);
const localeKeys = ('title subtitle feedStart feedStop process0 process1 machine0 machine1 ship0 ship1 dock0 dock1 ' +
  'first confirm next openingDone third thirdDone').split(' ');

function validate(config, theme, pack) {
  if (!pack || pack.dimension !== '2d' || !['quarry', 'orchard', 'print'].includes(theme.art?.site) ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id) || !text(theme.world) ||
      !languages.every((lang) => localeKeys.every((key) => text(theme.locales?.[lang]?.[key])))) {
    throw new Error('Production Chain needs a 2D pack, a site, a slug and matching en/zh-CN copy');
  }
  if (!list(config.shifts, 3, inRange(7, 12)) || config.shifts.reduce((a, b) => a + b, 0) !== config.rounds ||
      !inRange(0, 2)(config.browserTier) || !list(config.targets, 3, inRange(1, 300)) || !rising(config.targets) ||
      !['rawCapacity', 'stockCapacity', 'feedRate', 'boost'].every((key) => inRange(1, 10)(config[key])) ||
      (!['raw', 'process', 'boost', 'switch'].every((key) => inRange(1, 15)(config.cost?.[key])) ||
      !list(config.cost?.miss, 3, inRange(0, 10)))) {
    throw new Error('Production Chain needs three timed shifts, ascending targets, buffer limits, rates and costs');
  }
  if (!list(config.orders, 3, (entry) => entry && list(entry.demand, 2, inRange(0, 40)) &&
      list(entry.rate, 2, inRange(1, 8)) && list(entry.truck, 2, inRange(0, 8)) &&
      list(entry.price, 2, inRange(1, 20)) && inRange(0, 5)(entry.swing)) ||
      config.orders[0].demand[0] < 1 || config.orders[0].truck[0] < 1 || config.orders[0].demand[1] !== 0 ||
      config.orders.slice(1).some(({ demand, truck }) => [...demand, ...truck].includes(0))) {
    throw new Error('Use one initial buyer, then two open buyers, with paired per-grade demand, rates and prices');
  }
}

function animationCases(config) {
  const prefix = ['feed', 'process-0', 'ship-0'];
  const cross = [...prefix, ...Array(config.shifts[0] - prefix.length).fill('wait')];
  const last = [...cross, ...Array(config.shifts[1]).fill('wait')];
  const caseAt = (id, prefix, action) => ({ id, seed: 1, prefix, action });
  const branchCases = [
    ['feed', []], ['process-1', []], ['ship-1', []],
    ['process-0', ['process-1']], ['ship-0', ['ship-1']],
    ['press-boost', []], ['dock-boost', []],
  ];
  return [
    ...prefix.map((action, index) => caseAt('link-' + index, prefix.slice(0, index), action)),
    ...['press-boost', 'dock-boost'].map((action) => caseAt('opening-' + action, prefix, action)),
    ...[['cross', cross], ['last', last]].flatMap(([phase, route]) =>
      branchCases.map(([action, setup]) => caseAt(phase + '-' + action, [...route, ...setup], action))),
  ];
}

export function productionChainFiles(root, config, theme, options, styleFiles, { compile, readShared, repo }) {
  const { css, pack, look } = styleFiles(theme, definition);
  validate(config, theme, pack);
  const at = (file) => read(path.join(root, file));
  const sharedCopy = JSON.parse(readShared('copy.json'));
  const authoredCopy = JSON.parse(at('design/locale-copy.json'));
  const settings = ['pause', 'resume', 'restart', 'sound', 'mute', 'language', 'paused', 'tutorial.replay'];
  const locales = Object.fromEntries(languages.map((lang) => [lang, {
    ...Object.fromEntries(settings.map((key) => [key, sharedCopy[lang][key]])),
    ...authoredCopy[lang], ...theme.locales[lang],
  }]));
  locales.en.title = options.title ?? locales.en.title;
  locales['zh-CN'].title = options.titleZh ?? locales['zh-CN'].title;
  const target = config.targets[config.browserTier];
  const firstlook = Object.fromEntries(languages.map((lang) => {
    const copy = locales[lang];
    return [lang, {
      about: [copy.title, copy.subtitle],
      goal: [copy.goal.replace('{target}', target)],
      firstAction: [copy.feedStart, copy.first],
      confirmed: [copy.confirm],
      nextAction: [copy.process0, copy.next],
    }];
  }));
  const document = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0',
    pipeline: 2, genre: definition.title, template: 'production-chain',
    engine: 'plain', entry: 'game/index.html', workflow: 'management-sim',
    domain: theme.world, knowledgeGoal: definition.goal, minutes: 3,
    viewport: { width: 1280, height: 800 },
    look, art: { line: 'code', staging: { cases: [
      { id: 'loader', actor: 'shift-lead', seed: 1, prefix: [], action: 'feed' },
      { id: 'first-dispatch', actor: 'shift-lead', seed: 1, prefix: ['feed', 'process-0'], action: 'ship-0' },
    ] } }, templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    catalogue: { setting: theme.art.site, era: 'contemporary', coreVerb: 'route-production',
      layout: 'forked-line', paletteFamily: pack.id },
    anim: { cases: animationCases(config) },
    onboarding: { firstAction: 'feed' }, firstlook,
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace, actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{
        id: 'bottleneck-planning', description: definition.goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['success', 'net profit', 'accepted lots'] },
        leakCheck: 'Change the unrevealed orders and RNG while retaining current station and buyer information.',
      }],
    },
  };
  const { source, section, boundary } = theme.knowledge;
  const knowledge = { version: 1, rules: [{
    id: 'K1', kind: 'skill', sourceId: flowSource.id, section: '§§1–2, finite buffers and server states',
    statement: 'Match the open order and add capacity where it increases usable flow.',
    misconception: 'Extra capacity or throughput on any branch helps, even if its stock cannot be sold.',
    accuracy: 'simplified', boundary: 'simplified',
    boundaryNote: 'Integer lots move one stage per tick. The real line is continuous and its effective rates can vary within an interval.',
    verification: 'From the same opening with one finished lot, dock overtime sends only that lot. When the raw queue is full and stock limit has room, press overtime increases finished output.',
    dependsOn: [],
  }, {
    id: 'K2', kind: 'fact', sourceId: source.id, section,
    statement: source.summary, accuracy: 'simplified', boundary: 'simplified', boundaryNote: boundary,
    verification: 'Feed establishes raw work in progress. Processing converts it to tagged stock. Only a matching dock can consume that stock.',
    dependsOn: [],
  }] };
  const levels = {
    version: 1, sessionMinutes: 3,
    beats: phases.map((id, i) => ({
      id, kind: ['teach', 'practise', 'climax'][i], intendedDifficulty: [1, 2, 4][i],
      newConcepts: i ? [] : ['Connect the line', 'Move stock through a bottleneck'],
      rules: ['K1', 'K2'], goal: definition.goal,
    })),
    turnPressure: { turnPath: ['round'], pressurePath: ['pressure'],
      checkpoints: [0, config.shifts[0], config.shifts[0] + config.shifts[1]].map((turn, i) => ({
        turn, intendedDifficulty: [1, 2, 4][i],
      })) },
  };
  const requirements = { version: 1, frozen: true, ruleSources: [flowSource, source],
    requirements: [
      { id: 'R1', source: 'template', text: 'Connecting the first object begins filling the raw queue.',
        check: { kind: 'state', seed: 1, script: ['feed'], expect: 'st === "playing" && s.feedOn && s.raw > 0 && s.turn === 1' } },
      { id: 'R2', source: 'template', text: 'Finish and restart a run on desktop and phone in both locales.',
        check: { kind: 'play' } },
    ] };
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: 'feed', prompt: 'first', confirm: 'confirm' },
    { action: 'process-0', prompt: 'next', confirm: 'openingDone' },
    { action: 'ship-0', prompt: 'third', confirm: 'thirdDone' },
  ] };
  const environment = readShared('environment.js');
  const domain = at('rules/domain.js');
  const template = readShared('index.html')
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-pack="' + pack.id + '">')
    .replace('<div class="seal" aria-hidden="true"></div>', '<canvas class="receipt-plot" aria-hidden="true"></canvas>')
    .replace('<p class="goal"', '<p class="subtitle" data-ga-copy="subtitle"></p>\n      <p class="goal"');
  const shell = readShared('shell.js')
    .replace("text($('#mast h1'), t('title'));", "text($('#mast h1'), t('title'));\n    text($('.subtitle'), t('subtitle'));")
    .replace('Math.min(2, devicePixelRatio || 1)', 'Math.min(3, devicePixelRatio || 1)')
    .replace('config.rounds * (scene.clock ? 3 : 1)', 'S.target')
    .replace('t(scene.winKey)', 't(scene.winKey, S)')
    .replace('locale.names[announcementGuest ?? S.guest]', 'locale.names?.[announcementGuest ?? S.guest]')
    .replace("item(tally, 'span', t('failedCount', S), { class: 'measure' });",
      "item(tally, 'span', t('failedCount', S), { class: 'measure' });\n      scene.receipt($('#end .receipt-plot'), S, palette);")
    .replace("ui.news.hidden = !notice || status !== 'playing';",
      "ui.news.hidden = !notice || status !== 'playing' || ['feed', 'process-0'].includes(guidePending);")
    .replace('S.turn < 2 && guideStep < 2', 'guideStep < presentation.tutorial.steps.length')
    .replaceAll('S.turn > 2', 'S.turn > presentation.tutorial.steps.length')
    .replace("if (sound) playCue(kernel.S.ok ?", "if (sound) playCue(G.status() === 'won' || kernel.S.ok ?");
  return {
    'ga.json': json(document), 'requirements.json': json(requirements), 'theme.json': json(theme),
    'design/knowledge.json': json(knowledge), 'design/levels.json': json(levels),
    'design/design.md': at('design/design.md'), 'design/art.md': at('design/art.md'),
    'design/references.md': at('design/references.md'), 'env-card.md': at('env-card.md'),
    'build-rules.mjs': readShared('build-rules.mjs'),
    'agents/informed.mjs': at('agents/informed.mjs'), 'agents/policy.mjs': at('agents/policy.mjs'),
    'game/index.html': template, 'game/shell.js': shell, 'game/shell.css': readShared('shell.css'),
    'game/graybox.css': css, 'game/tutorial.css': readShared('tutorial.css'),
    'game/tutorial.mjs': read(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs')),
    'game/sound.js': readShared('sound.js'), 'game/ga-kernel.js': readShared('ga-kernel.js'),
    'game/rules.js': compile(config, environment, domain),
    'game/presentation.js': 'export default ' + json({ tutorial, cues: null }),
    'game/art-settings.js': 'export default ' + json(theme.art),
    'game/scene.js': at('game/scene.js'), 'game/floor.js': at('game/floor.js'), 'game/scene.css': at('game/scene.css'),
    'game/assets/manifest.json': json({ assets: [] }),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': environment, 'game/data/domain.source.txt': domain,
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}
