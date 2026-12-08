import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = path.resolve(root, '../../../..');
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const langs = ['en', 'zh-CN'];
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const fromRepo = (file) => readFileSync(path.join(repo, file), 'utf8');
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const types = (keys, type) => Object.fromEntries(keys.split(' ').map((key) => [key, { type }]));
const array = (items) => ({ type: 'array', items });
const int = { type: 'integer' };
const format = (value) => String(Number(value.toFixed(2)));
const knowledgeGoal = 'Sequence card effects to bring each bench reading within the target tolerance.';
const tutorial = {
  version: 1, goal: 'goal', steps: [
    { action: 'card-0', prompt: 'first', confirm: 'confirm' },
    { action: 'card-1', prompt: 'next', confirm: 'openingDone' },
  ],
};

function themeStyles(packId) {
  if (!slug.test(packId)) throw new Error('Style must be a 2D pack slug');
  const pack = JSON.parse(fromRepo(`harness/kits/style-packs/${packId}/pack.json`));
  if (!['2d', '2.5d'].includes(pack.dimension) || !pack.engines.includes('plain')) {
    throw new Error('Card Duel needs a style pack compatible with the plain engine');
  }
  const { palette, type, spacing, radii, border, shadow } = pack.tokens;
  const props = {
    ...Object.fromEntries(Object.entries(palette).map(([role, color]) => ['ga-' + role, color])),
    ...Object.fromEntries(spacing.map((px, i) => ['ga-space-' + ['xs', 'sm', 'md', 'lg', 'xl'][i], px + 'px'])),
    ...Object.fromEntries(type.scale.map((px, i) => ['ga-type-' + ['small', 'body', 'label', 'title', 'display'][i], px + 'px'])),
    'ga-pack': packId,
    'ga-font': type.serif ? 'Georgia, "Songti SC", serif' :
      packId === 'bold-comic' ? '"Arial Narrow", "PingFang SC", system-ui, sans-serif' : 'system-ui, "PingFang SC", sans-serif',
    'ga-weight': type.weight, 'ga-border': border + 'px', 'ga-shadow': shadow,
    'ga-type-readable': 'max(var(--ga-type-body), 18px)', 'ga-radius-action': radii[0] + 'px',
    'ga-radius-edge': radii[1] + 'px', 'ga-idle': pack.motion.idleMs + 'ms',
    'ga-fast': pack.motion.fastMs + 'ms', 'ga-ease': pack.motion.ease,
  };
  const tokens = Object.entries(props).map(([key, value]) => `  --${key}: ${value};`).join('\n');
  return {
    pack, css: ':root {\n' + tokens + '\n}\n' + fromRepo('harness/kits/style-packs/_shared/kit.css') + '\n' +
      fromRepo(`harness/kits/style-packs/${packId}/theme.css`),
  };
}

function manifestFor(theme, locales, config, pack, options) {
  const quota = config.tiers[config.browserTier];
  const source = theme.source;
  const copy = (local, key) => local[key]
    .replaceAll('{quota}', quota).replaceAll('{rival}', local.rival);
  return {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0',
    engine: 'plain', genre: 'Card Duel', template: 'card-duel', domain: theme.world, knowledgeGoal,
    entry: 'game/index.html', minutes: 3, platforms: ['desktop', 'phone'], viewport: { width: 1280, height: 800 },
    look: {
      style: pack.style, dimension: pack.dimension,
      stylisation: pack.name.en, camera: theme.art.camera, palette: Object.values(pack.tokens.palette), conceit: theme.world,
    },
    art: { line: 'code', staging: { cases: [
      { id: 'raise-the-reading', actor: 'bench-meter', seed: 1, prefix: [], action: 'card-0' },
      { id: 'wrap-the-bypass', actor: 'bench-meter', seed: 1, prefix: ['card-0'], action: 'card-1' },
    ] } }, templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: 'card-0' },
    firstlook: Object.fromEntries(Object.entries(locales).map(([lang, local]) => [lang, {
      about: [local.title, local.subtitle], goal: [copy(local, 'goal')], firstAction: [local.first, local.series],
      confirmed: [local.confirm], nextAction: [local.next, local.parallel],
    }])),
    anim: { cases: [
      { id: 'fit-series', seed: 1, prefix: [], action: 'card-0' },
      { id: 'fit-parallel', seed: 1, prefix: ['card-0'], action: 'card-1' },
      { id: 'fit-alternate-series', seed: 1, prefix: [], action: 'card-2' },
    ] },
    i18n: { default: 'zh-CN', locales: ['zh-CN', 'en'], dir: 'game/i18n',
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 2,
      observationSpace: { type: 'object', properties: {
        ...types('heat work quota draw', 'integer'),
        ...types('base target nextTarget reading', 'number'),
        hand: array(int), discard: array(int), scores: array(int),
        readings: array({ type: 'number' }), errors: array({ type: 'number' }), bands: array({ type: 'number' }),
        installed: array(array(int)), locked: array({ type: 'boolean' }),
      } },
      actionSpace: Object.fromEntries(['card-0', 'card-1', 'card-2', 'card-3', 'lock'].map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player', 'rival'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['trials'],
        splits: {
          train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 },
        } },
      capabilities: [{ id: 'series-parallel-sequencing',
        description: knowledgeGoal,
        eval: { split: 'heldout', scenario: 'trials', metrics: ['duel wins', 'precision points'] },
        leakCheck: 'Change deck order, hidden hand and later targets while preserving the seat view.',
        source: source.id,
      }],
    },
  };
}

