import { runTemplateBuildCommand } from '../registry.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules, ORDER_IDS, SLOT_COUNT, validateRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = path.resolve(here, '../../../..');
const shared = path.resolve(here, '../_shared');
const read = (file) => readFileSync(file, 'utf8');
const source = (file) => read(path.join(here, file));
const parse = (file) => JSON.parse(read(file));
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hex = /^#[a-f\d]{6}$/i;
const langs = ['zh-CN', 'en'];
const styleScenes = ['lantern', 'clockwork', 'kite'];
const tutorial = { version: 1, goal: 'goal', steps: [
  { action: 'pick-0', prompt: 'first', confirm: 'confirm' },
  { action: 'cross-1', prompt: 'next', confirm: 'crossDone' },
] };
const opening = [...tutorial.steps.map(({ action }) => action), 'pick-2', 'deliver'];
const slots = Array.from({ length: SLOT_COUNT }, (_, i) => i);
const actionIds = [...slots.map((i) => 'pick-' + i), ...slots.map((i) => 'cross-' + i), 'self', 'deliver', 'compost', 'drop', 'wait'];

function validateTheme(theme) {
  const text = (s) => typeof s === 'string' && s.trim().length > 0;
  const list = (a, n, accept) => Array.isArray(a) && a.length === n && a.every(accept);
  const art = theme?.art;
  if (!text(theme?.id) || !slug.test(theme.id) || !text(theme.world) || !text(theme.pack) || !slug.test(theme.pack) ||
    !styleScenes.includes(art?.scene) || !text(art.camera) || !list(art.colours, 3, (s) => text(s) && hex.test(s)) ||
    !list(art.stage, 4, (s) => text(s) && hex.test(s))) throw new Error('Theme needs a slug, world, pack and complete art slots.');
  for (const lang of langs) {
    const copy = theme.locales?.[lang];
    const fields = ['title', 'goal', 'creature', 'bench', 'pair', 'self', 'new', 'first', 'confirm', 'next', 'crossDone', 'winReason'];
    if (!copy || !fields.every((k) => text(copy[k])) ||
      !list(copy.colour, 3, text) || !list(copy.edge, 2, text) || !list(copy.height, 2, text) ||
      !ORDER_IDS.every((id) => text(copy.orders?.[id]?.name) && text(copy.orders?.[id]?.bark))) {
      throw new Error('Missing theme strings for ' + lang);
    }
  }
}

function previewStyle(theme) {
  const styles = path.join(repo, 'harness/kits/style-packs');
  const directory = path.join(styles, theme.pack);
  const pack = parse(path.join(directory, 'pack.json'));
  if (!pack.engines.includes('plain') || !['2d', '2.5d'].includes(pack.dimension)) {
    throw new Error('Breeding sim needs a 2D-compatible plain-engine style pack.');
  }
  const { palette, border, radii, spacing, type, shadow } = pack.tokens;
  const assets = {};
  const ledger = [];
  const reuse = [];
  const pins = ['display.woff2', 'OFL.txt'].map((name) => pack.assets.find((asset) => asset.path === name));
  for (const pin of pins.filter(Boolean)) {
    const buffer = readFileSync(path.join(styles, '_pinned', pin.sha256));
    if (createHash('sha256').update(buffer).digest('hex') !== pin.sha256) {
      throw new Error('Style pin failed its checksum: ' + pin.path);
    }
    const filename = 'style/' + pin.path;
    const provenance = { kind: 'reuse', author: pin.author, license: pin.license, url: pin.sourceUrl,
      downloadUrl: pin.url, sha256: pin.sha256 };
    assets['game/assets/' + filename] = buffer;
    ledger.push({ path: filename, kind: pin.kind, source: provenance });
    if (pin.licensePath) reuse.push({ path: 'assets/' + filename, source: provenance,
      licenseFile: 'assets/style/' + pin.licensePath, version: String(pack.version) });
  }
  const fontFace = pins[0] && pins[1] ?
    `@font-face { font-family: ${JSON.stringify(type.family)}; src: url("assets/style/display.woff2") format("woff2"); font-display: swap; font-weight: ${type.weight}; }\n` : '';
  const variables = {
    ...palette,
    pack: pack.id, font: type.serif ? '"Songti SC", Georgia, serif' : '"PingFang SC", system-ui, sans-serif',
    'font-display': fontFace ? JSON.stringify(type.family) + ', var(--ga-font)' : 'var(--ga-font)',
    weight: type.serif ? 600 : 500,
    border: `${border}px`, shadow,
    fast: `${pack.motion.fastMs}ms`, ease: pack.motion.ease, idle: `${pack.motion.idleMs}ms`,
    'radius-action': `${radii[0]}px`, 'radius-edge': `${radii[1]}px`,
    ...Object.fromEntries(['small', 'body', 'label', 'title', 'display'].map((name, i) => ['type-' + name, type.scale[i] + 'px'])),
    ...Object.fromEntries(['xs', 'sm', 'md', 'lg', 'xl'].map((name, i) => ['space-' + name, spacing[i] + 'px'])),
    'type-readable': 'max(var(--ga-type-body), 18px)',
  };
  const css = fontFace + ':root {\n' + Object.entries(variables).map(([name, value]) => `  --ga-${name}: ${value};`).join('\n') +
    '\n}\n' + read(path.join(styles, '_shared/kit.css')) + '\n' + read(path.join(directory, 'theme.css'));
  return { pack, css, assets, ledger: { assets: ledger, ...(reuse.length && { reuse }) } };
}

