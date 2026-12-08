  const coverageCache = config.layouts.map((paths) => makeCoverage(
    paths.map((points) => sampleRoute(points, config.travel)), config.sites, config.tools));
  const cycles = config.tools.map(({ cycles }) => cycles);
  const place = config.sites.flatMap((_, site) => config.tools.map(({ price }, kind) => ({
    id: 'place-' + site + '-' + kind, type: 'place', site, kind, price: price + config.surcharges[site],
  })));
  const upgrade = config.sites.map((_, site) => ({ id: 'upgrade-' + site, type: 'upgrade', site }));
  const launch = { id: 'launch', type: 'launch' };
  const bypass = { id: 'wait', type: 'wait', idle: true };
  const proceed = { id: 'next', type: 'next', idle: true };
  const cost = (S, action) => action.price ?? config.tools[S.stations[action.site][0]].upgrade;
  const waveScore = (S, stations = S.stations, record = false) =>
    simulateFlow(S.wave, coverageCache[S.layoutId], stations, cycles, config.travel, record);

  function generate(round, random) {
    if (round < config.scripted.length) return clone(config.scripted[round]);
    const count = config.loads[round];
    const bias = Math.floor(random() * 2);
    const lane = Math.floor(random() * 2);
    let arrival = 0;
    return Array.from({ length: count }, (_, i) => {
      if (i) arrival += config.gaps[round] + (i % 4 === 0 ? 1 : 0) + Number(random() < 0.22);
      return [arrival, random() < 0.68 ? lane : 1 - lane, random() < 0.62 ? bias : 1 - bias];
    });
  }

  function start(S, random) {
    const shift = Array.from({ length: config.rounds }, (_, round) => generate(round, random));
    const layoutId = S.offset ? Math.floor(random() * config.layouts.length)
      : (S.seed - 1) % config.layouts.length;
    return { ...S, layoutId, wave: shift[0], future: shift.slice(1), review: false, playback: null,
      stations: config.sites.map(() => [-1, 0]), funds: config.funds[S.tier],
      target: config.targets[S.tier], pressure: pressure(shift[0]), reward: 0 };
  }

  // Shipments per service tick, normalized to the busiest rate (one shipment per tick).
  function pressure(wave) {
    return Math.min(1, wave.length / (wave.at(-1)[0] + 1));
  }

  function actions(S) {
    if (S.review) return [proceed];
    const scoped = S.round === 0 ? place.filter(({ site, kind }) => site < 2 && kind === 0) : place;
    return [
      ...scoped.filter((a) => S.stations[a.site][0] < 0 && cost(S, a) <= S.funds),
      ...upgrade.filter((a) => S.round && S.stations[a.site][0] >= 0 && !S.stations[a.site][1] && cost(S, a) <= S.funds),
      launch, bypass,
    ];
  }

  function apply(S, action) {
    planning.delete(S);
    S.reward = 0;
    if (action.id === 'next') {
      S.round++;
      S.review = false;
      if (!S.future.length) {
        S.reward = S.good >= S.target ? 1 : -1;
        result(S, action.id, 'signedOff', S.good >= S.target);
        return;
      }
      S.playback = null;
      S.wave = S.future.shift();
      S.funds += config.grants[S.round - 1];
      S.pressure = pressure(S.wave);
      result(S, action.id, 'yardReady', true);
    } else if (action.id === 'launch' || action.id === 'wait') {
      const stations = action.id === 'wait' ? S.stations.map(() => [-1, 0]) : S.stations;
      S.playback = waveScore(S, stations, true);
      const { caught } = S.playback;
      const leaked = S.wave.length - caught;
      S.good += caught;
      S.bad += leaked;
      S.review = true;
      S.reward = (caught - leaked) / S.wave.length;
      if (leaked) S.lastFailure = 'millMiss';
      result(S, action.id, action.id === 'wait' ? 'bypassed' : leaked ? 'waveLeaks' : 'waveClean', leaked === 0);
    } else {
      S.funds -= cost(S, action);
      S.stations = buildStations(S.stations, action);
      result(S, action.id, action.type === 'place' ? 'placedStation' : 'fasterStation', true);
    }
  }

  const phase = ({ round }) => round < 1 ? 'opening' : round < 4 ? 'surge' : 'mixed';
  const planning = new WeakMap();
  function snapshotEstimates(S) {
    const cached = planning.get(S);
    if (cached?.gains) return cached;
    const current = cached?.current ?? waveScore(S).caught;
    const gains = Object.fromEntries(actions(S).filter(({ site }) => site !== undefined).map((action) =>
      [action.id, waveScore(S, buildStations(S.stations, action)).caught - current]));
    const estimates = { current, gains };
    planning.set(S, estimates);
    return estimates;
  }

  register({
    start, actions, apply, phase,
    advantage(S) {
      if (S.review) return 0;
      const cached = planning.get(S);
      if (cached) return cached.current * 0.72;
      const current = waveScore(S).caught;
      planning.set(S, { current });
      return current * 0.72;
    },
    tags(S, action) {
      if (S.review) return [];
      const { current, gains } = snapshotEstimates(S);
      if (action.site !== undefined) return tags(gains[action.id] > 0);
      if (action.id === 'wait' && current > 0) return tags(false);
      return current < S.wave.length && Object.values(gains).some((gain) => gain > 0) ? tags(false) : [];
    },
    alternate: (wave) => wave.map(([at, lane, kind]) => [at, 1 - lane, 1 - kind]),
    observe(S) {
      const { round, good, bad, target, funds, review, wave, stations, layoutId } = S;
      return { round, good, bad, target, funds, review, wave: clone(wave),
        stations: clone(stations), coverage: clone(coverageCache[layoutId]) };
    },
  });
  window.GAME_RULES.env.reward = (S) => S.reward;
  window.GAME_RULES.env.verify = (S) => ({
    success: window.GAME_RULES.status(S) === 'won', outcome: window.GAME_RULES.status(S), score: S.good,
    metrics: { caught: S.good, leaked: S.bad, target: S.target, waves: S.round },
  });