function designFiles(theme, manifest, config, pack) {
  const { id: sourceId, section, boundary, ...source } = theme.source;
  const first = config.heats[0];
  const correct = `Math.abs(s.benches[0].reading - ${first.target}) < 1e-9`;
  const statement = 'Series raises the reading. Parallel lowers it. The order determines the final reading.';
  const requirements = {
    version: 1, frozen: true,
    ruleSources: [{ id: sourceId, ...source, scope: 'public' }, {
      id: 'trials-v1', publisher: 'Game-Anything Card Duel', version: '1.0', file: 'design/trials-v1.md',
      summary: 'Deck, work, scoring, qualification and retry rules for the fictional tournament.', scope: 'public',
    }],
    requirements: [
      { id: 'R1', source: 'template', text: 'A card spends work and the two opening cards land the target.',
        check: { kind: 'state', seed: 1, script: ['card-0', 'card-1'], expect: `st === "playing" && s.turn === 2 && ${correct} && s.benches[0].work === 0` } },
      { id: 'R2', source: 'domain', text: 'The same cards in the opposite order miss the target.',
        check: { kind: 'state', seed: 1, script: ['card-1', 'card-0'], expect: `st === "playing" && !(${correct})` } },
      { id: 'R3', source: 'template',
        text: 'The opening points to the playable card in both shipped languages.', check: { kind: 'visual' } },
      { id: 'R4', source: 'template',
        text: 'Play through a result and retry using the on-screen controls.', check: { kind: 'play' } },
    ],
  };
  const beats = [
    { id: 'opening', kind: 'teach', intendedDifficulty: 1, newConcepts: [statement], rules: ['K1', 'S1'], goal: 'Bring the overshoot back to the target.' },
    { id: 'heats', kind: 'practise', intendedDifficulty: 2, newConcepts: [], rules: ['K1', 'S1'], goal: 'Carry spare parts into tighter heats.' },
    { id: 'final', kind: 'climax', intendedDifficulty: 3, newConcepts: [], rules: ['K1', 'S1'], goal: 'Qualify and finish ahead with the tightest tolerance.' },
  ];
  const references = pack.references.map(({ title, page, screenshot, observation }) =>
    `- [${title}](${page}). ${observation} [Reference frame](${screenshot}).`).join('\n');
  const knowledge = {
    version: 1,
    rules: [{
      id: 'K1', kind: 'skill', statement,
      misconception: 'Spend parts in any order, or stop when the first card overshoots.',
      sourceId, section, accuracy: 'simplified', boundary: 'simplified', boundaryNote: boundary,
      verification: 'Same seed and opening cards in opposite orders produce different readings and heat scores.',
      dependsOn: [],
    }, {
      id: 'S1', kind: 'fact',
      statement: 'Work limits each heat. Precision points and the qualifying score decide the final result.',
      sourceId: 'trials-v1', section: 'Bench, scoring and result', accuracy: 'exact', boundary: 'exact',
      verification: 'Check locked readings against the tolerance bands and apply qualification to both benches.',
      dependsOn: [],
    }],
  };
  const fence = String.fromCharCode(96).repeat(3);
  const envCard = `# ${manifest.title} environment
Pair cards in order to match a moving target while preserving useful cards for later heats.

- Two turn-based seats. Card moves use \`card-0\` through \`card-3\`, one per hand slot. \`lock\` commits the current reading and ends the turn.
- The public view includes both benches' readings, installed parts and scores, the current and next target, tolerance, own hand, work and discard, and own draw count. Each seat's future deck order and the other seat's hand stay private.
- Each lock gives its seat 0–3 points divided by 3 as immediate reward. At the result the winner adds 1 and the loser subtracts 1. A draw adds zero terminal bonus.
- The verifier compares total precision points after ${config.rounds} heats. A winner must clear the visible qualification floor and lead on points or, in a tie, total error. Otherwise the benches draw.
- Tiers 0, 1 and 2 need ${config.tiers.join(', ')} points respectively. Every tier has the same tightening per-heat precision. Seed pairs isolate the qualifying score.
- Train 100000–199999, held out 400000–499999, showcase 700000–709999. Same descriptor replays both private streams and the public board. Split names do not change play.
- Arena's informed policy searches all affordable sequences of the current hand and uses no future or other seat's cards. The browser rival uses the same scoring policy with a search depth of ${config.rivalLookahead}. The arena random baseline samples legal actions.

${fence}sh
node harness/cli/ga.mjs env <package>
node harness/cli/ga.mjs arena <package> --n 8
${fence}
`;
  return {
    'requirements.json': json(requirements),
    'design/knowledge.json': json(knowledge),
    'design/levels.json': json({ version: 1, beats, sessionMinutes: 3,
      turnPressure: { turnPath: ['round'], pressurePath: ['pressure'], checkpoints: [
        { turn: 0, intendedDifficulty: 1 }, { turn: 1, intendedDifficulty: 2 }, { turn: config.rounds - 2, intendedDifficulty: 3 },
      ] } }),
    'design/references.md': `# ${manifest.title} reference board\n\n${references}\n\nThe game borrows the stated visual trait. All diagrams and bench compositions are original.\n`,
    'env-card.md': envCard,
  };
}

