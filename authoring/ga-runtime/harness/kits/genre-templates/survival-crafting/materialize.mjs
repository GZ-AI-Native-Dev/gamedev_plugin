import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { chooseAction } from './agents/policy.mjs';

export const survivalTemplate = 'survival-crafting';

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const actions = ['wood', 'fiber', 'haul', 'screen', 'mat', 'stoke', 'wait'];
const locales = ['zh-CN', 'en'];
const integer = { type: 'integer' };
const capability = 'forecast-resource-planning';
const goal = 'Gather scarce materials and choose where to block heat loss before each colder night.';
const sourceUrl = 'https://openstax.org/books/university-physics-volume-2/pages/1-6-mechanisms-of-heat-transfer';

function validate(config, theme) {
  const natural = (value) => Number.isSafeInteger(value) && value >= 0;
  const vector = (values, count, check = natural) => Array.isArray(values) &&
    values.length === count && values.every(check);
  const positive = (value) => natural(value) && value > 0;
  if (config.rounds !== 6 || ![0, 1, 2].includes(config.browserTier) ||
    !vector(config.targets, 3, (n) => positive(n) && n <= config.rounds) ||
    !vector(config.limits, 3, (n) => positive(n) && n >= 3 && n <= 12) ||
    !vector(config.reserve, 3, positive) ||
    !vector(config.wind, config.rounds, positive) || !vector(config.ground, config.rounds, positive) ||
    !vector(config.supply, config.rounds, (row) => vector(row, 3)) ||
    !vector(config.yield, 3, (row) => vector(row, 2)) ||
    !['capacity', 'heat', 'maxFuel', 'screenCost', 'shield', 'matCost', 'insulation', 'prep']
      .every((key) => positive(config[key])) || config.prep < 5 || config.prep > 12 ||
    config.capacity < Math.max(config.screenCost, config.matCost) || config.supply[0][2] !== 0 ||
    config.yield[0][0] < config.screenCost || config.supply[0][0] < 1 ||
    config.wind.some((n, day) => n + config.ground[day] + 2 > 32 ||
      (day > 0 && (n <= config.wind[day - 1] || config.ground[day] <= config.ground[day - 1])))) {
    throw new Error('Expected six increasingly cold nights, three reserve tiers and supplies for the opening windbreak.');
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id) || !theme.world?.trim() || !theme.pack ||
    !['pine', 'slate', 'salt'].includes(theme.art?.terrain) ||
    !locales.every((lang) => ['title', 'subtitle'].every((key) => theme.locales?.[lang]?.[key]?.trim()))) {
    throw new Error('Theme needs a slug, a place, a style pack, a terrain slot and bilingual titles.');
  }
}

function stageCases(config, kernel, rules) {
  const window = {};
  runInNewContext(kernel + '\n' + rules, { window });
  const definition = window.GAME_RULES;
  const game = window.GAKernel(definition).api;
  const seed = 1;
  function ending(id, expected) {
    game.reset(seed);
    const trace = [];
    while (game.status() === 'playing') {
      const action = expected === 'lost' ? 'wait' : chooseAction(config, {
        observation: definition.env.observe(game.state()),
        legal: game.legalActions(),
      });
      if (!game.step(action)) throw new Error('Staging route tried an illegal action: ' + action);
      trace.push(action);
    }
    if (game.status() !== expected) throw new Error('Staging route did not end ' + expected);
    return { id, seed, action: trace.pop(), prefix: trace, actor: 'ranger' };
  }
  return [
    { id: 'gather-at-the-pile', seed, prefix: [], action: 'wood', actor: 'ranger' },
    { id: 'fit-the-windbreak', seed, prefix: ['wood'], action: 'screen', actor: 'ranger' },
    ending('warm-dawn', 'won'),
    ending('cold-dawn', 'lost'),
  ];
}

