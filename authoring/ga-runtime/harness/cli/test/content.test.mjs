import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  contentKinds, generateContent, generateContentKind, genres, validateContent, validateContentKind,
} from '../lib/content.mjs';

const content = (genre, seed = 123) => generateContent(genre, seed);
const options = { knowledge: { rules: [{ id: 'K1' }, { id: 'K2' }] } };
const kinds = {
  'strategy-4x': ['civilizations', 'regions', 'techs', 'units', 'districts', 'eras', 'victoryConditions'],
  'city-builder': ['terrainTiles', 'zones', 'services', 'hazards', 'policies'],
  rpg: ['regions', 'quests', 'npcs', 'dialogue', 'items'],
  'system-sandbox': ['parts', 'contracts'],
  'management-sim': ['products', 'demandCurves', 'staff'],
};

function fails(genre, pack, ...expected) {
  const { ok, problems } = validateContent(genre, pack, options);
  assert.equal(ok, false);
  for (const pattern of expected) assert.match(problems.join('\n'), pattern);
}

test('each of the 22 content kinds generates deterministic, seed-dependent rows with stable IDs', () => {
  assert.deepEqual(genres, Object.keys(kinds));
  const seeds = [0, 1, 2, 3, 7, 11, 43, 123, 4294967295];
  for (const genre of genres) {
    const baseline = content(genre, seeds[0]);
    assert.deepEqual(contentKinds(genre), kinds[genre]);
    const samples = seeds.map((seed) => {
      const pack = content(genre, seed);
      assert.deepEqual(content(genre, seed), pack);
      assert.deepEqual(validateContent(genre, JSON.parse(JSON.stringify(pack)), options), { ok: true, problems: [] });
      return pack;
    });
    for (const kind of kinds[genre]) {
      assert.deepEqual(generateContentKind(genre, kind, seeds[0]), baseline[kind]);
      assert.ok(samples.some((pack) => JSON.stringify(pack[kind]) !== JSON.stringify(baseline[kind])), genre + '.' + kind);
      for (const pack of samples) {
        assert.deepEqual(pack[kind].map(({ id }) => id), baseline[kind].map(({ id }) => id));
      }
    }
  }
  for (const seed of [-1, 1.5, 4294967296, '123', NaN]) assert.throws(() => content('rpg', seed), /32-bit/);
  assert.throws(() => content('../rpg'), /Unknown content genre/);
  assert.throws(() => generateContentKind('rpg', 'startRegions', 123), /Unknown content kind/);
});

test('source and knowledgeTag are required for every content kind and applicable nested rules', () => {
  for (const genre of genres) {
    for (const kind of kinds[genre]) {
      const pack = content(genre);
      delete pack[kind][0].source;
      delete pack[kind][0].knowledgeTag;
      fails(genre, pack, /\.source is required/, /\.knowledgeTag is required/);
    }
  }
  const rpg = content('rpg');
  rpg.dialogue[0].choices[0].check.knowledgeTag = 'K99';
  rpg.dialogue[0].choices[0].check.source.locator = ' ';
  fails('rpg', rpg, /check\.source\.locator must match/);
  rpg.dialogue[0].choices[0].check.source.locator = 'Obtaining goods and services';
  fails('rpg', rpg, /check\.knowledgeTag references unknown rule K99/);
  const sandbox = content('system-sandbox');
  delete sandbox.parts[0].parameters[0].source;
  delete sandbox.contracts[0].goal.knowledgeTag;
  fails('system-sandbox', sandbox, /parameters\[0\]\.source is required/, /goal\.knowledgeTag is required/);
});

test('schema rejects unsupported versions, duplicate lists, non-finite numbers and extra fields', () => {
  fails('rpg', null, /must be object/);
  const pack = content('rpg');
  pack.version = 2;
  pack.startRegions.push(pack.startRegions[0]);
  pack.items[0].hidden = true;
  pack.items[0].power = Infinity;
  fails('rpg', pack, /version must equal 1/, /startRegions has duplicate entries/,
    /\.hidden is not a declared field/, /\.power must be number/);
});

test('table validation checks incoming and outgoing links in the merged pack', () => {
  const data = content('strategy-4x');
  const techs = generateContentKind('strategy-4x', 'techs', 123);
  assert.deepEqual(validateContentKind('strategy-4x', 'techs', techs, data, options), { ok: true, problems: [] });
  const { ok, problems } = validateContentKind('strategy-4x', 'techs', techs.slice(0, 2), data, options);
  assert.equal(ok, false);
  assert.match(problems.join('\n'), /districts\.office\.requires references unknown techs ID provincial-office/);
  techs[0].era = 'missing-era';
  const result = validateContentKind('strategy-4x', 'techs', techs, data, options);
  assert.match(result.problems.join('\n'), /techs\.weights\.era references unknown eras ID missing-era/);
  assert.equal(data.techs[0].era, 'founding');
});

