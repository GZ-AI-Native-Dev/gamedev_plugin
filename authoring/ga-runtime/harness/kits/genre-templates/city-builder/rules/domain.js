  const roads = [
    { id: 'road-low', type: 'connect' },
    { id: 'road-ridge', type: 'connect' },
  ];
  const zones = [
    { id: 'zone-homes', type: 'zone' },
    { id: 'zone-basin', type: 'zone' },
  ];
  const properties = ['round', 'good', 'bad', 'target', 'cash', 'stage', 'plot', 'rain', 'peak',
    'limit', 'reserve', 'paved', 'storage', 'pressure', 'flood', 'floodLast', 'upkeep', 'income',
    'totalHomes', 'tier', 'lostTotal', 'highCount', 'lowCount', 'movesIn', 'movesOut', 'forecastFlood', 'basinAllowed'];
  const count = (lots, field, value) => lots.reduce((n, lot) => n + Number(lot[field] === value), 0);

  function water(S, rain = S.rain, extraPaved = 0, extraStorage = 0) {
    return Math.max(0, rain * (S.paved + extraPaved) - S.storage - extraStorage);
  }

  function recalculate(S) {
    const lows = count(S.lots, 'road', 1);
    const highs = count(S.lots, 'road', 2);
    const homes = count(S.lots, 'use', 1);
    S.lowCount = count(S.lots.filter(({ use }) => use === 1), 'road', 1);
    S.highCount = count(S.lots.filter(({ use }) => use === 1), 'road', 2);
    S.totalHomes = homes;
    S.paved = config.baseRunoff + lows * config.roadRunoff[0] +
      highs * config.roadRunoff[1] + homes * config.roofRunoff;
    S.storage = S.lots.reduce((n, lot) => n + (lot.use === 2 ? lot.storage : 0), 0);
    S.upkeep = lows * config.upkeep[0] + highs * config.upkeep[1] +
      count(S.lots, 'use', 2) * config.upkeep[2];
    S.pressure = water(S);
    S.flood = Number(S.pressure > S.limit);
    S.forecastFlood = Number(water(S, S.peak) > S.limit);
    S.basinAllowed = Number(S.round >= config.basinFrom);
    S.income = (S.stage === 2 ? config.grant : 0) + Math.floor(S.good / config.taxDivisor);
  }

  function shuffle(items, random) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function start(seed, tier, random) {
    const { budget, limit, target, reserve } = config.tiers[tier];
    const lots = config.sites.map(([ground, lowCost, highCost, storage], i) => {
      const variation = i === 0 ? 0 : Math.floor(random() * 2);
      return { ground, lowCost, highCost: highCost + variation, storage: storage - variation * 2,
        road: 0, use: 0, people: 0, supplied: 0, opened: Number(i === 0) };
    });
    // Keep the opening legible. The two land releases thereafter vary by seed.
    const order = [0, ...shuffle([1, 2, 3], random), ...shuffle([4, 5, 6, 7], random)];
    const storms = config.rain.map(([lo, hi]) => lo + Math.floor(random() * (hi - lo + 1)));
    const S = {
      seed, tier, round: 0, stage: 0, plot: 0, good: 0, bad: 0, target, cash: budget, limit, reserve,
      rain: storms[0], peak: Math.max(...config.rain.slice(1).map(([, hi]) => hi)),
      _storms: storms.slice(1), _order: order.slice(1), lots,
      last: '', notice: '', lastFailure: '', ok: true, events: [],
      floodLast: 0, movesIn: 0, movesOut: 0, lostTotal: 0, reward: 0,
    };
    recalculate(S);
    return S;
  }

  function actions(S) {
    const lot = S.lots[S.plot];
    let choices = [];
    if (S.stage === 0) {
      choices = roads.filter((_, i) => S.cash >= [lot.lowCost, lot.highCost][i]);
    } else if (S.stage === 1) {
      choices = zones.filter((_, i) => S.cash >= config.zoneCost[i] && (i === 0 || S.basinAllowed));
    }
    return [...choices, wait];
  }

  function settle(S) {
    let arrivals = 0, departures = 0, served = 0, unserved = 0;
    for (const lot of S.lots) {
      if (lot.use !== 1) continue;
      lot.supplied = Number(lot.road === 2 || (lot.road === 1 && !S.flood));
      const before = lot.people;
      lot.people = cap(before + (lot.supplied ? config.growth : -config.departure), config.room);
      if (lot.supplied) served += lot.people;
      else unserved++;
      arrivals += Math.max(0, lot.people - before);
      departures += Math.max(0, before - lot.people);
    }
    S.cash += (S.stage === 2 ? config.grant : 0) + Math.floor(served / config.taxDivisor) - S.upkeep;
    S.good = served;
    S.bad = unserved;
    S.floodLast = S.flood;
    S.movesIn = arrivals;
    S.movesOut = departures;
    S.lostTotal += departures;
    S.round++;
    if (S.round === config.rounds) {
      if (served < S.target || S.cash < S.reserve) {
        S.lastFailure = S.cash < S.reserve ? 'cashShort' : unserved ? 'finalFlood' : 'tooFewHomes';
      }
    } else {
      S.stage = 0;
      S.plot = S._order.shift();
      S.lots[S.plot].opened = 1;
      S.rain = S._storms.shift();
    }
    result(S, 'wait', unserved ? 'washedOut' : arrivals ? 'familiesArrive' : 'seasonReady', unserved === 0);
  }

  function apply(S, action) {
    const { id } = action;
    const served = S.good;
    const lot = S.lots[S.plot];
    if (id === 'wait') {
      settle(S);
    } else if (S.stage === 0) {
      const low = id === 'road-low';
      S.cash -= low ? lot.lowCost : lot.highCost;
      lot.road = low ? 1 : 2;
      S.stage = 1;
      result(S, id, 'roadReady', true);
    } else {
      const homes = id === 'zone-homes';
      S.cash -= config.zoneCost[homes ? 0 : 1];
      lot.use = homes ? 1 : 2;
      S.stage = 2;
      result(S, id, homes ? 'homesReady' : 'basinReady', true);
    }
    recalculate(S);
    S.reward = (S.good - served) / (config.rounds * config.room);
    const outcome = status(S);
    if (outcome !== 'playing') S.reward += outcome === 'won' ? 1 : -1;
  }

  function actionTags(S, { id }) {
    // Tag preventable peak outages. An unbuilt basin is not assumed to exist.
    if (id === 'zone-basin') return ['K1:follow'];
    if (id !== 'zone-homes') return [];
    const lot = S.lots[S.plot];
    const homesFlood = water(S, S.peak, config.roofRunoff) > S.limit;
    return tags(!(S.basinAllowed && (S.lowCount || lot.road === 1) && homesFlood));
  }

  function progress(S) {
    const remaining = config.rounds - S.round;
    const ceiling = S.lots.reduce((n, lot) => n + (lot.use === 1
      ? Math.min(config.room, lot.people + remaining * config.growth) : 0), 0) +
      Array.from({ length: remaining - Number(S.stage === 2) }, (_, i) =>
        Math.min(config.room, (i + 1) * config.growth)).reduce((n, value) => n + value, 0);
    const risk = Math.min(1, Math.max(0, (water(S, S.peak) - S.limit + 10) / 25)) * S.lowCount;
    const permitUse = S.lots.reduce((n, lot) => n + (lot.use !== 0 ? 2 : lot.road !== 0 ? 1 : 0), 0);
    return cap(.07 + Math.min(1, ceiling / S.target) * .35 + (S.totalHomes - .65 * risk) * .042 +
      S.good * .006 + permitUse * .013 + Math.min(24, S.cash) * .0035, .99);
  }

  const status = (S) => S.round < config.rounds ? 'playing'
    : S.good >= S.target && S.cash >= S.reserve ? 'won' : 'lost';
  const phase = (S) => S.round === 0 ? 'opening' : S.round < 5 ? 'growth' : 'peak';
  const observe = (S) => ({
    ...Object.fromEntries(properties.map((key) => [key, S[key]])), lots: clone(S.lots),
  });

  window.GAME_RULES = {
    config, init: (seed, { rand }) => start(seed, config.browserTier, rand),
    actions, apply, status, progress, phase, tags: actionTags, observe,
    env: {
      observe,
      reward: (S) => S.reward,
      task({ difficulty }) { return { tier: difficulty }; },
      setup(S, task) {
        S.tier = task.spec.tier;
        const { budget, limit, target, reserve } = config.tiers[S.tier];
        Object.assign(S, { cash: budget, limit, target, reserve });
        recalculate(S);
      },
      verify(S) {
        const outcome = status(S);
        return { success: outcome === 'won', outcome, score: S.good,
          metrics: { supplied: S.good, unservedBlocks: S.bad, householdsMovedOut: S.lostTotal, cash: S.cash } };
      },
      counterfactual(S) {
        const storms = S._storms.map((draw, i) => {
          const [low, high] = config.rain[S.round + 1 + i];
          return draw === high ? low : high;
        });
        const order = [S._order.filter((plot) => plot < 4).reverse(), S._order.filter((plot) => plot >= 4).reverse()].flat();
        return [{ ...S, _rng: S._rng ^ 311, _storms: storms, _order: order }];
      },
    },
  };
