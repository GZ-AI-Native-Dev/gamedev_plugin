import { seededRandom } from '../../../cli/lib/env.mjs';

const textbook = (title, locator, url, boundary = 'simplified') => ({
  kind: 'textbook', title, locator, url: 'https://openstax.org/books/' + url, boundary,
});
const standard = (title, locator, url) => ({
  kind: 'standard', title, locator, url, boundary: 'simplified',
});
const history = 'OpenStax World History, Volume 1: to 1500';
const china = textbook(history, '5.1 Ancient China', 'world-history-volume-1/pages/5-1-ancient-china', 'fictionalised');
const persia = textbook(history, '4.3 The Persian Empire', 'world-history-volume-1/pages/4-3-the-persian-empire', 'fictionalised');
const ngss = 'Next Generation Science Standards';
const land = standard(ngss, 'HS-ESS3-1 Earth and Human Activity', 'https://www.nextgenscience.org/pe/hs-ess3-1-earth-and-human-activity');
const hazards = standard(ngss, '3-ESS3-1 Natural Hazards', 'https://www.nextgenscience.org/dci-arrangement/3-ess3-earth-and-human-activity');
const cefr = standard('Council of Europe CEFR Companion Volume (2020)', 'Obtaining goods and services, pp. 77–78', 'https://rm.coe.int/cefr-companion-volume-with-new-descriptors-2020/16809ea0d4');
const ohm = textbook('OpenStax University Physics, Volume 2', '9.4 Ohm’s Law', 'university-physics-volume-2/pages/9-4-ohms-law');
const economics = 'OpenStax Principles of Economics 3e';
const demand = textbook(economics, '3.1 Demand, Supply, and Equilibrium in Markets for Goods and Services', 'principles-economics-3e/pages/3-1-demand-supply-and-equilibrium-in-markets-for-goods-and-services');
const labor = textbook(economics, '4.1 Demand and Supply at Work in Labor Markets', 'principles-economics-3e/pages/4-1-demand-and-supply-at-work-in-labor-markets');

const evidence = (source, knowledgeTag) => ({ source: { ...source }, knowledgeTag });
const row = (group, id, fields, source, tag = 'K1') => ({
  id, nameKey: group + '.' + id, ...fields, ...evidence(source, tag),
});
const effect = (stat, delta) => ({ stat, delta });

function strategy4x(int) {
  const region = (id, terrain, neighbors, supply, source) =>
    row('region', id, { terrain, neighbors, supply }, source);
  const tech = (id, kind, era, requires, cost, effects, source, tag) =>
    row('research', id, { kind, era, requires, cost, effects }, source, tag);
  const unit = (id, role, civilizations, counteredBy, cost, movement, power, source) =>
    row('unit', id, { role, civilizations, counteredBy, cost, movement, power, era: 'founding', requires: [] }, source);
  return {
    civilizations: [
      row('civ', 'qin', { country: 'CN', startRegion: 'east-court', openingUnit: 'levy',
        startingTechs: [], bonuses: [effect('production', int(1, 3))] }, china),
      row('civ', 'achaemenid', { country: 'IR', startRegion: 'west-court', openingUnit: 'outrider',
        startingTechs: [], bonuses: [effect('supply', int(1, 3))] }, persia, 'K2'),
    ],
    regions: [
      region('east-court', 'plain', ['crossing'], int(2, 4), china),
      region('crossing', 'river', ['east-court', 'west-court'], int(4, 6), persia),
      region('west-court', 'plain', ['crossing'], int(2, 4), persia),
    ],
    techs: [
      tech('weights', 'civic', 'founding', [], int(4, 6), [effect('production', 1)], china),
      tech('relay-post', 'technology', 'founding', [], int(4, 6), [effect('supply', 1)], persia, 'K2'),
      tech('provincial-office', 'civic', 'reform', ['weights', 'relay-post'], int(7, 9), [effect('influence', 2)], persia, 'K2'),
    ],
    units: [
      unit('levy', 'garrison', ['qin'], ['outrider'], 3, 1, int(2, 3), china),
      unit('outrider', 'scout', ['achaemenid'], ['levy'], 4, 2, int(2, 3), persia),
    ],
    districts: [
      row('district', 'supply-post', { role: 'logistics', era: 'founding', requires: ['relay-post'], civilizations: [],
        terrain: ['plain', 'river'], cost: int(3, 5), output: 2 }, persia, 'K2'),
      row('district', 'office', { role: 'administration', era: 'reform', requires: ['provincial-office'], civilizations: [],
        terrain: ['plain'], cost: int(6, 8), output: 3 }, china),
    ],
    eras: [
      row('era', 'founding', { order: 1, requires: [] }, china),
      row('era', 'reform', { order: 2, requires: [int(0, 1) ? 'weights' : 'relay-post'] }, persia, 'K2'),
    ],
    victoryConditions: [
      row('victory', 'unified-measures', { era: 'reform', requires: ['provincial-office'], civilizations: [],
        metric: 'researched-techs', target: int(2, 3) }, china),
      row('victory', 'corridor', { era: 'founding', requires: ['relay-post'], civilizations: [],
        metric: 'controlled-regions', target: int(2, 3) }, persia, 'K2'),
    ],
  };
}

