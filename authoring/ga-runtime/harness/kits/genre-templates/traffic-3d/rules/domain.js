// Adapted from the launch traffic simulation. Fictional yard timing rules use the table in config.
  const {
    periodSeconds: PERIOD_S, periods: PERIODS, lostPerPhase: LOST, saturation: SAT,
    cycle, split, offsetStep: OFFSET_STEP, edits: CHANGES, progressionSpeed: SPEED,
    metresPerUnit: CAR_M, delayLimit: DELAY_LIMIT, lanes: LANES, junctions: JUNCTIONS,
    mainDemand: MAIN, reverseRatio, crossReverseRatio, tiers: SCALE, progressionMark,
  } = config;
  const { min: CYCLE_MIN, max: CYCLE_MAX, step: CYCLE_STEP, increaseFrom: CYCLE_FROM } = cycle;
  const { min: SHARE_MIN, max: SHARE_MAX, step: SHARE_STEP } = split;
  const L = 2 * LOST;
  const T_H = PERIOD_S / 3600;

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const r1 = (x) => Math.round(x * 10) / 10;
  const mod = (x, m) => ((x % m) + m) % m;
  const travel = (k) => JUNCTIONS[k].link / SPEED;
  const idealOffset = (k, C) => mod(Math.round(travel(k)), C);
  const circ = (a, b, C) => { const d = mod(a - b, C); return Math.min(d, C - d); };
  const storage = (k, i) => Math.floor(JUNCTIONS[k].blocks[i] / CAR_M);  // vehicles per lane

  // Seeded demand noise in [-1, 1], derived from the hidden noise seed (no stored table).
  function noise(S, i) {
    let h = Math.imul(S.noiseSeed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return (h >>> 0) / 2147483648 - 1;
  }

  function demand(S, k, period) {
    const p = clamp(period, 0, PERIODS - 1);
    const j = JUNCTIONS[k];
    const shift = S.shift[k];
    const cp = clamp(p - shift, 0, PERIODS - 1);
    const n = noise(S, p * 12 + k * 4 + 0);
    const scale = S.scale;
    const main = MAIN[p] * JUNCTIONS[k].throughShare * scale;
    const cross = j.crossDemand[cp] * scale * S.crossBias[k];
    return [
      main * (1 + 0.06 * n),
      main * reverseRatio * (1 + 0.06 * noise(S, p * 12 + k * 4 + 1)),
      cross * (1 + 0.08 * noise(S, p * 12 + k * 4 + 2)),
      cross * crossReverseRatio * (1 + 0.08 * noise(S, p * 12 + k * 4 + 3)),
    ];
  }

  // Time-of-day plan: the typical demand expected next period (no seed noise, no shifted rush).
  function forecast(S, k, period) {
    const p = clamp(period, 0, PERIODS - 1);
    const main = MAIN[p] * JUNCTIONS[k].throughShare * S.scale;
    const cross = JUNCTIONS[k].crossDemand[p] * S.scale;
    return [main, main * reverseRatio, cross, cross * crossReverseRatio].map(Math.round);
  }

  // Effective green per approach after both switching intervals.
  function greens(S, k) {
    const C = S.cycle;
    const share = S.junctions[k].share / 100;
    const gMain = (C - L) * share;
    const gCross = (C - L) * (1 - share);
    return [gMain, gMain, gCross, gCross];
  }

  // Critical flow ratios for the coming period: the larger of the time-of-day plan and the last counts.
  function ratios(S, k) {
    const plan = forecast(S, k, S.period);
    const f = S.junctions[k].flows.map((x, i) => Math.max(x, plan[i]));
    const yMain = Math.max(f[0] / (SAT * LANES[0]), f[1] / (SAT * LANES[1]));
    const yCross = Math.max(f[2] / (SAT * LANES[2]), f[3] / (SAT * LANES[3]));
    return { yMain, yCross, Y: yMain + yCross };
  }
  const openJunctions = (S) => S.junctions.map((j, k) => k).filter((k) => S.junctions[k].open);
  // Cycle estimate for the critical (highest-Y) open junction.
  function webster(S) {
    const Y = Math.max(...openJunctions(S).map((k) => ratios(S, k).Y));
    if (Y >= 0.95) return { Y, C0: CYCLE_MAX };
    return { Y, C0: clamp((1.5 * L + 5) / (1 - Y), CYCLE_MIN, CYCLE_MAX) };
  }
  // Equal critical v/c split target.
  function shareTarget(S, k) {
    const { yMain, yCross } = ratios(S, k);
    return 100 * yMain / Math.max(1e-6, yMain + yCross);
  }

  // Proportion of forward arrivals on green at a downstream junction, from offset vs travel time.
  function arrivalsOnGreen(S, k, lambda) {
    if (k === 0 || !S.junctions[k - 1].open) return lambda;
    const C = S.cycle;
    const a = Math.cos(2 * Math.PI * circ(S.junctions[k].offset, idealOffset(k, C), C) / C);
    return a >= 0 ? lambda + a * (0.92 - lambda) : lambda * (1 + 0.85 * a);
  }

  // One approach over one period: capacity c = s·g/C, uniform delay d1 with progression
  // factor, incremental delay d2, residual queue q1 (v/c > 1 queues grow) and peak queue per lane.
  function approach(S, k, i, v, g) {
    const C = S.cycle;
    const lambda = g / C;
    const cap = SAT * LANES[i] * lambda;
    const X = v / cap;
    const P = i === 0 ? arrivalsOnGreen(S, k, lambda) : lambda;
    const PF = clamp((1 - P) / (1 - lambda), 0.15, 1.8);
    const d1 = 0.5 * C * (1 - lambda) ** 2 / (1 - Math.min(1, X) * lambda);
    const d2 = 900 * T_H * ((X - 1) + Math.sqrt((X - 1) ** 2 + 4 * X / (cap * T_H)));
    const arrivals = v * T_H;
    const q1 = Math.max(0, S.junctions[k].queues[i] + arrivals - cap * T_H);
    const peak = (q1 + (1 - P) * v * C / 3600) / LANES[i];
    return { cap, X, P, PF, d1, d2, q1, peak, arrivals };
  }

  // Worst expected peak queue ÷ block storage next period, from the time-of-day plan and the last counts.
  function expectedFill(S) {
    let worst = 0;
    for (const k of openJunctions(S)) {
      const plan = forecast(S, k, S.period);
      const g = greens(S, k);
      for (let i = 0; i < 4; i++) {
        const v = Math.max(plan[i], S.junctions[k].flows[i]);
        worst = Math.max(worst, approach(S, k, i, v, g[i]).peak / storage(k, i));
      }
    }
    return worst;
  }

  function simulatePeriod(S, tools) {
    const C = S.cycle;
    const period = S.period;
    let delay = 0, vehicles = 0;
    const spills = [];
    const report = [];
    for (const k of openJunctions(S)) {
      const J = S.junctions[k];
      const v = demand(S, k, period);
      const g = greens(S, k);
      const row = { k, x: [], peak: [], wave: 0 };
      for (let i = 0; i < 4; i++) {
        const { X, P, d1, d2, PF, q1, peak, arrivals } = approach(S, k, i, v[i], g[i]);
        const q0 = J.queues[i];
        delay += arrivals * (d1 * PF + d2) + q0 * PERIOD_S / 2;
        vehicles += arrivals;
        J.queues[i] = r1(q1);
        J.flows[i] = Math.round(v[i]);
        J.peaks[i] = r1(peak);
        row.x.push(Math.round(X * 100) / 100);
        row.peak.push(r1(peak));
        if (i === 0 && k > 0) row.wave = Math.round(P * 100);
        if (peak > storage(k, i)) spills.push({ k, i });
      }
      report.push(row);
    }
    S.delay = Math.round(S.delay + delay);
    S.vehicles = Math.round(S.vehicles + vehicles);
    S.avgDelay = r1(S.delay / Math.max(1, S.vehicles));
    const periodDelay = r1(delay / Math.max(1, vehicles));
    S.history.push({ period, cycle: C, delay: periodDelay, spills: spills.length });
    S.lastReport = report;
    S.spill = spills.map(({ k, i }) => k * 4 + i);
    S.events = [];
    if (spills.length) {
      S.events.push(S.warned ? 'gridlock' : 'spillback');
      if (S.warned) { S.status = 'lost'; S.reason = 'gridlock'; }
      S.warned = true;
      S.strikes = S.status === 'lost' ? 2 : 1;   // consecutive periods with a full block; two lock the yard
    } else {
      S.warned = false;
      S.strikes = 0;
    }
    const best = report.reduce((m, r) => Math.max(m, r.wave), 0);
    if (best >= progressionMark) S.events.push('green-wave');
    S.period += 1;
    S.changes = CHANGES;
    if (S.status === 'playing') {
      for (const [k, J] of JUNCTIONS.entries()) {
        if (!S.junctions[k].open && J.opens === S.period) {
          S.junctions[k].open = true;
          S.junctions[k].flows = demand(S, k, S.period - 1).map(Math.round);
          S.events.push(`open-${J.id}`);
        }
      }
      if (S.period >= PERIODS) {
        const ok = S.avgDelay <= DELAY_LIMIT;
        S.status = ok ? 'won' : 'lost';
        S.reason = ok ? 'won' : 'los';
      }
    }
    void tools;
  }

  function los(d) {
    return d <= 10 ? 'A' : d <= 20 ? 'B' : d <= 35 ? 'C' : d <= 55 ? 'D' : d <= 80 ? 'E' : 'F';
  }

  const RUN = { id: 'run', idle: true, type: 'run' };

  // K4: while some queue is expected to fill at least 80 % of its block, a change that shortens the worst
  // expected queue follows the storage rule and one that lengthens it violates it.
  function storageTags(S, action) {
    const before = expectedFill(S);
    if (before < 0.8) return [];
    const next = JSON.parse(JSON.stringify(S));
    rules.apply(next, action, null);
    const after = expectedFill(next);
    return after < before - 0.01 ? ['K4:follow'] : after > before + 0.01 ? ['K4:violate'] : [];
  }

  function timingTags(S, id) {
    const [kind, ks] = id.split('-');
    if (kind === 'cycle') {
      const { C0 } = webster(S);
      const next = clamp(S.cycle + (ks === 'up' ? CYCLE_STEP : -CYCLE_STEP), CYCLE_MIN, CYCLE_MAX);
      const before = Math.abs(S.cycle - C0), after = Math.abs(next - C0);
      return after < before - 1e-9 ? ['K1:follow'] : after > before + 1e-9 ? ['K1:violate'] : [];
    }
    const k = Number(ks);
    const J = S.junctions[k];
    if (kind === 'main' || kind === 'cross') {
      const target = shareTarget(S, k);
      const next = J.share + (kind === 'main' ? SHARE_STEP : -SHARE_STEP);
      const before = Math.abs(J.share - target), after = Math.abs(next - target);
      return after < before - 1e-9 ? ['K2:follow'] : after > before + 1e-9 ? ['K2:violate'] : [];
    }
    const ideal = idealOffset(k, S.cycle);
    const next = mod(J.offset + (kind === 'late' ? OFFSET_STEP : -OFFSET_STEP), S.cycle);
    const before = circ(J.offset, ideal, S.cycle), after = circ(next, ideal, S.cycle);
    return after < before - 1e-9 ? ['K3:follow'] : after > before + 1e-9 ? ['K3:violate'] : [];
  }

  const rules = {
    init(seed, tools) {
      const S = {
        period: 0, cycle: cycle.initial, changes: CHANGES, scale: 1, difficulty: config.defaultDifficulty,
        shift: [0, tools.int(-1, 1), tools.int(-1, 1)],
        crossBias: [1, 0.92 + tools.rand() * 0.16, 0.92 + tools.rand() * 0.16],
        noiseSeed: tools.int(1, 0x7fffffff),
        junctions: JUNCTIONS.map((J) => ({ open: J.opens === 0, share: split.initial, offset: 0,
          flows: [0, 0, 0, 0], queues: [0, 0, 0, 0], peaks: [0, 0, 0, 0] })),
        delay: 0, vehicles: 0, avgDelay: 0, history: [], lastReport: [], spill: [], warned: false, strikes: 0,
        events: [], status: 'playing', reason: '', lastAction: null,
      };
      for (const k of openJunctions(S)) S.junctions[k].flows = demand(S, k, 0).map(Math.round);
      return S;
    },

    actions(S) {
      const out = [];
      if (S.changes > 0) {
        if (S.period >= CYCLE_FROM && S.cycle < CYCLE_MAX) out.push({ id: 'cycle-up', type: 'cycle' });
        if (S.cycle > CYCLE_MIN) out.push({ id: 'cycle-down', type: 'cycle' });
        for (const k of openJunctions(S)) {
          const J = S.junctions[k];
          if (J.share < SHARE_MAX) out.push({ id: `main-${k}`, type: 'main' });
          if (J.share > SHARE_MIN) out.push({ id: `cross-${k}`, type: 'cross' });
          if (k > 0) {
            out.push({ id: `early-${k}`, type: 'offset' });
            out.push({ id: `late-${k}`, type: 'offset' });
          }
        }
      }
      out.push(RUN);
      return out;
    },

    apply(S, action, tools) {
      const id = action.id;
      S.events = [];
      S.lastAction = id;
      if (id === 'run') { simulatePeriod(S, tools); return; }
      S.changes -= 1;
      const [kind, ks] = id.split('-');
      const k = Number(ks);
      if (id === 'cycle-up') S.cycle = Math.min(CYCLE_MAX, S.cycle + CYCLE_STEP);
      else if (id === 'cycle-down') S.cycle = Math.max(CYCLE_MIN, S.cycle - CYCLE_STEP);
      if (id.startsWith('cycle')) {
        for (const J of S.junctions) J.offset = mod(J.offset, S.cycle);
      } else if (kind === 'main') S.junctions[k].share += SHARE_STEP;
      else if (kind === 'cross') S.junctions[k].share -= SHARE_STEP;
      else if (kind === 'early') S.junctions[k].offset = mod(S.junctions[k].offset - OFFSET_STEP, S.cycle);
      else if (kind === 'late') S.junctions[k].offset = mod(S.junctions[k].offset + OFFSET_STEP, S.cycle);
    },

    status: (S) => S.status,
    phase: (S) => {
      const open = openJunctions(S).length;
      return open === 1 ? 'opening' : open === 2 ? 'junctions' : 'rush';
    },

    tags(S, action) {
      const id = action.id;
      if (id === 'run') return [];
      return [...timingTags(S, id), ...storageTags(S, action)];
    },

    progress(S) {
      if (S.status === 'won') return 1;
      if (S.status === 'lost') return 0;
      let worst = 0;
      for (const k of openJunctions(S)) {
        const J = S.junctions[k];
        const g = greens(S, k);
        for (let i = 0; i < 4; i++) {
          const cap = SAT * LANES[i] * g[i] / S.cycle;
          worst = Math.max(worst, J.flows[i] / cap, J.peaks[i] / storage(k, i));
        }
      }
      const time = S.period / PERIODS;
      return clamp(0.45 * time + 0.3 * (1 - clamp(worst - 0.6, 0, 1)) + 0.25 * (1 - clamp(S.avgDelay / 80, 0, 1)), 0, 1);
    },

    env: {
      observe(S) {
        return {
          period: S.period, periods: PERIODS, cycle: S.cycle, changes: S.changes,
          avgDelay: S.avgDelay, warned: S.warned,
          junctions: S.junctions.map((J, k) => ({
            open: J.open, share: J.share, offset: J.offset, travel: Math.round(travel(k)),
            flows: J.flows.slice(), forecast: J.open ? forecast(S, k, S.period) : [0, 0, 0, 0], queues: J.queues.slice(), peaks: J.peaks.slice(),
            storage: [0, 1, 2, 3].map((i) => storage(k, i)),
          })),
        };
      },
      task({ difficulty }, random) {
        return { scale: SCALE[difficulty - 1], jitter: Math.round(random() * 100) / 100 };
      },
      setup(S, { difficulty, spec }) {
        S.difficulty = difficulty;
        S.scale = spec.scale * (1 + (spec.jitter - 0.5) * 0.02);
        for (const k of openJunctions(S)) S.junctions[k].flows = demand(S, k, 0).map(Math.round);
      },
      verify(S) {
        return { success: S.status === 'won', outcome: S.status, score: Math.round(100 - S.avgDelay),
          metrics: { avgDelay: S.avgDelay, periods: S.period, los: los(S.avgDelay) } };
      },
      counterfactual(S) {
        // Future demand noise and the cross-street rush timing are not yet observable.
        return [
          { ...S, noiseSeed: (S.noiseSeed ^ 0x2545f491) >>> 0 },
          { ...S, shift: S.shift.map((x, k) => (k && !S.junctions[k].open ? -x || 1 : x)) },
          { ...S, _rng: (S._rng ^ 0x5bd1e995) >>> 0 },
        ];
      },
    },
  };

  window.GAME_RULES = rules;
  window.YardTiming = {
    periods: PERIODS, periodSeconds: PERIOD_S, edits: CHANGES, delayLimit: DELAY_LIMIT,
    cycle, split, offsetStep: OFFSET_STEP, junctions: JUNCTIONS.map(({ opens, blocks, link }) => ({ opens, blocks, link })),
    lanes: LANES, lost: L, greens, storage,
  };