test('4X detects transitive tech and civic cycles, later-era locks, and bad opening units', () => {
  const pack = content('strategy-4x');
  pack.techs[0].requires = ['provincial-office'];
  pack.eras[1].requires = ['provincial-office'];
  fails('strategy-4x', pack, /techs dependency cycle blocks .*weights.*provincial-office/,
    /eras\.reform is unreachable/, /techs\.weights is unreachable in its declared era/);

  const opening = content('strategy-4x');
  opening.units[0].requires = ['weights'];
  opening.civilizations[1].openingUnit = 'levy';
  fails('strategy-4x', opening, /civilizations\.qin\.openingUnit is unavailable/,
    /civilizations\.achaemenid\.openingUnit is unavailable/);
});

test('4X catches duplicate countries, disconnected regions, impossible districts and victory thresholds', () => {
  const duplicate = content('strategy-4x');
  duplicate.civilizations[1].country = duplicate.civilizations[0].country;
  fails('strategy-4x', duplicate, /civilizations has duplicate country CN/);

  const pack = content('strategy-4x');
  pack.regions.push({ ...pack.regions[0], id: 'island', neighbors: [] });
  pack.districts[0].terrain = ['volcanic'];
  pack.victoryConditions[0].target = 100;
  pack.victoryConditions[1].target = 4;
  fails('strategy-4x', pack, /regions\.island is unreachable/, /districts\.supply-post is unreachable/,
    /victoryConditions\.corridor is unreachable/, /civilizations\.qin has no reachable victory condition/);
});

test('4X dominance compares trade-offs among units and districts with equivalent access', () => {
  const pack = content('strategy-4x');
  const comparable = { ...pack.units[0], role: 'guard', counteredBy: [], civilizations: [] };
  pack.units.push({ ...comparable, id: 'guard', cost: 4, power: 2, movement: 1 },
    { ...comparable, id: 'slow-guard', cost: 5, power: 2, movement: 1 },
    { ...comparable, id: 'mobile-guard', cost: 5, power: 2, movement: 2 });
  pack.districts.push({ ...pack.districts[0], id: 'expensive-post', cost: pack.districts[0].cost + 1 });
  const { ok, problems } = validateContent('strategy-4x', pack, options);
  assert.equal(ok, false);
  assert.deepEqual(problems, ['units.slow-guard is dominated by guard', 'districts.expensive-post is dominated by supply-post']);
});

test('city builder catches broken links, duplicate coordinates and out-of-range services', () => {
  const pack = content('city-builder');
  pack.hazards[0].tiles = ['missing'];
  pack.terrainTiles[1].x = 0;
  fails('city-builder', pack, /hazards\.heat-peak\.tiles references unknown terrainTiles ID missing/, /duplicate coordinates 0,0/);

  const isolated = content('city-builder');
  isolated.zones[0].terrain = ['upland'];
  isolated.services[0].rangeTiles = 0;
  isolated.terrainTiles.push({ ...isolated.terrainTiles[0], id: 'island', x: 20 });
  fails('city-builder', isolated, /terrainTiles\.island is unreachable/, /zones\.homes is unreachable/);
});

test('city policy costs only dominate with comparable effects and requirements', () => {
  const pack = content('city-builder');
  const policy = pack.policies[0];
  pack.policies.push({ ...policy, id: 'overpriced', cost: policy.cost + 1 },
    { ...policy, id: 'stronger', cost: policy.cost + 1, mitigation: 1 });
  const { problems } = validateContent('city-builder', pack, options);
  assert.deepEqual(problems, ['policies.overpriced is dominated by shade-trees']);
});

test('RPG catches a key behind its own gate and keeps the same gate reachable with a starting key', () => {
  const pack = content('rpg');
  pack.regions[0].exits[0].requiresItems = ['pass'];
  pack.quests[0].rewardItems = [];
  pack.npcs[1].stock.push('pass');
  fails('rpg', pack, /regions\.reading-room is unreachable/, /quests\.use-reading-room is unreachable/,
    /npcs\.librarian is unreachable/, /items\.pass is unreachable/, /dialogue\.welcome is unreachable/);
  pack.startingItems = ['pass'];
  assert.deepEqual(validateContent('rpg', pack, options), { ok: true, problems: [] });
});

test('RPG checks failed language branches, dialogue exits, and the source of quest completion', () => {
  const pack = content('rpg');
  pack.dialogue[0].choices[0].check.onFail = 'absent';
  fails('rpg', pack, /dialogue\.request\.choices references unknown dialogue ID absent/);
  pack.dialogue[0].choices[0].check.onFail = 'welcome';
  fails('rpg', pack, /dialogue\.request\.choices points to dialogue owned by another NPC/);
  pack.dialogue[0].choices[0].check.onFail = 'repeat-request';
  pack.dialogue[2].choices = [{ id: 'stuck', textKey: 'choice.stuck', to: 'repeat-request' }];
  pack.quests[0].completionDialogue = 'welcome';
  fails('rpg', pack, /quests\.request-access\.completionDialogue points to dialogue owned by another NPC/);
  pack.quests[0].completionDialogue = 'booked';
  fails('rpg', pack, /dialogue\.repeat-request has no path to an exit/);
});

