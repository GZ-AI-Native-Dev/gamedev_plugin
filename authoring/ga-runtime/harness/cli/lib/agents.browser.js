// Injected into the game page by `ga`. Plays episodes through window.__GA__ only.
// Kept dependency-free and deterministic: every agent takes its own seeded RNG.
(() => {
  const GA = () => window.__GA__;

  const actionType = (action) => action.type || action.id.replace(/-\d+$/, '');

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash(obj) {
    const s = JSON.stringify(obj);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  function tagsOf(a) {
    try { return GA().actionTags(a) || []; } catch { return []; }
  }

  function badNumbers(obj, path = 's', out = [], depth = 0) {
    if (depth > 8 || out.length > 5) return out;
    if (typeof obj === 'number' && !Number.isFinite(obj)) out.push(path);
    else if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) badNumbers(obj[k], `${path}.${k}`, out, depth + 1);
    }
    return out;
  }

  const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
  const violates = (a) => tagsOf(a).some((t) => t.endsWith(':violate'));
  const violatesRule = (a, k) => tagsOf(a).includes(`${k}:violate`);

  // Value of the current position for search: terminal states dominate progress.
  function value() {
    const st = GA().status();
    if (st === 'won') return 2;
    if (st === 'lost') return -1;
    const p = Number(GA().progress());
    return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
  }

  // One-step greedy on the game's own progress heuristic.
  // Passes (the idle action) only when every other action would make things worse.
  function greedy(acts) {
    const snap = GA().snapshot();
    const here = value();
    let best = null, bestV = -Infinity;
    for (const a of acts) {
      if (a.idle) continue;
      GA().restore(snap); GA().step(a);
      const v = value();
      if (v > bestV) { bestV = v; best = a; }
    }
    GA().restore(snap);
    if (!best || bestV < here - 1e-9) return acts.find((a) => a.idle) || best || acts[0];
    return best;
  }

  // Rollout policy: epsilon-greedy on progress, avoiding actions that act out a misconception.
  function rollout(r, depth, avoid, eps) {
    for (let d = 0; d < depth && GA().status() === 'playing'; d++) {
      let acts = GA().legalActions();
      if (avoid) { const ok = acts.filter((a) => !violates(a)); if (ok.length) acts = ok; }
      // Players rarely pass while there is something else to do: a random move picks the idle
      // action only 15% of the time when alternatives exist.
      const busy = acts.filter((a) => !a.idle);
      const randomMove = busy.length && r() > 0.15 ? pick(busy, r) : pick(acts, r);
      GA().step(r() < eps ? randomMove : greedy(acts));
    }
    return value();
  }

  // Flat Monte Carlo choice among candidates.
  function searchChoose(candidates, r, opts) {
    if (candidates.length === 1) return candidates[0];
    const api = GA();
    const snap = api.snapshot();
    const search = () => {
      let best = candidates[0], bestV = -Infinity;
      // Mean alone gives no signal when random play almost always loses. The best rollout
      // shows what the move makes possible. Blend both and break ties at random.
      try {
        for (const a of candidates) {
          let total = 0, top = -Infinity;
          for (let i = 0; i < opts.rollouts; i++) {
            api.restore(snap);
            api.step(a);
            const v = rollout(r, opts.rolloutDepth, true, i % 2 ? 1 : 0.35);
            total += v; if (v > top) top = v;
          }
          const v = 0.5 * (total / opts.rollouts) + 0.5 * top + r() * 1e-6;
          if (v > bestV) { bestV = v; best = a; }
        }
        return best;
      } finally {
        api.restore(snap);
      }
    };
    return typeof api.withoutNotifications === 'function' ? api.withoutNotifications(search) : search();
  }

  const AGENTS = {
    idle: () => (acts) => acts.find((a) => a.idle) || acts[0],
    random: (r) => (acts) => pick(acts, r),
    informed: (r, opts) => (acts) => {
      const ok = acts.filter((a) => !violates(a));
      return searchChoose(ok.length ? ok : acts, r, opts);
    },
    // A careful player who slips: informed, but 30% of moves random (reaches late beats, unlike random).
    noisy: (r, opts) => {
      const inf = AGENTS.informed(r, opts);
      return (acts) => (r() < 0.3 ? pick(acts, r) : inf(acts));
    },
    // Spams one action type whenever it is legal, otherwise plays randomly without passing.
    mono: (r, opts) => (acts) => {
      const mine = acts.filter((a) => actionType(a) === opts.type);
      if (mine.length) return pick(mine, r);
      const busy = acts.filter((a) => !a.idle);
      return busy.length ? pick(busy, r) : acts[0];
    },
    // Acts out one misconception whenever it can, otherwise plays like the informed agent.
    misconception: (r, opts) => (acts) => {
      const wrong = acts.filter((a) => violatesRule(a, opts.rule));
      if (wrong.length) return searchChoose(wrong, r, opts);
      const ok = acts.filter((a) => !violates(a));
      return searchChoose(ok.length ? ok : acts, r, opts);
    },
  };

  // Play one episode. Returns a compact record; never throws (errors are part of the record).
  function episode(agentName, seed, opts, entry) {
    const r = rng(seed * 7919 + 17);
    const rec = { agent: agentName, seed, steps: 0, status: 'playing', error: null, nonfinite: [],
      emptyActions: false, badIdle: false, tags: {}, offered: {}, trace: [], traceTypes: [], phases: {} };
    const offeredTypes = new Set();
    rec.maxNonIdle = 0;
    const hasPhase = typeof GA().phase === 'function';
    let cur = null;
    const enter = () => {
      if (!hasPhase) return;
      const p = String(GA().phase());
      if (p !== cur) { cur = p; (rec.phases[p] = rec.phases[p] || { entered: 0, died: 0 }).entered++; }
    };
    try {
      GA().reset(seed);
      if (entry) {
        // Reach the first decision in the beat through the ordinary rules.
        for (const id of entry.actions) {
          if (GA().status() !== 'playing' || GA().phase() === entry.beat) {
            throw new Error('prefix continued beyond the first decision of the declared beat');
          }
          const acts = GA().legalActions();
          const move = acts.find((action) => action.id === id);
          if (!move) throw new Error(`prefix action "${id}" is not legal`);
          if (acts.filter((action) => action.idle).length !== 1) rec.badIdle = true;
          GA().step(move);
          rec.steps++;
          if (badNumbers(GA().state()).length) throw new Error('nonfinite state during prefix');
        }
        if (GA().status() !== 'playing' || GA().phase() !== entry.beat) {
          throw new Error('prefix does not reach a playable state in the declared beat');
        }
      }
      enter();
      const choose = AGENTS[agentName](r, opts);
      while (GA().status() === 'playing' && rec.steps < opts.maxSteps) {
        const acts = GA().legalActions();
        if (!Array.isArray(acts) || acts.length === 0) { rec.emptyActions = true; break; }
        if (acts.filter((a) => a && a.idle).length !== 1) rec.badIdle = true;
        const seen = new Set();
        let nonIdle = 0;
        for (const x of acts) {
          for (const t of tagsOf(x)) seen.add(t);
          if (!x.idle) {
            nonIdle++;
            offeredTypes.add(actionType(x));
          }
        }
        rec.maxNonIdle = Math.max(rec.maxNonIdle, nonIdle);
        for (const t of seen) rec.offered[t] = (rec.offered[t] || 0) + 1;
        const a = choose(acts);
        for (const t of tagsOf(a)) rec.tags[t] = (rec.tags[t] || 0) + 1;
        if (opts.keepTrace) {
          rec.trace.push(a.id);
          rec.traceTypes.push(actionType(a));
        }
        GA().step(a);
        rec.steps++;
        if (entry && GA().status() === 'playing' && GA().phase() !== entry.beat) {
          rec.exitedBeat = true;
          break;
        }
        if (GA().status() === 'playing') enter();
        if (rec.steps % 25 === 0) {
          const bad = badNumbers(GA().state());
          if (bad.length) { rec.nonfinite = bad; break; }
        }
      }
      rec.status = GA().status();
      if (rec.status === 'lost' && cur !== null) rec.phases[cur].died++;
      const bad = badNumbers(GA().state());
      if (bad.length) rec.nonfinite = bad;
    } catch (e) {
      rec.error = String(e && e.stack ? e.stack : e).slice(0, 500);
    }
    rec.offeredTypes = [...offeredTypes];
    return rec;
  }

  function runScript(seed, ids) {
    GA().reset(seed);
    const missing = [], hashes = [hash(GA().state())];
    for (const id of ids) {
      const a = GA().legalActions().find((x) => x.id === id);
      if (!a) { missing.push(id); break; }
      GA().step(a);
      hashes.push(hash(GA().state()));
    }
    return { state: GA().state(), status: GA().status(), missing, hashes };
  }

  window.__GA_AGENTS__ = { episode, hash, runScript, badNumbers };
})();
