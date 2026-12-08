import { contentKinds, shapeProblems } from './schema.mjs';

const containsAll = (set, ids) => ids.every((id) => set.has(id));
const sorted = (ids) => [...ids].sort();
const eligible = (row, civilization) => !row.civilizations.length || row.civilizations.includes(civilization.id);
const idsOf = (rows) => rows.map(({ id }) => id);

function indexBy(rows, field, where, problems) {
  const index = new Map();
  for (const row of rows) {
    if (index.has(row[field])) problems.push(where + ' has duplicate ' + field + ' ' + row[field]);
    index.set(row[field], row);
  }
  return index;
}

function checkRefs(problems, tables, collection, field, target) {
  for (const [id, row] of tables[collection]) {
    verifyIds(problems, row[field], tables[target], collection + '.' + id + '.' + field, target);
  }
}

function verifyIds(problems, value, index, where, target) {
  for (const id of [value].flat()) {
    if (id != null && !index.has(id)) problems.push(where + ' references unknown ' + target + ' ID ' + id);
  }
}

function reachable(roots, neighbors) {
  const visited = new Set(roots);
  for (const id of visited) {
    for (const next of neighbors(id)) visited.add(next);
  }
  return visited;
}

// A gate produces a fact after all prerequisites become reachable. Indexing
// listeners visits each prerequisite once, even for long or forward-referenced chains.
function reachableFacts(roots, gates) {
  const visited = new Set(roots);
  const waiting = new Map();
  for (const [output, prerequisites] of gates) {
    const dependencies = new Set(prerequisites);
    if (!dependencies.size) visited.add(output);
    const pending = { output, count: dependencies.size };
    for (const fact of dependencies) {
      if (!waiting.has(fact)) waiting.set(fact, []);
      waiting.get(fact).push(pending);
    }
  }
  for (const fact of visited) {
    for (const pending of waiting.get(fact) ?? []) {
      if (--pending.count === 0) visited.add(pending.output);
    }
  }
  return visited;
}

function unreachableIds(rows, visited, where, problems) {
  for (const { id } of rows) {
    if (!visited.has(id)) problems.push(where + '.' + id + ' is unreachable');
  }
}

function checkDependencyCycles(rows, where, problems) {
  const visited = reachableFacts([], rows.map(({ id, requires }) => [id, requires]));
  const blocked = rows.filter(({ id }) => !visited.has(id));
  if (blocked.length) problems.push(where + ' dependency cycle blocks ' + idsOf(blocked).join(', '));
}

function checkDominance(rows, groupKey, costs, benefits, where, problems) {
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify(groupKey(row));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const group of groups.values()) {
    for (const row of group) {
      const better = group.find((other) => costs.every((field) => other[field] <= row[field]) &&
        benefits.every((field) => other[field] >= row[field]) &&
        (costs.some((field) => other[field] < row[field]) || benefits.some((field) => other[field] > row[field])));
      if (better) problems.push(where + '.' + row.id + ' is dominated by ' + better.id);
    }
  }
}

