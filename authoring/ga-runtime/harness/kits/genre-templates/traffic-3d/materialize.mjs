import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { compileRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const colour = /^#[\da-f]{6}$/i;
const languages = ['en', 'zh-CN'];
const family = 'traffic-3d';
const phases = ['opening', 'junctions', 'rush'];
const firstAction = 'main-0';
const camera = 'Oblique orthographic view over the release gates. The yard turns along the phone screen.';
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const goal = 'Allocate cycle time, green shares and downstream offsets without overflowing staging.';
const actions = ['run', 'cycle-up', 'cycle-down', 'main-0', 'cross-0', 'main-1', 'cross-1',
  'early-1', 'late-1', 'main-2', 'cross-2', 'early-2', 'late-2'];

const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const number = { type: 'number', minimum: 0 };
const boolean = { type: 'boolean' };
const array = (items, size) => ({ type: 'array', items, minItems: size, maxItems: size });
const object = (properties) => ({ type: 'object', properties });

function environment(data) {
  return {
    version: 1,
    observationSpace: object({
      period: integer(0, data.periods), periods: integer(data.periods, data.periods),
      cycle: integer(data.cycle.min, data.cycle.max), changes: integer(0, data.edits), avgDelay: number, warned: boolean,
      junctions: array(object({
        open: boolean, share: integer(data.split.min, data.split.max), offset: integer(0, data.cycle.max - 1),
        travel: integer(0, 1000), flows: array(number, 4), forecast: array(number, 4),
        queues: array(number, 4), peaks: array(number, 4), storage: array(integer(1, 1000), 4),
      }), 3),
    }),
    actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
    seats: { mode: 'turn', ids: ['player'] },
    tasks: { difficulties: [1, 2, 3, 4], defaultDifficulty: data.defaultDifficulty,
      splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
        showcase: { from: 700000, to: 709999 } } },
    capabilities: [{ id: 'signal-timing', description: goal,
      eval: { split: 'heldout', difficulties: [1, 2, 3, 4], metrics: ['success', 'score', 'avgDelay'] },
      leakCheck: 'Change private future arrival noise, unopened side-route timing and RNG without changing visible counts, forecasts or legal edits.' }],
  };
}

const text = (value) => typeof value === 'string' && Boolean(value.trim());
function validateTheme(theme) {
  if (!slug.test(theme.id) || !slug.test(theme.setting) || !slug.test(theme.era) ||
      ![theme.world, theme.domain].every(text) ||
      !['kilns', 'glasshouses', 'pavilions'].includes(theme.art?.landmark) ||
      !['sled', 'tug', 'float'].includes(theme.art.vehicle) ||
      !['enamel', 'matte', 'cel'].includes(theme.art.finish)) throw new Error('Invalid traffic theme or art slots');
  for (const key of ['ground', 'edge', 'road', 'building', 'trim', 'main', 'cross', 'sky', 'deep', 'lamp',
    'sun', 'fill', 'deck', 'awning', 'cargo']) {
    if (!colour.test(theme.art[key])) throw new Error('Set a six-digit hex colour for art.' + key);
  }
  for (const lang of languages) {
    const copy = theme.locales?.[lang];
    if (!copy || !['title', 'subtitle', 'goal', 'main', 'cross', 'win', 'loss', 'delayLoss', 'intro']
      .every((key) => text(copy[key])) || !['junctions', 'phases'].every((key) =>
      Array.isArray(copy[key]) && copy[key].length === 3 && copy[key].every(text))) {
      throw new Error('Missing theme copy or three gate and phase names for ' + lang);
    }
  }
}

