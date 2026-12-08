  // Planar, pin-jointed truss and moving load test. Adapted from the bridge launch rules.
  // Geometry, materials, vehicle load cases and campaign inputs are compiled from the rule table.
  const { Math, Infinity, Array, Map, Number, Object, JSON } = globalThis;
  const {
    bayLength: BAY, deckLoad: DEAD, testStep: STEP, materials: MATERIALS,
    trucks: TRUCKS, sites: SITES, difficulties: LEVELS, browserTier: DEFAULT_LEVEL,
    loadJitter: LOAD_JITTER, budgetJitter: BUDGET_JITTER, sizingReserve: RESERVE,
    daylight: DAYLIGHT, pressureScale: PRESSURE_SCALE,
  } = config;
  const PI2 = Math.PI * Math.PI;
  const MAT_IDS = ['timber', 'steel', 'cable'];

  // ---------- geometry ----------
  function layout(bays, h, pier) {
    const nodes = [];
    for (let i = 0; i <= bays; i++) nodes.push({ id: `d${i}`, x: i * BAY, y: 0, deck: true, fix: i === 0 ? 'pin' : i === bays || i === pier ? 'roller' : '' });
    for (let i = 1; i < bays; i++) nodes.push({ id: `t${i}`, x: i * BAY, y: h, deck: false, fix: '' });
    const ix = (id) => nodes.findIndex((n) => n.id === id);
    const slots = [];
    const add = (a, b, kind) => slots.push({ a: ix(a), b: ix(b), kind });
    for (let i = 0; i < bays; i++) add(`d${i}`, `d${i + 1}`, 'bottom');
    add('d0', 't1', 'end'); add(`d${bays}`, `t${bays - 1}`, 'end');
    for (let i = 1; i < bays; i++) add(`d${i}`, `t${i}`, 'vertical');
    for (let i = 1; i < bays - 1; i++) add(`t${i}`, `t${i + 1}`, 'top');
    for (let i = 1; i < bays - 1; i++) { add(`t${i}`, `d${i + 1}`, 'diag'); add(`d${i}`, `t${i + 1}`, 'diag'); }
    slots.forEach((s, k) => {
      const A = nodes[s.a], B = nodes[s.b];
      s.id = `slot-${k}`;
      s.len = Math.hypot(B.x - A.x, B.y - A.y);
    });
    return { nodes, slots };
  }

  function capacity(mat, len) {
    const m = MATERIALS[mat];
    const euler = m.ei ? PI2 * m.ei / (len * len) : 0;           // K4
    return { tension: m.tension, compression: Math.min(m.crush, euler) };
  }

  const cost = (mats) => mats.reduce((s, m) => s + (m ? MATERIALS[m].cost : 0), 0);

  // ---------- statics ----------
  // LU factorisation with partial pivoting. Returns null when the structure is a mechanism.
  function factor(K) {
    const n = K.length;
    const A = K.map((row) => row.slice());
    const piv = [];
    let scale = 0;
    for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(A[i][i]));
    const tol = (scale || 1) * 1e-9;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < tol) return null;
      piv.push(p);
      if (p !== c) { const t = A[p]; A[p] = A[c]; A[c] = t; }
      for (let r = c + 1; r < n; r++) {
        const f = A[r][c] / A[c][c];
        A[r][c] = f;
        if (f === 0) continue;
        for (let k = c + 1; k < n; k++) A[r][k] -= f * A[c][k];
      }
    }
    return { A, piv };
  }
  function lusolve({ A, piv }, P) {
    const n = P.length, b = P.slice();
    for (let c = 0; c < n; c++) {
      const p = piv[c];
      if (p !== c) { const t = b[p]; b[p] = b[c]; b[c] = t; }
      for (let r = c + 1; r < n; r++) b[r] -= A[r][c] * b[c];
    }
    for (let r = n - 1; r >= 0; r--) {
      let v = b[r];
      for (let k = r + 1; k < n; k++) v -= A[r][k] * b[k];
      b[r] = v / A[r][r];
    }
    return b;
  }

  // Prepare a structure once: prune dangling unloaded joints, number the free degrees of
  // freedom and cache one stiffness factorisation per set of taut members.
  function prepare(nodes, members) {
    const live = members.map((m) => !!m);
    let pruned = true;
    while (pruned) {
      pruned = false;
      const degree = nodes.map(() => 0);
      members.forEach((m, k) => { if (live[k]) { degree[m.a]++; degree[m.b]++; } });
      members.forEach((m, k) => {
        if (!live[k]) return;
        for (const j of [m.a, m.b]) {
          // A dangling joint that carries no load just swings; it is not a collapse.
          if (degree[j] === 1 && !nodes[j].fix && !nodes[j].deck) { live[k] = false; pruned = true; return; }
        }
      });
    }
    const used = nodes.map(() => false);
    members.forEach((m, k) => { if (live[k]) { used[m.a] = true; used[m.b] = true; } });
    const dof = [];
    nodes.forEach((n, j) => {
      if (!used[j]) return;
      if (n.fix !== 'pin') dof.push(j * 2);
      if (n.fix !== 'pin' && n.fix !== 'roller') dof.push(j * 2 + 1);
    });
    const index = new Map(dof.map((d, i) => [d, i]));
    const geo = members.map((m) => {
      if (!m) return null;
      const A = nodes[m.a], B = nodes[m.b];
      const L = Math.hypot(B.x - A.x, B.y - A.y);
      return { L, c: (B.x - A.x) / L, s: (B.y - A.y) / L, k0: MATERIALS[m.mat].ea / L,
        ids: [m.a * 2, m.a * 2 + 1, m.b * 2, m.b * 2 + 1].map((d) => index.get(d)) };
    });
    const orphan = nodes.some((n, j) => n.deck && !used[j] && !n.fix);
    return { nodes, members, live, used, index, geo, orphan, lu: new Map() };
  }

  function factorFor(P, active) {
    const key = active.map((v) => (v ? 1 : 0)).join('');
    if (P.lu.has(key)) return P.lu.get(key);
    const n = P.index.size;
    const K = Array.from({ length: n }, () => new Array(n).fill(0));
    P.members.forEach((m, k) => {
      if (!active[k]) return;
      const { c, s, k0, ids } = P.geo[k];
      const t = [-c, -s, c, s];
      for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) {
        if (ids[p] === undefined || ids[q] === undefined) continue;
        K[ids[p]][ids[q]] += k0 * t[p] * t[q];
      }
    });
    const f = n ? factor(K) : { A: [], piv: [] };
    P.lu.set(key, f);
    return f;
  }

  // loads: kN per node, downward. Returns {stable, force[] (kN, + tension), slack[]}.
  function solveLoads(P, loads) {
    const none = () => ({ stable: false, force: P.members.map(() => 0), slack: P.members.map(() => false) });
    if (P.orphan) return none();
    const active = P.live.slice();
    const rhs = new Array(P.index.size).fill(0);
    loads.forEach((w, j) => { const i = P.index.get(j * 2 + 1); if (i !== undefined) rhs[i] -= w; });
    for (let iter = 0; iter < 12; iter++) {
      const f = factorFor(P, active);
      if (!f) return { ...none(), slack: P.members.map((m, k) => P.live[k] && !active[k]) };
      const u = P.index.size ? lusolve(f, rhs) : [];
      const force = P.members.map((m, k) => {
        if (!m || !P.live[k]) return 0;
        const { c, s, k0, ids } = P.geo[k];
        const d = ids.map((i) => (i === undefined ? 0 : u[i]));
        const stretch = (d[2] - d[0]) * c + (d[3] - d[1]) * s;
        return active[k] ? k0 * stretch : (stretch > 1e-12 ? Infinity : 0);
      });
      // K3: a cable pushed into compression goes slack and drops out; re-solve.
      let changed = false;
      P.members.forEach((m, k) => {
        if (!m || !P.live[k] || !MATERIALS[m.mat].tensionOnly) return;
        if (active[k] && force[k] < -1e-6) { active[k] = false; changed = true; }
        else if (!active[k] && force[k] === Infinity) { active[k] = true; changed = true; }
      });
      if (!changed) {
        return { stable: true, force: force.map((x) => (Number.isFinite(x) ? x : 0)),
          slack: P.members.map((m, k) => !!m && P.live[k] && !active[k]) };
      }
    }
    return none();
  }

  // Influence rows: member forces for a unit load at each free deck joint with every member taut.
  // Linear superposition of these equals solveLoads whenever no cable is pushed (K2, K3).
  function influence(P) {
    if (P.orphan) return null;
    const f = factorFor(P, P.live);
    if (!f) return null;
    return P.nodes.map((n, j) => {
      const i = P.index.get(j * 2 + 1);
      if (i === undefined || !n.deck) return null;
      const rhs = new Array(P.index.size).fill(0);
      rhs[i] = -1;
      const u = lusolve(f, rhs);
      return P.members.map((m, k) => {
        if (!m || !P.live[k]) return 0;
        const { c, s, k0, ids } = P.geo[k];
        const d = ids.map((q) => (q === undefined ? 0 : u[q]));
        return k0 * ((d[2] - d[0]) * c + (d[3] - d[1]) * s);
      });
    });
  }
  // Superposed forces, or null when a cable would be pushed (then the slack iteration decides).
  function superpose(P, rows, loads) {
    if (!rows) return null;
    const n = P.members.length, force = new Array(n).fill(0);
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j], w = loads[j];
      if (row && w) for (let k = 0; k < n; k++) force[k] += w * row[k];
    }
    if (!P.cables) P.cables = P.members.map((m, k) => (m && P.live[k] && MATERIALS[m.mat].tensionOnly ? k : -1)).filter((k) => k >= 0);
    for (const k of P.cables) if (force[k] < -1e-6) return null;
    return { stable: true, force, slack: new Array(n).fill(false) };
  }

  function analyse(nodes, members, loads) { return solveLoads(prepare(nodes, members), loads); }

  // Deck joint loads for a truck whose front axle is at xf (m).
  function truckLoads(nodes, bays, truck, xf) {
    const loads = nodes.map((n) => (n.deck ? DEAD : 0));
    truck.axles.forEach((share, i) => {
      const x = xf - i * truck.spacing;
      if (x < 0 || x > bays * BAY) return;
      const w = truck.weight * share, p = x / BAY, k = Math.min(bays - 1, Math.floor(p)), f = p - k;
      loads[k] += w * (1 - f);
      loads[k + 1] += w * f;
    });
    return loads;
  }

  function positions(bays, truck) {
    const out = [];
    const end = bays * BAY + truck.spacing;
    const count = Math.floor(end / STEP + 1e-9);
    for (let i = 0; i <= count; i++) out.push(Math.round(i * STEP * 1000) / 1000);
    if (out.at(-1) < end - 1e-9) out.push(end);
    return out;
  }

  // The truck test. Rolls the truck across and stops at the first failure.
  // Returns per-slot envelopes up to the end of the test and the failure, if any.
  function truckTest(site, mats) {
    const { nodes, slots } = site;
    const members = slots.map((s, k) => (mats[k] ? { a: s.a, b: s.b, mat: mats[k] } : null));
    const maxT = slots.map(() => 0), maxC = slots.map(() => 0);
    const xs = positions(site.bays, site.truck);
    const prep = prepare(nodes, members);
    const infl = influence(prep);
    for (let p = 0; p < xs.length; p++) {
      const loads = truckLoads(nodes, site.bays, site.truck, xs[p]);
      const res = superpose(prep, infl, loads) || solveLoads(prep, loads);
      if (!res.stable) {
        const slack = res.slack.map((v, k) => (v ? k : -1)).filter((k) => k >= 0);
        return { pass: false, at: p, x: xs[p], positions: xs.length, cause: slack.length ? 'slack' : 'unstable', broken: slack, maxT, maxC };
      }
      const broken = [];
      let cause = '';
      res.force.forEach((f, k) => {
        if (!members[k]) return;
        if (f > 0) maxT[k] = Math.max(maxT[k], f); else maxC[k] = Math.max(maxC[k], -f);
        const cap = capacity(members[k].mat, slots[k].len);
        if (f > cap.tension + 1e-9) { broken.push(k); cause ||= 'snap'; }
        if (-f > cap.compression + 1e-9) {
          broken.push(k);
          cause ||= cap.compression < MATERIALS[members[k].mat].crush ? 'buckle' : 'crush';
        }
      });
      if (broken.length) return { pass: false, at: p, x: xs[p], positions: xs.length, cause, broken, maxT, maxC };
    }
    return { pass: true, at: xs.length - 1, x: xs[xs.length - 1], positions: xs.length, cause: '', broken: [], maxT, maxC };
  }

  // Forces at one truck position, for the view's live animation (same code path).
  function forcesAt(site, mats, xf) {
    const members = site.slots.map((s, k) => (mats[k] ? { a: s.a, b: s.b, mat: mats[k] } : null));
    return analyse(site.nodes, members, truckLoads(site.nodes, site.bays, site.truck, xf));
  }

  // The cheapest material that carries a demand, or '' when none does.
  function cheapest(len, t, c, allowed = MAT_IDS) {
    let best = '';
    for (const id of allowed) {
      const cap = capacity(id, len);
      if (t <= cap.tension && c <= cap.compression && (c === 0 || cap.compression > 0)) {
        if (!best || MATERIALS[id].cost < MATERIALS[best].cost) best = id;
      }
    }
    return best;
  }

  // Size one candidate topology against the force envelope, then test the finished candidate.
  // Reference budgets use the least expensive passing candidate found by this search.
  function sizeDesign(site, mats) {
    const allowed = site.tools || MAT_IDS;
    const fixed = site.fixed || [];
    function strongest(len) {
      const candidates = allowed.filter((id) => !MATERIALS[id].tensionOnly);
      return candidates.reduce((best, id) => {
        const a = capacity(id, len), b = capacity(best, len);
        return a.compression > b.compression || (a.compression === b.compression && a.tension > b.tension) ? id : best;
      });
    }
    const stocks = site.slots.map((s) => strongest(s.len));
    mats = mats.map((m, k) => fixed[k] || (m ? stocks[k] : ''));
    for (let round = 0; round < 6; round++) {
      const demands = envelope(site, mats);
      if (!demands) break;
      const next = site.slots.map((s, k) => (fixed[k] || (mats[k]
        ? cheapest(s.len, demands.maxT[k] * RESERVE, demands.maxC[k] * RESERVE, allowed) || stocks[k]
        : '')));
      if (next.join() === mats.join()) break;
      mats = next;
    }
    for (let round = 0; round < 8; round++) {
      const res = truckTest(site, mats);
      if (res.pass || !res.broken.length) break;
      let changed = false;
      for (const k of res.broken) {
        if (fixed[k] || mats[k] === stocks[k]) continue;
        mats[k] = stocks[k];
        changed = true;
      }
      if (!changed) break;
    }
    return mats;
  }
  // Each VM holds its own bounded cache. The rule table is constant in a package.
  const refMemo = new Map();
  function refKey(site) {
    return JSON.stringify([site.bays, site.h, site.pier, site.truck.weight, site.truck.spacing,
      site.truck.axles, site.tools || MAT_IDS, site.fixed?.some(Boolean) ? site.fixed : []]);
  }

  function referenceDesign(site) {
    const key = refKey(site);
    if (!refMemo.has(key)) {
      if (refMemo.size >= 256) refMemo.delete(refMemo.keys().next().value);
      refMemo.set(key, searchDesign(site));
    }
    return refMemo.get(key)?.slice() ?? null;
  }

  function searchDesign(site) {
    const diags = [];
    site.slots.forEach((s, k) => { if (s.kind === 'diag') diags.push(k); });
    const bays = diags.length / 2;
    let best = null;
    for (let mask = 0; mask < (1 << bays); mask++) {
      const mats = site.slots.map((s, k) => {
        if (site.fixed && site.fixed[k]) return site.fixed[k];
        if (s.kind !== 'diag') return true;
        const i = diags.indexOf(k);
        return (i % 2) === ((mask >> (i >> 1)) & 1) ? true : '';
      });
      const sized = sizeDesign(site, mats);
      if (!truckTest(site, sized).pass) continue;
      const c = cost(sized);
      if (!best || c < best.c) best = { c, mats: sized };
    }
    return best?.mats ?? null;
  }


  // ---------- campaign ----------
  function makeSpec(level, rand) {
    const L = LEVELS[level];
    return {
      level,
      trucks: L.trucks,
      sites: L.sites.map((i) => ({
        base: i,
        load: Math.round(L.load * (1 + LOAD_JITTER * (2 * rand() - 1)) * 100) / 100,
        budget: Math.round(L.budget * (1 + BUDGET_JITTER * (2 * rand() - 1)) * 100) / 100,
        prebuilt: L.prebuilt,
        pick: Math.floor(rand() * 1e9),
      })),
    };
  }

  function buildSite(def) {
    const base = SITES[def.base];
    const { nodes, slots } = layout(base.bays, base.h, base.pier);
    const t = TRUCKS[base.truck];
    const truck = { kind: base.truck, axles: t.axles, spacing: t.spacing, weight: Math.round(t.weight * def.load) };
    const tools = base.tools.slice();
    const site = { id: base.id, index: def.base, bays: base.bays, h: base.h, pier: base.pier || 0, nodes, slots, truck, tools, practiceAttempts: base.practiceAttempts };
    const ref = referenceDesign(site);
    if (!ref) throw new Error('No passing reference design for ' + site.id + ' at load ' + truck.weight);
    const mats = slots.map(() => '');
    const locked = slots.map(() => false);
    // Locks are a subset of the same buildable reference used to set the budget.
    let r = def.pick >>> 0;
    const next = () => { r = (Math.imul(r ^ (r >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return r / 4294967296; };
    slots.forEach((s, k) => {
      if (!ref[k]) return;
      const keep = base.lockedKinds.includes(s.kind) || next() < def.prebuilt;
      if (keep) { mats[k] = ref[k]; locked[k] = true; }
    });
    // Budget: what the cheapest passing design costs with the parts on hand, plus a margin.
    const constrained = locked.some(Boolean) ? referenceDesign({ ...site, fixed: mats }) : ref;
    // The unconstrained reference is always legal here: every lock comes from it.
    const own = constrained && cost(constrained) <= cost(ref) ? constrained : ref;
    const refCost = cost(own);
    const preCost = cost(mats);
    const budget = Math.max(refCost - preCost + 2, Math.round((refCost - preCost) * base.margin * def.budget));
    const need = siteNeeds(site, own);
    // Structural pressure in [0, 1]: the total force the working design's members must carry under
    // the load (sum of each member's peak pull or push), relative to the authored scale.
    const total = own.reduce((sum, mat, k) => (mat ? sum + Math.max(need[k].t, need[k].c) : sum), 0);
    const pressure = Math.round(Math.min(1, total / PRESSURE_SCALE) * 1000) / 1000;
    return { ...site, mats, locked, plan: own, need, pressure, budget, startBudget: budget, refCost, day: 0, daylight: DAYLIGHT.perSlot * slots.length + DAYLIGHT.extra };
  }

  function startCampaign(S, spec) {
    S.spec = spec;
    S.siteIndex = 0;
    S.trucks = spec.trucks;
    S.trucksStart = spec.trucks;
    S.tool = MAT_IDS[0];
    S.score = 0;
    S.results = [];
    S.attempts = 0;
    S.events = [];
    S.lastTest = null;
    S.marks = [];
    S.site = buildSite(spec.sites[0]);
    if (!S.site.tools.includes(S.tool)) S.tool = S.site.tools[0];
    S.marks = S.site.slots.map(() => 0);
    S.outcome = 'playing';
    S.reward = 0;
  }

  function nextSite(S) {
    S.siteIndex += 1;
    if (S.siteIndex >= S.spec.sites.length) { S.outcome = 'won'; return; }
    S.site = buildSite(S.spec.sites[S.siteIndex]);
    if (!S.site.tools.includes(S.tool)) S.tool = S.site.tools[0];
    S.marks = S.site.slots.map(() => 0);
    S.attempts = 0;
  }

  function runTest(S, dusk) {
    const site = S.site;
    const res = truckTest(site, site.mats);
    S.attempts += 1;
    // Chalk marks: the strongest force each member showed, signed (+ tension).
    S.marks = site.slots.map((s, k) => {
      if (!site.mats[k]) return 0;
      const v = res.maxT[k] >= res.maxC[k] ? res.maxT[k] : -res.maxC[k];
      return Math.round(v * 10) / 10;
    });
    S.lastTest = {
      pass: res.pass, at: res.at, x: res.x, positions: res.positions, cause: res.cause, broken: res.broken.slice(),
      mats: site.mats.slice(), truck: site.truck.kind, dusk: !!dusk, attempt: S.attempts,
      base: site.index, truckSpec: { ...site.truck, axles: site.truck.axles.slice() }, peak: S.marks.slice(),
    };
    if (res.pass) {
      const left = site.budget;
      S.score += left + 10;
      S.results.push({ site: site.id, left, attempts: S.attempts });
      S.events.push({ kind: 'crossed', site: site.id, left, dusk: !!dusk });
      S.reward += 0.5;
      nextSite(S);
    } else {
      // The opening crew protects the practice cart and completes the span after the last retry.
      const free = site.practiceAttempts > 0;
      if (!free) S.trucks -= 1;
      res.broken.forEach((k) => { site.mats[k] = ''; site.locked[k] = false; });
      if (free) site.freeFails = (site.freeFails || 0) + 1;
      const crew = free && site.freeFails >= site.practiceAttempts;
      S.events.push({ kind: 'collapse', site: site.id, cause: res.cause, broken: res.broken.slice(), x: res.x, dusk: !!dusk, free, crew });
      S.reward -= 0.25;
      site.day = 0;
      if (crew) {
        // The crew supply a passing span with no score bonus for the player.
        site.mats = site.plan.slice();
        S.results.push({ site: site.id, left: 0, attempts: S.attempts, crew: true });
        S.events.push({ kind: 'crossed', site: site.id, left: 0, dusk: !!dusk, crew: true });
        nextSite(S);
        return;
      }
      if (S.trucks <= 0) S.outcome = 'lost';
    }
  }

  function slotLegal(S, k) {
    const site = S.site;
    if (site.locked[k]) return false;
    const cur = site.mats[k];
    if (cur === S.tool) return true; // take it out again (full refund)
    const delta = MATERIALS[S.tool].cost - (cur ? MATERIALS[cur].cost : 0);
    return delta <= site.budget;
  }

  // Full force envelope of a design (no capacity checks). null when it cannot stand.
  function envelope(site, mats) {
    const members = site.slots.map((s, k) => (mats[k] ? { a: s.a, b: s.b, mat: mats[k] } : null));
    const prep = prepare(site.nodes, members);
    const infl = influence(prep);
    const maxT = mats.map(() => 0), maxC = mats.map(() => 0), slack = mats.map(() => false);
    for (const x of positions(site.bays, site.truck)) {
      const loads = truckLoads(site.nodes, site.bays, site.truck, x);
      const res = superpose(prep, infl, loads) || solveLoads(prep, loads);
      if (!res.stable) return null;
      res.force.forEach((f, k) => { if (f > maxT[k]) maxT[k] = f; if (-f > maxC[k]) maxC[k] = -f; if (res.slack[k]) slack[k] = true; });
    }
    return { maxT, maxC, slack };
  }

  // What each slot really carries in the site's working bridge (its cheapest passing design, with
  // that slot added as steel when the design leaves it empty). Computed once per site; honest tags
  // compare the chosen material with this demand, so a tag never depends on half-built scaffolding.
  function siteNeeds(site, plan) {
    const own = envelope(site, plan);
    return site.slots.map((s, k) => {
      let env = own;
      if (!plan[k]) { const mats = plan.slice(); mats[k] = site.tools.find((id) => !MATERIALS[id].tensionOnly); env = envelope(site, mats); }
      if (!env) return { t: 0, c: 0 };
      return { t: Math.round(env.maxT[k] * 10) / 10, c: Math.round(Math.max(env.maxC[k], env.slack[k] ? 1 : 0) * 10) / 10 };
    });
  }
  function demand(S, k) { return S.site.need[k]; }
  // Does a material carry a slot's demand? (K3 cable pull only, K4/K5 capacity)
  function holds(mat, len, need) {
    const cap = capacity(mat, len);
    return need.t <= cap.tension && need.c <= cap.compression && (need.c <= 0.5 || cap.compression > 0);
  }

  const rules = {
    config,
    init(seed, t) {
      const S = {};
      startCampaign(S, makeSpec(DEFAULT_LEVEL, t.rand));
      return S;
    },
    actions(S) {
      const out = [];
      for (const id of S.site.tools) if (id !== S.tool) out.push({ id: `tool-${id}`, type: 'tool', at: `tool-${id}` });
      S.site.slots.forEach((s, k) => { if (slotLegal(S, k)) out.push({ id: s.id, type: 'slot', at: s.id }); });
      out.push({ id: 'test', idle: true, type: 'test' });
      return out;
    },
    apply(S, a) {
      S.events = [];
      S.reward = 0;
      if (a.id === 'test') { runTest(S, false); return; }
      if (a.id.startsWith('tool-')) {
        S.tool = a.id.slice(5);
      } else {
        const k = Number(a.id.slice(5));
        const site = S.site;
        const cur = site.mats[k];
        if (cur === S.tool) {
          site.budget += MATERIALS[cur].cost;
          site.mats[k] = '';
          S.events.push({ kind: 'remove', slot: k, mat: cur });
        } else {
          site.budget += (cur ? MATERIALS[cur].cost : 0) - MATERIALS[S.tool].cost;
          site.mats[k] = S.tool;
          S.events.push({ kind: 'place', slot: k, mat: S.tool, swapped: cur || '' });
        }
      }
      S.site.day += 1;
      if (S.site.day >= S.site.daylight) runTest(S, true);
    },
    status(S) { return S.outcome; },
    // Share of the site's working design that is built with members that carry their load, less
    // the money spent beyond that design (over-strong or unneeded members).
    progress(S) {
      const n = S.spec.sites.length;
      if (S.outcome === 'won') return 1;
      const site = S.site;
      let want = 0, ok = 0, waste = 0;
      site.plan.forEach((m, k) => {
        const cur = site.mats[k];
        if (m) want += 1;
        if (m && cur && holds(cur, site.slots[k].len, site.need[k])) ok += 1;
        if (cur && !site.locked[k]) waste += Math.max(0, MATERIALS[cur].cost - (m ? MATERIALS[m].cost : 0));
      });
      const q = 0.8 * ok / Math.max(1, want) - 0.2 * Math.min(1, waste / Math.max(1, site.startBudget));
      return Math.max(0, Math.min(1, (S.siteIndex + Math.max(0, q)) / n));
    },
    tags(S, a) {
      if (a.id === 'test') {
        const res = truckTest(S.site, S.site.mats);
        // K1 triangulate, K3 cable tension-only, K4 buckling, K5 capacity (design/knowledge.json)
        if (res.pass) return ['K1:follow', 'K5:follow'];
        const tags = [{ unstable: 'K1:violate', slack: 'K3:violate' }[res.cause] || 'K5:violate'];
        if (res.cause === 'buckle') tags.push('K4:violate');
        // K6: a cable in the bottom chord goes slack only where the chord is pushed, which is over a pier (hogging).
        if (res.cause === 'slack' && S.site.pier && res.broken.some((k) => S.site.slots[k].kind === 'bottom')) tags.push('K6:violate');
        return tags;
      }
      if (!a.id.startsWith('slot-')) return [];
      const k = Number(a.id.slice(5));
      const site = S.site, s = site.slots[k];
      if (site.mats[k] === S.tool) return [];
      const d = demand(S, k);
      if (!d) return [];
      const tags = [];
      const pushed = d.c > 0.5, pulled = d.t > 0.5;
      // K6 concerns the chord forces that reverse over a pier: bottom chord pushed, top chord pulled.
      const hogBottom = site.pier && s.kind === 'bottom' && pushed;
      const hogTop = site.pier && s.kind === 'top' && pulled;
      if (MATERIALS[S.tool].tensionOnly) {
        if (pushed) tags.push('K3:violate');
        else if (pulled) tags.push('K3:follow');
        if (hogBottom) tags.push('K6:violate');
        else if (hogTop) tags.push('K6:follow');
      } else {
        const cap = capacity(S.tool, s.len);
        if (pushed && d.c > cap.compression) {
          tags.push('K5:violate');
          if (cap.compression < MATERIALS[S.tool].crush) tags.push('K4:violate');
        } else if (pushed && site.tools.some((id) => {
          const cheaper = MATERIALS[id];
          const limit = capacity(id, s.len).compression;
          return !cheaper.tensionOnly && cheaper.cost < MATERIALS[S.tool].cost && limit < cheaper.crush && d.c > limit;
        })) tags.push('K4:follow');
        else if (d.t > cap.tension) tags.push('K5:violate');
        else if (pushed || pulled) tags.push('K5:follow');
        if (hogBottom) tags.push('K6:follow');
      }
      return tags;
    },
    phase(S) { return S.outcome === 'playing' ? S.site.id : S.outcome; },

    // Shared with the view and the informed baseline (same code path as the rules).
    lib: { MATERIALS, TRUCKS, SITES, BAY, DEAD, capacity, analyse, truckTest, forcesAt, positions, referenceDesign, layout, refKey, searchDesign, truckLoads, envelope },

    env: {
      observe(S) {
        const site = S.site;
        return {
          site: S.siteIndex,
          sites: S.spec.sites.length,
          bays: site.bays,
          height: site.h,
          pier: site.pier,
          budget: site.budget,
          daylightLeft: site.daylight - site.day,
          trucks: S.trucks,
          practiceLeft: Math.max(0, site.practiceAttempts - (site.freeFails || 0)),
          tool: S.tool,
          tools: site.tools.slice(),
          truckWeight: site.truck.weight,
          axleSpacing: site.truck.spacing,
          rearShare: site.truck.axles[1],
          nodes: site.nodes.map((n) => ({ x: n.x, y: n.y, fix: n.fix || 'free' })),
          slots: site.slots.map((s, k) => ({
            a: s.a, b: s.b, mat: site.mats[k] || 'none', locked: site.locked[k], mark: S.marks[k],
          })),
          lastResult: S.lastTest ? (S.lastTest.pass ? 'pass' : S.lastTest.cause) : 'none',
        };
      },
      reward(S) {
        const st = S.outcome;
        if (st === 'won') return 1 + S.reward;
        if (st === 'lost') return -1 + S.reward;
        return S.reward;
      },
      task({ difficulty }, random) {
        return makeSpec(Math.max(0, Math.min(LEVELS.length - 1, difficulty)), random);
      },
      setup(S, { spec }) {
        startCampaign(S, spec);
      },
      verify(S) {
        const outcome = S.outcome;
        const left = S.results.reduce((s, r) => s + r.left, 0);
        return {
          success: outcome === 'won', outcome, score: S.score,
          metrics: { sitesCleared: S.results.length, trucksLeft: S.trucks, budgetLeft: left },
        };
      },
      counterfactual(S) {
        return [
          { ...S, seed: (S.seed ^ 1) >>> 0, _rng: (S._rng ^ 1) >>> 0 },
          { ...S, spec: { ...S.spec, sites: S.spec.sites.map((site, i) =>
            i > S.siteIndex ? { ...site, pick: site.pick ^ 1, load: site.load + 0.01 } : site) } },
        ];
      },
    },
  };
  window.GAME_RULES = rules;
