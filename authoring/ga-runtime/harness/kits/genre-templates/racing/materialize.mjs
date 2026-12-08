import { runTemplateBuildCommand } from '../registry.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { DRIVE, predict } from './rules/model.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const shared = (file) => read('../_shared/' + file);
const parse = (file) => JSON.parse(read(file));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const js = (value) => 'export default ' + json(value).trimEnd() + ';\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languages = ['zh-CN', 'en'];
const ids = Object.keys(DRIVE);
const keys = Object.fromEntries(ids.map((id, i) => [String(i + 1), id]));
const goal = 'Choose a racing line and entry speed for the visible corner, then redeploy recovered energy on straights.';
const sourceUrl = 'https://openstax.org/books/college-physics-2e/pages/6-3-centripetal-force';
const regenUrl = 'https://afdc.energy.gov/vehicles/how-do-all-electric-cars-work';

const integers = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, { type: 'integer' }]));
const object = (properties) => ({ type: 'object', properties });
const sector = object(integers('length radius wideLength wideRadius grip wet'));
const counters = integers('round speed charge elapsed limit penalty total');
const tutorial = { version: 1, goal: 'goal', steps: [
  { action: 'brake-inside', prompt: 'first', confirm: 'confirm' },
  { action: 'boost-inside', prompt: 'next', confirm: 'openingDone' },
] };

function validate(theme, cfg, pack, locales) {
  const int = (value, lo, hi) => Number.isInteger(value) && value >= lo && value <= hi;
  const nonempty = (str) => typeof str === 'string' && Boolean(str.trim());
  const hex = (str) => /^#[0-9a-f]{6}$/i.test(str);
  if (!slug.test(theme.id) || !nonempty(theme.world) || pack.dimension !== '2d' ||
      !['orchard', 'kiln', 'night'].includes(theme.art?.setting) ||
      !int(theme.art.course, 0, 2) || !hex(theme.art.car) || !hex(theme.art.mark) ||
      !languages.every((lang) => ['title', 'subtitle', 'surfaceDry', 'surfaceWet'].every((key) => nonempty(locales[lang][key])))) {
    throw new Error('Racing theme needs a slug, 2D pack, known art slots, and English and Chinese world copy.');
  }
  if (cfg.laps !== 2 || !int(cfg.browserTier, 0, 2) || !int(cfg.startSpeed, 18, 38) ||
      !int(cfg.referenceSectorMs, 1000, 10000) ||
      cfg.limits?.length !== 3 || !cfg.limits.every((limit, i) =>
        int(limit, 30000, 240000) && (!i || limit < cfg.limits[i - 1])) ||
      !cfg.conditions?.length || !cfg.conditions.every(({ chance, loss }) => int(chance, 0, 100) && int(loss, 0, 40)) ||
      cfg.track?.length !== 10 || !cfg.track.every((row) => {
        if (!Array.isArray(row) || row.length !== 5) return false;
        const [length, radius, wideLength, wideRadius, dryGrip] = row;
        return int(length, 30, 200) && (radius === 0 || int(radius, 20, 180)) &&
          int(wideLength, 1, 25) && (radius === 0 ? wideRadius === 0 : int(wideRadius, 5, 40)) &&
          int(dryGrip, 60, 120);
      })) throw new Error('Racing rules need two ten-sector laps, three descending target times, valid grip and line geometry.');
  const [length, radius, wideLength, wideRadius, grip] = cfg.track[0];
  const opening = { length, radius, wideLength, wideRadius, grip };
  if (!radius || cfg.track[1][1] !== 0 || !predict(opening, cfg.startSpeed, 0, 'brake-inside').regen ||
      !predict(opening, cfg.startSpeed, 0, 'drive-inside').slide) {
    throw new Error('The opening needs one clean regenerative inside brake, one tempting slide and a straight for boost.');
  }
}

