  const fronts = [0, 1];
  const pumps = [0, 1];
  const phases = ['opening', 'second-surge', 'crest'];
  const wait = { id: 'wait', type: 'wait', idle: true };
  const gather = (site) => ({ id: 'gather-' + site, type: 'gather', site });
  const build = (lane) => ({ id: 'build-' + lane, type: 'build', lane });
  const send = (unit, lane) => ({ id: 'send-' + unit + '-' + lane, type: 'send', unit, lane });
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const status = (S) => S.round < config.rounds ? 'playing' : S.good >= S.target ? 'won' : 'lost';
  const shift = (pulse, relief) => pulse.map((flow) => Math.max(2, flow - relief));
  const duration = (unit, lane) => config.travel[lane] + config.pumps[unit].lag;

  function forecast(S, wave) {
    S.flow = wave;
    S.time = config.windows[S.round];
    S.pressure = sum(wave) / (2 * (config.base + config.build.gain) + sum(config.pumps.map(({ gain }) => gain)));
  }

  function start(tier, random) {
    const { target, relief } = config.tiers[tier];
    const future = config.waves.slice(1).map((options) => shift(options[Math.floor(random() * options.length)], relief));
    const S = {
      round: 0, good: 0, bad: 0, target, future, stock: 0, nearLeft: config.sources[0].loads,
      built: [false, false], hauler: { job: 'idle', place: -1, eta: 0, total: 0 },
      units: pumps.map(() => ({ lane: -1, from: -1, eta: 0, total: 0 })),
      last: '', notice: '', lastFailure: '', ok: true, events: [], report: [], reward: 0,
    };
    forecast(S, shift(config.waves[0][0], relief));
    return S;
  }

  function capacity(S, lane, horizon = 0) {
    const complete = S.built[lane] ||
      (S.hauler.job === 'build' && S.hauler.place === lane && S.hauler.eta <= horizon);
    return config.base + config.build.gain * Number(complete) + sum(S.units.map((unit, index) =>
      unit.lane === lane && unit.eta <= horizon ? config.pumps[index].gain : 0));
  }

  function actions(S) {
    const moves = [];
    if (S.hauler.job !== 'build') {
      for (const site of fronts) {
        if (S.stock < config.stockMax && (site !== 0 || S.nearLeft > 0) &&
          !(S.hauler.job === 'gather' && S.hauler.place === site)) moves.push(gather(site));
      }
      for (const lane of fronts) {
        if (!S.built[lane] && S.stock >= config.build.cost) moves.push(build(lane));
      }
    }
    for (const unit of pumps) {
      for (const lane of fronts) {
        if (S.units[unit].lane !== lane && S.stock >= config.pumps[unit].cost) moves.push(send(unit, lane));
      }
    }
    return [...moves, wait];
  }

  function notice(S, key, ok = true) {
    S.notice = key;
    S.ok = ok;
    S.events.push(key);
  }

  function order(S, a) {
    if (a.type === 'gather') {
      const trips = config.sources[a.site];
      S.hauler = { job: 'gather', place: a.site, eta: trips.first, total: trips.first };
      notice(S, 'gatherOrdered');
    } else if (a.type === 'build') {
      S.stock -= config.build.cost;
      S.hauler = { job: 'build', place: a.lane, eta: config.build.ticks, total: config.build.ticks };
      notice(S, 'buildOrdered');
    } else if (a.type === 'send') {
      const old = S.units[a.unit];
      const total = duration(a.unit, a.lane) + Number(old.lane >= 0);
      S.stock -= config.pumps[a.unit].cost;
      S.units[a.unit] = { lane: a.lane, from: old.eta === 0 ? old.lane : -1, eta: total, total };
      notice(S, 'pumpOrdered');
    }
  }

  function work(S) {
    const truck = S.hauler;
    if (truck.eta > 0 && --truck.eta === 0) {
      if (truck.job === 'build') {
        S.built[truck.place] = true;
        truck.job = 'idle';
        notice(S, 'built');
      } else {
        const site = config.sources[truck.place];
        S.stock = Math.min(config.stockMax, S.stock + site.yield);
        if (truck.place === 0) S.nearLeft--;
        if (truck.place === 0 && S.nearLeft === 0) truck.job = 'idle';
        else truck.total = truck.eta = site.cycle;
        notice(S, 'delivered');
      }
    }
    for (const unit of S.units) if (unit.eta > 0 && --unit.eta === 0) notice(S, 'pumpReady');
  }

  function crest(S) {
    const handled = fronts.map((lane) => {
      const limit = capacity(S, lane);
      const flow = S.flow[lane];
      return { lane, limit, flow, spill: Math.max(0, flow - limit) };
    });
    const clears = handled.filter(({ spill }) => spill === 0).length;
    S.report.push(handled);
    S.good += clears;
    S.bad += fronts.length - clears;
    S.round++;
    notice(S, clears === 2 ? 'bothDry' : clears === 1 ? 'oneSpill' : 'bothSpill', clears === 2);
    if (clears !== 2) S.lastFailure = 'overflowReason';
    if (S.future.length) forecast(S, S.future.shift());
  }

  function tags(S, a) {
    if (a.type !== 'send' && a.type !== 'build') return [];
    const other = 1 - a.lane;
    const land = a.type === 'build' ? config.build.ticks :
      duration(a.unit, a.lane) + Number(S.units[a.unit].lane >= 0);
    if (land > S.time) return [];
    const hereNeeds = capacity(S, a.lane, S.time) < S.flow[a.lane];
    const otherNeeds = capacity(S, other, S.time) < S.flow[other];
    if (hereNeeds) return ['K1:follow'];
    return otherNeeds ? ['K1:violate'] : [];
  }

  function progress(S) {
    const secured = fronts.map((lane) => Math.min(1, capacity(S, lane, S.time) / S.flow[lane]));
    const provision = 0.045 * S.stock + S.built.filter(Boolean).length * 0.09 +
      (S.hauler.job === 'gather' ? 0.15 : 0);
    return (S.good + 0.65 * sum(secured) + provision) / (S.target + 2);
  }

  function observe(S) {
    const { round, good, bad, target, time, stock, nearLeft, hauler, flow, built, units, report } = S;
    return copy({ round, good, bad, target, time, stock, nearLeft, hauler, flow, built, units,
      capacity: fronts.map((lane) => capacity(S, lane)), report });
  }

  window.GAME_RULES = {
    config, status, actions, tags, progress,
    phase: (S) => phases[Math.min(S.round, phases.length - 1)],
    init(_seed, tools) { return start(config.browserTier, tools.rand); },
    apply(S, a) {
      S.last = a.id;
      S.notice = '';
      S.ok = true;
      S.events = [];
      S.reward = 0;
      order(S, a);
      work(S);
      if (--S.time === 0) {
        crest(S);
        if (status(S) !== 'playing') S.reward = status(S) === 'won' ? 1 : -1;
      }
    },
    env: {
      observe,
      task({ difficulty }, random) {
        return { tier: difficulty, word: 1 + Math.floor(random() * 0xfffffffe) };
      },
      setup(S, { spec }) {
        let word = spec.word;
        const random = () => {
          word = (Math.imul(1664525, word) + 1013904223) >>> 0;
          return word / 0x100000000;
        };
        Object.assign(S, start(spec.tier, random));
      },
      reward: (S) => S.reward,
      verify(S) {
        const outcome = status(S);
        return { success: outcome === 'won', outcome, score: S.good,
          metrics: { dry: S.good, spills: S.bad, target: S.target,
            overflow: sum(S.report.flat().map(({ spill }) => spill)) } };
      },
      counterfactual(S) {
        return [{ ...copy(S), _rng: (S._rng ^ 311) >>> 0,
          future: S.future.map(([left, right]) => [right + 1, left]) }];
      },
    },
  };
