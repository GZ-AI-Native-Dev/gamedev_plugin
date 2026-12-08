import { readFileSync } from 'node:fs';

const { airframe, course } = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url), 'utf8'));
const { banks, polar, stall, step, min, max, referenceSpeed, climbCredit } = airframe;
const sink = (speed) => polar.a * (speed - polar.v0) ** 2 + polar.s0;
const stallSpeed = (bank) => stall / Math.sqrt(Math.cos(banks[bank] * Math.PI / 180));

function speedToFly(air, wind, arrived) {
  let best = referenceSpeed;
  let cost = Infinity;
  for (let speed = min + step; speed <= max; speed += step) {
    const ground = speed / 3.6 + wind;
    if (ground <= 1) continue;
    const next = (sink(speed) - air + climbCredit * (arrived ? 1.2 : 1)) / ground;
    if (next < cost) {
      best = speed;
      cost = next;
    }
  }
  return best;
}

export function act({ observation: o, legal }) {
  const pick = (id) => legal.some((move) => move.id === id) ? id : 'wait';
  if (o.recovering) return 'wait';
  if (o.bank) {
    if (o.airspeed < stallSpeed(o.bank) + 8) return pick('faster');
    const enough = o.arrival > 0 && (o.arrival > 90 || o.rival.dx > 0 || o.vario < 1);
    if (o.vario < 0.32 || o.altitude > o.cloudbase - 62 || enough) return pick('shallower');
    if (o.bank === 1 && o.vario > 0.4 && o.target - step >= stallSpeed(1) + 8) return pick('slower');
    return 'wait';
  }
  if (o.netto > 1.25 && o.altitude < o.cloudbase - 140 && o.arrival < 0 &&
      o.airspeed >= stallSpeed(1) + 5) return pick('steeper');
  // On a long glide, spend a little surplus altitude to stay ahead of the other wing.
  const speed = speedToFly(o.netto, o.wind, o.arrival > course.reserve);
  if (o.target < speed - step / 2) return pick('faster');
  if (o.target > speed + step / 2) return pick('slower');
  return 'wait';
}