// Deterministic examples for exercising the content schemas. Author release data in the package.
function cityBuilder(int) {
  const tile = (id, x, y, terrain, elevationM, buildable) =>
    row('tile', id, { x, y, terrain, elevationM, buildable }, land);
  return {
    startTiles: ['ridge'],
    terrainTiles: [
      tile('ridge', 0, 0, 'upland', int(12, 18), true),
      tile('hollow', 1, 0, 'lowland', int(2, 5), true),
      tile('rock-face', 2, 0, 'cliff', 0, false),
    ],
    zones: [
      row('zone', 'homes', { terrain: ['upland', 'lowland'], services: ['feeder'],
        buildCost: int(12, 18), population: 20 }, land),
    ],
    services: [
      row('service', 'feeder', { kind: 'power', terrain: ['lowland'], buildCost: int(16, 20),
        operatingCost: 2, capacityPerTick: int(24, 36), rangeTiles: 2 }, land),
    ],
    hazards: [
      row('hazard', 'heat-peak', { kind: 'extreme-heat', tiles: ['hollow'], severity: 0.5, periodTicks: int(7, 10) }, hazards, 'K2'),
    ],
    policies: [
      row('policy', 'shade-trees', { hazard: 'heat-peak', cost: int(10, 16), mitigation: 0.5 }, hazards, 'K2'),
    ],
  };
}

function rpg(int) {
  const exit = (to, requiresQuests = [], requiresItems = []) => ({ to, requiresQuests, requiresItems });
  const line = (id, npc, choices = []) => ({ id, npc, textKey: 'line.' + id, choices, ...evidence(cefr, 'K1') });
  const choice = (id, to, check) => ({ id, to, textKey: 'choice.' + id, ...(check && { check }) });
  return {
    startRegions: ['front-desk'],
    startingItems: [],
    regions: [
      row('region', 'front-desk', { exits: [exit('reading-room', ['request-access'], int(0, 1) ? ['pass'] : [])] }, cefr),
      row('region', 'reading-room', { exits: [exit('front-desk')] }, cefr),
    ],
    quests: [
      row('quest', 'request-access', { npc: 'clerk', completionDialogue: 'booked', requires: [],
        requiresItems: [], rewardItems: ['pass'] }, cefr),
      row('quest', 'use-reading-room', { npc: 'librarian', completionDialogue: 'welcome', requires: ['request-access'],
        requiresItems: ['pass'], rewardItems: int(0, 1) ? ['catalogue'] : [] }, cefr),
    ],
    npcs: [
      row('npc', 'clerk', { region: 'front-desk', dialogue: 'request', stock: int(0, 1) ? ['catalogue'] : [] }, cefr),
      row('npc', 'librarian', { region: 'reading-room', dialogue: 'welcome', stock: ['catalogue'] }, cefr),
    ],
    dialogue: [
      line('request', 'clerk', [
        choice('ask-for-pass', 'booked', { skill: 'state-request', difficulty: int(1, 3),
          onFail: 'repeat-request', ...evidence(cefr, 'K1') }),
      ]),
      line('booked', 'clerk'),
      line('repeat-request', 'clerk', [choice('try-again', 'request'), choice('leave', null)]),
      line('welcome', 'librarian'),
    ],
    items: [
      row('item', 'pass', { role: 'access', effect: 'room-access', purchaseCost: 0, power: 1 }, cefr),
      row('item', 'catalogue', { role: 'navigation', effect: 'find-shelves', purchaseCost: int(2, 6), power: 1 }, cefr),
    ],
  };
}

function sandbox(int) {
  const resistance = [100, 220, 330, 470][int(0, 3)];
  const voltage = [3, 4.5, 6][int(0, 2)];
  const current = voltage / resistance;
  const parameter = (id, quantity, unit, min, nominal, max) =>
    ({ id, quantity, unit, min, nominal, max, ...evidence(ohm, 'K1') });
  const cost = int(1, 3);
  return {
    parts: [
      row('part', 'resistor', { model: 'ohmic-resistor', ports: ['a', 'b'], cost,
        parameters: [parameter('resistance', 'resistance', 'Ohm', resistance * 0.99, resistance, resistance * 1.01)] }, ohm),
      row('part', 'battery', { model: 'ideal-dc-source', ports: ['positive', 'negative'], cost: 5,
        parameters: [parameter('voltage', 'voltage', 'V', voltage, voltage, voltage)] }, ohm),
    ],
    contracts: [
      row('contract', 'set-current', { requires: [], availableParts: ['resistor', 'battery'],
        minBuild: [{ part: 'resistor', count: 1 }, { part: 'battery', count: 1 }], budget: cost + 5,
        goal: { metric: 'load-current', quantity: 'current', unit: 'A', min: current * 0.95,
          max: current * 1.05, ...evidence(ohm, 'K1') } }, ohm),
    ],
  };
}

function management(int) {
  return {
    currency: 'credits',
    products: [
      row('product', 'notebooks', { demandCurve: 'school-orders', staffChoices: ['clerk', 'lead'],
        requires: [], unitCost: int(1, 3), minPrice: 4, maxPrice: 10, unitsPerBatch: 4 }, demand),
    ],
    demandCurves: [
      row('demand', 'school-orders', { segment: 'households', periodTicks: 1, points: [
        { price: 4, quantity: int(20, 24) }, { price: 7, quantity: int(10, 16) }, { price: 10, quantity: 4 },
      ] }, demand),
    ],
    staff: [
      row('staff', 'clerk', { role: 'counter', wagePerShift: int(2, 3), capacityPerShift: 8 }, labor, 'K2'),
      row('staff', 'lead', { role: 'counter', wagePerShift: 5, capacityPerShift: int(12, 16) }, labor, 'K2'),
    ],
  };
}

const samples = new Map([
  ['strategy-4x', strategy4x], ['city-builder', cityBuilder], ['rpg', rpg],
  ['system-sandbox', sandbox], ['management-sim', management],
]);
export const genres = Object.freeze([...samples.keys()]);

export function generateContent(genre, seed) {
  const sample = samples.get(genre);
  if (!sample) throw new RangeError('Unknown content genre: ' + genre);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError('Content seed must be an unsigned 32-bit integer');
  }
  const random = seededRandom(seed);
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  return { version: 1, genre, seed, ...sample(int) };
}
