import { runTemplateBuildCommand } from '../registry.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { compileRules } from '../_shared/build-rules.mjs';
import { validateConfig } from './rules/validate.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const shared = path.resolve(root, '../_shared');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const readShared = (file) => readFileSync(path.join(shared, file), 'utf8');
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const locales = ['en', 'zh-CN'];
const actions = ['wait', 'faster', 'slower', 'steeper', 'shallower'];
const phases = ['release', 'street', 'blue', 'evening', 'final'];
const kinds = ['village', 'field', 'slope'];
const object = (properties) => ({ type: 'object', properties });
const integer = { type: 'integer' };
const number = { type: 'number' };
const boolean = { type: 'boolean' };
const group = (names, schema) => Object.fromEntries(names.split(' ').map((name) => [name, schema]));
const array = (maxItems, items) => ({ type: 'array', maxItems, items });
const roles = 'sky surface ink accent on-accent danger success mid night ground'.split(' ');
const style = (id) => JSON.parse(readFileSync(path.join(repo, 'harness/kits/style-packs', id, 'pack.json'), 'utf8'));

const observationSpace = object({
  ...group('day distance altitude agl airspeed target bank cloudbase timeLeft arrival', integer),
  ...group('netto vario wind', number), phase: { enum: phases }, recovering: boolean,
  clouds: array(8, object({ dx: integer, stage: { enum: ['growing', 'mature', 'decaying'] }, size: integer, birds: boolean })),
  ground: array(6, object({ dx: integer, kind: { enum: kinds } })),
  rival: object({ dx: integer, dh: integer, circling: boolean, mode: { enum: ['cruise', 'climb', 'out', 'home'] } }),
});

const trainingGoal = 'Trade altitude and time between straight glides and banked climbs to reach the finish.';
const verifyCommands = 'node harness/cli/ga.mjs';
const localCopyKeys = 'title gate goal brief goalShort finishRecorded language pause resume restart sound mute paused score speed height margin lift distance clock bank rival rivalAhead rivalBehind gate reserveLow reserveGood stalled climb sink cruise liftHere liftAhead clear weak home landout sunset landoutCause sunsetCause homeAhead homeBehind progressLabel controlLabel preset stalls best keyHint tutorial.skip tutorial.replay tutorial.faster tutorial.fasterOk tutorial.steeper tutorial.steeperOk'.split(' ');

function validateTheme(theme, config) {
  const { art } = theme;
  if (!slug.test(theme.id) || theme.domain !== config.domain || !hasText(theme.world) ||
      !['kiln', 'glasshouse', 'snow'].includes(art?.scenery) || !['contour', 'faceted', 'cel'].includes(art?.render) ||
      !['forked', 'straight', 'swept'].includes(art?.wing) ||
      !Array.isArray(art?.camera) || art.camera.length !== 3 || !art.camera.every(Number.isFinite) ||
      art.camera[0] > -300 || art.camera[1] < 100 || art.camera[2] < 120 || !Number.isSafeInteger(art.seed)) {
    throw new Error('Theme needs a slug, the rules domain, a world and valid scene slots');
  }
  if (!locales.every((lang) => {
    const copy = theme.locales?.[lang];
    const firstlook = theme.firstlook?.[lang];
    return copy && localCopyKeys.every((key) => hasText(copy[key])) &&
      actions.every((id) => hasText(copy.labels?.[id])) &&
      ['speed', 'height', 'lift', 'angle'].every((key) => hasText(copy.units?.[key])) &&
      Array.isArray(copy.tierNames) && copy.tierNames.length === 4 && copy.tierNames.every(hasText) &&
      Array.isArray(copy.groundNames) && copy.groundNames.length === 3 && copy.groundNames.every(hasText) &&
      ['about', 'goal', 'firstAction', 'confirmed', 'nextAction'].every((key) =>
        Array.isArray(firstlook?.[key]) && firstlook[key].length > 0 && firstlook[key].every(hasText));
  })) throw new Error('Theme needs complete en and zh-CN copy and first-look intent');
}