function styleFiles(theme) {
  if (theme.pack) {
    if (!slug.test(theme.pack)) throw new Error('Expected a style pack slug');
    const pack = JSON.parse(readFileSync(path.join(repo, 'harness/kits/style-packs', theme.pack, 'pack.json'), 'utf8'));
    if (pack.dimension !== '3d' || !pack.engines.includes('3d')) throw new Error('Traffic needs a 3D style pack');
    const { assets, files } = pinnedStyleFiles(repo, pack);
    return { assets, files, style: { source: 'builtin', pack: pack.id }, id: pack.id,
      look: { style: pack.style, stylisation: pack.description.en, palette: Object.values(pack.tokens.palette) } };
  }
  const palette = theme.palette;
  if (!palette || !roles.every((role) => colour.test(palette[role]))) throw new Error('Project style needs every palette role');
  const properties = {
    '--ga-font': 'Georgia, "Songti SC", "Noto Serif CJK SC", serif',
    '--ga-weight': '600', '--ga-type-small': '13px', '--ga-type-body': '16px', '--ga-type-label': '20px',
    '--ga-type-title': '30px', '--ga-type-display': '54px', '--ga-type-readable': '18px',
    '--ga-space-xs': '4px', '--ga-space-sm': '8px', '--ga-space-md': '12px', '--ga-space-lg': '20px',
    '--ga-space-xl': '28px', '--ga-radius-action': '4px', '--ga-radius-edge': '8px',
    '--ga-radius-icon': '50%', '--ga-border': '1px', '--ga-shadow': '0 3px 0 ' + palette.ink,
    '--ga-fast': '140ms', '--ga-action': '380ms', '--ga-idle': '1800ms', '--ga-ease': 'ease-out',
  };
  const artNotes = '# Terracotta enamel\n\nA stamped paper control board above a warm fired-clay slab, with jade route lights and amber feeder lamps. ' +
    'Use soft contact shadows and stacked cylinders around the first gate. On a release, watch for the jade convoy crossing every open gate before the next red.\n';
  const css = ':root {\n' + [...Object.entries(palette).map(([key, value]) => ['--ga-' + key, value]),
    ...Object.entries(properties)].map(([key, value]) => '  ' + key + ': ' + value + ';').join('\n') + '\n}\n';
  return { assets: [], id: 'terracotta-enamel', style: { source: 'project', artBible: 'design/art.md',
    palette: 'design/palette.json', fonts: [] }, look: { style: 'clay',
    stylisation: 'Terracotta tabletop with enamel routes, baked clay form and stamped ivory controls.', palette: Object.values(palette) },
  files: { 'game/style-pack/entry.css': css + read('../../style-packs/_shared/kit.css'),
    'design/art.md': artNotes, 'design/palette.json': json({ palette, properties }) } };
}

