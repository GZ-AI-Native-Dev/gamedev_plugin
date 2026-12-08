const finite = (n, min = -Infinity, max = Infinity) => Number.isFinite(n) && n >= min && n <= max;
const integer = (n, min, max) => Number.isSafeInteger(n) && finite(n, min, max);
const pair = (value, min, max = Infinity) => Array.isArray(value) && value.length === 2 &&
  finite(value[0], min, max) && finite(value[1], value[0], max);
const text = (value) => typeof value === 'string' && value.trim().length > 0;

export function validateConfig(cfg) {
  const need = (condition, reason) => { if (!condition) throw new Error(reason); };
  need(cfg.version === 1 && text(cfg.domain) && integer(cfg.browserTier, 0, 3) && integer(cfg.tickMs, 170, 500),
    'Rules need version 1, a named domain, a browser tier and a 170–500 ms live tick');
  const a = cfg.airframe;
  need(a && pair([a.min, a.max], 45, 230) && integer(a.step, 5, 25) && (a.max - a.min) % a.step === 0 &&
    integer(a.referenceSpeed, a.min + a.step, a.max - a.step) && (a.referenceSpeed - a.min) % a.step === 0 &&
    finite(a.stall, a.min - a.step, a.referenceSpeed - 12) && a.banks?.length === 4 && a.banks[0] === 0 &&
    a.banks.slice(1).every((bank, i) => integer(bank, a.banks[i] + 1, 65)) &&
    finite(a.acceleration, 5, 30) && finite(a.climbCredit, 0.2, 2.5) && pair(a.stallLoss, 10, 300) &&
    finite(a.polar?.a, 0.00005, 0.0005) && finite(a.polar?.v0, a.min, a.referenceSpeed) &&
    finite(a.polar?.s0, 0.2, 1.5), 'Invalid airframe polar, speed ladder or bank angles');
  const c = cfg.course;
  need(c && pair(c.baseline, 50, 3000) && finite(c.finishElevation, c.baseline[0] - 100, c.baseline[1] + 100) &&
    finite(c.releaseAt, 350, 1000) && pair(c.firstSource, c.releaseAt + 250, 3000) &&
    Array.isArray(c.waves) && c.waves.length === 3 &&
    c.waves.every((w) => pair(w.height, 0, 500) && finite(w.scale, 250, 9000)) &&
    finite(c.ridgeFromFinish, 800, 4500) && finite(c.ridgeWidth, 150, 1600) &&
    finite(c.reserve, 35, 200) && finite(c.glideFactor, 0.65, 0.95) &&
    [c.startApron, c.finishApron].every((apron) => Array.isArray(apron) && apron.length === 2 &&
      apron.every((extent) => finite(extent, 60, 3500))),
    'Invalid course geometry or final-glide reserve');
  const L = cfg.lift;
  need(L && pair(L.life, 160, 2000) && pair(L.period, L.life[0], 3000) &&
    finite(L.visibleAge, 0.05, 0.3) && finite(L.peakStart, L.visibleAge, 0.4) && finite(L.peakEnd, 0.5, 0.9) &&
    finite(L.edgeSink, 0, 0.7) && finite(L.groundBand, 60, 400) && finite(L.ceilingBand, 60, 400) &&
    finite(L.centreRate, 1, 14) && L.bands?.length === 5 &&
    L.bands.every((band) => finite(band.hidden, 0, 1) && finite(band.strength, 0.35, 1.5) && finite(band.gap, 0.5, 2)),
    'Invalid lift envelope, recurrence or course bands');
  need(Array.isArray(cfg.days) && cfg.days.length === 4 && cfg.days.every((d, i, days) =>
    integer(d.goal, Math.max(c.firstSource[1] + 1500, (days[i - 1]?.goal ?? 0) + 1), 50000) &&
    integer(d.release, 150, 1800) && finite(d.wind, -10, 10) &&
    pair(d.sink, 0, 4) && pair(d.W, 1, 12) && pair(d.R, 100, 500) && pair(d.gap, 600, 4000) &&
    finite(d.blue, 0, 1) && integer(d.base, Math.ceil(d.release + c.baseline[1] + 120), 5000) &&
    integer(d.ticks, 60, 1500) && (d.dusk === undefined || integer(d.dusk, d.ticks, 1800)) &&
    finite(d.ridge, 0, 600) && finite(d.rival, 0.5, 2) && finite(d.openingLift, 0, 9)),
    'Author four tiers with ascending course lengths, viable launch height and valid weather');
}
