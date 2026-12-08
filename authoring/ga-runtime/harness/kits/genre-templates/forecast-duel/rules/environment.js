  // Publish, settle and verify adapted from games/weather/game/rules.js.
  // The v1 runner calls task setup without the kernel tools. Keep the same kernel PRNG.
  function taskTools(S) {
    const rand = () => {
      S._rng = (S._rng + 0x6d2b79f5) >>> 0;
      let word = S._rng;
      word = Math.imul(word ^ (word >>> 15), word | 1);
      word ^= word + Math.imul(word ^ (word >>> 7), word | 61);
      return ((word ^ (word >>> 14)) >>> 0) / 4294967296;
    };
    return { rand, int: (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1)), chance: (p) => rand() < p };
  }

  function forecastRules() {
    return {
      config,
      meta: { CATS: choices, TEMPS: trends },
      init(seed, tools) {
        const S = {};
        setupSeason(S, tools, config.browserTier);
        return S;
      },
      actions(S) { return [...(S.stage === 'temp' ? pennants : flags), wait]; },
      apply(S, move) {
        if (S.stage === 'temp') {
          S.ptemp = move.idle ? 1 : trends.indexOf(move.id.slice(5));
          S.stage = 'sky';
          S.events = [{ kind: 'pennant', temp: trends[S.ptemp] }];
          return;
        }
        const index = current(S);
        const { event, bigDay } = S.briefs[index];
        const before = S.trust;
        const tomorrow = S.timeline[index + 1];
        const pick = move.idle ? rivalCall(S) : outcomeOf(move.id);
        const actual = tomorrow.outcome;
        const actualTrend = trendOf(tomorrow.load - S.timeline[index].load);
        const multiplier = bigDay ? 2 : 1;
        const ds = skyScore(pick, actual) * multiplier;
        const dt = tempScore(S.ptemp, actualTrend) * multiplier;
        const rival = rivalCall(S);
        const blown = config.classes[pick] !== config.classes[actual];
        const halved = blown && !config.tiers[S.tier].practice;
        S.trust = cap(before + ds + dt, 0, config.trustCap);
        if (halved) S.trust = Math.floor(S.trust / 2);
        if (pick === actual) S.hits++;
        if (rival === actual) S.gHits++;
        const reveal = {
          day: S.day + 1, fc: choices[pick], act: choices[actual], temp: trends[S.ptemp], tact: trends[actualTrend],
          ds, dt, lazy: !!move.idle, blown, halved, delta: S.trust - before, big: bigDay,
          ev: event, grandpa: choices[rival], trust: S.trust,
        };
        S.history.push(reveal);
        S.events = [{ kind: 'reveal', ...reveal }];
        S.day++;
        S.stage = 'temp';
        S.ptemp = null;
        S.pressure = S.briefs[current(S)].pressure;
      },
      status,
      progress(S) { return cap(S.trust / (S.target + 10), 0, 1); },
      phase(S) {
        if (S.day === 1) return 'opening';
        return S.day <= Math.ceil(S.days / 2) ? 'shift' : 'deadline';
      },
      tags(S, move) {
        const view = observe(S);
        if (S.stage === 'temp') {
          const direction = move.idle ? 'same' : move.id.slice(5);
          return [direction === view.trend ? 'K2:follow' : 'K2:violate'];
        }
        const reports = view.signals.map((code, i) => config.channels[i].codes.indexOf(code));
        const [lead, cross, wire] = reports;
        if (lead !== cross || (wire !== -1 && lead !== wire)) return [];
        return [(move.idle ? rivalCall(S) : outcomeOf(move.id)) === lead ? 'K1:follow' : 'K1:violate'];
      },
      skyScore, tempScore,
      env: {
        observe,
        reward(S) {
          const last = S.events[0];
          const raw = last?.kind === 'reveal' ? (last.ds + last.dt) / 6 : 0;
          const ending = status(S);
          return raw + (ending === 'won' ? 1 : ending === 'lost' ? -1 : 0);
        },
        task({ difficulty }) { return { tier: difficulty }; },
        setup(S, { spec }) {
          if (S.tier !== spec.tier) setupSeason(S, taskTools(S), spec.tier);
        },
        verify(S) {
          const outcome = status(S);
          if (outcome === 'playing') return null;
          return { success: outcome === 'won', outcome, score: S.trust,
            metrics: { hits: S.hits, days: S.history.length, grandpaHits: S.gHits } };
        },
        counterfactual(S) {
          const hidden = clone(S);
          for (let i = current(S) + 1; i < hidden.timeline.length; i++) {
            const job = hidden.timeline[i];
            job.outcome = (job.outcome + 1) % choices.length;
            job.load += 1;
          }
          hidden._rng = (S._rng ^ 311) >>> 0;
          return [hidden, { ...S, seed: (S.seed ^ 1) >>> 0 }];
        },
      },

    };
  }
