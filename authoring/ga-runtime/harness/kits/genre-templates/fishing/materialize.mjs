import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { compileRules } from '../_shared/build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const parse = (file) => JSON.parse(read(file));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const langs = ['zh-CN', 'en'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const actions = ['cast', 'wait', 'mend', 'strike', 'recast', 'reel', 'yield', 'spot-0', 'spot-1', 'bait-0', 'bait-1', 'depth-0', 'depth-1'];
const goal = 'Read the water, present the right rig and manage a hooked fish to a verified catch.';
const int = { type: 'integer' };
const ints = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, int]));
const array = (items) => ({ type: 'array', items });

const sourceRecords = [
  { id: 'texas-habitat', publisher: 'Texas Parks and Wildlife Department',
    url: 'https://tpwd.texas.gov/education/resources/aquatic-science/tas/chapters/chapter-13/',
    version: 'Texas Aquatic Science, chapter 13', scope: 'public', summary: 'Feeding signs, species habitat, structural cover, depth and bait selection.' },
  { id: 'survey-model', publisher: 'Game-Anything', file: 'design/rules.md', version: '1', scope: 'public',
    summary: 'Versioned bite windows, line and field survey model.' },
  { id: 'utah-line', publisher: 'Utah Division of Wildlife Resources',
    url: 'https://wildlife.utah.gov/blog/2023/09/07/learn-to-fish-casting-line-and-catching-fish',
    date: '2023-09-07', scope: 'public', summary: 'Set the hook, use the drag during runs and retrieve during pauses.' },
];

export function fishingFiles({ theme, config, id, title, titleZh }) {
  const pack = JSON.parse(readFileSync(path.join(repo, 'harness/kits/style-packs', theme.pack, 'pack.json'), 'utf8'));
  const sharedStyle = pinnedStyleFiles(repo, pack);
  const base = parse('copy.json');
  const locales = Object.fromEntries(langs.map((lang) => [lang, { ...base[lang], ...theme.locales[lang] }]));
  if (title) locales.en.title = title;
  if (titleZh) locales['zh-CN'].title = titleZh;
  const firstlook = Object.fromEntries(langs.map((lang) => {
    const copy = locales[lang];
    const lines = lang === 'en'
      ? ['Fishing', 'Cast the line at the rings', 'Guide the float straight']
      : ['钓鱼', '朝水纹抛竿', '把浮漂带直'];
    return [lang, {
      about: [copy.title, lines[0]],
      goal: [copy.goal.replace('{target}', config.targets[config.browserTier])],
      firstAction: [copy.first, copy.cast, lines[1]],
      confirmed: [copy.confirm],
      nextAction: [copy.next, copy.mend, lines[2]],
    }];
  }));
  const opening = ['cast', 'mend', 'wait', 'strike'];
  const retrieve = ['cast', 'recast'];
  const otherSpot = 'spot-' + config.sites.indexOf(1);
  const homeSpot = 'spot-' + config.sites.indexOf(0);
  const motionCases = [
    { id: 'cast-to-the-rings', seed: 1, prefix: [], action: 'cast' },
    { id: 'guide-the-drift', seed: 1, prefix: ['cast'], action: 'mend' },
    { id: 'retrieve-the-float', seed: 1, prefix: ['cast'], action: 'recast' },
    { id: 'set-on-the-dive', seed: 1, prefix: opening.slice(0, -1), action: 'strike' },
    { id: 'give-line-on-a-run', seed: 1, prefix: opening, action: 'yield' },
    { id: 'take-line-in-a-lull', seed: 1, prefix: [...opening, 'yield'], action: 'reel' },
    { id: 'move-to-deep-cover', seed: 1, prefix: retrieve, action: otherSpot },
    { id: 'return-to-the-margin', seed: 1, prefix: [...retrieve, otherSpot], action: homeSpot },
    { id: 'bait-with-shad', seed: 1, prefix: retrieve, action: 'bait-1' },
    { id: 'bait-with-cricket', seed: 1, prefix: [...retrieve, 'bait-1'], action: 'bait-0' },
    { id: 'lengthen-the-rig', seed: 1, prefix: retrieve, action: 'depth-1' },
    { id: 'shorten-the-rig', seed: 1, prefix: [...retrieve, 'depth-1'], action: 'depth-0' },
  ];
  const manifest = {
    id: id ?? theme.id, title: locales.en.title, version: '0.1.0', engine: 'plain', genre: 'Fishing',
    template: 'fishing', pipeline: 2, workflow: 'system-sandbox', entry: 'game/index.html', minutes: 3,
    domain: 'Freshwater habitat and float fishing', knowledgeGoal: goal,
    viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, stylisation: pack.description.en,
      camera: 'Across a reservoir from the stern, low shore and a float in the foreground.',
      palette: Object.values(theme.art).slice(1), conceit: theme.world },
    art: { line: 'code', staging: { cases: motionCases.filter(({ action }) => ['cast', 'strike', 'reel'].includes(action))
      .map((row) => ({ ...row, actor: 'rig' })) } },
    style: { pack: pack.id },
    onboarding: { firstAction: 'cast' }, firstlook,
    anim: { cases: motionCases },
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n',
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1,
      observationSpace: { type: 'object', properties: { ...ints('round good bad target spot bait depth casts weather tension distance pull lineLimit'),
        mode: { enum: ['ready', 'drift', 'nibble', 'bite', 'fight'] },
        light: { enum: ['soft', 'glare', 'fading'] },
        notice: { type: 'string' }, loaner: { type: 'boolean' }, counts: array(int),
        catchLog: array({ type: 'object', properties: ints('fish size spot') }),
      } },
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: 'rig-and-tension', description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'qualified catches'] },
        leakCheck: 'Change future encounter cards and RNG while preserving the current visible cues.' }],
    },
  };
  const requirements = { version: 1, frozen: true, ruleSources: sourceRecords, requirements: [
    { id: 'R1', source: 'template', text: 'Casting moves the float onto the water. Guiding the float through the first drift reveals a twitch.',
      check: { kind: 'state', seed: 1, script: ['cast', 'mend'], expect: 'st === "playing" && s.mode === "nibble" && s.good === 0' } },
    { id: 'R2', source: 'domain', text: 'The same hooked fish snaps the line when reeled against the opening run.',
      check: { kind: 'state', seed: 1, script: [...opening, 'reel'], expect: 's.notice === "snapped" && s.good === 0' } },
    { id: 'R3', source: 'domain', text: 'Yielding to the run leaves enough line to reel in the fish in two lulls.',
      check: { kind: 'state', seed: 1, script: [...opening, 'yield', 'reel', 'reel'],
        expect: 's.notice === "landed" && s.catchLog[0].fish === 0 && s.good === 1' } },
  ] };
  const common = read('game/data/environment.source.txt');
  const domain = read('rules/domain.js');
  return {
    ...sharedStyle.files,
    'ga.json': json(manifest),
    'requirements.json': json(requirements),
    'theme.json': json(theme),
    'env-card.md': read('env-card.md'),
    'build-rules.mjs': read('build-rules.mjs'),
    ...Object.fromEntries(['levels.json', 'knowledge.json', 'rules.md', 'references.md'].map((file) => ['design/' + file, read('design/' + file)])),
    ...Object.fromEntries(['shell.js', 'shell.css', 'tutorial.mjs', 'tutorial.css', 'scene.js', 'scene.css', 'water.js',
      'sound.js', 'draw.js', 'ga-kernel.js', 'presentation.js'].map((file) => ['game/' + file, read('game/' + file)])),
    'game/index.html': read('game/index.html').replace(/data-pack="[^"]+"/, 'data-pack="' + pack.id + '"'),
    'game/assets/manifest.json': json({ assets: sharedStyle.assets,
      provenance: 'Original water, shoreline, boat and fish in game/water.js and game/scene.js. Sound is synthesized.' }),
    'game/data/rules.json': json(config),
    'game/data/environment.source.txt': common,
    'game/data/domain.source.txt': domain,
    'game/rules.js': compileRules(config, common, domain),
    'game/art-settings.js': 'export default ' + json(theme.art).trimEnd() + ';\n',
    ...Object.fromEntries(langs.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
    'agents/informed.mjs': read('agents/informed.mjs'),
  };
}

