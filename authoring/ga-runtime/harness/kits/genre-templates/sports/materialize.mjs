import { runTemplateBuildCommand } from '../registry.mjs';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { compileRules, validateRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = path.resolve(root, '../../../..');
const read = (file) => readFileSync(path.join(root, file));
const parse = (file) => JSON.parse(read(file));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languages = ['zh-CN', 'en'];
const actions = ['draw-center', 'draw-left', 'draw-right', 'take-center', 'take-left', 'take-right', 'sweep', 'sweep-hard', 'wait'];
const capability = 'placement-under-sweep-budget';
const goal = 'Place counting rocks and displace opposition while conserving sweep energy for later deliveries.';
const integer = { type: 'integer' };
const object = (properties) => ({ type: 'object', properties });
const ints = (...names) => Object.fromEntries(names.map((key) => [key, integer]));
const gameSources = ['index.html', 'shell.css', 'shell.js', 'scene.css', 'scene.js', 'draw.js',
  'sound.js', 'ga-kernel.js', 'tutorial.css', 'tutorial.mjs', 'presentation.js'];
const designSources = ['knowledge.json', 'levels.json', 'references.md', 'art.md', 'club-rules.md', 'concept.md'];

export function sportsFiles(name = 'default', options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  const theme = parse(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  const config = validateRules(parse('rules/' + name + '.json'));
  const packId = options.style || theme.pack;
  if (!slug.test(packId) || !slug.test(options.id ?? theme.id)) throw new Error('Style and game ID must be lower-case slugs');
  const pack = JSON.parse(readFileSync(path.join(repo, 'harness/kits/style-packs', packId, 'pack.json')));
  if (pack.dimension !== '2d' || !pack.engines.includes('plain')) throw new Error('Sports needs a plain Canvas 2D style');
  const optionsTitles = { en: options.title, 'zh-CN': options.titleZh };
  for (const title of Object.values(optionsTitles)) {
    if (title !== undefined && (typeof title !== 'string' || !title.trim())) throw new Error('Title must be nonempty');
  }
  const common = parse('copy.json');
  const locales = Object.fromEntries(languages.map((lang) => {
    const copy = { ...common[lang], ...theme.locales[lang] };
    copy.title = optionsTitles[lang] ?? copy.title;
    if (![copy.title, copy.venue, copy.teamYou, copy.teamRival].every((value) => typeof value === 'string' && value.trim())) {
      throw new Error('Sports needs a title, venue and both team names in ' + lang);
    }
    copy.subtitle = copy.venue;
    return [lang, copy];
  }));
  const builtTheme = { ...theme, pack: pack.id, locales: Object.fromEntries(languages.map((lang) =>
    [lang, { ...theme.locales[lang], title: locales[lang].title }])) };
  const firstlook = Object.fromEntries(languages.map((lang) => {
    const t = locales[lang];
    return [lang, { about: [t.title, t.about, t.subtitle], goal: [t.goal],
      firstAction: [t.first, t.firstAction], confirmed: [t.confirm], nextAction: [t.next, t.nextAction] }];
  }));
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, subtitle: locales.en.subtitle, version: '0.1.0',
    template: 'sports', pipeline: 2, engine: 'plain', genre: { en: 'Sports', 'zh-CN': '体育' },
    workflow: 'sports-match', entry: 'game/index.html', domain: 'curling',
    knowledgeGoal: goal, minutes: 2, viewport: { width: 1280, height: 800 },
    catalogue: { setting: theme.world, era: 'contemporary', coreVerb: 'curling-delivery',
      layout: 'rink-from-the-stands', paletteFamily: pack.id },
    look: { style: pack.style, dimension: '2d', stylisation: pack.description.en,
      camera: 'Elevated fixed camera from the stands, with the near delivery lanes and far rings in the same shot.',
      palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code' }, style: { pack: pack.id }, stylePackFidelity: true,
    anim: { cases: [
      ...actions.slice(0, 3).map((id) => ({ id, seed: 1, prefix: [], action: id })),
      ...actions.slice(3, 6).map((id) => ({ id, seed: 1, prefix: ['draw-center', 'sweep-hard'], action: id })),
      ...actions.slice(6, 8).map((id) => ({ id, seed: 1, prefix: ['draw-center'], action: id })),
    ] },
    onboarding: { firstAction: 'draw-center' }, firstlook,
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1,
      observationSpace: object({
        ...ints('round', 'good', 'bad', 'target', 'energy', 'hammer', 'throws', 'remaining'),
        mode: { enum: ['aim', 'brush', 'measure'] }, ice: object(ints('speed', 'turn', 'curl')),
        stones: { type: 'array', items: object(ints('id', 'team', 'x', 'y')) },
        selected: object({ id: { type: 'string' }, type: { type: 'string' }, lane: integer }),
      }),
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['match won', 'point differential'] },
        leakCheck: 'Change future rink sets, rival aim errors and RNG while retaining current positions and legal moves.' }],
    },
  };
  const { files: styleFiles, assets } = pinnedStyleFiles(repo, pack);
  const domain = read('rules/domain.js').toString();
  const environment = '  // Curling stages and two-sided scoring are defined by this family.\n';
  const gameFiles = Object.fromEntries(gameSources.map((file) => ['game/' + file, read('game/' + file)]));
  const designFiles = Object.fromEntries(designSources.map((file) => ['design/' + file, read('design/' + file)]));
  return {
    ...gameFiles, ...designFiles, ...styleFiles,
    'game/rules.js': compileRules(config, environment, domain),
    'game/data/rules.json': json(config),
    'game/data/environment.source.txt': environment,
    'game/data/domain.source.txt': domain,
    'game/art-settings.js': 'export default ' + json({ ...theme.art, pack: pack.id }),
    'game/assets/manifest.json': json({ assets }),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    'agents/informed.mjs': read('agents/informed.mjs'), 'agents/policy.mjs': read('agents/policy.mjs'),
    'theme.json': json(builtTheme),
    'ga.json': json(manifest), 'requirements.json': read('requirements.json'),
    'build-rules.mjs': read('build-rules.mjs'),
    'env-card.md': read('env-card.md').toString().replace('# Last Rock Social', '# ' + manifest.title),
  };
}

function writeFiles(dest, files) {
  for (const [file, value] of Object.entries(files)) {
    const target = path.join(dest, file);
    const bytes = Buffer.from(value);
    if (existsSync(target) && readFileSync(target).equals(bytes)) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
}

function create(dest, files) {
  const target = path.resolve(dest);
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.sports-'));
  try {
    writeFiles(staging, files);
    publishDirectory(staging, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return target;
}

if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [name, dest] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(name)) {
    runTemplateBuildCommand('sports', name);
  } else if (name && dest) {
    console.log(create(dest, sportsFiles(name)));
  } else {
    console.error('Usage: node harness/kits/genre-templates/sports/materialize.mjs <theme> <new-directory> | --sync-default | --check');
    process.exitCode = 2;
  }
}