export function cardDuelFiles(name = 'default', options = {}) {
  if (!slug.test(name) || (options.id !== undefined && !slug.test(options.id))) throw new Error('Theme and game ID must be lowercase slugs');
  const theme = JSON.parse(read(name === 'default' ? 'theme.json' : `themes/${name}/theme.json`));
  const config = JSON.parse(read(`rules/${name}.json`));
  const { pack, css } = themeStyles(options.style || theme.pack);
  theme.pack = pack.id;
  theme.id = options.id ?? theme.id;
  const common = JSON.parse(read('locales.json'));
  const opening = config.heats[0];
  const raised = opening.base + config.parts[config.opening[0][0]].value;
  const locales = Object.fromEntries(langs.map((lang) => {
    const local = theme.locales[lang];
    const title = (lang === 'en' ? options.title : options.titleZh) ?? local.title;
    if (typeof title !== 'string' || !title.trim()) throw new Error('Title must be nonempty');
    local.title = title;
    return [lang, { ...common[lang], ...local, subtitle: local.setting,
      confirm: local.confirm.replace('{raised}', format(raised)),
      next: local.next.replace('{target}', format(opening.target)) }];
  }));
  const manifest = manifestFor(theme, locales, config, pack, options);
  const calibration = read('rules/calibration.mjs');
  const domain = read('rules/domain.js');
  const shared = (file) => fromRepo('harness/kits/genre-templates/_shared/' + file);
  return {
    'ga.json': json(manifest),
    'theme.json': json(theme),
    ...designFiles(theme, manifest, config, pack),
    ...Object.fromEntries(['design/design.md', 'design/art.md', 'design/trials-v1.md',
      'build-rules.mjs', 'agents/informed.mjs', 'game/index.html', 'game/shell.js',
      'game/scene.js', 'game/scene.css', 'game/duel.mjs', 'game/policy.mjs', 'game/assets/manifest.json'].map((file) => [file, read(file)])),
    ...Object.fromEntries(['ga-kernel.js', 'shell.css', 'tutorial.css', 'sound.js'].map((file) => ['game/' + file, shared(file)])),
    'game/env-runtime.mjs': fromRepo('harness/agent-api/js/env-runtime.mjs'),
    'game/tutorial.mjs': fromRepo('harness/skills/ga-ux-flow/kit/tutorial.mjs'),
    'game/rules.js': compileRules(config, calibration, domain),
    'game/calibration.mjs': calibration, 'game/data/domain.source.txt': domain, 'game/data/rules.json': json(config),
    'game/graybox.css': css,
    'game/presentation.js': 'export default ' + json({ manifest, tutorial, instrument: theme.art.instrument }).trimEnd() + ';\n',
    ...Object.fromEntries(langs.map((lang) => [`game/i18n/${lang}.json`, json(locales[lang])])),
  };
}

function writeFiles(dest, files) {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dest, file);
    if (existsSync(target) && readFileSync(target, 'utf8') === content) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [name, dest] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(name)) {
    runTemplateBuildCommand('card-duel', name);
  } else if (name && dest) {
    const target = path.resolve(dest);
    if (existsSync(target)) throw new Error(`${target} already exists`);
    const files = cardDuelFiles(name);
    mkdirSync(path.dirname(target), { recursive: true });
    const staging = mkdtempSync(path.join(path.dirname(target), '.ga-duel-'));
    try {
      writeFiles(staging, files);
      publishDirectory(staging, target);
    } finally { rmSync(staging, { recursive: true, force: true }); }
    console.log(target);
  } else {
    console.error('Usage: node materialize.mjs <theme> <new-directory> | --sync-default | --check');
    process.exitCode = 2;
  }
}