function projectCss({ id, palette }) {
  const colors = roles.map((role) => '  --ga-' + role + ': ' + palette[role] + ';').join('\n');
  return `:root {
${colors}
  --ga-pack: ${id};
  --ga-font: system-ui, "PingFang SC", sans-serif;
  --ga-weight: 650;
  --ga-type-small: 16px;
  --ga-type-body: 18px;
  --ga-type-readable: 18px;
  --ga-type-label: 22px;
  --ga-type-title: 34px;
  --ga-type-display: 58px;
  --ga-space-xs: 4px;
  --ga-space-sm: 8px;
  --ga-space-md: 12px;
  --ga-space-lg: 20px;
  --ga-space-xl: 30px;
  --ga-radius-action: 5px;
  --ga-radius-edge: 9px;
  --ga-radius-icon: 50%;
  --ga-border: 2px;
  --ga-shadow: 3px 3px 0 var(--ga-ink);
  --ga-fast: 130ms;
  --ga-action: 290ms;
  --ga-idle: 2000ms;
  --ga-ease: ease-out;
}
` + readFileSync(path.join(repo, 'harness/kits/style-packs/_shared/kit.css'), 'utf8');
}

function manifestFor(theme, config, pack, options) {
  const { en } = theme.locales;
  const palette = pack?.tokens.palette ?? theme.projectStyle.palette;
  const firstlook = Object.fromEntries(locales.map((lang) => [lang, { ...theme.firstlook[lang],
    about: [...new Set([theme.locales[lang].title, ...theme.firstlook[lang].about])] }]));
  return {
    id: options.id ?? theme.id, title: en.title, version: '0.1.0', pipeline: 2, template: 'soaring-race',
    genre: '3D cross-country soaring race', engine: '3d', entry: 'game/index.html', workflow: 'action-realtime',
    domain: config.domain, knowledgeGoal: trainingGoal, minutes: 3, platforms: ['desktop', 'phone'], orientation: 'any',
    viewport: { width: 1280, height: 800 },
    playtest: { maxSteps: Math.max(...config.days.map(({ ticks }) => ticks)) + 1, rollouts: 2, rolloutDepth: 8 },
    catalogue: { setting: theme.art.scenery, era: 'fictional-present', coreVerb: 'soar',
      layout: 'chase-course', paletteFamily: pack?.id ?? theme.projectStyle.id },
    look: { dimension: '3d', style: pack?.style ?? theme.projectStyle.style,
      stylisation: pack?.description.en ?? 'Clay contours and solid print colors in a 3D chase scene.',
      camera: 'Chase view above and behind the wing, looking along the lift course.',
      palette: Object.values(palette), conceit: theme.world },
    style: pack ? { pack: pack.id } : { source: 'project', palette: 'design/palette.json', artBible: 'design/art.md', fonts: [] },
    art: { line: 'open' },
    onboarding: { firstAction: 'faster' }, firstlook,
    anim: { cases: actions.filter((id) => id !== 'wait').map((action) => ({ id: 'flight-' + action, seed: 1,
      prefix: action === 'shallower' ? ['steeper'] : [], action })) },
    i18n: { default: 'zh-CN', locales, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: { version: 1, observationSpace, actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2, 3], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: 'cross-country-speed-to-fly', description: trainingGoal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['success', 'score', 'distance', 'stalls', 'minutesToSpare', 'beatRival'] },
        leakCheck: 'Move unseen lift events and change RNG while preserving the instruments and visible course.' }] },
  };
}

const rules = [
  ['K1', 'Bank and stall', 'A steeper bank raises the stall speed.',
    'Slow down further when banking hard.', 'From the same airspeed, compare sharp and shallow turns near stall speed.'],
  ['K2', 'Straight glide', 'Faster flight through sink can preserve altitude over distance.',
    'Use the same low target speed in sink and lift.', 'At the same wind, change vertical air and compare the minimizing target.'],
  ['K3', 'Lift', 'Bank in positive lift to build altitude for the next leg.',
    'Circle in sink or keep going straight through a useful column when the finish is short.',
    'At the same column entrance, compare circling with waiting in a straight line.'],
  ['K4', 'Arrival', 'A ridge can reduce the direct-glide margin even when the finish elevation is reachable.',
    'Use only the clearance at the finish line.', 'Change the ridge height with the seed and aircraft held fixed.'],
  ['K5', 'Visibility', 'A cloudless source can still lift the wing.',
    'Ignore a positive instrument when the sky is clear.', 'Change only the visibility flag and check equal physical lift and different cloud cues.'],
];
const knowledge = { version: 1, rules: rules.map(([id, section, statement, misconception, verification]) => ({
  id, section, statement, misconception, verification, kind: ['K1', 'K3'].includes(id) ? 'skill' : 'fact',
  sourceId: 'cup-rulebook', source: 'design/domain.md', accuracy: 'fictionalised', boundary: 'fictionalised',
  boundaryNote: 'Point-mass flight on one track with a cross-track orbit. The equipment and airflow values are fictional.',
  dependsOn: [],
})) };

