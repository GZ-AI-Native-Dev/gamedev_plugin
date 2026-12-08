import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const shared = new URL('../_shared/', import.meta.url);
const local = (file) => readFileSync(path.join(root, file), 'utf8');
const readShared = (file) => readFileSync(new URL(file, shared), 'utf8');
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languages = ['zh-CN', 'en'];
const choices = ['sun', 'cloud', 'rain', 'storm', 'fog'];
const difficulties = [1, 2, 3, 4];
const actions = ['temp-warmer', 'temp-cooler', ...choices.map((id) => 'fly-' + id), 'wait'];
const version = '0.1.0';
const goal = 'Forecast the next trend and outcome from visible instrument signals, and finish with enough trust to keep the commission.';
const splits = { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
  showcase: { from: 700000, to: 709999 } };

const text = (value) => typeof value === 'string' && value.trim();
const integer = (low, high) => (n) => Number.isSafeInteger(n) && n >= low && n <= high;
const probability = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
const list = (entry, count, valid) => Array.isArray(entry) && entry.length === count && entry.every(valid);
const matrix = (entry, size, valid) => list(entry, size, (row) => list(row, size, valid));
const positiveRows = (table) => table.every((row) => row.some((n) => n > 0));
const range = (items, min, max) => ({ type: 'array', items, minItems: min, maxItems: max });
const count = { type: 'integer', minimum: 0 };
const moves = ['cooler', 'same', 'warmer'];
const props = {
  day: { type: 'integer', minimum: 1 }, days: { type: 'integer', minimum: 1 }, tier: { enum: difficulties },
  trust: count, target: count, stage: { enum: ['temp', 'sky'] }, pennant: { enum: ['none', ...moves] },
  todayOutcome: { enum: choices }, todayLoad: { type: 'integer' }, trend: { enum: moves },
  trace: range({ type: 'integer' }, 7, 7),
  signals: range({ type: 'integer', minimum: -1, maximum: 4 }, 3, 3),
  tomorrowEvent: { enum: [0, 1, 2, 3] }, bigDay: { type: 'boolean' }, playerHits: count, rivalHits: count,
};

function validateRules(config) {
  if (config.version !== 1 || !text(config.domain) || !difficulties.includes(config.browserTier) ||
      !integer(5, 100)(config.trustCap) || !list(config.classes, 5, integer(0, 4)) ||
      !matrix(config.outcomeScore, 5, integer(-12, 12)) || !matrix(config.trendScore, 3, integer(-3, 3)) ||
      !matrix(config.transitions, 5, integer(1, 100)) || !list(config.loads, 5, integer(-99, 99)) ||
      !integer(1, 12)(config.trend?.threshold) || !integer(config.trend.threshold, 16)(config.trend.step) ||
      !integer(0, 12)(config.trend.jitter) ||
      !matrix(config.trend.confusion, 3, integer(0, 100)) || !positiveRows(config.trend.confusion)) {
    throw new Error('Rules need a versioned domain, a bounded trend, score tables and a positive transition matrix');
  }
  if (!list(config.channels, 3, (channel) => list(channel?.codes, 5, integer(0, 4)) && new Set(channel.codes).size === 5 &&
      matrix(channel.confusion, 5, integer(0, 100)) && positiveRows(channel.confusion))) {
    throw new Error('Each of the three channels needs a device-code permutation and a confusion matrix');
  }
  if (!list(config.opening, 3, (job) => integer(0, 4)(job?.outcome) && integer(-99, 99)(job?.load)) ||
      config.opening[1].load - config.opening[0].load < config.trend.threshold) {
    throw new Error('The opening needs three readings and a rising first trace for the shared tutorial');
  }
  for (const id of difficulties) {
    const tier = config.tiers?.[id];
    if (!integer(6, 24)(tier?.days) || !integer(1, config.trustCap)(tier.start) ||
        !integer(1, config.trustCap)(tier.target) || !integer(0, Math.floor(tier.days / 2) - 1)(tier.big) ||
        !list(tier.accuracy, 3, probability) || !probability(tier.trendAccuracy) || !probability(tier.wire) ||
        typeof tier.practice !== 'boolean') throw new Error('Invalid forecasting tier ' + id);
  }
}

