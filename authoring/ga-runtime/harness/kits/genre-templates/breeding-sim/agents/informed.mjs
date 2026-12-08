// Uses the public order, trait labels and test-cross counts. The authored constants are public.
import { readFileSync } from 'node:fs';

const { offspring: KIDS, proofCount: TESTED } =
  JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url), 'utf8'));

const fits = (p, w) => p.occupied &&
  (w.colour < 0 || p.colour === w.colour) &&
  (w.petal < 0 || (w.petal === 1) === !p.frilly) &&
  (w.height < 0 || (w.height === 1) === !p.dwarf);

const provenTall = (p) => p.heightLabel === 4 || p.testedHeight >= TESTED;
const provenSmooth = (p) => p.petalLabel === 4 || p.testedPetal >= TESTED;
const sellable = (p, w) => fits(p, w) && (!w.seedLine ||
  ((w.height !== 1 || provenTall(p)) && (w.petal !== 1 || provenSmooth(p))));

// Pick the breeding move for this order, as [pot, action] with action 'self' or a partner pot.
function plan(o) {
  const w = o.want, pots = o.pots.map((p, i) => ({ ...p, i })).filter((p) => p.occupied);
  const find = (f) => pots.find(f);
  if (w.colour === 1) {                                         // K4: red x ivory -> all pink
    const showsWantedShape = (p) => w.petal < 0 || w.petal === Number(!p.frilly);
    const high = find((p) => p.colour === 2 && showsWantedShape(p));
    const low = find((p) => p.colour === 0 && showsWantedShape(p));
    if (high && low) return [high.i, low.i];
    const mixed = find((p) => p.colour === 1);
    if (mixed) return [mixed.i, 'self'];
  }
  if (w.petal === 0 && w.colour !== 1 && w.colour >= 0) {       // K3: the linked target
    const carrier = find((p) => p.colour === w.colour && p.petalLabel === 2);
    if (carrier) return [carrier.i, 'self'];
    const holder = find((p) => p.colour === 1 && p.petalLabel === 2 && p.phase === (w.colour === 0 ? 1 : 2));
    if (holder) return [holder.i, 'self'];
    const any = find((p) => p.colour === 1 && !p.frilly);
    if (any) return [any.i, 'self'];
  }
  if (w.height === 0) {                                         // K1: carriers hide the short allele
    const carriers = pots.filter((p) => p.heightLabel === 2);
    if (carriers.length >= 2) return [carriers[0].i, carriers[1].i];
    if (carriers.length) return [carriers[0].i, 'self'];
    const maybe = find((p) => p.heightLabel & 1 || p.heightLabel === 6);
    if (maybe) return [maybe.i, 'self'];
  }
  if (w.seedLine && w.height === 1) {                           // K2: prove a tall plant true-breeding
    const tester = find((p) => p.dwarf);
    const right = (p) => !p.dwarf && (w.colour < 0 || p.colour === w.colour);
    const testing = pots.filter((p) => right(p) && p.heightLabel === 6 && !p.stock)
      .sort((a, b) => b.testedHeight - a.testedHeight)[0];
    if (tester && testing) return [testing.i, tester.i];
    const hybrid = find((p) => right(p) && p.heightLabel === 2);
    if (hybrid) return [hybrid.i, 'self'];
    // selfing a unproven original both shows whether it hides a short allele and raises pure-tall seedlings
    const candidate = find((p) => right(p) && p.stock && p.heightLabel === 6);
    if (candidate) return [candidate.i, 'self'];
  }
  return null;
}

// Least useful plant for this order: compost it when the bench is full.
function junk(o, keep) {
  const w = o.want;
  const value = (p) => {
    if (keep.includes(p.i)) return 99;
    if (fits(p, w)) return w.seedLine && !sellable(p, w) ? 8 + 4 * p.testedHeight : 50;
    let v = p.stock ? 10 : 0;
    if (w.height === 0 && p.heightLabel === 2) v += 20;
    if (w.seedLine && p.dwarf) v += 15;
    if (w.colour >= 0 && p.colour === w.colour) v += 5;
    if (w.petal === 0 && p.petalLabel === 2) v += 5;
    return v + p.testedHeight;
  };
  return o.pots.map((p, i) => ({ ...p, i })).filter((p) => p.occupied)
    .map((p) => ({ i: p.i, v: value(p) })).sort((a, b) => a.v - b.v)[0] ?? { i: -1, v: 99 };
}

export function act({ observation: o, legal }) {
  const ids = new Set(legal.map((a) => a.id));
  const idle = legal.find((a) => a.idle)?.id;
  const go = (pot, then) => {
    if (o.selected === pot) return ids.has(then) ? then : idle;
    if (o.selected >= 0) return 'drop';
    return ids.has(`pick-${pot}`) ? `pick-${pot}` : idle;
  };
  const ready = o.pots.findIndex((p) => sellable(p, o.want));
  if (ready >= 0) return go(ready, 'deliver');
  const move = plan(o);
  if (!move) return o.selected >= 0 ? 'drop' : idle;
  const [pot, with_] = move;
  const free = o.pots.filter((p) => !p.occupied).length;
  if (free < KIDS) {
    const bin = junk(o, [pot, with_].filter((x) => typeof x === 'number'));
    if (bin.i >= 0 && (free === 0 || bin.v < 20)) return go(bin.i, 'compost');
  }
  return go(pot, with_ === 'self' ? 'self' : `cross-${with_}`);
}