export function survivalFiles(root, config, theme, options, styleFiles, { compile, readShared, repo }) {
  validate(config, theme);
  const read = (file) => readFileSync(path.join(root, file), 'utf8');
  const common = readShared('environment.js');
  const domain = read('rules/domain.js');
  const rules = compile(config, common, domain);
  const kernel = readShared('ga-kernel.js');
  const copy = JSON.parse(read('copy.json'));
  const { css, pack, look } = styleFiles(theme, {
    camera: 'Elevated cutaway of a shelter, two near gathering sites and a cache uphill.',
  });
  if (pack?.dimension === '3d') throw new Error('Choose a 2D or 2.5D style pack.');
  const tables = Object.fromEntries(locales.map((lang) => [lang, {
    ...copy[lang], ...theme.locales[lang],
    ...((lang === 'en' ? options.title : options.titleZh) &&
      { title: lang === 'en' ? options.title : options.titleZh }),
  }]));
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: 'wood', prompt: 'first', confirm: 'confirm' },
    { action: 'screen', prompt: 'next', confirm: 'openingDone' },
  ] };
  const firstlook = Object.fromEntries(locales.map((lang) => {
    const t = tables[lang];
    return [lang, { about: [t.title, t.subtitle], goal: [t.goal.replace('{target}', config.targets[config.browserTier])],
      firstAction: [t.wood, t.first], confirmed: [t.confirm], nextAction: [t.screen, t.next] }];
  }));
  // All six non-idle actions are visible through opening-phase prefixes.
  const cases = [
    ['wood', []], ['fiber', []], ['screen', ['wood']], ['stoke', ['wood']],
    ['mat', ['fiber', 'fiber']], ['haul', ['wood', 'screen', 'fiber', 'fiber', 'mat']],
  ].map(([action, prefix]) => ({ id: 'opening-' + action, seed: 1, action, prefix }));
  const manifest = {
    id: options.id ?? theme.id,
    title: tables.en.title,
    version: '0.1.0',
    pipeline: 2,
    template: survivalTemplate,
    engine: 'plain',
    genre: { en: 'Survival crafting', 'zh-CN': '生存建造' },
    workflow: 'system-sandbox',
    entry: 'game/index.html',
    domain: 'Shelter heat transfer',
    knowledgeGoal: goal,
    minutes: 3,
    viewport: { width: 1280, height: 800 },
    look,
    art: { line: 'code', staging: { cases: stageCases(config, kernel, rules) } },
    templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: 'wood' },
    firstlook,
    anim: { cases },
    playtest: { maxSteps: 48 },
    i18n: { default: 'zh-CN', locales, dir: 'game/i18n',
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1,
      observationSpace: { type: 'object', properties: {
        ...Object.fromEntries('round good bad target time wood fiber screen fuel reserve wind ground side draft floor heat margin'
          .split(' ').map((key) => [key, integer])),
        supply: { type: 'array', minItems: 3, maxItems: 3, items: integer }, mat: { type: 'boolean' },
      } },
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'warm nights'] },
        leakCheck: 'Change future weather and RNG with the revealed night forecast and legal actions held fixed.' }],
    },
  };
  const knowledge = { version: 1, rules: [{
    id: 'K1', kind: 'skill',
    statement: 'Block the current draft and insulate contact with the cold ground. Stored fuel adds heat. A night holds only when heat covers the remaining losses.',
    misconception: 'Let another tick of daylight go by with an exposed camp, assuming it will stay warm even though forecast heat loss exceeds the available heat.',
    sourceId: 'openstax-heat', section: '1.6 Mechanisms of Heat Transfer, Conduction and Convection',
    accuracy: 'simplified', boundary: 'simplified',
    boundaryNote: 'Losses and fuel gains are discrete and additive. Wind speeds, temperature, medical outcomes and stove safety are outside the simulation.',
    verification: 'Replay a windy night with and without a windward screen, then vary only the mat. Check each loss term and the zero-margin threshold.',
    dependsOn: [],
  }] };
  const beats = [
    { id: 'opening', kind: 'teach', intendedDifficulty: 1,
      newConcepts: ['Block the draft from the windward side.', 'Insulate the camp floor.'] },
    { id: 'crosswind', kind: 'practise', intendedDifficulty: 2,
      newConcepts: ['Move the screen when the wind changes sides.'] },
    { id: 'deep-freeze', kind: 'climax', intendedDifficulty: 3, newConcepts: [] },
  ].map((beat) => ({ ...beat, rules: ['K1'], goal }));
  const requirements = {
    version: 1, frozen: true,
    ruleSources: [{ id: 'openstax-heat', publisher: 'OpenStax', url: sourceUrl, version: 'University Physics Volume 2',
      scope: 'public', summary: 'Convection transfers heat in a moving fluid. A layer with lower conductivity reduces contact heat loss.' }],
    requirements: [
      { id: 'R1', source: 'template',
        text: 'The opening gathering action supplies the live windbreak recipe.',
        check: { kind: 'state', seed: 1, script: ['wood', 'screen'], expect: 'st === "playing" && s.turn === 2 && s.screen === s.weather.side' } },
      { id: 'R2', source: 'template',
        text: 'The opening prompt points to the wood pile in both languages at desktop and phone sizes.',
        check: { kind: 'visual' } },
      { id: 'R3', source: 'template',
        text: 'Resolve the six nights and retry using the visible result button.',
        check: { kind: 'play' } },
    ],
  };
  const sharedGame = ['shell.css', 'sound.js', 'draw.js', 'tutorial.css'];
  const localFiles = ['game/scene.js', 'game/scene.css', 'game/assets/manifest.json',
    'agents/policy.mjs', 'design/art.md', 'design/design.md', 'design/provenance.md'];
  return {
    ...Object.fromEntries(sharedGame.map((file) => ['game/' + file, readShared(file)])),
    ...Object.fromEntries(localFiles.map((file) => [file, read(file)])),
    ...Object.fromEntries(locales.map((lang) => ['game/i18n/' + lang + '.json', json(tables[lang])])),
    'agents/informed.mjs': readShared('informed.mjs'),
    'ga.json': json(manifest),
    'env-card.md': read('env-card.md').replace(/^# .+/, '# ' + tables.en.title),
    'theme.json': json(theme),
    'requirements.json': json(requirements),
    'design/knowledge.json': json(knowledge),
    'design/levels.json': json({ version: 1, beats, sessionMinutes: 3, turnPressure: {
      turnPath: ['round'], pressurePath: ['pressure'],
      checkpoints: [0, 2, 4].map((turn, i) => ({ turn, intendedDifficulty: i + 1 })),
    } }),
    'game/index.html': readShared('index.html')
      .replace('<html lang="zh-CN">', `<html lang="zh-CN" data-pack="${pack.id}">`)
      .replace('<h1 data-ga-copy="title">', '<p data-ga-copy="subtitle" class="subtitle"></p><h1 data-ga-copy="title">')
      .replace('id="end" class="ga-menu"', 'id="end" class="ga-menu" data-ga-art-panel'),
    'game/ga-kernel.js': kernel,
    'game/shell.js': readShared('shell.js').replace('Math.min(2, devicePixelRatio || 1)', '(devicePixelRatio || 1)'),
    'game/graybox.css': css,
    'game/tutorial.mjs': readFileSync(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs'), 'utf8'),
    'game/presentation.js': `export default ${JSON.stringify({ tutorial, cues: null })};\n`,
    'game/art-settings.js': `export default ${JSON.stringify({ slots: theme.art, pack: pack.id })};\n`,
    'game/rules.js': rules,
    'game/data/rules.json': json(config),
    'game/data/environment.source.txt': common,
    'game/data/domain.source.txt': domain,
    'build-rules.mjs': readShared('build-rules.mjs'),
  };
}
