// Rule-aware baseline: plans Hohmann transfers (vis-viva), waits for the phase window
// (Kepler's third law) and catches stations on its own orbit by dropping lower (K3).
// It sees only the public observation and the legal actions.
import { readFileSync } from 'node:fs';

const { physics } = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url), 'utf8'));
const { mu: MU, tick: TICK, warp: WARP, captureRadius: CAP, circularEccentricity: ROUND,
  hazardRadius } = physics;
const TAU = Math.PI * 2;
const NEAR = CAP * 0.15;
const wrap = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };
const nOf = (r) => Math.sqrt(MU / r ** 3);
const vCirc = (r) => Math.sqrt(MU / r);

function elements(o) {
  const r = Math.hypot(o.x, o.y), v2 = o.vx ** 2 + o.vy ** 2, rv = o.x * o.vx + o.y * o.vy;
  const a = -MU / (2 * (v2 / 2 - MU / r)), k = v2 - MU / r;
  const ex = (k * o.x - rv * o.vx) / MU, ey = (k * o.y - rv * o.vy) / MU, e = Math.hypot(ex, ey);
  const w = Math.atan2(ey, ex), nu = Math.atan2(o.y, o.x) - w;
  const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(nu), e + Math.cos(nu));
  const M = (((E - e * Math.sin(E)) % TAU) + TAU) % TAU;
  return { r, v: Math.sqrt(v2), a, e, rp: a * (1 - e), ra: a * (1 + e), M, n: Math.sqrt(MU / a ** 3) };
}
const tof = (r1, r2) => Math.PI * Math.sqrt(((r1 + r2) / 2) ** 3 / MU);
const lead = (r1, r2) => wrap(Math.PI - nOf(r2) * tof(r1, r2));
const vAt = (r, a) => Math.sqrt(MU * (2 / r - 1 / a));

function burnToward(ids, dvMs) {
  const dir = dvMs > 0 ? 'pro' : 'retro';
  const need = Math.abs(dvMs);
  for (const size of [200, 50, 10]) {
    if (need >= size - 5 && ids.has(`burn-${dir}-${size}`)) return `burn-${dir}-${size}`;
  }
  return null;
}
function wait(ids, seconds) {
  return seconds > (WARP + 1) * TICK && ids.has('warp') ? 'warp' : 'coast';
}

function nextApsis(el) {
  const toPeri = ((TAU - el.M) % TAU) / el.n, toApo = ((((Math.PI - el.M) % TAU) + TAU) % TAU) / el.n;
  return Math.min(toPeri || TAU / el.n, toApo || TAU / el.n);
}

export function act({ observation: o, legal }) {
  const ids = new Set(legal.map((a) => a.id));
  if (ids.has('dock')) return 'dock';
  const el = elements(o);
  const rt = o.targetRadius, th = Math.atan2(o.y, o.x);
  const ahead = wrap(o.targetAngle - th);
  const round = el.e < ROUND;
  const dPeri = Math.min(el.M, TAU - el.M) / el.n, dApo = Math.abs(el.M - Math.PI) / el.n;
  const atPeri = dPeri <= TICK / 2 + 1e-6, atApo = dApo <= TICK / 2 + 1e-6;

  if (Math.abs(rt - el.r) > NEAR) {
    const out = rt > el.r;
    const far = out ? el.ra : el.rp;
    const departing = round || ((out ? atPeri : atApo) && Math.abs(far - rt) > NEAR);
    if (departing) {
      const err = wrap(ahead - lead(el.r, rt));
      if (Math.abs(err) <= 0.9 * CAP / rt) {
        const id = burnToward(ids, (vAt(el.r, (el.r + rt) / 2) - el.v) * 1000);
        if (id) return id;
        return 'coast';
      }
      if (round) {
        const rate = nOf(el.r) - nOf(rt);
        const gap = rate > 0 ? ((err % TAU) + TAU) % TAU : ((-err % TAU) + TAU) % TAU;
        return wait(ids, gap / Math.abs(rate) - TICK);
      }
    }
    return wait(ids, nextApsis(el));
  }
  // On the target ring: set a phasing orbit that returns here as the station arrives.
  if (round || atPeri || atApo) {
    const T = TAU / nOf(rt);
    let id = null;
    for (let laps = 1; laps <= 3 && !id; laps++) {
      const Tp = T * (1 - ahead / (TAU * laps));
      const ap = Math.cbrt(MU * (Tp / TAU) ** 2);
      if (2 * ap - el.r < hazardRadius + CAP * 0.38) continue;
      const dv = (vAt(el.r, ap) - el.v) * 1000;
      if (Math.abs(dv) < 5) return wait(ids, nextApsis(el));
      id = burnToward(ids, dv);
      if (!id) return wait(ids, round ? 0 : nextApsis(el));
    }
    if (id) return id;
  }
  return wait(ids, round ? 0 : nextApsis(el));
}