const int = (minimum, maximum, description) => ({ type: 'integer', minimum, maximum, description });
const object = (properties) => ({ type: 'object', properties });
const boolean = { type: 'boolean' };
const observationSpace = object({
  week: int(1), weeksLeft: int(-1), strikes: int(0), strikesMax: int(1),
  order: int(0, 3), orders: int(1, 4), filled: int(0, 4),
  want: object({ colour: int(-1, 2), petal: int(-1, 1), height: int(-1, 1), seedLine: boolean }),
  selected: int(-1, SLOT_COUNT - 1),
  pots: { type: 'array', minItems: SLOT_COUNT, maxItems: SLOT_COUNT,
    items: object({ occupied: boolean, colour: int(-1, 2), frilly: boolean, dwarf: boolean,
      petalLabel: int(0, 7, 'Possible allele counts for the edge trait, as a bit mask.'),
      heightLabel: int(0, 7, 'Possible allele counts for the third trait, as a bit mask.'),
      phase: int(0, 2, '0 unknown, 1 coupled, 2 split.'),
      testedPetal: int(0, 99), testedHeight: int(0, 99), parentA: int(-1, 11), parentB: int(-1, 11), stock: boolean }),
  },
});

function animationCases(count) {
  const cases = [];
  function witness(action, prefix, id = action) {
    cases.push({ id, seed: 1, prefix, action });
  }
  for (const i of slots) {
    const batches = Math.max(0, Math.ceil((i - 1) / count));
    const prefix = Array.from({ length: batches }, () => ['pick-0', 'cross-1']).flat();
    witness('pick-' + i, prefix);
    // The full bench needs a free cradle before the last two occupants can pair.
    if (2 + batches * count >= SLOT_COUNT) prefix.push('pick-1', 'compost');
    witness('cross-' + i, [...prefix, i === 0 ? 'pick-1' : 'pick-0']);
  }
  witness('self', ['pick-0']);
  witness('deliver', opening.slice(0, 3));
  witness('deliver', ['pick-0'], 'wrong-delivery');
  for (const id of ['drop', 'compost']) witness(id, ['pick-0']);
  return cases;
}