function strategy4x(data, tables, problems) {
  const references = [
    ['civilizations', 'startRegion', 'regions'], ['civilizations', 'openingUnit', 'units'],
    ['civilizations', 'startingTechs', 'techs'], ['regions', 'neighbors', 'regions'],
    ['units', 'counteredBy', 'units'], ['eras', 'requires', 'techs'],
  ];
  for (const collection of ['units', 'districts', 'victoryConditions']) references.push([collection, 'civilizations', 'civilizations']);
  for (const collection of ['techs', 'units', 'districts', 'victoryConditions']) {
    references.push([collection, 'era', 'eras'], [collection, 'requires', 'techs']);
  }
  for (const ref of references) checkRefs(problems, tables, ...ref);
  indexBy(data.civilizations, 'country', 'civilizations', problems);
  if (problems.length) return;

  checkDependencyCycles(data.techs, 'techs', problems);
  const eraOrder = (id) => tables.eras.get(id).order;
  const eras = [...data.eras].sort((a, b) => a.order - b.order);
  for (const [index, era] of eras.entries()) {
    if (era.order !== index + 1) problems.push('eras.' + era.id + '.order must be consecutive starting at 1');
    for (const id of era.requires) {
      if (eraOrder(tables.techs.get(id).era) >= era.order) {
        problems.push('eras.' + era.id + ' is unreachable: requires ' + id + ' from the same or later era');
      }
    }
  }
  for (const collection of ['techs', 'units', 'districts', 'victoryConditions']) {
    for (const { id, era, requires } of data[collection]) {
      for (const tech of requires) {
        if (eraOrder(tables.techs.get(tech).era) > eraOrder(era)) {
          problems.push(collection + '.' + id + ' is unreachable in its declared era: later prerequisite ' + tech);
        }
      }
    }
  }
  if (problems.length) return;

  const reached = new Set();
  const availableDistricts = new Set();
  const availableVictories = new Set();
  for (const civ of data.civilizations) {
    const regions = reachable([civ.startRegion], (id) => tables.regions.get(id).neighbors);
    for (const id of regions) reached.add(id);
    const terrain = new Set([...regions].map((id) => tables.regions.get(id).terrain));
    const districts = data.districts.filter((row) => eligible(row, civ) && row.terrain.some((kind) => terrain.has(kind)));
    for (const { id } of districts) availableDistricts.add(id);

    const starting = new Set(civ.startingTechs);
    for (const id of starting) {
      const tech = tables.techs.get(id);
      if (eraOrder(tech.era) !== 1 || !containsAll(starting, tech.requires)) {
        problems.push('civilizations.' + civ.id + '.startingTechs cannot grant ' + id + ' at the opening');
      }
    }
    const opening = tables.units.get(civ.openingUnit);
    if (!eligible(opening, civ) || eraOrder(opening.era) !== 1 || !containsAll(starting, opening.requires)) {
      problems.push('civilizations.' + civ.id + '.openingUnit is unavailable at the opening: ' + opening.id);
    }

    const ceilings = {
      'controlled-regions': regions.size, 'researched-techs': data.techs.length, 'district-types': districts.length,
    };
    const victories = data.victoryConditions.filter((row) => eligible(row, civ) && row.target <= ceilings[row.metric]);
    if (!victories.length) problems.push('civilizations.' + civ.id + ' has no reachable victory condition');
    for (const { id } of victories) availableVictories.add(id);
  }
  unreachableIds(data.regions, reached, 'regions', problems);
  unreachableIds(data.districts, availableDistricts, 'districts', problems);
  unreachableIds(data.victoryConditions, availableVictories, 'victoryConditions', problems);

  const unlock = (row) => [row.role, row.era, sorted(row.requires), sorted(row.civilizations)];
  checkDominance(data.units, (row) => [...unlock(row), sorted(row.counteredBy),
    sorted(idsOf(data.units.filter(({ counteredBy }) => counteredBy.includes(row.id)))),
    sorted(idsOf(data.civilizations.filter(({ openingUnit }) => openingUnit === row.id)))],
  ['cost'], ['power', 'movement'], 'units', problems);
  checkDominance(data.districts, (row) => [...unlock(row), sorted(row.terrain)],
    ['cost'], ['output'], 'districts', problems);
}

function cityBuilder(data, tables, problems) {
  verifyIds(problems, data.startTiles, tables.terrainTiles, 'startTiles', 'terrainTiles');
  for (const ref of [['zones', 'services', 'services'], ['hazards', 'tiles', 'terrainTiles'],
    ['policies', 'hazard', 'hazards'], ['policies', 'requiresService', 'services']]) checkRefs(problems, tables, ...ref);
  const coordinates = new Map();
  for (const tile of data.terrainTiles) {
    const key = tile.x + ',' + tile.y;
    if (coordinates.has(key)) problems.push('terrainTiles.' + tile.id + ' has duplicate coordinates ' + key);
    coordinates.set(key, tile.id);
  }
  if (problems.length) return;

  const direction = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const reached = reachable(data.startTiles, (id) => {
    const { x, y } = tables.terrainTiles.get(id);
    return direction.map(([dx, dy]) => coordinates.get((x + dx) + ',' + (y + dy))).filter(Boolean);
  });
  for (const id of data.startTiles) {
    if (!tables.terrainTiles.get(id).buildable) problems.push('startTiles contains a nonbuildable tile: ' + id);
  }
  unreachableIds(data.terrainTiles, reached, 'terrainTiles', problems);
  const buildable = data.terrainTiles.filter(({ id, buildable }) => buildable && reached.has(id));
  const sites = (row) => buildable.filter(({ terrain }) => row.terrain.includes(terrain));
  const serviceSites = new Map(data.services.map((row) => [row.id, sites(row)]));
  for (const service of data.services) {
    if (!serviceSites.get(service.id).length) problems.push('services.' + service.id + ' is unreachable: no buildable site');
  }
  for (const zone of data.zones) {
    const supported = sites(zone).some((tile) => zone.services.every((service) =>
      serviceSites.get(service).some((site) =>
        Math.abs(tile.x - site.x) + Math.abs(tile.y - site.y) <= tables.services.get(service).rangeTiles)));
    if (!supported) problems.push('zones.' + zone.id + ' is unreachable: no site in range of all required services');
  }
  const hazards = new Set(data.hazards.filter(({ tiles }) => tiles.some((id) => reached.has(id))).map(({ id }) => id));
  unreachableIds(data.hazards, hazards, 'hazards', problems);
  for (const policy of data.policies) {
    if (!hazards.has(policy.hazard) || (policy.requiresService && !serviceSites.get(policy.requiresService).length)) {
      problems.push('policies.' + policy.id + ' is unreachable');
    }
  }

  checkDominance(data.services, (row) => [row.kind, sorted(row.terrain),
    sorted(idsOf(data.zones.filter(({ services }) => services.includes(row.id)))),
    sorted(idsOf(data.policies.filter(({ requiresService }) => requiresService === row.id)))],
  ['buildCost', 'operatingCost'], ['capacityPerTick', 'rangeTiles'], 'services', problems);
  checkDominance(data.policies, (row) => [row.hazard, row.requiresService],
    ['cost'], ['mitigation'], 'policies', problems);
}

