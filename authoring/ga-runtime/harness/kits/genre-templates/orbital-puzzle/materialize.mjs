import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { validateRules } from './rules/validate.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = path.resolve(root, '../../../..');
const languages = ['zh-CN', 'en'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (value) => typeof value === 'string' && value.trim();
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const load = (name) => JSON.parse(read(name));
const shared = (name) => read('../_shared/' + name);

function validateTheme(theme, rules, pack) {
  if (!slug.test(theme.id ?? '') || !text(theme.world) || !text(theme.camera) || pack.dimension !== '2d' ||
      !pack.engines?.includes('plain') || !['basin', 'greenhouse', 'archive'].includes(theme.art?.terrain) ||
      !['lantern', 'seed', 'reel'].includes(theme.art?.craft)) {
    throw new Error('Theme needs a title slug, world, camera, supported 2D pack and valid art slots');
  }
  for (const lang of languages) {
    const locale = theme.locales?.[lang];
    if (!locale || !['title', 'goal', 'core', 'skiff', 'load', 'win', 'reentry'].every((key) => text(locale[key])) ||
        !rules.campaign.stations.every(({ id }) => text(locale.stations?.[id]))) {
      throw new Error('Theme needs complete game and station text for ' + lang);
    }
  }
}

export function orbitalFiles(name = 'default', options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  if (options.id !== undefined && !slug.test(options.id)) throw new Error('Game ID must be a lowercase slug');
  if ([options.title, options.titleZh].some((value) => value !== undefined && !text(value))) {
    throw new Error('Title must be nonempty');
  }
  const theme = load(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  if (options.style !== undefined) theme.pack = options.style;
  if (!slug.test(theme.pack ?? '')) throw new Error('Style must be a pack slug');
  const rules = validateRules(load('rules/' + name + '.json'));
  const pack = load('../../style-packs/' + theme.pack + '/pack.json');
  validateTheme(theme, rules, pack);
  const kit = pinnedStyleFiles(repo, pack);
  const common = load('copy.json');
  const total = rules.campaign.legs.length;
  const locales = Object.fromEntries(languages.map((lang) => [lang, {
    ...common[lang], ...theme.locales[lang], subtitle: theme.locales[lang].goal.replaceAll('{total}', total),
  }]));
  if (options.title) locales.en.title = options.title;
  if (options.titleZh) locales['zh-CN'].title = options.titleZh;
  const env = load('agents/env.json');
  env.observationSpace.properties.targetRadius = {
    type: 'number', minimum: rules.physics.hazardRadius, maximum: rules.physics.maxRadius,
  };
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: 'burn-pro-200', prompt: 'first', confirm: 'confirm' },
    { action: 'burn-pro-50', prompt: 'next', confirm: 'openingDone' },
  ] };
  const knowledge = load('design/knowledge.json');
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', template: rules.family,
    genre: 'Orbital delivery puzzle', workflow: 'system-sandbox', engine: 'plain', entry: 'game/index.html',
    domain: theme.world, knowledgeGoal: knowledge.goal, minutes: 9,
    viewport: { width: 1280, height: 800 }, platforms: ['desktop', 'phone'], orientation: 'any',
    look: { dimension: '2d', style: pack.style, stylisation: pack.description.en,
      camera: theme.camera, palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code' }, style: { pack: pack.id },
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    onboarding: { firstAction: tutorial.steps[0].action },
    firstlook: Object.fromEntries(languages.map((lang) => {
      const c = locales[lang];
      return [lang, { about: [c.title, c.skiff], goal: [c.subtitle],
        firstAction: [c.first, '+200'], confirmed: [c.confirm], nextAction: [c.next, '+50'] }];
    })),
    anim: { cases: ['burn-pro-200', 'burn-pro-50', 'coast'].map((action, i, moves) =>
      ({ id: 'opening-' + action, seed: 1, prefix: moves.slice(0, i), action })) },
    perf: { seed: 1, actions: ['burn-pro-200', 'burn-pro-50', 'coast'] },
    baselines: { informed: 'agents/informed.mjs' }, env,
  };
  const requirements = { version: 1, frozen: true,
    ruleSources: [{ id: 'carrier-field', publisher: 'Template authors', file: 'design/field-spec.md',
      version: '1', scope: 'public', summary: 'Point-field motion, transfer timing, fuel and capture for the fictional domains.' }],
    requirements: [
    { id: 'R1', source: 'template', text: 'The first burn advances one turn, consumes fuel and stretches the flight path.',
      check: { kind: 'state', seed: 1, script: ['burn-pro-200'],
        expect: 'st === "playing" && s.turn === 1 && s.fuel < s.fuel0 && s.ev[0].kind === "burn" && s.ev[0].ra > Math.hypot(s.tug.x, s.tug.y) + 150' } },
    { id: 'R2', source: 'template',
      text: 'Delivery goal, tutorial, chart, controls and results are legible in both languages and both form factors.',
      check: { kind: 'visual' } },
  ] };
  const levels = { version: 1, sessionMinutes: 9, beats: rules.campaign.legs.map(({ id }, i, all) => ({
    id, kind: i < 2 ? 'teach' : i === all.length - 1 ? 'climax' : 'practise',
    intendedDifficulty: Math.min(5, 1 + i), rules: i === 1 ? ['K3', 'K5', 'K7', 'K8'] : ['K1', 'K2', 'K4', 'K6', 'K7', 'K8'],
    newConcepts: i === 0 ? ['Size a tangential burn.'] : i === 1 ? ['A lower route catches up.'] : [], goal: knowledge.goal,
  })) };
  const domain = read('rules/domain.js');
  return {
    ...kit.files,
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json(theme),
    'design/knowledge.json': json(knowledge), 'design/levels.json': json(levels),
    'design/field-spec.md': read('design/field-spec.md'), 'design/art.md': read('design/art.md'),
    'env-card.md': '# ' + manifest.title + '\n\n' + read('design/env.md'),
    'build-rules.mjs': "import { validateRules } from './rules/validate.mjs';\n" +
      shared('build-rules.mjs').replace("JSON.parse(read('./game/data/rules.json'))",
        "validateRules(JSON.parse(read('./game/data/rules.json')))"),
    'rules/validate.mjs': read('rules/validate.mjs'),
    'game/index.html': read('game/index.html'),
    'game/assets/manifest.json': json({ assets: kit.assets }),
    'game/presentation.js': 'export default ' + json({ tutorial, art: theme.art }),
    'game/data/rules.json': json(rules),
    'game/data/environment.source.txt': '',
    'game/data/domain.source.txt': domain,
    'game/rules.js': compileRules(rules, '', domain),
    'game/tutorial.mjs': read('../../../skills/ga-ux-flow/kit/tutorial.mjs'),
    ...Object.fromEntries(['ga-kernel.js', 'shell.css', 'tutorial.css', 'sound.js'].map((file) => ['game/' + file, shared(file)])),
    ...Object.fromEntries(['shell.js', 'scene.js', 'scene.css'].map((file) => ['game/' + file, read('game/' + file)])),
    'agents/informed.mjs': read('agents/informed.mjs'),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}

function write(dir, files) {
  for (const [name, contents] of Object.entries(files)) {
    const target = path.join(dir, name);
    const bytes = Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
    if (existsSync(target) && bytes.equals(readFileSync(target))) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
}

export function materializeOrbital(target, options = {}) {
  const dest = path.resolve(target);
  const files = orbitalFiles(options.theme ?? 'default', options);
  if (existsSync(dest)) throw new Error('Destination exists: ' + dest);
  mkdirSync(path.dirname(dest), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(dest), '.orbital-'));
  try {
    write(staging, files);
    publishDirectory(staging, dest);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return dest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [theme, dest] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(theme)) {
    runTemplateBuildCommand('orbital-puzzle', theme);
  } else if (theme && dest) console.log(materializeOrbital(dest, { theme }));
  else throw new Error('Usage: materialize.mjs <theme> <new-directory> | --sync-default | --check');
}
