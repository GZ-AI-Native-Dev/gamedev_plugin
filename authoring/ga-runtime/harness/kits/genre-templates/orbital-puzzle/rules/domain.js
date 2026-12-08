  // Adapted from the launch orbital game. The fictional field and route are authored data.
  const { mu: MU, coreRadius: R_CORE, hazardRadius: R_HAZARD, maxRadius: R_MAX,
    tick: TICK, warp: WARP, captureRadius: CAP, closingPerKm: CLOSE, exhaustVelocity: VE,
    dryMass: DRY, fuelCapacity: FUEL_CAPACITY, circularEccentricity: ROUND } = config.physics;
  const BURNS = [200, 50, 10];
  const TAU = 2 * Math.PI;
  const radians = (degrees) => degrees * Math.PI / 180;

  const q = (v, f) => Math.round(v * f) / f;
  const wrap = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };
  const nOf = (r) => Math.sqrt(MU / (r * r * r));
  const vCirc = (r) => Math.sqrt(MU / r);

  // ---------- two-body mechanics ----------
  function elements(p) {
    const r = Math.hypot(p.x, p.y);
    const v2 = p.vx * p.vx + p.vy * p.vy;
    const rv = p.x * p.vx + p.y * p.vy;
    const eps = v2 / 2 - MU / r;                       // vis-viva: v^2/2 - mu/r = -mu/2a
    const a = -MU / (2 * eps);
    const k = v2 - MU / r;
    const ex = (k * p.x - rv * p.vx) / MU, ey = (k * p.y - rv * p.vy) / MU;
    const e = Math.hypot(ex, ey);
    return { r, v: Math.sqrt(v2), a, e, ex, ey, eps, rp: a * (1 - e), ra: a * (1 + e), rv };
  }
  function solveKepler(M, e) {
    let E = M + e * Math.sin(M);
    for (let i = 0; i < 12; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    return E;
  }
  // Anomalies of p on its ellipse. M is in [0, 2pi).
  function anomalies(p, el) {
    const th = Math.atan2(p.y, p.x);
    const w = el.e < 1e-9 ? 0 : Math.atan2(el.ey, el.ex);
    const nu = th - w;
    const e = el.e;
    const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(nu), e + Math.cos(nu));
    let M = E - e * Math.sin(E);
    M = ((M % TAU) + TAU) % TAU;
    return { w, M, n: Math.sqrt(MU / (el.a * el.a * el.a)) };
  }
  function propagate(p, dt, el = elements(p)) {
    if (el.eps >= 0) return { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    const { w, M, n } = anomalies(p, el);
    const e = el.e, a = el.a;
    const E = solveKepler(M + n * dt, e);
    const nu = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);
    const r = a * (1 - e * Math.cos(E));
    const s = Math.sqrt(MU / (a * (1 - e * e)));
    const vxp = -s * Math.sin(nu), vyp = s * (e + Math.cos(nu));
    const cw = Math.cos(w), sw = Math.sin(w), ang = nu + w;
    return { x: r * Math.cos(ang), y: r * Math.sin(ang), vx: vxp * cw - vyp * sw, vy: vxp * sw + vyp * cw };
  }
  const tidy = (p) => ({ x: q(p.x, 1e4), y: q(p.y, 1e4), vx: q(p.vx, 1e8), vy: q(p.vy, 1e8) });

  function stationOf(S, id) { return S.st.find((s) => s.id === id); }
  function stationAt(s, t) {
    const ang = s.a0 + nOf(s.r) * t, v = vCirc(s.r);
    return { x: s.r * Math.cos(ang), y: s.r * Math.sin(ang), vx: -v * Math.sin(ang), vy: v * Math.cos(ang), ang };
  }
  const massOf = (S) => DRY + S.cargo + S.fuel;
  const fuelFor = (S, dvKm) => massOf(S) * (1 - Math.exp(-dvKm / VE));   // Tsiolkovsky (K6)

  // Hohmann transfer between circular radii (K1).
  function hohmann(r1, r2) {
    const at = (r1 + r2) / 2;
    const dv1 = Math.abs(Math.sqrt(MU * (2 / r1 - 1 / at)) - vCirc(r1));
    const dv2 = Math.abs(vCirc(r2) - Math.sqrt(MU * (2 / r2 - 1 / at)));
    return { dv1, dv2, tof: Math.PI * Math.sqrt(at * at * at / MU) };
  }
  // Lead angle the target must have at departure (K2): it moves n_t * tof while you fly 180 degrees.
  const leadNeeded = (r1, r2) => wrap(Math.PI - nOf(r2) * hohmann(r1, r2).tof);
  // One-lap phasing burn to meet a station `phi` radians ahead on the same circular orbit (K3).
  function phasingDv(r, phi) {
    const T = TAU / nOf(r);
    const Tp = T * (1 - phi / TAU);
    const ap = Math.cbrt(MU * (Tp / TAU) ** 2);
    return Math.abs(vCirc(r) - Math.sqrt(MU * (2 / r - 1 / ap)));
  }

  // ---------- legs ----------
  const leg = (S) => S.legs[S.leg];
  function target(S) { return stationOf(S, leg(S).to); }
  function startLeg(S) {
    const L = leg(S);
    const from = stationOf(S, L.from), to = stationOf(S, L.to);
    const here = stationAt(from, S.t);
    S.tug = tidy(here);
    S.cargo = L.cargo;
    const dvNeed = L.budget ? L.budget / 1000 : needDv(S, from, to);
    S.fuel = q(Math.min(FUEL_CAPACITY, (DRY + L.cargo) * (Math.exp(dvNeed * L.margin / VE) - 1)), 10);
    S.fuel0 = S.fuel;
    S.gap0 = Math.max(CAP, Math.abs(to.r - from.r));
    if (L.slack) {
      const wait = windowWait(S, from, to);
      S.dl = S.t + Math.round((wait + transferTime(from, to) + L.slack * TICK) / TICK) * TICK;
    } else S.dl = 0;
    S.face = null;
    S.ev.push({ kind: 'leg', leg: S.leg, from: L.from, to: L.to });
  }
  function needDv(S, from, to) {
    if (Math.abs(from.r - to.r) < CAP) {
      const a = stationAt(from, S.t).ang, b = stationAt(to, S.t).ang;
      return 2 * phasingDv(from.r, wrap(b - a));
    }
    const h = hohmann(from.r, to.r);
    return h.dv1 + h.dv2;
  }
  function transferTime(from, to) {
    if (Math.abs(from.r - to.r) < CAP) {
      const T = TAU / nOf(from.r);
      return T;
    }
    return hohmann(from.r, to.r).tof;
  }
  // Seconds until the departure window for a Hohmann transfer from `from` to `to`.
  function windowWait(S, from, to) {
    if (Math.abs(from.r - to.r) < CAP) return 0;
    const a = stationAt(from, S.t).ang, b = stationAt(to, S.t).ang;
    const rate = nOf(from.r) - nOf(to.r);           // lead shrinks at this rate (grows if negative)
    let gap = wrap(b - a - leadNeeded(from.r, to.r));
    if (Math.abs(gap) <= 0.9 * CAP / to.r) return 0;
    gap = rate > 0 ? ((gap % TAU) + TAU) % TAU : ((-gap % TAU) + TAU) % TAU;
    return gap / Math.abs(rate);
  }

  // ---------- knowledge tags ----------
  // K1 burn size (Hohmann), K2 departure timing (phase lead), K3 catch-up direction.
  function burnTags(S, dir, dvMs) {
    const tags = [];
    const tg = target(S), rt = tg.r;
    const before = elements(S.tug);
    const after = elements(burned(S.tug, dir, dvMs / 1000));
    const toward = rt > before.r ? 'pro' : 'retro';
    // K7: an orbit must stay inside the safe envelope (periapsis above the hazard boundary).
    if (after.rp < R_HAZARD) tags.push('K7:violate');
    if (Math.abs(rt - before.r) > CAP) {
      const farB = toward === 'pro' ? before.ra : before.rp;
      const farA = after.eps < 0 ? (toward === 'pro' ? after.ra : after.rp) : Infinity;
      if (dir === toward) {
        const over = toward === 'pro' ? farA - rt : rt - farA;
        const short = toward === 'pro' ? rt - farB : farB - rt;
        const round = before.ra - before.rp < 2 * CAP;
        // Where the tug sits on its ellipse: 0 at periapsis, pi at apoapsis.
        const nu = round ? 0 : Math.abs(wrap(Math.atan2(S.tug.y, S.tug.x) - Math.atan2(before.ey, before.ex)));
        const atStart = round || (toward === 'pro' ? nu < Math.PI / 2 : nu > Math.PI / 2);
        if (over > CAP) tags.push('K1:violate');
        else if (Math.abs(farA - rt) < Math.abs(farB - rt)) tags.push('K1:follow');
        if (short > CAP && atStart) tags.push(inWindow(S, before.r, rt) ? 'K2:follow' : 'K2:violate');
      } else if (before.ra - before.rp < 2 * CAP && !inWindow(S, before.r, rt)) {
        tags.push('K2:violate');   // burning away from the target instead of waiting for the window
      }
    } else if (before.ra - before.rp < 2 * CAP && Math.abs(before.a - rt) < CAP) {
      const tp = stationAt(tg, S.t);
      const d = Math.hypot(tp.x - S.tug.x, tp.y - S.tug.y);
      if (d > CAP && after.rp >= R_HAZARD) {
        const ahead = wrap(tp.ang - Math.atan2(S.tug.y, S.tug.x)) > 0;
        const right = ahead ? 'retro' : 'pro';
        tags.push(dir === right ? 'K3:follow' : 'K3:violate');
      }
    }
    return tags;
  }
  // Seconds until the phase window opens for a transfer from the tug's radius r to station tg.
  function waitFrom(S, r, tg) {
    if (inWindow(S, r, tg.r)) return 0;
    const lead = wrap(stationAt(tg, S.t).ang - Math.atan2(S.tug.y, S.tug.x));
    const rate = nOf(r) - nOf(tg.r);
    let gap = wrap(lead - leadNeeded(r, tg.r));
    gap = rate > 0 ? ((gap % TAU) + TAU) % TAU : ((-gap % TAU) + TAU) % TAU;
    return gap / Math.abs(rate);
  }
  function inWindow(S, r, rt) {
    const lead = wrap(stationAt(target(S), S.t).ang - Math.atan2(S.tug.y, S.tug.x));
    return Math.abs(wrap(lead - leadNeeded(r, rt))) <= 0.9 * CAP / rt;
  }
  function burned(p, dir, dvKm) {
    const v = Math.hypot(p.vx, p.vy), s = (dir === 'pro' ? 1 : -1) * dvKm / v;
    return { x: p.x, y: p.y, vx: p.vx + p.vx * s, vy: p.vy + p.vy * s };
  }

  // The tug's guidance fires only at a burn point: anywhere on a circular orbit, otherwise within
  // half a tick of periapsis or apoapsis, where a burn reshapes the far side of the orbit.
  function burnPoint(S) {
    const el = elements(S.tug);
    if (el.e < ROUND) return 'round';
    const { M, n } = anomalies(S.tug, el);
    const dPeri = Math.min(M, TAU - M), dApo = Math.abs(M - Math.PI);
    if (dPeri / n <= TICK / 2 + 1e-6) return 'peri';
    if (dApo / n <= TICK / 2 + 1e-6) return 'apo';
    return null;
  }

  // ---------- docking ----------
  // Matching the station: relative velocity in the station's local frame (its velocity carried to
  // the tug's bearing) plus a small closing allowance per km of gap.
  function dockInfo(S) {
    const tg = stationAt(target(S), S.t);
    const d = Math.hypot(tg.x - S.tug.x, tg.y - S.tug.y);
    const turn = Math.atan2(S.tug.y, S.tug.x) - tg.ang, c = Math.cos(turn), s = Math.sin(turn);
    const vx = tg.vx * c - tg.vy * s, vy = tg.vx * s + tg.vy * c;
    const rel = Math.hypot(vx - S.tug.vx, vy - S.tug.vy) + CLOSE * d;
    return { d, rel, cost: fuelFor(S, rel) };
  }

  // ---------- prediction (also used by the view for the ghost path) ----------
  // Closest approach to the target over the next orbit (or until the deadline), sampled.
  function predictMin(S, p = S.tug, t0 = S.t, samples = 32) {
    const el = elements(p);
    if (el.eps >= 0) return { d: 1e9, t: t0 };
    const { w, M, n } = anomalies(p, el);
    const e = el.e, a = el.a, b = a * Math.sqrt(1 - e * e);
    const cw = Math.cos(w), sw = Math.sin(w);
    let horizon = TAU / n;
    if (S.dl) horizon = Math.min(horizon, S.dl - t0);
    const tg = target(S), tn = nOf(tg.r);
    const at = (dt) => {
      const Mi = M + n * dt;
      let E = Mi + e * Math.sin(Mi);
      for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - Mi) / (1 - e * Math.cos(E));
      const px = a * (Math.cos(E) - e), py = b * Math.sin(E);
      const ta = tg.a0 + tn * (t0 + dt);
      return Math.hypot(px * cw - py * sw - tg.r * Math.cos(ta), px * sw + py * cw - tg.r * Math.sin(ta));
    };
    let best = { d: 1e9, dt: 0 };
    const step = horizon / samples;
    for (let i = 1; i <= samples; i++) {
      const d = at(step * i);
      if (d < best.d) best = { d, dt: step * i };
    }
    // Refine around the best coarse sample.
    for (let i = -3; i <= 3; i++) {
      const dt = best.dt + (step * i) / 4;
      if (i === 0 || dt <= 0 || dt > horizon) continue;
      const d = at(dt);
      if (d < best.d) best = { d, dt };
    }
    return { d: best.d, t: t0 + best.dt };
  }

  // Build a chain of local stations. A station may start at a random bearing,
  // in another station's transfer window, or ahead on the same ring.
  function campaign(t) {
    const st = [];
    for (const { id, radius: r, phase } of config.campaign.stations) {
      const anchor = phase.from && st.find((station) => station.id === phase.from);
      const a0 = !anchor ? t.rand() * TAU : anchor.a0 + (phase.transfer
        ? leadNeeded(anchor.r, r) : radians(t.int(...phase.aheadDegrees)));
      st.push({ id, r, a0: q(wrap(a0), 1e6) });
    }
    return { st, legs: config.campaign.legs.map(({ cargo, ...entry }) => ({ ...entry, cargo: t.int(...cargo) })) };
  }

  function lose(S, cause) { S.ok = false; S.out = 'lost'; S.cause = cause; S.ev.push({ kind: 'lost', cause }); }
  // Readouts kept in the state so meters and agents read the same numbers: altitude (km) and clock (min).
  function derive(S) {
    S.alt = Math.round(Math.hypot(S.tug.x, S.tug.y) - R_CORE);
    S.min = Math.round(S.t / 60);
    S.due = S.dl ? Math.round(S.dl / 60) : 0;
  }
  // The guidance computer refuses a burn that would throw the tug out of the traffic zone.
  function staysBound(p, dir, dv) {
    const el = elements(burned(p, dir, dv / 1000));
    return el.eps < 0 && el.ra <= R_MAX;
  }

  function coast(S, ticks) {
    const deadline = S.dl ? Math.max(0, S.dl - S.t) : Infinity;
    const dt = Math.min(ticks * TICK, deadline);
    const el = elements(S.tug);
    if (el.rp < R_HAZARD) {
      // The run ends where the descending branch of the ellipse crosses the entry interface.
      const { M, n } = anomalies(S.tug, el);
      const Ehit = TAU - Math.acos(Math.max(-1, Math.min(1, (1 - R_HAZARD / el.a) / el.e)));
      const Mhit = Ehit - el.e * Math.sin(Ehit);
      const toHit = (((Mhit - M) % TAU) + TAU) % TAU / n;
      if (toHit <= dt) {
        S.tug = tidy(propagate(S.tug, toHit, el));
        S.t += Math.ceil(toHit / TICK) * TICK;
        lose(S, 'reentry');
        return;
      }
    }
    S.tug = tidy(propagate(S.tug, dt, el));
    S.t += dt;
    if (dt === deadline) lose(S, 'late');
  }

  window.GAME_RULES = {
    config,
    consts: { MU, R_CORE, R_HAZARD, R_MAX, TICK, WARP, CAP, VE, DRY, BURNS },
    mech: { burnPoint, elements, propagate, stationAt, hohmann, leadNeeded, predictMin, dockInfo, burned, fuelFor, waitFrom, inWindow, target },
    init(seed, t) {
      const c = campaign(t);
      const S = { mode: 'campaign', t: 0, st: c.st, legs: c.legs, leg: 0, done: 0, tug: null, fuel: 0, fuel0: 0,
        cargo: 0, gap0: 0, dl: 0, out: null, cause: null, ev: [], cap: config.campaign.turnCap, saved: 0, dvUsed: 0, rw: 0, face: null };
      startLeg(S);
      derive(S);
      S.ev = [];
      return S;
    },
    actions(S) {
      // Letting time pass is the idle move: a one-minute coast while the first contract teaches the
      // controls, a ten-minute warp afterwards (the one-minute coast stays available).
      const L = leg(S);
      const acts = L.lock === 'pro' ? [{ id: 'coast', idle: true }] : [{ id: 'warp', idle: true }, { id: 'coast' }];
      const bp = burnPoint(S);
      // Turning the tug end-for-end takes time: within one burn point, every burn faces the same way.
      const dirs = L.lock === 'pro' ? ['pro'] : S.face ? [S.face] : ['pro', 'retro'];
      for (const dir of !bp ? [] : dirs) {
        for (const b of BURNS) if (fuelFor(S, b / 1000) <= S.fuel && staysBound(S.tug, dir, b)) acts.push({ id: `burn-${dir}-${b}`, type: `burn-${dir}` });
      }
      const di = dockInfo(S);
      if (di.d <= CAP && di.cost <= S.fuel) acts.push({ id: 'dock' });
      return acts;
    },
    apply(S, a) {
      S.ev = [];
      S.rw = 0;
      S.ok = true;
      S.face = a.id.startsWith('burn-') ? a.id.split('-')[1] : null;
      if (a.id === 'coast') coast(S, 1);
      else if (a.id === 'warp') coast(S, WARP);
      else if (a.id === 'dock') {
        const di = dockInfo(S);
        S.fuel = q(S.fuel - di.cost, 10);
        S.dvUsed += Math.round(di.rel * 1000);
        S.saved += S.fuel;
        S.done += 1;
        S.rw = 0.25;
        S.ev.push({ kind: 'dock', leg: S.leg, at: leg(S).to, rel: Math.round(di.rel * 1000), fuel: S.fuel });
        if (S.done >= S.legs.length) { S.out = 'won'; S.ev.push({ kind: 'won' }); }
        else { S.leg += 1; startLeg(S); }
      } else {
        const [, dir, size] = a.id.split('-');
        const dv = Number(size);
        S.fuel = q(S.fuel - fuelFor(S, dv / 1000), 10);
        S.dvUsed += dv;
        S.tug = tidy(burned(S.tug, dir, dv / 1000));
        const el = elements(S.tug);
        S.ev.push({ kind: 'burn', dir, dv, rp: Math.round(el.rp), ra: Math.round(el.ra) });
      }
      if (!S.out && S.cap && S.turn + 1 >= S.cap) lose(S, 'shift');
      derive(S);
    },
    status(S) { return S.out || 'playing'; },
    progress(S) {
      if (S.out === 'won') return 1;
      if (S.out === 'lost') return 0;
      const tg = target(S);
      const el = elements(S.tug);
      let gap = 0;
      if (el.eps >= 0) gap = S.gap0;
      else if (tg.r > el.ra) gap = tg.r - el.ra;
      else if (tg.r < el.rp) gap = el.rp - tg.r;
      const shape = 1 - Math.min(1, gap / S.gap0);
      // The encounter only counts once the orbit reaches the target ring.
      let enc = 0;
      if (gap < CAP) {
        const d = predictMin(S, S.tug, S.t, 24).d;
        enc = 0.5 * (1 - Math.min(1, d / 4000)) + 0.5 * (d <= CAP ? 1 : Math.max(0, 1 - (d - CAP) / 1200));
      }
      // Before departure: how soon the phase window opens (1 = now, 0 = a full synodic period away).
      let ready = 1;
      if (gap >= CAP && el.e < ROUND) {
        const rate = Math.abs(nOf(el.r) - nOf(tg.r));
        ready = 1 - Math.min(1, waitFrom(S, el.r, tg) * rate / TAU);
      }
      const safe = el.rp < R_HAZARD ? 0 : 1;
      const legScore = (0.3 * shape + 0.45 * enc + 0.1 * ready + 0.15 * (S.fuel / Math.max(1, S.fuel0))) * safe;
      return (S.done + 0.95 * legScore) / S.legs.length;
    },
    tags(S, a) {
      const m = /^burn-(pro|retro)-(\d+)$/.exec(a.id);
      // Facts every burn or wait applies: vis-viva sets the new orbit (K4), the rocket equation the
      // fuel (K6); waiting on a circular orbit for the window uses the period difference (K5).
      if (a.id === 'dock') return ['K8:follow'];
      if (m) return [...burnTags(S, m[1], Number(m[2])), 'K4:follow', 'K6:follow'];
      if (a.id === 'coast' || a.id === 'warp') {
        const el = elements(S.tug), tg = target(S);
        if (el.e < ROUND && Math.abs(tg.r - el.r) > CAP && !inWindow(S, el.r, tg.r)) return ['K5:follow'];
      }
      return [];
    },
    phase(S) { return leg(S).id; },
    env: {
      observe(S) {
        const tg = stationAt(target(S), S.t);
        const L = leg(S);
        return {
          time: S.t, deadline: S.dl, x: S.tug.x, y: S.tug.y, vx: S.tug.vx, vy: S.tug.vy,
          fuel: S.fuel, cargo: S.cargo, targetRadius: target(S).r, targetAngle: q(((tg.ang % TAU) + TAU) % TAU, 1e6),
          legsDone: S.done, legsTotal: S.legs.length, retroAllowed: L.lock !== 'pro',
        };
      },
      reward(S) {
        if (S.out === 'won') return 1;
        if (S.out === 'lost') return -1;
        return S.rw;
      },
      task({ difficulty }, random) {
        const R = (lo, hi) => lo + random() * (hi - lo);
        const I = (lo, hi) => Math.floor(R(lo, hi + 1));
        const ang = () => q(random() * TAU, 1e6);
        const [routeOut, routeAcross, routeBack] = config.campaign.legs;
        const { from: origin, to: relay, id: haul } = routeOut;
        const { to: crossing, id: catchup } = routeAcross;
        const { id: descent } = routeBack;
        const tier = config.tasks.tiers[difficulty - 1];
        if (difficulty === 1) {
          // A neighbouring station drifts through reach before a short deadline.
          const r0 = I(...tier.radius);
          const r1 = r0 + (random() < 0.5 ? -1 : 1) * I(...tier.offset);
          const rel = nOf(r0) - nOf(r1);
          const a0 = ang();
          const along = R(...tier.along);
          return {
            st: [{ id: origin, r: r0, a0 }, { id: relay, r: r1, a0: q(wrap(a0 + Math.sign(rel) * along / r1), 1e6) }],
            legs: [{ id: haul, from: origin, to: relay, cargo: I(...tier.cargo), margin: 1, slack: 0, budget: tier.budget }],
            deadlineTicks: I(...tier.deadlineTicks),
          };
        }
        const rIn = I(...tier.radius), rOut = rIn + I(...tier.offset);
        const a0 = ang(), a1 = ang();
        const st = [{ id: origin, r: rIn, a0 }, { id: relay, r: rOut, a0: a1 }];
        const legs = [{ id: haul, from: origin, to: relay, cargo: I(...tier.cargo), margin: tier.margin, slack: tier.slack }];
        if (difficulty >= 3) {
          st.push({ id: crossing, r: rOut, a0: q(wrap(a1 + radians(I(...tier.aheadDegrees))), 1e6) });
          legs.push({ id: catchup, from: relay, to: crossing, cargo: I(...tier.catchCargo), margin: tier.margin, slack: tier.catchSlack });
        }
        if (difficulty >= 4) legs.push({
          id: descent, from: crossing, to: origin, cargo: I(...tier.returnCargo), margin: tier.margin, slack: tier.slack,
        });
        return { st, legs };
      },
      setup(S, { spec }) {
        S.mode = 'task';
        S.st = spec.st;
        S.legs = spec.legs;
        S.leg = 0; S.done = 0; S.t = 0; S.saved = 0; S.dvUsed = 0;
        S.out = S.cause = null; S.rw = 0;
        S.cap = config.tasks.turnCap;
        startLeg(S);
        if (spec.deadlineTicks) S.dl = spec.deadlineTicks * TICK;
        derive(S);
        S.ev = [];
      },
      verify(S) {
        const outcome = S.out || 'lost';
        return { success: outcome === 'won', outcome, score: S.done * 1000 + (outcome === 'won' ? Math.round(S.saved) : 0),
          metrics: { delivered: S.done, fuelSaved: Math.round(S.saved), dvUsed: S.dvUsed, minutes: Math.round(S.t / 60) } };
      },
      counterfactual(S) {
        const variants = [{ ...S, seed: (S.seed ^ 1) >>> 0 }, { ...S, _rng: (S._rng ^ 1) >>> 0 }];
        if (S.leg + 1 < S.legs.length) {
          variants.push({ ...S, legs: S.legs.map((L, i) => (i > S.leg ? { ...L, cargo: L.cargo + 130, margin: L.margin + 0.05 } : L)) });
        }
        return variants;
      },
    },
  };