function rpg(data, tables, problems) {
  const references = [
    ['quests', 'npc', 'npcs'], ['quests', 'completionDialogue', 'dialogue'], ['quests', 'requires', 'quests'],
    ['quests', 'requiresItems', 'items'], ['quests', 'rewardItems', 'items'], ['npcs', 'region', 'regions'],
    ['npcs', 'dialogue', 'dialogue'], ['npcs', 'stock', 'items'], ['dialogue', 'npc', 'npcs'],
  ];
  for (const ref of references) checkRefs(problems, tables, ...ref);
  verifyIds(problems, data.startRegions, tables.regions, 'startRegions', 'regions');
  verifyIds(problems, data.startingItems, tables.items, 'startingItems', 'items');

  for (const region of data.regions) {
    for (const [i, exit] of region.exits.entries()) {
      const where = 'regions.' + region.id + '.exits[' + i + '].';
      verifyIds(problems, exit.to, tables.regions, where + 'to', 'regions');
      verifyIds(problems, exit.requiresQuests, tables.quests, where + 'requiresQuests', 'quests');
      verifyIds(problems, exit.requiresItems, tables.items, where + 'requiresItems', 'items');
    }
  }
  const destinations = (line) => line.choices.flatMap(({ to, check }) => check ? [to, check.onFail] : [to]);
  for (const line of data.dialogue) {
    indexBy(line.choices, 'id', 'dialogue.' + line.id + '.choices', problems);
    verifyIds(problems, destinations(line), tables.dialogue, 'dialogue.' + line.id + '.choices', 'dialogue');
  }
  if (problems.length) return;

  const checkOwner = (npc, line, where) => {
    if (tables.dialogue.get(line).npc !== npc) problems.push(where + ' points to dialogue owned by another NPC: ' + line);
  };
  for (const npc of data.npcs) checkOwner(npc.id, npc.dialogue, 'npcs.' + npc.id + '.dialogue');
  for (const quest of data.quests) checkOwner(quest.npc, quest.completionDialogue, 'quests.' + quest.id + '.completionDialogue');
  for (const line of data.dialogue) {
    for (const next of destinations(line)) {
      if (next !== null) checkOwner(line.npc, next, 'dialogue.' + line.id + '.choices');
    }
  }
  if (problems.length) return;
  checkDependencyCycles(data.quests, 'quests', problems);

  const facts = (kind, ids) => ids.map((id) => kind + ':' + id);
  const gates = [];
  const predecessors = new Map(data.dialogue.map(({ id }) => [id, []]));
  const terminalLines = [];
  for (const line of data.dialogue) {
    const next = destinations(line);
    if (!next.length || next.includes(null)) terminalLines.push(line.id);
    for (const id of next) {
      if (id === null) continue;
      predecessors.get(id).push(line.id);
      gates.push(['dialogue:' + id, ['dialogue:' + line.id]]);
    }
  }
  const canExit = reachable(terminalLines, (id) => predecessors.get(id));
  for (const line of data.dialogue) {
    if (!canExit.has(line.id)) problems.push('dialogue.' + line.id + ' has no path to an exit');
  }
  for (const region of data.regions) {
    for (const exit of region.exits) {
      gates.push(['region:' + exit.to, ['region:' + region.id, ...facts('quest', exit.requiresQuests),
        ...facts('item', exit.requiresItems)]]);
    }
  }
  for (const npc of data.npcs) {
    gates.push(['npc:' + npc.id, ['region:' + npc.region]], ['dialogue:' + npc.dialogue, ['npc:' + npc.id]]);
    for (const item of npc.stock) gates.push(['item:' + item, ['npc:' + npc.id]]);
  }
  for (const quest of data.quests) {
    gates.push(['quest:' + quest.id, ['npc:' + quest.npc, 'dialogue:' + quest.completionDialogue,
      ...facts('quest', quest.requires), ...facts('item', quest.requiresItems)]]);
    for (const item of quest.rewardItems) gates.push(['item:' + item, ['quest:' + quest.id]]);
  }

  const visited = reachableFacts([...facts('region', data.startRegions), ...facts('item', data.startingItems)], gates);
  for (const [kind, collection] of [['region', 'regions'], ['npc', 'npcs'], ['quest', 'quests'], ['dialogue', 'dialogue'], ['item', 'items']]) {
    const ids = new Set([...tables[collection].keys()].filter((id) => visited.has(kind + ':' + id)));
    unreachableIds(data[collection], ids, collection, problems);
  }
  const vendors = new Map(data.items.map(({ id }) =>
    [id, sorted(idsOf(data.npcs.filter(({ stock }) => stock.includes(id))))]));
  const exits = data.regions.flatMap(({ id, exits }) =>
    exits.map(({ requiresItems }, index) => ({ id: id + ':' + index, requiresItems })));
  checkDominance(data.items.filter(({ id }) => vendors.get(id).length),
    (row) => [row.role, row.effect, vendors.get(row.id), data.startingItems.includes(row.id),
      sorted(idsOf(data.quests.filter(({ rewardItems }) => rewardItems.includes(row.id)))),
      sorted(idsOf(data.quests.filter(({ requiresItems }) => requiresItems.includes(row.id)))),
      sorted(idsOf(exits.filter(({ requiresItems }) => requiresItems.includes(row.id))))],
    ['purchaseCost'], ['power'], 'items', problems);
}

