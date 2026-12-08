import { readFileSync } from 'node:fs';
import path from 'node:path';

const langs = ['zh-CN', 'en'];
const low = 'road-low', high = 'road-ridge', homes = 'zone-homes', basin = 'zone-basin', wait = 'wait';
const options = [low, high, homes, basin, wait];
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const integers = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, { type: 'integer' }]));
const object = (properties) => ({ type: 'object', properties });
const capability = 'seasonal-network-planning';
const goal = 'Plan housing, working road access and upstream storm storage within a seasonal budget.';
const camera = 'Overhead two-route borough, with a depot, one cut-off crossing and eight buildable lots.';

function validate(theme, config, pack) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id ?? '') || !text(theme.world) ||
      !langs.every((lang) => ['title', 'subtitle', 'first', 'confirm', 'next'].every((key) => text(theme.locales?.[lang]?.[key])))) {
    throw new Error('City builder needs a package slug, world and five theme strings in each locale');
  }
  if (!['2d', '2.5d'].includes(pack?.dimension)) throw new Error('City builder needs a 2D or 2.5D pack');
  if (!['water', 'road', 'roof', 'secondRoof', 'lamp'].every((key) => /^#[a-f0-9]{6}$/i.test(theme.art?.[key] ?? '')) ||
      !['grove', 'fir'].includes(theme.art?.trees)) throw new Error('City builder needs five hex art colors and a tree slot');
  const weather = config.rain;
  const sites = config.sites;
  const bills = config.upkeep;
  const pairs = [config.roadRunoff, config.zoneCost];
  if (config.rounds !== 8 || !int(config.browserTier, 0, 2) || !int(config.basinFrom, 1, 4) ||
      weather?.length !== 8 || weather.some((range) => range.length !== 2 || !int(range[0], 1, 9) || !int(range[1], range[0], 9)) ||
      sites?.length !== 8 || sites.some((site) => site.length !== 4 ||
        !int(site[0], 0, 2) || !int(site[1], 1, 20) || !int(site[2], site[1] + 1, 25) || !int(site[3], 3, 240)) ||
      pairs.some((pair) => pair?.length !== 2 || pair.some((n) => !int(n, 1, 25))) ||
      bills?.length !== 3 || bills.some((n) => !int(n, 0, 25)) ||
      !['baseRunoff', 'roofRunoff', 'grant', 'taxDivisor', 'room', 'growth', 'departure'].every((key) => int(config[key], 1, 25)) ||
      config.growth > config.room || config.tiers?.length !== 3 ||
      config.tiers.some(({ budget, limit, target, reserve }) =>
        !int(budget, sites[0][1] + config.zoneCost[0], 500) || !int(limit, 1, 240) ||
        !int(target, 1, config.rounds * config.room) || !int(reserve, 0, budget))) {
    throw new Error('City builder rules need eight sites and storm ranges, a basin permit, positive cost and runoff data, and three reachable tier signatures');
  }
}

function animationCases(basinFrom) {
  const built = [low, homes, wait];
  const cases = [];
  const add = (phase, action, prefix) => cases.push({ id: phase + '-' + action, seed: 1, prefix, action });
  for (const [phase, round] of [['opening', 0], ['growth', 1], ['peak', 5]]) {
    const prefix = Array.from({ length: round }, () => built).flat();
    for (const road of [low, high]) add(phase, road, prefix);
    add(phase, homes, [...prefix, low]);
    if (phase !== 'opening') add(phase, basin, [
      ...Array.from({ length: Math.max(round, basinFrom) }, () => built).flat(), low,
    ]);
  }
  return cases;
}

