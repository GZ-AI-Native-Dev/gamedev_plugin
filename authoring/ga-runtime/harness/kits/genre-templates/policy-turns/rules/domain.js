// Pure policy-turn model adapted from games/monetary/game/rules.js.
  const { instrument, dynamics: D, guidance: G, crisis, tiers, incidents, phases } = config;
  const moves = { 'cut-50': -0.5, 'cut-25': -0.25, hold: 0, 'hike-25': 0.25, 'hike-50': 0.5 };
  const statements = { 'say-tighten': 'tighten', 'say-steady': 'steady', 'say-ease': 'ease', 'no-comment': null };
  const direction = { tighten: 1, steady: 0, ease: -1 };
  const memory = Math.max(...D.lag.map(({ turns }) => turns));
  const round2 = (value) => Math.round(value * 100) / 100;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const limitTrust = (value) => round2(clamp(value, 0, 100));
  const strain = (activity) => round2(D.strainTarget - D.strainSlope * activity);
  const loss = (E) => (E.reading - D.target) ** 2 + (strain(E.activity) - D.strainTarget) ** 2;
  const noIncident = { load: 0, pulse: 0 };
  const sample = (E) => ({
    period: E.period, reading: E.reading, core: E.core, strain: strain(E.activity), instrument: E.instrument,
  });

  // A recorded setting contributes once at each of its weighted delays.
  function pull(settings) {
    return D.lag.reduce((sum, { turns, weight }) => sum + weight * settings.at(-turns), 0);
  }

  function advance(E, incident, signal = 0) {
    const anchor = E.credibility / 100;
    const activity = D.activityPersistence * E.activity - D.instrumentSensitivity * pull(E.settings)
      - G.activityResponse * signal * anchor + incident.load - D.pulseLoadPenalty * incident.pulse;
    const core = D.corePersistence * E.core + (1 - D.corePersistence) * E.expectations + D.activityToCore * E.activity;
    const pulse = D.pulsePersistence * E.pulse + incident.pulse;
    const reading = core + pulse;
    const expectations = E.expectations + D.expectationResponse *
      (anchor * (D.target - E.expectations) + (1 - anchor) * (reading - E.expectations));
    // Expectations shift how strongly the same physical setting acts on the site.
    const command = E.instrument - instrument.neutral - D.expectationOffset * (E.expectations - D.target);
    return {
      activity: round2(activity), core: round2(core), pulse: round2(pulse), reading: round2(reading),
      expectations: round2(expectations), settings: [...E.settings.slice(1), round2(command)],
    };
  }

  function forecast(S) {
    let E = S;
    for (let i = 0; i < D.reviewTurns; i++) E = { ...E, ...advance(E, noIncident) };
    return { reading: E.reading, strain: strain(E.activity) };
  }

  function schedule(random, cfg, difficulty) {
    const n = cfg.periods;
    const shocks = Array.from({ length: n }, () => ({
      load: round2((random() - 0.5) * incidents.background.load * cfg.intensity),
      pulse: round2((random() - 0.5) * incidents.background.pulse * cfg.intensity),
      news: 'quiet',
    }));
    const active = incidents.events.filter(({ difficulties }) => !difficulties || difficulties.includes(difficulty));
    let previous = 1;
    let remaining = active.reduce((sum, item) => sum + (item.tail ? 2 : 1), 0);
    for (const { id, channel, at, jitter, base, spread, tail } of active) {
      const length = tail ? 2 : 1;
      remaining -= length;
      const slot = clamp(Math.round(n * at) + Math.floor(random() * (jitter + 1)), previous + 1,
        n - remaining - length + 1);
      const strength = round2((base + random() * spread) * cfg.intensity);
      Object.assign(shocks[slot - 1], { [channel]: strength, news: id });
      if (tail) Object.assign(shocks[slot], { [channel]: round2(strength * tail.factor), news: tail.id });
      previous = slot + length - 1;
    }
    return shocks;
  }

  function fresh(random, difficulty) {
    const cfg = tiers[difficulty];
    const tilt = cfg.startPressure * (0.85 + random() * 0.3);
    const core = round2(D.target + D.startCore * tilt);
    const expectations = round2(D.target + D.startExpectations * tilt);
    const startCommand = round2(instrument.start - instrument.neutral - D.expectationOffset * (expectations - D.target));
    const S = {
      difficulty, period: 1, periods: cfg.periods, stage: 'decide',
      tolerance: cfg.tolerance, strainCap: round2(D.strainTarget + cfg.strainAllowance), trustFloor: cfg.trustFloor,
      instrument: instrument.start, activity: round2(D.startActivity * tilt), core, pulse: 0, reading: core,
      expectations, credibility: G.startTrust, settings: Array(memory).fill(startCommand),
      promise: null, lastAction: null, lastGuidance: null, orders: [], review: null, news: 'open',
      shocks: schedule(random, cfg, difficulty), events: [], outcome: null, cause: null, reward: 0,
      lossSum: 0, kept: 0, broken: 0,
    };
    S.history = [{ ...sample(S), period: 0 }];
    return S;
  }

  function actions(S) {
    if (S.stage === 'press') return Object.keys(statements).map((id) => ({ id, at: id, ...(id === 'no-comment' && { idle: true }) }));
    const mild = S.difficulty >= instrument.openingTier && S.period <= instrument.openingTurns;
    return Object.entries(moves)
      .filter(([, delta]) => (!mild || Math.abs(delta) <= 0.25) &&
        S.instrument + delta >= instrument.min && S.instrument + delta <= instrument.max)
      .map(([id]) => ({ id, at: id, ...(id === 'hold' && { idle: true }) }));
  }

  function promiseResult(promise, move) {
    if (promise === 'steady' && Math.abs(move) >= 0.5) return 'surprise';
    if (!promise) return null;
    if (direction[promise] === Math.sign(move)) return 'kept';
    if (direction[promise] * move < 0) return 'broken';
    return null;
  }

  function decide(S, move) {
    S.events = [];
    const result = promiseResult(S.promise, move);
    if (result) {
      S.credibility = limitTrust(S.credibility + G.promiseTrust[result]);
      if (result !== 'surprise') S[result]++;
      S.events.push({ kind: result });
    }
    S.promise = null;
    S.instrument = round2(S.instrument + move);
    S.orders = [...S.orders, { period: S.period, move }].slice(-(memory + 1));
    S.stage = 'press';
    S.events.push({ kind: 'order', move });
  }

  function end(S, cause) {
    S.outcome = cause === 'balanced' ? 'won' : 'lost';
    S.cause = cause;
    S.events.push({ kind: S.outcome, cause });
    S.reward = round2(S.reward + (S.outcome === 'won' ? 1 : -1));
  }

  function closeout(S) {
    S.review = forecast(S);
    const currentMiss = S.reading - D.target;
    const futureMiss = S.review.reading - D.target;
    const worstMiss = Math.abs(currentMiss) > Math.abs(futureMiss) ? currentMiss : futureMiss;
    if (Math.abs(worstMiss) > S.tolerance + 1e-9) return end(S, worstMiss > 0 ? 'high' : 'low');
    if (Math.max(strain(S.activity), S.review.strain) > S.strainCap) return end(S, 'strain');
    if (S.credibility < S.trustFloor) return end(S, 'doubt');
    end(S, 'balanced');
  }

  function announce(S, id) {
    const promise = statements[id];
    const anchor = S.credibility / 100;
    if (promise === 'tighten') S.expectations = round2(S.expectations - G.tighten * anchor);
    if (promise === 'ease') S.expectations = round2(S.expectations + G.ease);
    if (promise === 'steady') S.expectations = round2(S.expectations + G.steady * (D.target - S.expectations) * anchor);
    S.promise = S.lastGuidance = promise;
    S.events = [{ kind: 'guidance', promise }];

    const before = loss(S);
    const shock = S.shocks[S.period - 1];
    Object.assign(S, advance(S, shock, direction[promise] ?? 0));
    const miss = Math.abs(S.reading - D.target);
    const command = S.settings.at(-1);
    let trustGain = miss <= G.nearReading ? G.nearTrust : 0;
    if (miss > G.farReading) trustGain += G.farTrust;
    if (Math.abs(S.expectations - D.target) > G.farExpectation) trustGain += G.expectationTrust;
    if (Math.abs(S.core - D.target) > G.mismatchReading &&
        Math.sign(S.core - D.target) * command < -G.mismatchSetting) trustGain += G.mismatchTrust;
    S.credibility = limitTrust(S.credibility + trustGain);

    const after = loss(S);
    S.lossSum = round2(S.lossSum + after);
    S.reward = round2((before - after) / 10);
    S.history.push(sample(S));
    S.stage = 'decide';
    S.events.push({ kind: 'settled', news: shock.news });
    if (S.reading >= D.target + crisis.highReading) end(S, 'overflow');
    else if (strain(S.activity) >= D.strainTarget + crisis.highStrain) end(S, 'shutdown');
    else if (S.credibility === 0) end(S, 'trust');
    else if (S.period === S.periods) closeout(S);
    else {
      S.period++;
      S.news = S.shocks[S.period - 1].news;
    }
  }

  // Public neutral-weather preview. Unseen incidents and seed draws do not enter it.
  function observe(S) {
    return {
      period: S.period, periods: S.periods, stage: S.stage, instrument: S.instrument,
      reading: S.reading, core: S.core, strain: strain(S.activity), expectations: S.expectations,
      credibility: S.credibility, promise: S.promise ?? 'none', news: S.news,
      pipe: S.orders.map(({ move }) => move), tolerance: S.tolerance,
      target: D.target, strainTarget: D.strainTarget, strainCap: S.strainCap, trustFloor: S.trustFloor,
      neutral: instrument.neutral, projection: forecast(S), activity: S.activity,
    };
  }

  function steer(S) {
    return instrument.neutral + S.core - D.target + 0.5 * (S.core - D.target) + 0.5 * S.activity -
      0.5 * S.orders.reduce((sum, { move }) => sum + move, 0);
  }

  function tags(S, { id }) {
    const need = steer(S) - S.instrument;
    if (S.stage === 'press') {
      const said = statements[id];
      if (!said) return [];
      const wanted = Math.abs(need) < 0.25 ? 0 : Math.sign(need);
      return [direction[said] === wanted ? 'K2:follow' : 'K2:violate'];
    }
    const d = moves[id];
    const result = promiseResult(S.promise, d);
    const out = [];
    if (Math.abs(need - d) < Math.abs(need) - 0.01) out.push('K1:follow');
    else if (Math.abs(need - d) > Math.abs(need) + 0.01 || (d === 0 && Math.abs(need) >= 0.75)) out.push('K1:violate');
    if (result) out.push(result === 'kept' ? 'K2:follow' : 'K2:violate');
    if (S.pulse > G.farReading / 3 && Math.abs(S.expectations - D.target) < 0.8) {
      out.push(d > 0 && d > need + 0.25 ? 'K3:violate' : 'K3:follow');
    }
    return out;
  }

  window.GAME_RULES = {
    config, moves, statements, forecast, strain,
    init: (_seed, tools) => fresh(tools.rand, config.defaultTier),
    actions,
    apply(S, { id }) {
      S.reward = 0;
      S.lastAction = id;
      if (S.stage === 'decide') decide(S, moves[id]);
      else announce(S, id);
    },
    status: (S) => S.outcome ?? 'playing',
    progress(S) {
      if (S.outcome) return Number(S.outcome === 'won');
      const outlook = forecast(S);
      const miss = Math.max(0, Math.abs(outlook.reading - D.target) - S.tolerance / 2) ** 2 +
        0.8 * Math.max(0, outlook.strain - D.strainTarget) ** 2 + (S.expectations - D.target) ** 2;
      return 0.4 * (S.period - 1) / S.periods + 0.6 * Math.exp(-miss / 3) * (0.4 + 0.6 * S.credibility / 100);
    },
    phase(S) {
      const elapsed = (S.period - 1) / S.periods;
      return phases[elapsed < 0.25 ? 0 : elapsed < 0.5 ? 1 : elapsed < 0.75 ? 2 : 3];
    },
    tags,
    env: {
      observe,
      reward: (S) => S.reward,
      task: ({ difficulty }, random) => ({
        difficulty, draws: Array.from({ length: 1 + 2 * Math.max(...tiers.map(({ periods }) => periods)) + 2 * incidents.events.length }, random),
      }),
      setup(S, { spec }) {
        let i = 0;
        Object.assign(S, fresh(() => spec.draws[i++], spec.difficulty));
      },
      verify(S) {
        if (!S.outcome) return null;
        return { success: S.outcome === 'won', outcome: S.outcome, score: round2(100 - S.lossSum),
          metrics: { reading: S.reading, strain: strain(S.activity), credibility: S.credibility, broken: S.broken } };
      },
      counterfactual(S) {
        return [
          { ...S, seed: (S.seed ^ 1) >>> 0 },
          { ...S, _rng: (S._rng ^ 1) >>> 0 },
          ...(S.period < S.periods ? [{ ...S, shocks: S.shocks.map((shock, i) => i >= S.period
            ? { ...shock, load: round2(shock.load + 0.17), pulse: round2(shock.pulse / 2) } : shock) }] : []),
        ];
      },
    },
  };