const knownUnits = new Map(Object.entries({
  voltage: ['V', 'mV', 'kV'], current: ['A', 'mA', 'uA', 'µA'], resistance: ['Ohm', 'kOhm', 'MOhm', 'Ω', 'kΩ', 'MΩ'],
  capacitance: ['F', 'mF', 'uF', 'µF', 'nF', 'pF'], inductance: ['H', 'mH', 'uH', 'µH'],
  power: ['W', 'mW', 'kW'], frequency: ['Hz', 'kHz', 'MHz', 'GHz'],
  force: ['N', 'kN'], mass: ['kg', 'g', 't'], length: ['m', 'cm', 'mm', 'km'],
  time: ['s', 'ms', 'min', 'h'], speed: ['m/s', 'km/h'], temperature: ['K', 'degC', '°C'],
}));

function sandbox(data, tables, problems) {
  for (const ref of [['contracts', 'requires', 'contracts'], ['contracts', 'availableParts', 'parts']]) {
    checkRefs(problems, tables, ...ref);
  }
  const units = new Map();
  const checkUnit = ({ quantity, unit }, where) => {
    const known = knownUnits.get(quantity);
    if (known && !known.includes(unit)) problems.push(where + '.unit ' + unit + ' is invalid for ' + quantity);
    if (units.has(quantity) && units.get(quantity) !== unit) {
      problems.push(where + '.unit must use the pack unit for ' + quantity + ': ' + units.get(quantity));
    } else units.set(quantity, unit);
  };
  for (const part of data.parts) {
    indexBy(part.parameters, 'id', 'parts.' + part.id + '.parameters', problems);
    for (const param of part.parameters) {
      const where = 'parts.' + part.id + '.parameters.' + param.id;
      checkUnit(param, where);
      if (param.min > param.nominal || param.nominal > param.max) problems.push(where + ' must satisfy min <= nominal <= max');
    }
  }
  for (const contract of data.contracts) {
    const where = 'contracts.' + contract.id;
    indexBy(contract.minBuild, 'part', where + '.minBuild', problems);
    verifyIds(problems, contract.minBuild.map(({ part }) => part), tables.parts, where + '.minBuild', 'parts');
    checkUnit(contract.goal, where + '.goal');
    if (contract.goal.min > contract.goal.max) problems.push(where + '.goal must satisfy min <= max');
  }
  if (problems.length) return;

  checkDependencyCycles(data.contracts, 'contracts', problems);
  const gates = [];
  for (const { id, minBuild, availableParts, budget, requires } of data.contracts) {
    const usable = minBuild.every(({ part }) => availableParts.includes(part));
    const cost = minBuild.reduce((total, { part, count }) => total + tables.parts.get(part).cost * count, 0);
    const affordable = cost <= budget;
    if (!usable) problems.push('contracts.' + id + '.minBuild requires a part outside availableParts');
    if (!affordable) problems.push('contracts.' + id + '.budget is below the minimum build cost of ' + cost);
    if (usable && affordable) gates.push([id, requires]);
  }
  const accessible = reachableFacts([], gates);
  unreachableIds(data.contracts, accessible, 'contracts', problems);
  const offered = new Set(data.contracts.filter(({ id }) => accessible.has(id)).flatMap(({ availableParts, budget }) =>
    availableParts.filter((id) => tables.parts.get(id).cost <= budget)));
  unreachableIds(data.parts, offered, 'parts', problems);

  checkDominance(data.parts, (row) => [row.model, sorted(row.ports),
    row.parameters.map(({ id, quantity, unit, min, nominal, max }) => [id, quantity, unit, min, nominal, max]).sort(),
    sorted(idsOf(data.contracts.filter(({ availableParts }) => availableParts.includes(row.id)))),
    sorted(idsOf(data.contracts.filter(({ minBuild }) => minBuild.some(({ part }) => part === row.id))))],
  ['cost'], [], 'parts', problems);
}