export function cityBuilderFiles(root, config, theme, opts, styleFiles, { compile, readShared }) {
  const read = (name) => readFileSync(path.join(root, name), 'utf8');
  const commonCopy = JSON.parse(read('copy.json'));
  if (!text(theme.pack)) throw new Error('Choose a city builder style pack');
  const { pack, css, look } = styleFiles(theme, { title: 'City Builder', camera });
  validate(theme, config, pack);
  const titleByLang = { en: opts.title, 'zh-CN': opts.titleZh };
  const locales = Object.fromEntries(langs.map((lang) => {
    const local = { ...commonCopy[lang], ...theme.locales[lang] };
    if (titleByLang[lang]) local.title = titleByLang[lang];
    return [lang, local];
  }));
  const browser = config.tiers[config.browserTier];
  const forecast = (copy) => copy.replace('{target}', browser.target).replace('{reserve}', browser.reserve);
  const contract = {
    id: opts.id ?? theme.id,
    title: locales.en.title,
    description: locales['zh-CN'].subtitle,
    version: '0.1.0',
    pipeline: 2,
    template: 'city-builder',
    engine: 'plain',
    genre: 'City Builder',
    workflow: 'management-sim',
    entry: 'game/index.html',
    domain: theme.world,
    knowledgeGoal: goal,
    minutes: 3,
    viewport: { width: 1280, height: 800 },
    look,
    art: { line: 'code', staging: { cases: [
      { id: 'first-road', seed: 1, prefix: [], actor: 'surveyor', action: low },
      { id: 'first-homes', seed: 1, prefix: [low], actor: 'surveyor', action: homes },
      { id: 'first-delivery', seed: 1, prefix: [low, homes], actor: 'surveyor', action: wait },
    ] } },
    templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: low },
    firstlook: Object.fromEntries(langs.map((lang) => {
      const local = locales[lang];
      return [lang, {
        about: [local.subtitle], goal: [forecast(local.goal)], firstAction: [local.first],
        confirmed: [local.confirm], nextAction: [local.next],
      }];
    })),
    anim: { cases: animationCases(config.basinFrom) },
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1,
      observationSpace: object({
        ...integers('round good bad target cash stage plot rain peak limit reserve paved storage pressure flood floodLast upkeep income totalHomes tier lostTotal highCount lowCount movesIn movesOut forecastFlood basinAllowed'),
        lots: { type: 'array', minItems: 8, maxItems: 8,
          items: object(integers('ground lowCost highCost storage road use people supplied opened')) },
      }),
      actionSpace: Object.fromEntries(options.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'supplied households', 'cash'] },
        leakCheck: 'Change unrevealed weather, permit order and RNG without changing current visible data.' }],
    },
    runCard: { copy: {
      en: { title: locales.en.title, description: 'Supply a growing town through an eight-season storm cycle.',
        success: 'Towns supplied', policies: {
          random: 'Samples legal road, zoning and wait actions.',
          informed: 'Tests budget and water capacity against the forecast rain range.',
        } },
      'zh-CN': { title: locales['zh-CN'].title, description: '八季之内建街区，让补给车过得了最后的暴雨。',
        success: '达标小镇', policies: { random: '随机修路、划区或等到下季。', informed: '按雨量预报估算蓄水和开支。' } },
    } },
  };
  const phoneCSS = theme.compactPhone ? `
@media (max-width: 679px) {
  html[data-pack="cozy-pixel"] .ga-tutorial__prompt { padding: 4px 8px; }
}
@media (max-width: 359px) {
  html[data-pack="cozy-pixel"] #stats .measure { padding-block: 2px; border-width: 2px; }
}
` : '';
  const domain = read('rules/domain.js');
  const common = readShared('environment.js');
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: low, prompt: 'first', confirm: 'confirm' },
    { action: homes, prompt: 'next', confirm: 'openingDone' },
  ] };
  const shipped = [
    'requirements.json', 'env-card.md', 'design/knowledge.json', 'design/charter.md',
    'design/art.md', 'design/design.md', 'design/levels.json', 'design/references.md',
    'agents/informed.mjs', 'agents/policy.mjs', 'game/index.html', 'game/scene.js',
    'game/scene.css', 'game/tutorial.mjs', 'game/assets/manifest.json', 'rules/check.mjs',
  ];
  return {
    ...Object.fromEntries(shipped.map((name) => [name, read(name)])),
    ...Object.fromEntries(['ga-kernel.js', 'shell.js', 'shell.css', 'tutorial.css', 'sound.js', 'draw.js', 'cast.js'].map((name) => ['game/' + name, readShared(name)])),
    'build-rules.mjs': readShared('build-rules.mjs'),
    'ga.json': json(contract),
    'theme.json': json(theme),
    'game/graybox.css': css + phoneCSS,
    'game/presentation.js': 'export default ' + JSON.stringify({ tutorial }) + ';\n',
    'game/art-settings.js': 'export default ' + JSON.stringify(theme.art) + ';\n',
    'game/data/rules.json': json(config),
    'game/data/environment.source.txt': common,
    'game/data/domain.source.txt': domain,
    'game/rules.js': compile(config, common, domain),
    'game/index.html': read('game/index.html').replace(/<html lang="zh-CN"(?: data-pack="[^"]*")?>/, '<html lang="zh-CN" data-pack="' + pack.id + '">'),
    ...Object.fromEntries(langs.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}