function knowledge(config) {
  return [
    ['Hidden recessive', 'Cross two carriers to bring out a recessive trait.',
      'Use a known pure dominant parent when trying to reveal a hidden recessive, or clear the last known carrier.',
      'A confirmed carrier can contribute either allele. A recessive child needs a recessive allele from both parents.'],
    ['Repeat line', 'Use pedigree or a clean cross with a recessive tester to check a repeatable dominant trait.',
      'Deliver a repeat line based only on the visible dominant trait.',
      `A clean test label takes ${config.proofCount} matching tester offspring. Delivery checks ${config.growout} selfed copies. The test label is evidence, not certainty.`],
    ['Linked traits', 'Use the visible paired labels to find a parent that can pass both wanted markers together.',
      'Treat two visibly identical double carriers as interchangeable.',
      `The colour and edge markers travel together except when they recombine (chance ${config.recombination} per gamete).`],
    ['Intermediate colour', 'Pair opposite pure colours to get the middle colour.',
      'Pair a pure parent with itself when the order wants the middle colour.',
      'The two colour allele values add to 0, 1 or 2. Value 1 needs one marker of each kind.'],
    ['Separate trait', 'Consider the third marker separately from the two linked markers.',
      'Assume the third trait must travel with either of the linked markers.',
      'The third marker is chosen independently from its own two values.'],
  ].map(([title, statement, misconception, verification], i) => ({
    id: 'K' + (i + 1), title, kind: i === 4 ? 'fact' : 'skill',
    sourceId: 'fictional-inheritance', section: ['Label inference', 'Order logic', 'Inheritance', 'Phenotype', 'Inheritance'][i],
    statement, misconception, verification, dependsOn: [],
    boundary: 'fictionalised', boundaryNote: 'Applies to the three-marker authored simulation.',
  }));
}

function manifestFor(config, theme, locales, pack) {
  const goal = 'Plan seeded crosses from phenotype, pedigree and test results while filling orders under deadline.';
  const actionSpace = Object.fromEntries(actionIds.map((id) => [id, {}]));
  return {
    id: theme.id, title: locales.en.title, titleZh: locales['zh-CN'].title, version: '0.1.0', pipeline: 2,
    engine: 'plain', template: 'breeding-sim', genre: 'Breeding sim with order management', entry: 'game/index.html',
    domain: config.domain, knowledgeGoal: goal, playerCapability: goal, minutes: 8,
    platforms: ['desktop', 'phone'], orientation: 'any', viewport: { width: 1280, height: 800 },
    look: { dimension: '2d', style: pack.style, stylisation: pack.description.en,
      camera: theme.art.camera, palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code' }, templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: opening[0] },
    firstlook: Object.fromEntries(langs.map((lang) => {
      const copy = locales[lang];
      return [lang, { about: [copy.title, copy.creature], goal: [copy.goal.replace('{orders}', config.orders.length)],
        firstAction: [copy.first], confirmed: [copy.confirm], nextAction: [copy.next] }];
    })),
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    playtest: { maxSteps: 600, minWinSteps: 20 },
    perf: { seed: 1, firstFrameMark: true, actions: opening },
    anim: { cases: animationCases(config.offspring) },
    env: { version: 1, observationSpace, actionSpace, seats: { mode: 'turn', ids: ['player'] },
      tasks: { scenarios: ['season', 'shuffled'], difficulties: [1, 2, 3, 4], defaultDifficulty: 4,
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 } } },
      capabilities: [{ id: 'cross-planning', description: goal,
        eval: { split: 'heldout', scenario: 'season', difficulties: [1, 2, 3, 4], metrics: ['success', 'score', 'filled'] },
        leakCheck: 'Change unknown markers, phase, future stock and RNG while preserving the visible bench and order.' }],
    },
  };
}

