  // One tick is two flight seconds. The browser and runner integrate the same four substeps.
  const { airframe, course, lift, days: DAYS, browserTier, tickMs: TICK_MS } = config;
  const G = 9.81;
  const DT = 2;
  const SUB = 4;
  const H = DT / SUB;
  const { stall: VS, min: V_MIN, max: V_MAX, step: V_STEP, banks: BANKS,
    polar: POLAR, referenceSpeed: CRUISE, climbCredit: MC } = airframe;
  const RAD = Math.PI / 180;
  const LOAD = BANKS.map((b) => 1 / Math.cos(b * RAD));
  const TAN = BANKS.map((b) => Math.tan(b * RAD));
  const CLOUD_LAG = lift.visibleAge;
  const VIEW_BACK = 2500;
  const VIEW_AHEAD = 9000;
  const PHASES = [['release', 0.1], ['street', 0.4], ['blue', 0.7], ['evening', 0.88], ['final', Infinity]];

  const sink = (V) => POLAR.a * (V - POLAR.v0) ** 2 + POLAR.s0;
  const stallSpeed = (bank) => VS * Math.sqrt(LOAD[bank]);
  const turnSink = (V, bank) => bank ? sink(V / Math.sqrt(LOAD[bank])) * LOAD[bank] ** 1.5 : sink(V);
  const radius = (V, bank) => bank ? (V / 3.6) ** 2 / (G * TAN[bank]) : 0;
  // Height the airspeed could buy back, relative to reference cruise (total-energy height).
  const energy = (V) => ((V / 3.6) ** 2 - (CRUISE / 3.6) ** 2) / (2 * G);
  const r2 = (v) => Math.round(v * 100) / 100;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Stable observation IDs. Localized world names live in the theme.
  const KINDS = ['village', 'field', 'slope'];

  // A small PRNG for building a day from (seed, difficulty) without touching the kernel's stream.
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const between = (r, [lo, hi]) => lo + (hi - lo) * r();

  // Terrain is a pure function of the stored terrain parameters.
  function ground(T, x) {
    let g = T.base + T.waves.reduce((sum, wave) => sum + wave.amp * Math.sin(x / wave.scale + wave.phase), 0);
    if (T.ridgeH) {
      const d = (x - T.ridgeX) / course.ridgeWidth;
      g += T.ridgeH * Math.exp(-d * d);
    }
    // Both airfields sit on flat ground; the finish field lies in a broad valley.
    const reachOut = [[0, ...course.startApron], [T.goal, ...course.finishApron]];
    for (const [fx, flat, ramp] of reachOut) {
      const d = Math.abs(x - fx);
      if (d < flat + ramp) {
        const k = d < flat ? 1 : 1 - (d - flat) / ramp;
        g = g * (1 - k) + T.field * k;
      }
    }
    return g;
  }

  // Which stretch of the course a position belongs to (shapes the sky there).
  function section(S, x) {
    const f = x / S.goal;
    return PHASES.findIndex(([, end]) => f < end);
  }

  function newThermal(S, src, tb, r) {
    const day = DAYS[S.day];
    const sec = section(S, src.x);
    const blueChance = clamp(lift.bands[sec].hidden * (0.4 + day.blue), 0, 0.95);
    const th = {
      id: S.nextId++,
      x: src.x,
      tb: r2(tb),
      L: Math.round(between(r, lift.life)),
      W: r2(between(r, day.W) * src.f * lift.bands[sec].strength),
      R: Math.round(between(r, day.R)),
      blue: r() < blueChance ? 1 : 0,
    };
    S.thermals.push(th);
    return th;
  }

  function build(seed, difficulty, spec = {}) {
    const day = DAYS[difficulty];
    const r = mulberry((seed * 2654435761 + difficulty * 97 + 13) >>> 0);
    const goal = day.goal;
    const T = {
      goal, base: between(r, course.baseline), field: course.finishElevation,
      waves: course.waves.map(({ height, scale }) => ({ amp: between(r, height), scale, phase: 2 * Math.PI * r() })),
      ridgeX: goal - course.ridgeFromFinish, ridgeH: day.ridge,
      s0: day.sink[0], s1: day.sink[1] - day.sink[0], ps: 6.28 * r(),
    };
    const wind = r2(day.wind + (spec.windJitter ?? 0));
    const S = {
      day: difficulty, goal, terrain: T, wind,
      cloudbase: day.base, tEnd: day.ticks * DT, tDusk: (day.dusk ?? day.ticks) * DT, t: 0,
      x: course.releaseAt, z: 0, h: 0, v: CRUISE, vt: CRUISE, bank: 0, xc: 0, th: 0,
      recover: 0, stalls: 0, status: 'playing', ending: null, message: 'msg.release',
      thermals: [], sources: [], nextId: 1, events: [], reward: 0,
      best: 0, climbs: 0, phase: 'release',
    };
    S.h = r2(ground(T, S.x) + day.release);
    // Thermal sources along the course and a little past home for the view.
    for (let x = between(r, course.firstSource); x < goal + 4000; ) {
      const sec = section(S, x);
      const gapScale = lift.bands[sec].gap;
      const src = { x: Math.round(x), kind: KINDS[Math.floor(r() * 3)], f: r2(0.8 + 0.4 * r()), next: 0 };
      S.sources.push(src);
      // Some sources already have a thermal going when the flight starts.
      const life = between(r, lift.life);
      const age = (r() * 1.3 - 0.35) * life;
      const period = between(r, lift.period);
      if (age > 0) {
        const th = newThermal(S, src, -age, r);
        src.next = r2(th.tb + period);
      } else src.next = r2(-age);
      x += between(r, day.gap) * gapScale;
    }
    const first = S.sources[0];
    S.thermals = S.thermals.filter((th) => th.x !== first.x);
    if (day.openingLift) {
      const th = newThermal(S, first, 0, r);
      th.blue = 0;
      th.tb = r2(-lift.peakStart * th.L);
      th.W = Math.max(th.W, day.openingLift);
      first.next = r2(th.tb + between(r, lift.period));
    } else first.next = Math.max(first.next, lift.period[0]);
    // Effective glide ratio through average air, with a configurable reserve.
    S.ld = r2(((CRUISE / 3.6) + wind) / (sink(CRUISE) + T.s0 + T.s1 / 2));
    S.ldSafe = r2(course.glideFactor * S.ld);
    S.rival = { x: S.x - 350, z: 0, h: S.h + 20, v: CRUISE, vt: CRUISE, bank: 0, xc: 0, th: 0, mode: 'cruise', weak: 0,
      skill: day.rival, at: null };
    S.netto = r2(air(S, S.x, S.z, S.h, S.t));
    S.vario = r2(S.netto - sink(S.v));
    S.lastP = progress(S);
    return S;
  }

  // Life-cycle envelope of a thermal: grows, peaks, decays.
  function strength(S, th, t) {
    const age = t - th.tb;
    if (age < 0 || age > th.L) return 0;
    const u = age / th.L;
    const env = u < lift.peakStart ? u / lift.peakStart : u < lift.peakEnd ? 1 : (1 - u) / (1 - lift.peakEnd);
    // Thermals fade over the last 30% of the day's light; on a short day the deadline comes first.
    const late = (S.tDusk - t) / S.tDusk;
    const dayF = late < 0.3 ? 0.35 + 0.65 * (late / 0.3) : 1;
    return th.W * env * dayF;
  }
  const thermalX = (S, th, t) => th.x + S.wind * (t - th.tb);

  // Vertical speed of the air at a point (m/s, positive is rising).
  function air(S, x, z, h, t) {
    const T = S.terrain;
    // Between thermals the air sinks; inside a thermal's core the rising column replaces it.
    const background = -(T.s0 + T.s1 * (0.5 + 0.5 * Math.sin(x / 1700 + T.ps)));
    const agl = h - ground(T, x);
    const lowF = clamp(agl / lift.groundBand, 0.3, 1);
    const topF = clamp((S.cloudbase - h) / lift.ceilingBand, 0, 1);
    let updraft = 0;
    let core = 0;
    for (const th of S.thermals) {
      const dx = x - thermalX(S, th, t);
      if (dx > 2.3 * th.R || dx < -2.3 * th.R) continue;
      const s = strength(S, th, t);
      if (!s) continue;
      const d = Math.sqrt(dx * dx + z * z);
      if (d < th.R) {
        const k = 1 - (d / th.R) ** 2;
        updraft += s * k * lowF * topF;
        core = Math.max(core, k);
      } else if (d < 2.2 * th.R) updraft -= lift.edgeSink * s * Math.sin(Math.PI * (d - th.R) / (1.2 * th.R));
    }
    return background * (1 - core) + updraft;
  }

  // MacCready speed-to-fly in straight flight for the local air (m/s) and wind.
  function speedToFly(S, w) {
    let best = CRUISE;
    let bestCost = Infinity;
    for (let V = V_MIN + V_STEP; V <= V_MAX; V += V_STEP) {
      const ground = V / 3.6 + S.wind;
      if (ground <= 1) continue;
      const cost = (sink(V) - w + MC) / ground;
      if (cost < bestCost) {
        bestCost = cost;
        best = V;
      }
    }
    return best;
  }

  // The circle centre moves toward the strongest overlapping column, at the authored centring rate.
  function centring(S, xc, t) {
    let best = 0;
    let shift = 0;
    for (const th of S.thermals) {
      const dx = thermalX(S, th, t) - xc;
      if (Math.abs(dx) > 1.2 * th.R) continue;
      const s = strength(S, th, t);
      if (s > best) {
        best = s;
        shift = clamp(dx, -lift.centreRate, lift.centreRate);
      }
    }
    return shift;
  }

  // One 0.5 s sub-step of a glider body (player or rival).
  function fly(S, g, t) {
    const target = g.vt;
    const dv = clamp(target - g.v, -airframe.acceleration * H, airframe.acceleration * H);
    if (dv) {
      const v0 = g.v / 3.6;
      g.v += dv;
      const v1 = g.v / 3.6;
      g.h -= (v1 * v1 - v0 * v0) / (2 * G);       // speed and height trade through energy
    }
    const vms = g.v / 3.6;
    if (g.bank) {
      const r = radius(g.v, g.bank);
      g.xc += S.wind * H + centring(S, g.xc, t) * H;
      g.th += (vms / r) * H;
      g.x = g.xc + r * Math.sin(g.th);
      g.z = r * Math.cos(g.th);
      g.h += (air(S, g.x, g.z, g.h, t) - turnSink(g.v, g.bank)) * H;
    } else {
      g.x += (vms + S.wind) * H;
      g.z = 0;
      g.h += (air(S, g.x, 0, g.h, t) - sink(g.v)) * H;
    }
    if (g.h > S.cloudbase - 30) g.h = S.cloudbase - 30;
  }

  function roll(g, bank) {
    if (bank && !g.bank) {
      g.xc = g.x;
      g.th = 0;
    } else if (!bank && g.bank) {
      g.z = 0;
    } else if (bank && g.bank) {
      // Keep the same centre when tightening or widening.
      g.xc = g.x - radius(g.v, bank) * Math.sin(g.th);
    }
    g.bank = bank;
  }

  // The rival pilot flies a fixed, decent but unhurried plan.
  function rivalPlan(S) {
    const R = S.rival;
    if (R.mode === 'out' || R.mode === 'home') return;
    const t = S.t;
    const w = air(S, R.x, R.z, R.h, t);
    const agl = R.h - ground(S.terrain, R.x);
    const need = (S.goal - R.x) / S.ldSafe + 120;
    if (R.mode === 'climb') {
      const net = w - turnSink(R.v, R.bank);
      R.weak = net < 0.35 * R.skill ? R.weak + 1 : 0;
      if (R.h > S.cloudbase - 160 || R.weak >= 4 || agl > need + 150) {
        roll(R, 0);
        R.mode = 'cruise';
        R.vt = CRUISE;
      }
      return;
    }
    R.vt = w < -1 ? CRUISE + V_STEP : w > 0.5 ? CRUISE - V_STEP / 4 : CRUISE;
    if (w > 1.1 * R.skill && R.h < S.cloudbase - 250 && agl < need) {
      roll(R, 2);
      R.vt = Math.max(CRUISE - V_STEP / 2, stallSpeed(2) + 9);
      R.v = Math.max(R.v, R.vt);
      R.mode = 'climb';
      R.weak = 0;
      S.events.push({ k: 'rival-climb' });
    }
  }

  function phaseOf(S) {
    const f = S.x / S.goal;
    return PHASES.find(([, end]) => f < end)[0];
  }

  function progress(S) {
    if (S.status === 'won') return 1;
    if (S.status === 'lost') return 0;
    // Use the circle's centre while turning: the position around the circle is not progress.
    const x = S.bank ? S.xc : S.x;
    // Total-energy height above the finish field; hills on the way only matter if you hit them.
    const agl = S.h + energy(S.v) - S.terrain.field;
    const reach = Math.max(0, agl - 60) * S.ld;
    const remaining = S.goal - x;
    const spare = reach - remaining;
    // Once a cautious final glide clears every hill to the finish, distance flown matters most.
    const value = margin(S, x, S.h + energy(S.v)) >= 60
      ? 1.3 * S.goal + 0.5 * x + 0.05 * spare
      : spare <= 0 ? x + reach : S.goal + 0.3 * spare;
    return clamp(value / (1.85 * S.goal), 0, 0.999);
  }

  // Lowest clearance along a cautious straight glide to the finish, minus the course reserve.
  // This is what a glide computer shows as arrival height when no hill is in the way.
  function margin(S, x = S.x, h = S.h) {
    // The home field itself bounds the answer; skip the terrain scan when even that fails.
    let worst = h - (S.goal - x) / S.ldSafe - S.terrain.field;
    if (worst < course.reserve) return worst - course.reserve;
    const step = 500;
    for (let p = x; ; p = Math.min(S.goal, p + step)) {
      const clear = h - (p - x) / S.ldSafe - ground(S.terrain, p);
      if (clear < worst) worst = clear;
      if (p >= S.goal) break;
    }
    return worst - course.reserve;
  }
  const arrival = (S) => Math.round(margin(S));

  const controls = [
    { id: 'wait', idle: true },
    { id: 'faster' },
    { id: 'slower' },
    { id: 'steeper' },
    { id: 'shallower' },
  ];

  function legal(S) {
    if (S.status !== 'playing') return [];
    if (S.recover) return [controls[0]];
    return controls.filter(({ id }) => id === 'wait'
      || (id === 'faster' && S.vt < V_MAX)
      || (id === 'slower' && S.vt > V_MIN)
      || (id === 'steeper' && S.bank < BANKS.length - 1)
      || (id === 'shallower' && S.bank > 0));
  }

  function apply(S, action, tools) {
    S.events = [];
    const emit = (e) => S.events.push(e);
    const before = S.lastP;
    if (S.recover) S.recover -= 1;
    switch (action.id) {
      case 'faster': S.vt = Math.min(V_MAX, S.vt + V_STEP); emit({ k: 'pitch', d: -1 }); break;
      case 'slower': S.vt = Math.max(V_MIN, S.vt - V_STEP); emit({ k: 'pitch', d: 1 }); break;
      case 'steeper':
        // Rolling in from straight flight pulls up to thermalling speed: speed turns into height.
        if (!S.bank) S.vt = Math.min(S.vt, CRUISE);
        roll(S, S.bank + 1);
        emit({ k: 'bank', b: S.bank });
        break;
      case 'shallower': roll(S, S.bank - 1); emit({ k: 'bank', b: S.bank }); break;
      default: break;
    }
    rivalPlan(S);
    const phase0 = S.phase;
    const climbing = S.bank > 0;
    const h0 = S.h;
    for (let i = 0; i < SUB && S.status === 'playing'; i++) {
      const t = S.t + i * H;
      fly(S, S, t);
      // A stall happens below the stall speed for the current load factor.
      if (S.v < stallSpeed(S.bank) - 0.01) {
        const loss = airframe.stallLoss[S.bank >= 2 ? 1 : 0];
        S.h -= loss;
        S.stalls += 1;
        roll(S, 0);
        S.v = VS + V_STEP;
        S.vt = Math.max(S.vt, CRUISE);
        S.recover = 2;
        S.message = 'msg.stall';
        emit({ k: 'stall', loss });
      }
      const R = S.rival;
      if (R.mode !== 'out' && R.mode !== 'home') {
        fly(S, R, t);
        if (R.h - ground(S.terrain, R.x) <= 0) { R.mode = 'out'; R.at = Math.round(R.x); emit({ k: 'rival-out' }); }
        else if (R.x >= S.goal) { R.mode = 'home'; R.at = Math.round(S.t + i * H); emit({ k: 'rival-home' }); }
      }
      const agl = S.h - ground(S.terrain, S.x);
      if (S.x >= S.goal && agl > 0) {
        S.status = 'won';
        S.ending = 'home';
        S.message = 'msg.home';
        emit({ k: 'home' });
      } else if (agl <= 0) {
        S.h = ground(S.terrain, S.x);
        S.status = 'lost';
        S.ending = 'landout';
        S.message = 'msg.landout';
        emit({ k: 'landout' });
      }
    }
    S.t += DT;
    // New thermals bubble up from their sources (the hidden part of the sky).
    for (const src of S.sources) {
      while (src.next <= S.t) {
        const th = newThermal(S, src, src.next, tools.rand);
        src.next = r2(th.tb + between(tools.rand, lift.period));
      }
    }
    S.thermals = S.thermals.filter((th) => S.t - th.tb < th.L + 260);
    if (S.status === 'playing' && S.t >= S.tEnd) {
      S.status = 'lost';
      S.ending = 'sunset';
      S.message = 'msg.sunset';
      emit({ k: 'sunset' });
    }
    // Round the continuous state so Node and the browser hash identical JSON.
    for (const g of [S, S.rival]) {
      g.x = r2(g.x); g.z = r2(g.z); g.h = r3(g.h); g.v = r2(g.v); g.xc = r2(g.xc); g.th = r3(g.th % (2 * Math.PI));
    }
    const w = air(S, S.x, S.z, S.h, S.t);
    S.vario = r2(w - turnSink(S.v, S.bank));
    S.netto = r2(w);
    if (S.status === 'playing') {
      if (climbing && S.h > h0 && S.vario > 0.8 && S.message !== 'msg.climb') { S.message = 'msg.climb'; }
      if (S.h >= S.cloudbase - 31 && h0 < S.cloudbase - 31) { S.message = 'msg.cloudbase'; emit({ k: 'cloudbase' }); S.climbs += 1; }
      if (!S.bank && S.netto > 1.2 && S.message !== 'msg.lift') { S.message = 'msg.lift'; emit({ k: 'lift', w: S.netto }); }
      if (!S.bank && S.netto < -1.6 && S.message !== 'msg.sink') { S.message = 'msg.sink'; emit({ k: 'sink', w: S.netto }); }
      S.phase = phaseOf(S);
      if (S.phase !== phase0) emit({ k: 'phase', id: S.phase });
      if (S.phase === 'final' && arrival(S) > 0 && !S.finalCalled) { S.finalCalled = true; emit({ k: 'final-glide' }); }
    }
    S.best = Math.max(S.best, Math.round(S.x));
    S.lastP = progress(S);
    S.reward = r3(10 * (S.lastP - before) + (S.status === 'won' ? 1 : S.status === 'lost' ? -1 : 0));
  }

  // True when the glider sits in the core of a thermal that has no cloud over it (a blue thermal).
  function inBlueCore(S) {
    return S.thermals.some((th) => {
      if (!th.blue || !strength(S, th, S.t)) return false;
      const dx = S.x - thermalX(S, th, S.t);
      return Math.sqrt(dx * dx + S.z * S.z) < 0.7 * th.R;
    });
  }

  function tags(S, action) {
    if (S.recover || S.status !== 'playing') return [];
    const out = skillTags(S, action);
    // Facts the pilot acts on: speeding up once the glide computer shows home in reach (K4), and
    // circling in cloudless lift rising from a warm source (K5).
    if (action.id === 'faster' && !S.bank && margin(S) >= 0) out.push('K4:follow');
    if (action.id === 'steeper' && !S.bank && air(S, S.x, S.z, S.h, S.t) >= 1 && inBlueCore(S)) out.push('K5:follow');
    return out;
  }

  function skillTags(S, action) {
    const w = air(S, S.x, S.z, S.h, S.t);
    const stf = speedToFly(S, w);
    switch (action.id) {
      case 'slower':
        if (S.vt - V_STEP < stallSpeed(S.bank) + 3) return ['K1:violate'];
        if (!S.bank && w <= -0.5 && S.vt - V_STEP < stf - 10) return ['K2:violate'];
        if (!S.bank && S.vt > stf + 10) return ['K2:follow'];
        return [];
      case 'faster':
        if (S.v < stallSpeed(S.bank) + 10) return ['K1:follow'];
        if (!S.bank && S.vt < stf - 10) return ['K2:follow'];
        return [];
      case 'steeper':
        if (S.v < stallSpeed(S.bank + 1) + 3) return ['K1:violate'];
        if (!S.bank && w < 0.3) return ['K3:violate'];
        if (!S.bank && w >= 1.2 && S.h < S.cloudbase - 150) return ['K3:follow'];
        return [];
      case 'shallower':
        if (S.bank === 1 && w - turnSink(S.v, S.bank) < 0) return ['K3:follow'];
        return [];
      case 'wait':
        if (!S.bank && w >= 1.8 && S.h < S.cloudbase - 150 && margin(S) < 0) return ['K3:violate'];
        return [];
      default:
        return [];
    }
  }

  function visibleClouds(S) {
    const out = [];
    for (const th of S.thermals) {
      if (th.blue) continue;
      const age = S.t - th.tb;
      if (age < CLOUD_LAG * th.L || age > th.L + 200) continue;
      const cx = thermalX(S, th, S.t);
      const dx = cx - S.x;
      if (dx < -VIEW_BACK || dx > VIEW_AHEAD) continue;
      const u = age / th.L;
      const stage = u < 0.35 ? 'growing' : u < 0.8 ? 'mature' : 'decaying';
      const full = th.W >= 3 ? 3 : th.W >= 2.4 ? 2 : 1;
      const size = stage === 'growing' ? Math.min(full, u < 0.22 ? 1 : 2) : stage === 'mature' ? full : u > 1 ? 1 : Math.max(1, full - 1);
      const birds = stage === 'mature' && strength(S, th, S.t) >= 2.6;
      out.push({ id: th.id, dx: Math.round(dx), x: cx, stage, size, birds, W: th.W, R: th.R, age, L: th.L });
    }
    return out.sort((a, b) => a.dx - b.dx);
  }

  function visibleGround(S) {
    return S.sources.filter((s) => s.x - S.x > -VIEW_BACK && s.x - S.x < VIEW_AHEAD)
      .map((s) => ({ dx: Math.round(s.x - S.x), kind: s.kind }));
  }

  window.GAME_RULES = {
    config,
    TICK_MS, DT, VS, V_MIN, V_MAX, BANKS, LOAD, PHASES: PHASES.map(([id]) => id), DAYS,
    sink, turnSink, stallSpeed, radius, speedToFly, air, ground, arrival, visibleClouds, visibleGround,
    strength, thermalX, build,
    init(seed) {
      return build(seed, browserTier);
    },
    actions: legal,
    apply,
    status: (S) => S.status,
    phase: (S) => S.phase,
    progress,
    tags,
    env: {
      observe(S) {
        const R = S.rival;
        return {
          day: S.day,
          phase: S.phase,
          distance: Math.round(S.goal - S.x),
          altitude: Math.round(S.h),
          agl: Math.round(S.h - ground(S.terrain, S.x)),
          airspeed: Math.round(S.v),
          target: S.vt,
          bank: S.bank,
          vario: S.vario ?? 0,
          netto: S.netto ?? 0,
          wind: S.wind,
          cloudbase: S.cloudbase,
          timeLeft: Math.round(S.tEnd - S.t),
          recovering: S.recover > 0,
          arrival: arrival(S),
          clouds: visibleClouds(S).slice(0, 8).map(({ dx, stage, size, birds }) => ({ dx, stage, size, birds })),
          ground: visibleGround(S).slice(0, 6),
          rival: { dx: Math.round(R.x - S.x), dh: Math.round(R.h - S.h), circling: R.bank > 0, mode: R.mode },
        };
      },
      reward: (S) => S.reward,
      task({ difficulty }, random) {
        return { windJitter: Math.round((random() - 0.5) * 100) / 100 };
      },
      setup(S, { difficulty, spec }) {
        const fresh = build(S.seed, difficulty, spec);
        for (const key of Object.keys(S)) if (!['_rng', 'seed', 'turn', 'log'].includes(key)) delete S[key];
        Object.assign(S, fresh);
      },
      verify(S) {
        const won = S.status === 'won';
        const minutes = Math.max(0, Math.round((S.tEnd - S.t) / 60));
        const beatRival = won && S.rival.mode !== 'home' ? 1 : 0;
        return {
          success: won,
          outcome: S.status,
          score: won ? 100 + minutes + 20 * beatRival : Math.round(50 * S.best / S.goal),
          metrics: { distance: S.best, stalls: S.stalls, minutesToSpare: won ? minutes : 0, beatRival },
        };
      },
      counterfactual(S) {
        const variants = [{ ...S, _rng: (S._rng ^ 0x5bd1e995) >>> 0 }];
        // Sources whose next thermal has not formed yet are invisible to the pilot.
        variants.push({ ...S, sources: S.sources.map((src) => ({ ...src, next: r2(src.next + 97) })) });
        // A blue (cloudless) thermal far from both gliders cannot be felt or seen.
        const far = (th) => {
          const cx = thermalX(S, th, S.t);
          return [S, S.rival].every((g) => Math.abs(g.x - cx) > 3 * th.R + 400);
        };
        const hidden = S.thermals.filter((th) => far(th) && (th.blue
          || S.t - th.tb < CLOUD_LAG * th.L || thermalX(S, th, S.t) - S.x > VIEW_AHEAD
          || thermalX(S, th, S.t) - S.x < -VIEW_BACK));
        if (hidden.length) {
          const ids = new Set(hidden.map((th) => th.id));
          variants.push({ ...S, thermals: S.thermals.map((th) => ids.has(th.id) ? { ...th, W: r2(th.W * 0.6), R: th.R + 20 } : th) });
        }
        return variants;
      },
    },
  };