function management(data, tables, problems) {
  for (const ref of [['products', 'demandCurve', 'demandCurves'], ['products', 'staffChoices', 'staff'],
    ['products', 'requires', 'products']]) checkRefs(problems, tables, ...ref);
  for (const { id, points } of data.demandCurves) {
    for (let index = 1; index < points.length; index++) {
      const [previous, point] = [points[index - 1], points[index]];
      if (point.price <= previous.price || point.quantity > previous.quantity) {
        problems.push('demandCurves.' + id + '.points[' + index + '] must increase price and keep quantity nonincreasing');
      }
    }
  }
  if (problems.length) return;

  checkDependencyCycles(data.products, 'products', problems);
  const gates = [];
  for (const product of data.products) {
    if (product.minPrice > product.maxPrice) {
      problems.push('products.' + product.id + ' must satisfy minPrice <= maxPrice');
      continue;
    }
    const { points } = tables.demandCurves.get(product.demandCurve);
    const firstZero = points.find(({ quantity }) => quantity === 0);
    const low = Math.max(product.minPrice, points[0].price);
    const high = Math.min(product.maxPrice, points.at(-1).price);
    if (low > high || (firstZero && low >= firstZero.price)) {
      problems.push('products.' + product.id + ' has no positive demand at any allowed price');
    } else gates.push([product.id, product.requires]);
  }
  const sellableIds = reachableFacts([], gates);
  unreachableIds(data.products, sellableIds, 'products', problems);
  const sellable = data.products.filter(({ id }) => sellableIds.has(id));
  unreachableIds(data.demandCurves, new Set(sellable.map(({ demandCurve }) => demandCurve)), 'demandCurves', problems);
  unreachableIds(data.staff, new Set(sellable.flatMap(({ staffChoices }) => staffChoices)), 'staff', problems);
  checkDominance(data.staff, (row) => [row.role, sorted(idsOf(data.products.filter(({ staffChoices }) => staffChoices.includes(row.id))))],
    ['wagePerShift'], ['capacityPerShift'], 'staff', problems);
}

const validations = new Map([
  ['strategy-4x', strategy4x], ['city-builder', cityBuilder], ['rpg', rpg],
  ['system-sandbox', sandbox], ['management-sim', management],
]);

function checkTags(content, knowledge, problems) {
  if (!Array.isArray(knowledge?.rules) || !knowledge.rules.length ||
      knowledge.rules.some((rule) => typeof rule?.id !== 'string' || !/^K[0-9]+$/.test(rule.id))) {
    problems.push('knowledge map must contain a nonempty rules array with K-number IDs');
    return;
  }
  const ids = indexBy(knowledge.rules, 'id', 'knowledge.rules', problems);
  function visit(value, where) {
    if (!value || typeof value !== 'object') return;
    if (Object.hasOwn(value, 'knowledgeTag') && !ids.has(value.knowledgeTag)) {
      problems.push(where + '.knowledgeTag references unknown rule ' + value.knowledgeTag);
    }
    for (const [key, member] of Object.entries(value)) visit(member, where + '.' + key);
  }
  visit(content, '$');
}

export function validateContent(genre, content, { knowledge } = {}) {
  const problems = shapeProblems(genre, content);
  if (problems.length) return { ok: false, problems };
  const tables = Object.fromEntries(contentKinds(genre).map((kind) =>
    [kind, indexBy(content[kind], 'id', kind, problems)]));
  if (!problems.length) validations.get(genre)(content, tables, problems);
  if (knowledge !== undefined) checkTags(content, knowledge, problems);
  return { ok: problems.length === 0, problems };
}