function validateTheme(theme, pack) {
  if (!slug.test(theme.id) || !text(theme.world) || !['2d', '2.5d'].includes(pack.dimension) ||
      !['kiln', 'tram-yard', 'print-room'].includes(theme.art?.scene) || !list(theme.art.symbols, 5, text)) {
    throw new Error('Theme needs an ID, a world, a 2D style pack and a world-art slot with five symbols');
  }
  for (const lang of languages) {
    const locale = theme.locales?.[lang] ?? {};
    if (!['title', 'subtitle', 'place', 'measure', 'rivalName', 'bark'].every((key) => text(locale[key])) ||
        !list(locale.channels, 3, text) || !list(locale.outcomes, 5, text) || !list(locale.events, 4, text) ||
        !list(locale.clues, 3, (clues) => list(clues, 5, text))) {
      throw new Error('Missing names, instrument signals or commission copy for ' + lang);
    }
  }
}

export function forecastFiles(name = 'default', options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  if (options.id !== undefined && !slug.test(options.id)) throw new Error('Game id must be a lowercase slug');
  if ([options.title, options.titleZh].some((title) => title !== undefined && !text(title))) throw new Error('Title must be nonempty');
  const config = { ...JSON.parse(local('rules/' + name + '.json')), family: 'forecast-duel' };
  const theme = JSON.parse(local(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json'));
  const packId = options.style ?? theme.pack;
  if (!slug.test(packId)) throw new Error('Style must be a 2D pack slug');
  const pack = JSON.parse(readFileSync(path.join(repo, 'harness/kits/style-packs', packId, 'pack.json'), 'utf8'));
  validateRules(config);
  validateTheme(theme, pack);
  const style = pinnedStyleFiles(repo, pack);
  const firstOutcome = config.opening[1].outcome;
  const nextAction = 'fly-' + choices[firstOutcome];
  const browser = config.tiers[config.browserTier];
  const common = JSON.parse(local('rules/copy.json'));
  const locales = {};
  const firstlook = {};
  for (const lang of languages) {
    const copy = { ...common[lang], ...theme.locales[lang] };
    copy.title = (lang === 'en' ? options.title : options.titleZh) ?? copy.title;
    const next = copy.next.replace('{outcome}', copy.outcomes[firstOutcome]);
    locales[lang] = { ...copy, next };
    firstlook[lang] = {
      about: [copy.title, copy.subtitle], goal: [copy.goal.replace('{target}', browser.target)],
      firstAction: [copy.first, copy.up], confirmed: [copy.confirm], nextAction: [next, copy.outcomes[firstOutcome]],
    };
  }

  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, titleZh: locales['zh-CN'].title, version, pipeline: 2,
    template: 'forecast-duel', genre: 'Daily forecasting duel (deduction under uncertainty)', engine: 'plain',
    entry: 'game/index.html', domain: config.domain, knowledgeGoal: goal, minutes: 5,
    platforms: ['desktop', 'phone'], viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, stylisation: pack.description.en,
      camera: 'Wide framed view across the worksite with a forecast desk along the lower edge.',
      palette: Object.values(pack.tokens.palette), conceit: theme.world },
    catalogue: { setting: theme.id, era: 'industrial-present', coreVerb: 'publish-forecast',
      layout: 'worksite-observation-deck', paletteFamily: pack.id },
    art: { line: 'code' }, style: { source: 'builtin', pack: pack.id },
    firstlook, onboarding: { firstAction: 'temp-warmer' },
    perf: { seed: 1, actions: ['temp-warmer', nextAction] },
    anim: { cases: [['opening', []], ['shift', ['temp-warmer', nextAction]]].flatMap(([phase, prior]) =>
      actions.filter((id) => id !== 'wait').map((id) => ({
        id: phase + '-' + id, seed: 1,
        prefix: id.startsWith('fly-') ? [...prior, 'temp-warmer'] : prior, action: id,
      }))) },
    shots: { seeds: [1, 7], visits: [{ kind: 'phase', id: 'shift', seed: 1 }, { kind: 'phase', id: 'deadline', seed: 1 }] },
    playtest: { episodes: 24, randomEpisodes: 40, idleEpisodes: 6, maxSteps: 48, minWinSteps: 20, rollouts: 4, rolloutDepth: 4 },
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace: { type: 'object', properties: props, required: Object.keys(props) },
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties, defaultDifficulty: config.browserTier, splits },
      capabilities: [{ id: 'next-day-forecast', description: goal,
        eval: { split: 'heldout', difficulties, metrics: ['verified success', 'trust', 'hits', 'days'] },
        leakCheck: 'Change the next and later hidden outcomes and loads while holding current public measurements and legal actions fixed.' }],
    },
  };
  const sourceId = 'dispatch-rules';
  const rule = (id, kind, section, statement, verification, extra) => ({
    id, kind, sourceId, section, statement, verification, boundary: 'fictionalised',
    boundaryNote: 'This rule describes the authored simulation and its instruments.', dependsOn: [], ...extra,
  });
  const knowledge = { version: 1, rules: [
    rule('K1', 'skill', 'transitions, channels, tiers.*.accuracy',
      'Use the lead signal to identify a likely next outcome. Other public signals can support or undermine that call.',
      'Settle the same seed and first trend with the opening signal’s outcome and with an outcome from another risk class. Compare the result, score and remaining trust.',
      { misconception: 'Publish a different outcome even when the lead reading and corroborating signals agree.' }),
    rule('K2', 'fact', 'trend.threshold, trend.step, trendScore',
      'The sign of the public trace is a noisy indicator of the next trend. The threshold includes its endpoints.',
      'Check changes at both thresholds and immediately inside them. Choosing the opposite trend on the opening loses a point.'),
    rule('K3', 'fact', 'classes, outcomeScore, trendScore, trustCap, tiers.*.big, tiers.*.practice',
      'Both calls settle together. Featured commissions double their points. In ranked play, a wrong risk class halves trust after the point change and cap.',
      'Replay the same opening with a changed score-table cell. Compare the exact doubled points, clamp and halving order in ordinary and boundary cases.'),
  ] };
  const check = (id, message, script, expect) => ({
    id, source: 'domain', text: message, check: { kind: 'state', seed: 1, script, expect },
  });
  const requirements = {
    version: 1, frozen: true,
    ruleSources: [{ id: sourceId, publisher: 'Game-Anything forecast-duel design', file: 'game/data/rules.json',
      version: String(config.version), scope: 'public', summary: config.domain }],
    requirements: [
      { id: 'R1', source: 'template', text: 'The first action files a trend before an outcome can be published.',
        check: { kind: 'state', seed: 1, script: ['temp-warmer'], expect: "st === 'playing' && s.stage === 'sky' && s.history.length === 0" } },
      check('R2', 'The opening signal and rising trend correctly predict the first reveal.',
        ['temp-warmer', nextAction], 's.day === 2 && s.history[0].ds === 2 && s.history[0].dt === 1'),
      check('R3', 'The public view describes evidence and keeps the private future out of the observation.',
        [], "(() => { const o = window.GAME_RULES.env.observe(s); return o.signals.length === 3 && o.trace.length === 7 && !('timeline' in o) && !('briefs' in o); })()"),
      { id: 'R4', source: 'template',
        text: 'The goal, signals, legal actions and result are readable across supported locales and layouts.', check: { kind: 'visual' } },
    ],
  };
  const levels = {
    version: 1, sessionMinutes: 5,
    beats: [
      { id: 'opening', kind: 'teach', intendedDifficulty: 1, rules: ['K1', 'K2'], newConcepts: ['Movement', 'Outcome'], goal },
      { id: 'shift', kind: 'practise', intendedDifficulty: 2, rules: ['K1', 'K2', 'K3'], newConcepts: ['Conflicting readings'], goal },
      { id: 'deadline', kind: 'climax', intendedDifficulty: 4, rules: ['K1', 'K2', 'K3'], newConcepts: [], goal },
    ],
    turnPressure: { turnPath: ['turn'], pressurePath: ['pressure'], checkpoints: [
      { turn: 0, intendedDifficulty: 1 }, { turn: 4, intendedDifficulty: 2 },
      { turn: (browser.days - 1) * 2, intendedDifficulty: 4 },
    ] },
  };
  const domain = local('rules/domain.js');
  const environment = local('rules/environment.js');
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: 'temp-warmer', prompt: 'first', confirm: 'confirm' },
    { action: nextAction, prompt: 'next', confirm: 'openingDone' },
  ] };

  return {
    ...style.files,
    'ga.json': json(manifest), 'requirements.json': json(requirements),
    'design/knowledge.json': json(knowledge), 'design/levels.json': json(levels),
    'design/references.md': local('design/references.md'),
    'env-card.md': '# ' + locales.en.title + ' / ' + locales['zh-CN'].title + '\n\n' +
      config.domain + '\n\n' + local('rules/environment.md'),
    'build-rules.mjs': readShared('build-rules.mjs'),
    'game/ga-kernel.js': readShared('ga-kernel.js'), 'game/sound.js': readShared('sound.js'),
    'game/shell.css': readShared('shell.css'), 'game/tutorial.css': readShared('tutorial.css'),
    'game/tutorial.mjs': readFileSync(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs'), 'utf8'),
    'game/index.html': local('game/index.html'),
    ...Object.fromEntries(['shell.js', 'scene.js', 'scene.css'].map((file) => ['game/' + file, local('game/' + file)])),
    'game/assets/manifest.json': json({ assets: style.assets }),
    'game/presentation.js': 'export default ' + json({ tutorial, art: theme.art }),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': environment, 'game/data/domain.source.txt': domain,
    'game/rules.js': compileRules(config, environment, domain),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    ...Object.fromEntries(['informed.mjs', 'lead-only.mjs'].map((file) => ['agents/' + file, local('agents/' + file)])),
    'theme.json': json({ ...theme, id: manifest.id, pack: pack.id,
      locales: Object.fromEntries(Object.entries(theme.locales).map(([lang, copy]) => [lang, { ...copy, title: locales[lang].title }])),
    }),
  };
}

function write(dir, files, check = false) {
  const mismatches = [];
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (existsSync(file) && readFileSync(file).equals(Buffer.from(body))) continue;
    if (check) mismatches.push(name);
    else {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body);
    }
  }
  if (mismatches.length) throw new Error('Default differs from its sources: ' + mismatches.join(', '));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [name, output] = process.argv.slice(2);
  try {
    if (['--sync-default', '--check'].includes(name)) {
      if (output) throw new Error('This mode takes no output directory');
      runTemplateBuildCommand('forecast-duel', name);
    } else if (name && output) {
      const target = path.resolve(output);
      if (existsSync(target)) throw new Error(target + ' already exists');
      const files = forecastFiles(name);
      mkdirSync(path.dirname(target), { recursive: true });
      const staging = mkdtempSync(path.join(path.dirname(target), '.ga-forecast-'));
      try {
        write(staging, files);
        publishDirectory(staging, target);
      } finally { rmSync(staging, { recursive: true, force: true }); }
      console.log(target);
    } else throw new Error('Usage: node materialize.mjs <theme> <new-directory> | --sync-default | --check');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