test('RPG compares priced items with the same effect and preserves a quest-specific item', () => {
  const pack = content('rpg');
  const chart = { ...pack.items[1], effect: 'sound-channel' };
  pack.items.push({ ...chart, id: 'basic-chart', purchaseCost: 4 },
    { ...chart, id: 'overpriced-chart', purchaseCost: 5 },
    { ...chart, id: 'commissioned-chart', purchaseCost: 6 });
  pack.npcs[1].stock.push('basic-chart', 'overpriced-chart', 'commissioned-chart');
  pack.quests[1].requiresItems.push('commissioned-chart');
  const { problems } = validateContent('rpg', pack, options);
  assert.deepEqual(problems, ['items.overpriced-chart is dominated by basic-chart']);
});

test('simulation parameters and goals check units, bounds, topology references and minimum budget', () => {
  const pack = content('system-sandbox');
  const [resistor, battery] = pack.parts;
  const contract = pack.contracts[0];
  const current = battery.parameters[0].nominal / resistor.parameters[0].nominal;
  assert.ok(contract.goal.min < current && current < contract.goal.max);
  assert.equal(contract.goal.unit, 'A');

  resistor.parameters[0].min = resistor.parameters[0].max + 1;
  contract.goal.unit = 'V';
  contract.goal.min = contract.goal.max + 1;
  contract.minBuild.push({ part: 'missing', count: 1 });
  fails('system-sandbox', pack, /resistance must satisfy min <= nominal <= max/, /unit V is invalid for current/,
    /goal must satisfy min <= max/, /minBuild references unknown parts ID missing/);

  const budget = content('system-sandbox');
  budget.contracts[0].minBuild[0].count = 2;
  budget.contracts[0].availableParts = ['resistor'];
  fails('system-sandbox', budget, /minBuild requires a part outside availableParts/,
    /budget is below the minimum build cost/, /contracts\.set-current is unreachable/);
});

test('sandbox cost dominance preserves distinct physical parameters and required parts', () => {
  const pack = content('system-sandbox');
  const resistor = pack.parts[0];
  const otherRating = structuredClone(resistor.parameters);
  otherRating[0].max += 1;
  pack.parts.push({ ...resistor, id: 'spare', cost: 1 },
    { ...resistor, id: 'overpriced-spare', cost: 2 },
    { ...resistor, id: 'other-rating', cost: 2, parameters: otherRating });
  pack.contracts[0].availableParts.push('spare', 'overpriced-spare', 'other-rating');
  const { problems } = validateContent('system-sandbox', pack, options);
  assert.deepEqual(problems, ['parts.overpriced-spare is dominated by spare']);
});

test('management checks linked demand and staff, price bands, and same-role wage dominance', () => {
  const badLink = content('management-sim');
  badLink.products[0].staffChoices.push('missing-staff');
  fails('management-sim', badLink, /products\.notebooks\.staffChoices references unknown staff ID missing-staff/);

  const curve = content('management-sim');
  curve.demandCurves[0].points[1].quantity = curve.demandCurves[0].points[0].quantity + 1;
  fails('management-sim', curve, /points\[1\] must increase price and keep quantity nonincreasing/);

  const badMarket = content('management-sim');
  badMarket.products[0].minPrice = 10;
  badMarket.demandCurves[0].points[2].quantity = 0;
  fails('management-sim', badMarket, /has no positive demand at any allowed price/, /staff\.clerk is unreachable/);

  const costs = content('management-sim');
  costs.staff[1].wagePerShift = costs.staff[0].wagePerShift;
  fails('management-sim', costs, /staff\.clerk is dominated by lead/);
});

test('the Node entry point generates and validates JSON with useful exit codes', () => {
  const cli = fileURLToPath(new URL('../lib/content.mjs', import.meta.url));
  const fixture = (name) => fileURLToPath(new URL('./fixtures/content-management/' + name, import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const gen = run('generate', 'management-sim', '123', 'staff');
  assert.equal(gen.status, 0, gen.stderr);
  assert.deepEqual(JSON.parse(gen.stdout), content('management-sim').staff);
  const valid = run('validate', 'management-sim', fixture('pack.json'), fixture('knowledge.json'));
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stdout, 'PASS management-sim content\n');
  const invalid = run('validate', 'rpg', fixture('pack.json'));
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /FAIL rpg content\n.*genre must equal "rpg"/s);
});