function validateTheme(theme, config) {
  const nonempty = (text) => typeof text === 'string' && Boolean(text.trim());
  const positive = (value) => Number.isSafeInteger(value) && value > 0;
  const triple = (list) => list?.length === 3 && list.every(positive);
  const pair = (list, valid) => list?.length === 2 && list.every(valid);
  const themeKeys = ['title', 'site0', 'site1', 'cue0', 'cue1'];
  if (!slug.test(theme.id) || !slug.test(theme.pack) || !nonempty(theme.world) ||
    !['willow', 'dam', 'lantern'].includes(theme.art?.site) ||
    !langs.every((lang) => themeKeys.every((key) => nonempty(theme.locales?.[lang]?.[key])))) {
    throw new Error('A fishing theme needs a slug, supported world art and en/zh-CN site copy');
  }
  if (!positive(config.rounds) || !positive(config.loanerTicks) ||
    ![0, 1, 2].includes(config.browserTier) ||
    !pair(config.beats, positive) || config.beats[0] >= config.beats[1] ||
    config.beats[1] >= Math.min(config.rounds, config.loanerTicks) ||
    !pair(config.sites, (value) => value === 0 || value === 1) || config.sites[0] === config.sites[1] ||
    !pair(config.shelter, (value) => [0, 1, 2].includes(value)) ||
    !triple(config.targets) || config.targets[0] < 2 ||
    !triple(config.lineLimit) || !pair(config.distances, (value) => positive(value) && value >= 2) ||
    !pair(config.sizeBase, positive) || !pair(config.startTension, positive) ||
    !config.fights?.length || !config.fights.every((fight) => fight.length >= 2 && fight.every(Number.isSafeInteger))) {
    throw new Error('Fishing rules need two distinct habitats, three viable tiers and finite fight patterns');
  }
}

export function filesForFishing(name, options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  const theme = parse(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  if (options.style && options.style !== theme.pack) {
    throw new Error('Fishing theme "' + name + '" is drawn for the ' + theme.pack + ' style pack');
  }
  const config = { ...parse('rules/' + name + '.json'), family: 'fishing' };
  validateTheme(theme, config);
  return fishingFiles({ ...options, theme, config });
}

function write(rootDir, files) {
  for (const [name, body] of Object.entries(files)) {
    const destination = path.join(rootDir, name);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, body);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [name, output] = process.argv.slice(2);
  if (['--sync-default'].includes(name)) {
    runTemplateBuildCommand('fishing', name);
  } else {
    if (!name || !output) throw new Error('Usage: materialize.mjs <theme> <new-directory> | --sync-default');
    const files = filesForFishing(name);
    const destination = path.resolve(output);
    if (existsSync(destination)) throw new Error(destination + ' already exists');
    mkdirSync(path.dirname(destination), { recursive: true });
    const staging = mkdtempSync(path.join(path.dirname(destination), '.fishing-'));
    try {
      write(staging, files);
      publishDirectory(staging, destination);
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
    console.log(destination);
  }
}