const requirementsFor = (config) => ({
  version: 1, frozen: true,
  ruleSources: [{ id: 'cup-rulebook', publisher: 'Soaring Cup stewards', file: 'design/domain.md', version: '1',
    summary: 'Fictional aerodynamic, lift, timing and scoring rules for the circuits.', scope: 'public' }],
  requirements: [
    { id: 'R1', source: 'template', text: 'The tutorial speed input raises the speed target and advances the flight.',
      check: { kind: 'state', seed: 1, script: ['faster'], expect: 'st === "playing" && s.turn === 1 && s.vt === ' + (config.airframe.referenceSpeed + config.airframe.step) } },
    { id: 'R2', source: 'template', text: 'Flight controls and the finish goal fit the desktop and portrait phone in both locales.',
      check: { kind: 'visual' } },
    { id: 'R3', source: 'template', text: 'A replay of the same seed and controls produces the same scored flight.',
      check: { kind: 'play' } },
  ],
});

function capabilityCard(manifest, config) {
  return `# ${manifest.title}

${trainingGoal} This package uses the **${config.domain}** circuit table. The
[rulebook](design/domain.md) gives the model and its boundaries.

- **Actions.** Hold (\`wait\`, idle), higher/lower target speed (\`faster\`/\`slower\`),
  steeper/shallower bank (\`steeper\`/\`shallower\`). One action is two seconds;
  the four substeps are identical in browser and runner.
- **Observation.** Remaining distance, current clearance, speed, bank, vertical
  air and climb, wind, lift ceiling, finish margin, time, visible columns and
  landmarks, and the rival. The seed, future columns and their true strength
  remain outside the observation.
- **Reward.** Ten times the change in glide progress, plus one at a finish or
  minus one at a ground contact or timeout. The verifier returns outcome, score,
  best distance, stalls, minutes to spare and whether the player beat the rival.
  A finish scores 100 plus rounded minutes to spare and a 20-point race bonus;
  a loss scores 50 times the best fraction of the course, rounded.
- **Splits.** Train 100000–199999, held-out 400000–499999, showcase 700000–709999.
  The split label does not affect play. Wind jitter is generated from the task seed.
- **Baselines.** Uniform legal random and a published-polar policy using only the
  visible instrument and race values. The rival runs its own fixed policy.

| Difficulty | Route | Deadline | Release height |
| --- | ---: | ---: | ---: |
${config.days.map((day, i) => `| ${i} | ${day.goal / 1000} km | ${day.ticks * 2} s | ${day.release} m |`).join('\n')}

\`\`\`sh
node build-rules.mjs --check
${verifyCommands} env <copy>
${verifyCommands} arena <copy> --split heldout --n 8
\`\`\`
`;
}