export function trafficFiles(data, theme, options = {}) {
  const rules = compileRules(data, read('rules/domain.js'));
  validateTheme(theme);
  const selected = styleFiles(theme);
  const base = JSON.parse(read('game/copy.json'));
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...base[lang], ...theme.locales[lang] }]));
  locales.en.title = options.title ?? locales.en.title;
  locales['zh-CN'].title = options.titleZh ?? locales['zh-CN'].title;
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: firstAction, prompt: 'intro', confirm: 'confirm' },
    { action: 'run', prompt: 'next', confirm: 'nextConfirm' },
  ] };
  const initialShare = data.split.initial + data.split.step;
  const firstlook = Object.fromEntries(languages.map((lang) => {
    const copy = locales[lang];
    return [lang, { about: [copy.title, copy.subtitle], goal: [copy.goal.replace('{limit}', data.delayLimit)],
      firstAction: [copy.intro, copy.main], confirmed: [copy.confirm.replace('{route}', copy.main).replace('{share}', initialShare)],
      nextAction: [copy.next, copy.run] }];
  }));
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', template: family, engine: '3d',
    genre: '3D traffic management sim', workflow: 'management-sim', entry: 'game/index.html',
    domain: theme.domain, knowledgeGoal: goal, minutes: 5, platforms: ['desktop', 'phone'],
    viewport: { width: 1280, height: 800 }, i18n: { default: 'en', locales: languages, dir: 'game/i18n',
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    look: { dimension: '3d', ...selected.look, camera, conceit: theme.world },
    style: selected.style, art: { line: theme.pack ? 'open' : 'code' },
    catalogue: { setting: theme.setting, era: theme.era, coreVerb: 'retime-release-windows',
      layout: 'orthographic-three-gate-transfer-yard', paletteFamily: selected.id },
    onboarding: { firstAction }, firstlook, baselines: { informed: 'agents/informed.mjs' },
    anim: { cases: [firstAction, 'cross-0', 'cycle-down', 'run'].map((action) => ({ id: 'opening-' + action, seed: 1, prefix: [], action })) },
    playtest: { episodes: 12, randomEpisodes: 40, idleEpisodes: 6, maxSteps: data.periods * (data.edits + 1),
      minWinSteps: data.periods, rollouts: 4, rolloutDepth: 24 },
    env: environment(data),
  };
  const requirements = JSON.parse(read('requirements.json'));
  requirements.requirements[0].check.expect =
    `st === "playing" && s.turn === 1 && s.junctions[0].share === ${initialShare} && s.changes === ${data.edits - 1}`;
  const levels = { version: 1, sessionMinutes: manifest.minutes, beats: phases.map((id, i) => ({
    id, kind: ['teach', 'practise', 'climax'][i], intendedDifficulty: i + 1, goal,
    newConcepts: [['Window length and phase share'], ['Downstream offset'], ['Staging spillback']][i],
    rules: [['K1', 'K2'], ['K1', 'K2', 'K3'], ['K1', 'K2', 'K3', 'K4']][i],
  })) };
  const source = { kind: 'reuse', author: 'three.js authors', license: 'MIT',
    url: 'https://github.com/mrdoob/three.js', version: 'r187' };
  const vendor = Object.fromEntries(['three.module.js', 'three.core.js', 'LICENSE'].map((file) =>
    [file, readFileSync(path.join(repo, 'harness/kits/engine-templates/3d/renderer-min', file))]));
  const reuse = ['three.module.js', 'three.core.js'].map((file) => ({ path: 'assets/three/' + file,
    licenseFile: 'assets/three/LICENSE', version: 'r187', source,
    sha256: createHash('sha256').update(vendor[file]).digest('hex') }));
  const { saturation, lanes, lostPerPhase, cycle, split, offsetStep } = data;
  return {
    ...selected.files,
    ...Object.fromEntries(Object.entries(vendor).map(([file, bytes]) => ['game/assets/three/' + file, bytes])),
    'ga.json': json(manifest), 'requirements.json': json(requirements),
    'env-card.md': read('env-card.md').replace('{title}', manifest.title),
    'theme.json': json({ ...theme, locales: Object.fromEntries(languages.map((lang) =>
      [lang, { ...theme.locales[lang], title: locales[lang].title }])) }),
    'design/knowledge.json': read('design/knowledge.json'), 'design/levels.json': json(levels),
    'build-rules.mjs': read('build-rules.mjs'),
    'game/assets/manifest.json': json({ assets: [...selected.assets, ...reuse.map(({ path: file, source }) =>
      ({ path: file.slice('assets/'.length), kind: 'reference', source })),
      { path: 'three/LICENSE', kind: 'reference', source }], reuse }),
    'game/THIRD-PARTY-NOTICES.md': read('vendor/NOTICES.md'),
    'game/data/rules.json': json(data), 'game/data/domain.source.txt': read('rules/domain.js'), 'game/rules.js': rules,
    'game/presentation.js': 'export default ' + json({ art: theme.art, tutorial }),
    'game/ga-kernel.js': read('../_shared/ga-kernel.js'), 'game/shell.css': read('../_shared/shell.css'),
    'game/sound.js': read('../_shared/sound.js'),
    'game/tutorial.mjs': read('../../../skills/ga-ux-flow/kit/tutorial.mjs'),
    'game/tutorial.css': read('../_shared/tutorial.css'),
    'agents/informed.mjs': read('agents/informed.mjs'),
    'agents/timing.mjs': 'export const timing = ' + json({ saturation, lanes, lostPerPhase, cycle, split, offsetStep }),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    ...Object.fromEntries(['index.html', 'shell.js', 'scene.js', 'scene.css'].map((file) => ['game/' + file, read('game/' + file)])),
  };
}

export function trafficPackageFiles(name = 'default', options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  if (options.id !== undefined && !slug.test(options.id)) throw new Error('Game id must be a lowercase slug');
  if ([options.title, options.titleZh].some((value) => value !== undefined && !text(value))) throw new Error('Title must be nonempty');
  const theme = JSON.parse(read(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json'));
  if (options.style !== undefined) theme.pack = options.style || null;
  return trafficFiles(JSON.parse(read('rules/' + name + '.json')), theme, options);
}

export function materializeTraffic(target, { theme, ...options } = {}) {
  const files = trafficPackageFiles(theme, options);
  target = path.resolve(target);
  if (existsSync(target)) throw new Error(target + ' already exists');
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-template-'));
  try {
    for (const [name, value] of Object.entries(files)) {
      const output = path.join(staging, name);
      mkdirSync(path.dirname(output), { recursive: true });
      writeFileSync(output, value);
    }
    publishDirectory(staging, target);
  } finally { rmSync(staging, { recursive: true, force: true }); }
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [theme, target] = process.argv.slice(2);
  if (!theme || !target) {
    console.error('Usage: node harness/kits/genre-templates/traffic-3d/materialize.mjs <theme> <new-directory>');
    process.exitCode = 2;
  } else console.log(materializeTraffic(target, { theme }));
}
