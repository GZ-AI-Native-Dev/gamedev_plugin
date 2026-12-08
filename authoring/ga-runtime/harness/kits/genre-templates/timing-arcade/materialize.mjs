import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const langs = ['zh-CN', 'en'];
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const parse = (file) => JSON.parse(read(file));
const integers = (names) => Object.fromEntries(names.split(' ').map((name) => [name, { type: 'integer' }]));
const track = ['opening', 'rhythm', 'finale'];
const tutorials = { version: 1, goal: 'goal', steps: [
  { action: 'act', prompt: 'first', confirm: 'confirm' },
  { action: 'act-return', prompt: 'next', confirm: 'openingDone' },
] };
const packs = ['flat-vector', 'monochrome-dither', 'bold-comic'];
const devices = ['lantern', 'camera', 'relay'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validate(config, theme) {
  const integer = (n, low, high) => Number.isSafeInteger(n) && n >= low && n <= high;
  const triple = (a) => Array.isArray(a) && a.length === 3;
  const order = (list, direction) => list.every((n, i) => !i || direction * (n - list[i - 1]) > 0);
  if (!integer(config.rounds, 20, 24) || !integer(config.finaleAt, 4, config.rounds - 4) ||
      !integer(config.tickMs, 80, 140) || !integer(config.graceTicks, 1, 4) ||
      !integer(config.browserTier, 0, 2) || !triple(config.targets) ||
      !config.targets.every((n) => integer(n, 1, config.rounds)) || !order(config.targets, 1) ||
      !Array.isArray(config.anchors) || !config.anchors.length ||
      !config.anchors.every((n) => integer(n, 0, 3)) || new Set(config.anchors).size !== config.anchors.length ||
      !triple(config.tiers)) throw new Error('Timing requires three tiers, valid phase anchors and reachable quotas');
  for (const { periods, windows, gaps } of config.tiers) {
    if (!triple(periods) || !periods.every((n) => integer(n, 16, 56) && n % 4 === 0) || !order(periods, -1) ||
        !triple(windows) || !windows.every((n) => integer(n, 1, 9)) || !order(windows, -1) ||
        !Array.isArray(gaps) || !gaps.length || !gaps.every((n) => integer(n, 0, 10)) ||
        periods.some((period, i) => 2 * (windows[i] + Math.max(...gaps)) >= period ||
          2 * (windows[i] + config.graceTicks) >= period)) {
      throw new Error('Timing windows must narrow, speeds must rise, and the full cue must fit within a half-cycle');
    }
  }
  if (!slug.test(theme.id) || !text(theme.world) || !devices.includes(theme.art?.device) ||
      !packs.includes(theme.pack) || !theme.ruleSources?.length || !theme.knowledge) {
    throw new Error('Timing needs a slug, world, device, supported style and sourced rule');
  }
  for (const lang of langs) {
    const field = 'title subtitle goal score act first confirm next win loss winReason lossReason'.split(' ');
    if (!field.every((key) => text(theme.locales?.[lang]?.[key]))) throw new Error('Incomplete timing copy for ' + lang);
  }
}

export function timingArcadeFiles(sourceConfig, sourceTheme, options = {}) {
  const config = { ...sourceConfig, family: 'timing-arcade' };
  const theme = { ...sourceTheme, pack: options.style || sourceTheme.pack };
  validate(config, theme);
  const pack = parse('../../style-packs/' + theme.pack + '/pack.json');
  const pinned = pinnedStyleFiles(repo, pack);
  const common = parse('copy.json');
  const shared = parse('../_shared/copy.json');
  const target = config.targets[config.browserTier];
  const expand = (str) => str.replaceAll('{target}', target).replaceAll('{rounds}', config.rounds);
  const locales = Object.fromEntries(langs.map((lang) => [lang, {
    ...common[lang], ...theme.locales[lang], goal: expand(theme.locales[lang].goal), openingDone: shared[lang].openingDone,
  }]));
  locales.en.title = options.title ?? locales.en.title;
  locales['zh-CN'].title = options.titleZh ?? locales['zh-CN'].title;
  const firstlook = Object.fromEntries(langs.map((lang) => {
    const { title, goal, act, first, confirm, next } = locales[lang];
    return [lang, { about: [title], goal: [goal], firstAction: [first, act], confirmed: [confirm], nextAction: [next] }];
  }));
  const { statement, misconception, sourceId, section, boundaryNote } = theme.knowledge;
  const camera = theme.art.device === 'relay' ? 'Front-facing analog switching console with a voltage trace.'
    : 'Centered view of a suspended working swing with a phase rail at hand level.';
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', pipeline: 2,
    template: 'timing-arcade', engine: 'realtime', genre: 'Timing arcade', workflow: 'timing-arcade',
    entry: 'game/index.html', domain: theme.world, knowledgeGoal: statement, minutes: 1,
    viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, stylisation: pack.description.en,
      camera, conceit: theme.world, palette: Object.values(pack.tokens.palette) },
    art: { line: 'open', staging: { cases: [
      { id: 'first-contact', actor: 'instrument', action: 'act', seed: 1, prefix: [] },
      { id: 'next-contact', actor: 'instrument', action: 'act-return', seed: 1, prefix: ['act'] },
    ] } }, style: { pack: pack.id },
    catalogue: { setting: theme.world.replaceAll(' ', '-'), era: 'contemporary', coreVerb: theme.art.device === 'camera' ? 'photograph'
      : theme.art.device === 'relay' ? 'switch' : 'nudge', layout: 'front-facing-timing-station', paletteFamily: pack.id },
    onboarding: { firstAction: 'act' }, firstlook,
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    anim: { cases: [
      { id: 'first-contact', seed: 1, prefix: [], action: 'act' },
      { id: 'second-contact', seed: 1, prefix: ['act'], action: 'act-return' },
    ] },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace: { type: 'object', properties: integers(
        'round good target streak best points perfect period anchor half phaseTick') },
      actionSpace: { act: {}, 'act-return': {}, wait: {} }, seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'], splits: {
        train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 },
      } },
      capabilities: [{ id: 'phase-window-timing', description: statement,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['success', 'score'] },
        leakCheck: 'Alter unrevealed cue positions and lead times while preserving the current gauge.' }],
    },
  };
  const knowledge = { version: 1, rules: [{
    id: 'K1', kind: 'skill', statement, misconception, sourceId, section, boundary: 'simplified', boundaryNote,
    verification: 'Replay the same cue with the contact inside and outside the marked phase window. Only the in-band contact increments the quota. Both boundaries are inclusive.',
    dependsOn: [],
  }] };
  const beats = track.map((id, i) => ({ id, kind: ['teach', 'practise', 'climax'][i], intendedDifficulty: [1, 2, 4][i],
    newConcepts: i ? [] : [statement], rules: ['K1'], goal: statement }));
  const levels = { version: 1, beats, sessionMinutes: 1, turnPressure: {
    turnPath: ['round'], pressurePath: ['pressure'],
    checkpoints: [0, 3, config.finaleAt].map((turn, i) => ({ turn, intendedDifficulty: beats[i].intendedDifficulty })),
  } };
  const requirements = { version: 1, frozen: true, ruleSources: theme.ruleSources, requirements: [
    { id: 'R1', source: 'template', text: 'The highlighted first contact lights the first indicator and begins a streak.',
      check: { kind: 'state', seed: 1, script: ['act'], expect: 'st === "playing" && s.good === 1 && s.streak === 1' } },
    { id: 'R2', source: 'template', text: 'Contact before the moving window breaks the streak.',
      check: { kind: 'state', seed: 1, script: ['act', 'act-return', 'act'], expect: 's.good === 2 && s.streak === 0 && s.early === 1' } },
  ] };
  const environment = read('../_shared/environment.js');
  const domain = read('rules/domain.js');
  const presentation = { tutorial: tutorials, device: theme.art.device, pack: pack.id };
  const packLayout = {
    'monochrome-dither': [
      '.ga-tutorial__live { color: var(--ga-surface); }',
      '#end canvas { height: 132px; }',
      '@media (max-width: 679px) { #stage:is([data-status="won"], [data-status="lost"]) #stats { visibility: hidden; } }',
    ].join('\n') + '\n',
    'bold-comic': '\n#news { padding-block: var(--ga-space-xs); }\n',
  }[pack.id] ?? '';
  return {
    ...pinned.files,
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json(theme),
    'env-card.md': read('env-template.md').replaceAll('{title}', manifest.title).replaceAll('{capability}', statement)
      .replaceAll('{targets}', config.targets.join(', ')).replaceAll('{tickMs}', config.tickMs),
    'design/levels.json': json(levels), 'design/knowledge.json': json(knowledge),
    'design/art.md': read('design/art.md'), 'design/references.md': read('design/references.md'),
    'build-rules.mjs': read('../_shared/build-rules.mjs'),
    'game/index.html': read('../_shared/index.html')
      .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-pack="' + pack.id + '">')
      .replace('href="graybox.css" data-ga-graybox', 'href="style-pack/entry.css" data-ga-style')
      .replace('<p class="goal"', '<p class="subtitle" data-ga-copy="subtitle"></p>\n      <p class="goal"'),
    'game/assets/manifest.json': json({ assets: pinned.assets }),
    'game/ga-kernel.js': read('../_shared/ga-kernel.js'), 'game/draw.js': read('../_shared/draw.js'), 'game/sound.js': read('../_shared/sound.js'),
    'game/shell.css': read('../_shared/shell.css'), 'game/tutorial.css': read('../_shared/tutorial.css'),
    'game/tutorial.mjs': read('../../../skills/ga-ux-flow/kit/tutorial.mjs'),
    ...Object.fromEntries(['shell.js', 'scene.js'].map((file) => ['game/' + file, read('game/' + file)])),
    'game/scene.css': read('game/scene.css') + packLayout,
    'game/presentation.js': 'export default ' + json(presentation),
    'game/rules.js': compileRules(config, environment, domain),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': environment, 'game/data/domain.source.txt': domain,
    ...Object.fromEntries(langs.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    'agents/informed.mjs': read('agents/informed.mjs'), 'agents/policy.mjs': read('agents/policy.mjs'),
  };
}

export function namedTimingArcadeFiles(name = 'default', options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  const theme = parse(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  return timingArcadeFiles(parse('rules/' + name + '.json'), theme, options);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [mode, pathArg] = process.argv.slice(2);
  if (['--sync-default', '--check-default'].includes(mode)) {
    runTemplateBuildCommand('timing-arcade', mode);
  } else {
    const target = pathArg && path.resolve(pathArg);
    if (!target || existsSync(target)) {
      throw new Error('Usage: materialize.mjs --sync-default | --check-default | <theme> <new-directory>');
    }
    for (const [name, body] of Object.entries(namedTimingArcadeFiles(mode))) {
      const file = path.join(target, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body);
    }
    console.log(target);
  }
}