export function soaringFiles(name, options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  if (options.id !== undefined && !slug.test(options.id)) throw new Error('Game ID must be a lowercase slug');
  if ([options.title, options.titleZh].some((title) => title !== undefined && !hasText(title))) throw new Error('Title must be nonempty');
  const themeFile = name === 'default' ? 'theme.json' : `themes/${name}/theme.json`;
  const theme = JSON.parse(read(themeFile));
  const config = JSON.parse(read(`rules/${name}.json`));
  validateConfig(config);
  validateTheme(theme, config);
  if (options.title) theme.locales.en.title = options.title;
  if (options.titleZh) theme.locales['zh-CN'].title = options.titleZh;
  if (options.style !== undefined) theme.pack = options.style || null;
  if (theme.pack && !slug.test(theme.pack)) throw new Error('Style must be a pack slug');
  const pack = theme.pack ? style(theme.pack) : null;
  if (pack && pack.dimension !== '3d') throw new Error('Soaring race needs a 3D style pack');
  if (!pack && (!slug.test(theme.projectStyle?.id ?? '') || !hasText(theme.projectStyle.style) ||
      !roles.every((role) => /^#[0-9a-f]{6}$/i.test(theme.projectStyle.palette?.[role])))) {
    throw new Error('Project style must define the ten semantic palette roles');
  }
  const kit = pack ? pinnedStyleFiles(repo, pack) : { files: { 'game/graybox.css': projectCss(theme.projectStyle) }, assets: [] };
  const manifest = manifestFor(theme, config, pack, options);
  const engineFiles = ['three.module.js', 'three.core.js', 'LICENSE'];
  const engineFile = (file) => readFileSync(path.join(repo, 'harness/kits/engine-templates/3d/renderer-min', file));
  const engine = { kind: 'reuse', author: 'three.js authors', license: 'MIT',
    url: 'https://github.com/mrdoob/three.js/releases/tag/r187', processing: 'esbuild minify from the bundled r187 modules' };
  const assets = engineFiles.map((file) => ({ path: 'three/' + file, kind: 'reference',
    source: { ...engine,
      sha256: createHash('sha256').update(engineFile(file)).digest('hex') } }));
  const library = {
    assets: [...kit.assets, ...assets],
    reuse: engineFiles.slice(0, 2).map((file) => ({ path: 'assets/three/' + file, licenseFile: 'assets/three/LICENSE',
      version: 'r187', source: engine })),
  };
  const html = readShared('index.html')
    .replace('<canvas aria-hidden="true"></canvas>', '<canvas id="flight" aria-hidden="true"></canvas>')
    .replace('      <div id="stats" data-ga-hud="critical"></div>',
      '      <div id="track" data-ga-hud="critical"></div>\n      <div id="stats" data-ga-hud="critical"></div>')
    .replace('    <div id="news"', '    <div id="cab" data-ga-hud></div>\n    <div id="news"')
    .replace('      <button type="button" class="ga-button" id="reset"></button>',
      '      <div id="course-picker"></div>\n      <button type="button" class="ga-button" id="reset"></button>');
  const domain = read('rules/domain.js');
  const themeView = { ...theme.art, render: options.style && pack ? (pack.id === 'toon-3d' ? 'cel' : 'faceted') : theme.art.render };
  const levels = { version: 1, sessionMinutes: 3, beats: phases.map((id, i) => ({
    id, kind: ['teach', 'practise', 'challenge', 'challenge', 'climax'][i], intendedDifficulty: [1, 2, 3, 4, 4][i],
    goal: trainingGoal, rules: ['K1', 'K2', 'K3', 'K4', 'K5'], newConcepts: i ? [] : [rules[0][2], rules[2][2]],
  })) };
  return {
    ...kit.files,
    ...Object.fromEntries(engineFiles.map((name) => ['game/assets/three/' + name, engineFile(name)])),
    ...Object.fromEntries(['shell.js', 'scene.js', 'scene.css'].map((name) => ['game/' + name, read('game/' + name)])),
    ...Object.fromEntries(['ga-kernel.js', 'shell.css', 'tutorial.css', 'sound.js'].map((file) => ['game/' + file, readShared(file)])),
    'ga.json': json(manifest), 'requirements.json': json(requirementsFor(config)), 'theme.json': json(theme),
    'design/art.md': read('design/art.md'), 'design/domain.md': read('design/domain.md'),
    'design/knowledge.json': json(knowledge), 'design/levels.json': json(levels),
    ...(!pack && { 'design/palette.json': json(theme.projectStyle.palette) }),
    'env-card.md': capabilityCard(manifest, config), 'build-rules.mjs': readShared('build-rules.mjs'),
    'game/index.html': pack ? html.replace('graybox.css" data-ga-graybox', 'style-pack/entry.css" data-ga-style') : html,
    'game/THIRD-PARTY-NOTICES.md': read('game/THIRD-PARTY-NOTICES.md'),
    'game/assets/manifest.json': json(library), 'game/art-settings.js': 'export default ' + json(themeView),
    'game/tutorial.mjs': readFileSync(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs'), 'utf8'),
    'game/rules.js': compileRules(config, '', domain), 'game/data/rules.json': json(config),
    'game/data/environment.source.txt': '', 'game/data/domain.source.txt': domain,
    'agents/informed.mjs': read('agents/informed.mjs'),
    ...Object.fromEntries(locales.map((lang) => ['game/i18n/' + lang + '.json', json(theme.locales[lang])])),
  };
}

function write(root, files) {
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

export function materializeSoaringRace(target, options = {}) {
  const files = soaringFiles(options.theme ?? 'default', options);
  target = path.resolve(target);
  if (existsSync(target)) throw new Error(target + ' already exists');
  mkdirSync(path.dirname(target), { recursive: true });
  const scratch = mkdtempSync(path.join(path.dirname(target), '.ga-soaring-'));
  try {
    write(scratch, files);
    publishDirectory(scratch, target);
    return target;
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [theme, target] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(theme)) {
    runTemplateBuildCommand('soaring-race', theme);
  } else if (theme && target) console.log(materializeSoaringRace(target, { theme }));
  else {
    console.error('Usage: node harness/kits/genre-templates/soaring-race/materialize.mjs <theme> <new-directory> | --sync-default | --check');
    process.exitCode = 2;
  }
}
