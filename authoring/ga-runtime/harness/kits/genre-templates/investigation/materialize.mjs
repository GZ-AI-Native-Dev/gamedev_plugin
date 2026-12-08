import { readFileSync } from 'node:fs';
import path from 'node:path';

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const langs = ['zh-CN', 'en'];
const inspects = [0, 1, 2, 3].map((i) => 'inspect-' + i);
const links = ['link-1', 'link-2'];
const verdicts = ['accuse-0', 'accuse-1', 'accuse-2'];
const actions = [...inspects, ...links, ...verdicts, 'next', 'wait'];
const start = [...inspects.slice(0, 2), 'inspect-3', 'link-1'];
const tutorial = { version: 1, goal: 'goal', steps: [
  { action: 'inspect-0', prompt: 'first', confirm: 'confirm' },
  { action: 'inspect-1', prompt: 'next', confirm: 'openingDone' },
] };
const goal = 'Determine which earlier trigger explains an incident by correcting clock offsets and checking evidence origins.';
const direction = 'Frontal site window above a working evidence bench. A cord joins the incident strip to the chosen log.';
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };
const array = (items) => ({ type: 'array', items });
const integers = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, integer]));
const observationSpace = { type: 'object', properties: {
  ...integers('round good bad target time budget pinned verdict strikes event offset lower upper'),
  review: boolean, seen: array(boolean), sources: array(integer), stamps: array(array(integer)),
} };

function validate(config, theme, pack) {
  const text = (value) => typeof value === 'string' && value.trim();
  const list = (list, size, accept) => Array.isArray(list) && list.length === size && list.every(accept);
  const ascending = (row) => row.every((n, i) => !i || n > row[i - 1]);
  const [lo, hi] = config.window ?? [];
  if (config.rounds !== 6 || ![0, 1, 2].includes(config.browserTier)
      || !list(config.window, 2, Number.isSafeInteger) || lo < 1 || lo >= hi || hi > 13
      || !Array.isArray(config.offsets) || new Set(config.offsets).size < 2
      || !config.offsets.every((n) => Number.isSafeInteger(n) && Math.abs(n) > hi - lo && Math.abs(n) < 16)
      || ![0, 1, 2].includes(config.openingCause)
      || !list(config.targets, 3, (n) => Number.isSafeInteger(n) && n >= 1 && n <= config.rounds)
      || !ascending(config.targets)
      || !list(config.budgets, 3, (row) => list(row, 3, (n) => Number.isSafeInteger(n) && n >= 6 && n <= 30)
          && ascending([...row].reverse()))
      || !Number.isSafeInteger(config.wrongCost) || config.wrongCost < 2) {
    throw new Error('Investigation needs six cases, three ascending targets, decreasing action budgets and valid relay timings.');
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id) || !text(theme.world)
      || !['belfry', 'glasshouse', 'coldroom'].includes(theme.art?.setting) || (pack && pack.dimension === '3d')
      || !langs.every((lang) => {
        const table = theme.locales?.[lang];
        return table && ['title', 'subtitle', 'goal', 'first', 'confirm', 'next'].every((key) => text(table[key]))
          && list(table.objects, 4, text) && list(table.names, 3, text) && list(table.locations, config.rounds, text);
      })) throw new Error('Investigation needs a 2D-compatible pack, scene slot and complete zh-CN and English copy.');
}