export function racingFiles(name, options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  const theme = parse(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  const packId = options.style ?? theme.pack;
  if (!slug.test(packId) || !slug.test(options.id ?? theme.id)) throw new Error('ID and pack must be lowercase slugs');
  const cfg = { ...parse('rules/' + name + '.json'), family: 'racing' };
  const pack = parse('../../style-packs/' + packId + '/pack.json');
  const base = parse('game-copy.json');
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...base[lang], ...theme.locales[lang] }]));
  if (options.title !== undefined) locales.en.title = options.title;
  if (options.titleZh !== undefined) locales['zh-CN'].title = options.titleZh;
  validate(theme, cfg, pack, locales);

  const firstlook = Object.fromEntries(languages.map((lang) => {
    const copy = locales[lang];
    return [lang, {
      about: [copy.title, copy.subtitle],
      goal: [copy.goal.replace('{limitLabel}', (cfg.limits[cfg.browserTier] / 1000).toFixed(2))],
      firstAction: [copy.first], confirmed: [copy.confirm], nextAction: [copy.next],
    }];
  }));
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', pipeline: 2,
    engine: 'plain', genre: 'Racing', workflow: 'timing-arcade', template: 'racing',
    entry: 'game/index.html', domain: theme.world, knowledgeGoal: goal, minutes: 2,
    viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: '2d', stylisation: pack.description.en,
      camera: 'Elevated plan of the club circuit above an inset steering console.',
      palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code', staging: { cases: [
      { id: 'regenerative-brake', actor: 'kart', seed: 1, prefix: [], action: 'brake-inside' },
      { id: 'opening-slide', actor: 'kart', seed: 1, prefix: [], action: 'drive-inside' },
      { id: 'boost-straight', actor: 'kart', seed: 1, prefix: ['brake-inside'], action: 'boost-inside' },
    ] } }, style: { pack: pack.id },
    onboarding: { firstAction: tutorial.steps[0].action }, firstlook,
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    anim: { cases: ids.filter((id) => id !== 'coast').map((action) => ({
      id: action, seed: 1, prefix: action.startsWith('boost') || action === 'drive-wide' ? ['brake-inside'] : [], action,
    })) },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1,
      observationSpace: { ...object({ ...counters, sector, next: sector }), required: Object.keys(counters) },
      actionSpace: Object.fromEntries(ids.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: cfg.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: 'grip-aware-racing', description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'finish margin in ms', 'slide penalty in ms'] },
        leakCheck: 'Change the private forecast beyond the visible next sector and perturb the RNG. Current and next sector, legal actions and terminal verifier remain stable.' }],
    },
  };
  const requirements = {
    version: 1, frozen: true,
    requirements: [
      { id: 'R1', source: 'template',
        text: 'The marked inside brake takes the opening bend, recovers a boost charge and leaves the run active.',
        check: { kind: 'state', seed: 1, script: ['brake-inside'], expect: 'st === "playing" && s.turn === 1 && s.charge === 1 && s.bad === 0' } },
      { id: 'R2', source: 'template',
        text: 'Cross twenty ordered gates, read the timed result and restart the same seed.', check: { kind: 'play' } },
      { id: 'R3', source: 'template',
        text: 'The track and driver controls are legible in the selected visual treatment at both sizes.', check: { kind: 'visual' } },
    ],
    ruleSources: [
      { id: 'flat-cornering', publisher: 'OpenStax', url: sourceUrl, version: 'College Physics 2e',
        scope: 'public', summary: 'On an unbanked turn, static friction supplies the maximum centripetal force.' },
      { id: 'electric-regeneration', publisher: 'U.S. Department of Energy, Alternative Fuels Data Center',
        url: regenUrl, date: '2026-12-03', scope: 'public',
        summary: 'Certain electric traction motors act as generators during regenerative braking.' },
      { id: 'trial-regulations', publisher: 'Game-Anything Racing template authors', file: 'design/race-spec.md',
        version: '1', scope: 'public', summary: 'Two laps, boost tank, time penalties and finish adjudication.' },
    ],
  };
  const beats = [
    { id: 'opening', kind: 'teach', intendedDifficulty: 1, rules: ['K1', 'K2'], goal: 'Brake for the dry entry, use the recovered charge on the straight and take the next sweeper.' },
    { id: 'first-lap', kind: 'practise', intendedDifficulty: 2, rules: ['K1', 'K2', 'K3'], goal: 'Switch lines and pace as turn radius changes.' },
    { id: 'final-lap', kind: 'climax', intendedDifficulty: 4, rules: ['K1', 'K2', 'K3'], goal: 'Carry speed to the line through lower-grip late bends.' },
  ];
  const levels = { version: 1, beats, sessionMinutes: 2,
    turnPressure: { turnPath: ['round'], pressurePath: ['pressure'],
      checkpoints: [0, 6, 16].map((turn, i) => ({ turn, intendedDifficulty: beats[i].intendedDifficulty })) } };
  const environment = shared('environment.js');
  const model = read('rules/model.mjs');
  const domain = model.replace(/^export \{.*\};\n/m, '') + read('rules/domain.js');
  const { files, assets } = pinnedStyleFiles(repo, pack);
  const html = shared('index.html')
    .replace('href="graybox.css" data-ga-graybox', 'href="style-pack/entry.css" data-ga-style')
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-pack="' + pack.id + '">')
    .replace('<h1 data-ga-copy="title"></h1>', '<p class="site" data-ga-copy="subtitle"></p>\n      <h1 data-ga-copy="title"></h1>');
  return {
    ...files, 'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json(theme),
    'build-rules.mjs': shared('build-rules.mjs'), 'env-card.md': read('env-card.md'),
    'design/levels.json': json(levels),
    ...Object.fromEntries(['knowledge.json', 'race-spec.md', 'references.md', 'art.md'].map((file) => [
      'design/' + file, read('design/' + file),
    ])),
    'game/index.html': html, 'game/assets/manifest.json': json({ assets }),
    'game/rules.js': compileRules(cfg, environment, domain),
    'game/data/rules.json': json(cfg), 'game/data/environment.source.txt': environment, 'game/data/domain.source.txt': domain,
    'game/art-settings.js': js(theme.art), 'game/presentation.js': js({ tutorial, keys }),
    'game/tutorial.mjs': read('../../../skills/ga-ux-flow/kit/tutorial.mjs'),
    'agents/model.mjs': model,
    ...Object.fromEntries(['policy.mjs', 'informed.mjs'].map((file) => ['agents/' + file, read('agents/' + file)])),
    ...Object.fromEntries(['ga-kernel.js', 'draw.js', 'sound.js', 'shell.css', 'tutorial.css'].map((file) => [
      'game/' + file, shared(file),
    ])),
    ...Object.fromEntries(['scene.js', 'scene.css', 'world.js', 'shell.js'].map((file) => ['game/' + file, read('game/' + file)])),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}

// Keep the checked-in default directly playable. The repository builder owns
// atomic creation of fresh variants and exposes the CLI's template options.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [mode] = process.argv.slice(2);
  if (!['--sync-default', '--check-default'].includes(mode)) throw new Error('Use ' + ['--sync-default', '--check-default'].join(' or '));
  runTemplateBuildCommand('racing', mode);
}
