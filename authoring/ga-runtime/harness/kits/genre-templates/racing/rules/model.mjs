// The browser, headless environment, and informed policy share these dynamics.
const DRIVE = Object.freeze({
  'brake-inside': { line: 0, pedal: 'brake', delta: -6 },
  'brake-wide': { line: 1, pedal: 'brake', delta: -6 },
  'drive-inside': { line: 0, pedal: 'drive', delta: 4 },
  'drive-wide': { line: 1, pedal: 'drive', delta: 4 },
  'boost-inside': { line: 0, pedal: 'boost', delta: 9 },
  'boost-wide': { line: 1, pedal: 'boost', delta: 9 },
  coast: { line: 1, pedal: 'coast', delta: -1 },
});
const ids = Object.keys(DRIVE);
const legalIds = (charge) => ids.filter((id) => charge || DRIVE[id].pedal !== 'boost');
const maxCharge = 3;
const gravity = 9.81;
const minimumSpeed = 8;
const maximumSpeed = 38;

function speedLimit(sector, line) {
  if (!sector.radius) return maximumSpeed;
  const radius = sector.radius + line * sector.wideRadius;
  return Math.sqrt(gravity * sector.grip / 100 * radius);
}

function predict(sector, speed, charge, id) {
  const { line, pedal, delta } = DRIVE[id];
  const commanded = Math.max(minimumSpeed, Math.min(maximumSpeed, speed + delta));
  const limit = speedLimit(sector, line);
  const slide = commanded > limit;
  const exit = slide ? Math.max(minimumSpeed, Math.floor(limit * 0.78)) : commanded;
  const speedThrough = slide ? (limit + exit) / 2 : (speed + 2 * exit) / 3;
  const metres = sector.length + line * sector.wideLength;
  const penalty = slide ? 1550 + Math.round((commanded - limit) * 85) : 0;
  const regen = !slide && pedal === 'brake' && speed - exit >= 3 && charge < maxCharge;
  const cost = Math.round(1000 * metres / speedThrough) + penalty;
  return { exit, cost, slide, penalty, regen, charge: charge + Number(regen) - Number(pedal === 'boost'), line, pedal };
}

export { DRIVE, legalIds, maxCharge, predict, speedLimit };