export function breedingFiles(name = 'default', options = {}) {
  if (typeof name !== 'string' || !slug.test(name)) throw new Error('Theme must be a lowercase slug.');
  const theme = JSON.parse(source(name === 'default' ? 'theme.json' : `themes/${name}/theme.json`));
  const config = { ...JSON.parse(source(`rules/${name}.json`)), family: 'breeding-sim' };
  if (options.id !== undefined) theme.id = options.id;
  if (options.style) theme.pack = options.style;
  if (options.title !== undefined) theme.locales.en.title = options.title;
  if (options.titleZh !== undefined) theme.locales['zh-CN'].title = options.titleZh;
  validateRules(config);
  validateTheme(theme);
  const base = JSON.parse(source('copy.json'));
  const locales = Object.fromEntries(langs.map((lang) => [lang, { ...base[lang], ...theme.locales[lang] }]));
  const style = previewStyle(theme);
  const manifest = manifestFor(config, theme, locales, style.pack);
  const domain = source('rules/domain.js');
  const definitions = knowledge(config);
  const beats = config.orders.map(({ id }, i) => ({
    id, kind: i === 0 ? 'teach' : 'practise', intendedDifficulty: i + 1,
    rules: [['K4'], ['K1', 'K5'], ['K3'], ['K2']][i], goal: definitions[[3, 0, 2, 1][i]].statement,
    newConcepts: [definitions[[3, 0, 2, 1][i]].statement],
  }));
  const ruleSources = [{ id: 'fictional-inheritance', publisher: 'Game-Anything',
    file: 'game/data/domain.source.txt', version: String(config.version), scope: 'public',
    summary: config.domain + ' with the variant parameters in game/data/rules.json.' }];
  const requirements = { version: 1, frozen: true, ruleSources, requirements: [
    { id: 'R1', source: 'template', text: 'The live opening pair generates a matching batch and its delivery fills the first order.',
      check: { kind: 'state', seed: 1, script: opening, expect: 'st === "playing" && s.filled === 1 && s.reward === 0.25' } },
    { id: 'R2', source: 'template',
      text: 'The opening bench, order and actions are usable in both locales and viewports.', check: { kind: 'visual' } },
    { id: 'R3', source: 'domain', quote: config.domain,
      text: 'The requested trait combination and the repeat-line growout decide whether a delivery succeeds.', check: { kind: 'play' } },
  ] };
  return {
    'ga.json': json(manifest), 'theme.json': json(theme), 'requirements.json': json(requirements),
    'design/knowledge.json': json({ version: 1, goal: manifest.knowledgeGoal,
      player: 'A player new to this workshop who can identify the visible traits.', rules: definitions }),
    'design/levels.json': json({ version: 1, sessionMinutes: 8, beats }),
    'design/art.md': source('design/art.md'),
    'env-card.md': source('env-card.md'),
    'build-rules.mjs': source('build-rules.mjs'),
    'game/index.html': read(path.join(shared, 'index.html')).replace('<html lang="zh-CN">', `<html lang="zh-CN" data-pack="${theme.pack}" data-world="${theme.art.scene}">`),
    'game/graybox.css': style.css,
    'game/assets/manifest.json': json(style.ledger), ...style.assets,
    'game/tutorial.mjs': read(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs')),
    'game/presentation.js': 'export default ' + json({ tutorial, art: theme.art }),
    'game/rules.js': compileRules(config, domain),
    'game/data/rules.json': json(config), 'game/data/domain.source.txt': domain,
    'agents/informed.mjs': source('agents/informed.mjs'),
    ...Object.fromEntries(langs.map((lang) => [`game/i18n/${lang}.json`, json(locales[lang])])),
    ...Object.fromEntries(['ga-kernel.js', 'shell.css', 'sound.js', 'tutorial.css'].map((file) => [`game/${file}`, read(path.join(shared, file))])),
    ...Object.fromEntries(['shell.js', 'scene.js', 'scene.css'].map((file) => [`game/${file}`, source('game/' + file)])),
  };
}

function writeFiles(dir, files) {
  for (const [name, bytes] of Object.entries(files)) {
    const file = path.join(dir, name);
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    if (existsSync(file) && buffer.equals(readFileSync(file))) continue;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, buffer);
  }
}

export function materializeBreedingTemplate(target, options = {}) {
  const files = breedingFiles(options.theme ?? 'default', options);
  target = path.resolve(target);
  if (existsSync(target)) throw new Error(target + ' already exists');
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-breeding-'));
  try {
    writeFiles(staging, files);
    publishDirectory(staging, target);
  } finally { rmSync(staging, { recursive: true, force: true }); }
  return target;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [theme, target] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(theme)) {
    runTemplateBuildCommand('breeding-sim', theme);
  } else if (theme && target) console.log(materializeBreedingTemplate(target, { theme }));
  else {
    console.error('Usage: node materialize.mjs <theme> <new-directory> | --sync-default | --check');
    process.exitCode = 2;
  }
}
