  // Generate tomorrow's outcome from the authored domain table, then today's noisy reports.
  const choices = ['sun', 'cloud', 'rain', 'storm', 'fog'];
  const trends = ['cooler', 'same', 'warmer'];
  const cap = (value, min, max) => Math.min(max, Math.max(min, value));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const trendOf = (change) => change >= config.trend.threshold ? 2 : change <= -config.trend.threshold ? 0 : 1;
  const outcomeOf = (id) => choices.indexOf(id.slice(4));

  function weighted(weights, tools) {
    let ticket = tools.rand() * weights.reduce((total, value) => total + value, 0);
    for (let i = 0; i < weights.length; i++) {
      ticket -= weights[i];
      if (ticket < 0) return i;
    }
    return weights.length - 1;
  }

  function blend(answer, accuracy, confusion, tools) {
    return tools.chance(accuracy) ? answer : weighted(confusion[answer], tools);
  }

  function setupSeason(S, tools, tierId) {
    const tier = config.tiers[tierId];
    const timeline = config.opening.map((job) => ({ ...job }));
    for (let i = timeline.length; i <= tier.days; i++) {
      const outcome = weighted(config.transitions[timeline[i - 1].outcome], tools);
      const load = config.loads[outcome] + tools.int(-config.trend.jitter, config.trend.jitter);
      timeline.push({ outcome, load });
    }
    const eligible = Array.from({ length: Math.floor(tier.days / 2) - 1 },
      (_, i) => Math.ceil(tier.days / 2) + 1 + i);
    const bigDays = new Set();
    // Keep one double-stakes commission for the last dispatch in every ranked season.
    if (tier.big) bigDays.add(eligible.pop());
    for (let i = 1; i < tier.big; i++) {
      bigDays.add(eligible.splice(tools.int(0, eligible.length - 1), 1)[0]);
    }
    const briefs = timeline.slice(0, -1).map((today, i) => {
      const tomorrow = timeline[i + 1];
      const training = i < config.opening.length - 1;
      const pulse = trendOf(tomorrow.load - today.load);
      const trend = training ? pulse : blend(pulse, tier.trendAccuracy, config.trend.confusion, tools);
      const signals = config.channels.map(({ confusion }, index) => {
        if (index === 2 && !training && !tools.chance(tier.wire)) return -1;
        const visible = training ? tomorrow.outcome : blend(tomorrow.outcome, tier.accuracy[index], confusion, tools);
        return config.channels[index].codes[visible];
      });
      const change = (trend - 1) * config.trend.step;
      const trace = Array.from({ length: 7 }, (_, j) =>
        today.load + Math.round((j * change) / 6) + (j > 0 && j < 6 ? tools.int(-1, 1) : 0));
      return { trend, signals, trace, bigDay: bigDays.has(i), event: tools.int(0, 3) };
    });
    for (const [i, brief] of briefs.entries()) {
      const uncertain = i >= config.opening.length - 1;
      brief.pressure = (uncertain ? (2 - tier.accuracy[0] - tier.accuracy[1]) / 4 : 0) +
        (brief.signals[2] === -1 ? 0.18 : 0) + (brief.bigDay ? 0.42 : 0);
    }
    Object.assign(S, {
      tier: tierId, day: 1, days: tier.days, trust: tier.start, target: tier.target,
      stage: 'temp', ptemp: null, pressure: briefs[0].pressure, hits: 0, gHits: 0, history: [], events: [], timeline, briefs,
    });
  }

  const status = (S) => S.trust <= 0 ? 'lost' : S.day <= S.days ? 'playing' : S.trust >= S.target ? 'won' : 'lost';
  const current = (S) => Math.min(S.day - 1, S.days - 1);
  const skyScore = (forecast, actual) => config.outcomeScore[forecast][actual];
  const tempScore = (forecast, actual) => config.trendScore[forecast][actual];
  const rivalCall = (S) => S.timeline[current(S)].outcome;
  const action = (id, at, type) => ({ id, at, type });
  const pennants = [action('temp-warmer', 'pennant-warmer', 'temp'), action('temp-cooler', 'pennant-cooler', 'temp')];
  const flags = choices.map((id) => action('fly-' + id, 'flag-' + id, 'fly'));
  const wait = { id: 'wait', idle: true };

  function observe(S) {
    const index = current(S);
    const { trend, signals, trace, event, bigDay } = S.briefs[index];
    const { outcome, load } = S.timeline[index];
    return {
      day: S.day, days: S.days, tier: S.tier, trust: S.trust, target: S.target, stage: S.stage,
      pennant: S.ptemp === null ? 'none' : trends[S.ptemp],
      todayOutcome: choices[outcome], todayLoad: load, trend: trends[trend],
      trace: trace.slice(), signals: signals.slice(), tomorrowEvent: event, bigDay,
      playerHits: S.hits, rivalHits: S.gHits,
    };
  }


  window.GAME_RULES = forecastRules();