export function investigationFiles(root, config, theme, options, styleFiles, { compile, readShared, repo }) {
  const read = (name) => readFileSync(path.join(root, name), 'utf8');
  const { css, pack, look } = styleFiles(theme, {
    title: 'Investigation', dimension: '2d', style: '1-bit-dither', camera: direction,
    palette: ['#e8edde', '#e8edde', '#161b20', '#303d46', '#ffffff', '#4b222a', '#304c42', '#7f8a81', '#161b20', '#d0d9ca'],
  });
  validate(config, theme, pack);
  const shared = JSON.parse(readShared('copy.json'));
  const family = JSON.parse(read('copy.json'));
  const locales = Object.fromEntries(langs.map((lang) => [
    lang, { ...shared[lang], ...family[lang], ...theme.locales[lang] },
  ]));
  if (options.title) locales.en.title = options.title;
  if (options.titleZh) locales['zh-CN'].title = options.titleZh;

  const answer = verdicts[config.openingCause];
  const allExhibits = [...inspects, 'link-1'];
  const animCases = [
    ...inspects.map((action, i) => [action, i === 3 ? ['inspect-1'] : []]),
    ...links.map((action) => [action, inspects]),
    ...verdicts.map((action) => [action, allExhibits]),
    ['next', [...start, answer]],
  ].map(([action, prefix]) => ({ id: action, seed: 1, prefix, action }));
  const clicks = (ids) => ids.map((id) => ({ kind: 'click', target: `[data-ga-action="${id}"]` }));
  const witness = {
    version: 2,
    cases: [
      { id: 'first-hearing', seed: 1, events: clicks([...start, answer]),
        expect: { source: 'state', path: ['good'], equals: 1 } },
      { id: 'rejected-copy', seed: 1, events: clicks([...inspects, 'link-2', answer, 'link-1', answer]),
        expect: { source: 'state', path: ['strikes'], equals: 1 } },
    ],
  };
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', engine: 'plain', pipeline: 2,
    template: 'investigation', workflow: 'investigation', genre: 'Investigation / deduction',
    entry: 'game/index.html', domain: theme.world, knowledgeGoal: goal, minutes: 5,
    viewport: { width: 1280, height: 800 }, look,
    art: { line: 'code', staging: { cases: [
      { id: 'lift-strip', seed: 1, actor: 'keeper', prefix: [], action: 'inspect-0' },
      { id: 'pull-thread', seed: 1, actor: 'keeper', prefix: start.slice(0, 3), action: 'link-1' },
    ] } },
    ...(pack && { templateStyle: { pack: pack.id, version: pack.version, status: 'preview' } }),
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 1 } } },
    onboarding: { firstAction: 'inspect-0' }, inputWitness: witness, anim: { cases: animCases },
    perf: { seed: 1, actions: [...start, answer, 'next'] },
    firstlook: Object.fromEntries(langs.map((lang) => {
      const t = locales[lang];
      return [lang, { about: [t.title, t.subtitle], goal: [t.goal.replace('{target}', config.targets[config.browserTier])],
        firstAction: [t.first, t.objects[0]], confirmed: [t.confirm], nextAction: [t.next, t.objects[1]] }];
    })),
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace, actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: 2, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: 'source-conditioned-causal-deduction', description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'files solved', 'false accusations'] },
        leakCheck: 'Change live undisclosed records, future traces and RNG while preserving disclosed evidence.' }],
    },
  };
  const requirements = {
    version: 1, frozen: true,
    requirements: [
      { id: 'R1', source: 'template',
        text: 'Opening the event strip reveals its timestamp and keeps the case live.',
        check: { kind: 'state', seed: 1, script: ['inspect-0'], expect: 'st === "playing" && s.turn === 1 && s.seen[0]' } },
      { id: 'R2', source: 'template',
        text: 'A newcomer can locate the strip and recognise the next prompt in both locales.', check: { kind: 'visual' } },
      { id: 'R3', source: 'template',
        text: 'Six cases end in a verdict and the same seed can retry on phone and desktop.', check: { kind: 'play' } },
      { id: 'R4', source: 'template', text: 'A copied log costs the declared number of moves.',
        check: { kind: 'state', seed: 1, script: [...inspects, 'link-2', answer],
          expect: `s.notice === "echoRejected" && s.strikes === 1 && s.time === ${config.budgets[config.browserTier][0] - 5 - config.wrongCost}` } },
    ],
    ruleSources: [
      { id: 'prov-dm', publisher: 'W3C', date: '2013-04-30', url: 'https://www.w3.org/TR/prov-dm/',
        summary: 'Derivation records one entity being produced from another.', scope: 'public' },
      { id: 'ntp-4', publisher: 'IETF', version: 'RFC 5905', url: 'https://www.rfc-editor.org/rfc/rfc5905.html#section-5',
        summary: 'Clock offset describes the time difference between two clocks.', scope: 'public' },
      { id: 'relay-card', publisher: 'Game-Anything', version: '1.0', file: 'design/rulebook.md',
        summary: 'Defines the simulated equipment limits and evidence requirements.', scope: 'public' },
    ],
  };
  const levels = {
    version: 1, sessionMinutes: 5,
    beats: [
      { id: 'survey', kind: 'teach', intendedDifficulty: 1, newConcepts: ['source origin', 'clock reconciliation'], rules: ['K1', 'K2'] },
      { id: 'hearing', kind: 'climax', intendedDifficulty: 3, newConcepts: [], rules: ['K1', 'K2'] },
    ],
    turnPressure: { turnPath: ['round'], pressurePath: ['pressure'],
      checkpoints: [[0, 1], [2, 2], [4, 3]].map(([turn, intendedDifficulty]) => ({ turn, intendedDifficulty })) },
  };
  const common = readShared('environment.js');
  const domain = read('rules/domain.js');
  return {
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json(theme), LICENSE: read('LICENSE'),
    'env-card.md': '# ' + manifest.title + '\n\n' + read('env-card.md').split('\n\n').slice(1).join('\n\n'),
    'build-rules.mjs': readShared('build-rules.mjs'),
    'design/levels.json': json(levels),
    ...Object.fromEntries(['knowledge.json', 'rulebook.md', 'provenance.md', 'art.md', 'references.md'].map((file) => [
      'design/' + file, read('design/' + file),
    ])),
    'game/index.html': readShared('index.html').replace('<html lang="zh-CN">', `<html lang="zh-CN" data-pack="${pack?.id || 'template-default'}">`),
    'game/graybox.css': css, 'game/assets/manifest.json': json({ assets: [] }),
    'game/presentation.js': 'export default ' + JSON.stringify({ tutorial, cues: null }) + ';\n',
    'game/art-settings.js': 'export default ' + JSON.stringify({ slots: theme.art, pack: theme.pack }) + ';\n',
    'game/shell.js': readShared('shell.js').replace('Math.min(2, devicePixelRatio || 1)', 'devicePixelRatio || 1'),
    'game/tutorial.mjs': readFileSync(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs'), 'utf8'),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': common, 'game/data/domain.source.txt': domain,
    'game/rules.js': compile(config, common, domain),
    ...Object.fromEntries(langs.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    ...Object.fromEntries(['ga-kernel.js', 'shell.css', 'tutorial.css', 'sound.js', 'draw.js'].map((file) => [
      'game/' + file, readShared(file),
    ])),
    ...Object.fromEntries(['game/scene.js', 'game/scene.css', 'agents/policy.mjs', 'agents/informed.mjs'].map((file) => [file, read(file)])),
  };
}
