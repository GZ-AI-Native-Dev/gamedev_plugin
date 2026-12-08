// Track samples are the simulation's equal-distance steps, also used to draw movement.
export function sampleRoute(points, steps) {
  const segments = points.slice(1).map(([x, y], index) => {
    const [fromX, fromY] = points[index];
    return { fromX, fromY, dx: x - fromX, dy: y - fromY, length: Math.hypot(x - fromX, y - fromY) };
  });
  const length = segments.reduce((sum, segment) => sum + segment.length, 0);
  let index = 0;
  let start = 0;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const distance = step * length / steps;
    while (index < segments.length - 1 && distance > start + segments[index].length) {
      start += segments[index++].length;
    }
    const { fromX, fromY, dx, dy, length: span } = segments[index];
    const ratio = (distance - start) / span;
    return [fromX + dx * ratio, fromY + dy * ratio];
  });
}

export function makeCoverage(routes, sites, tools) {
  return sites.map(([x, y]) => tools.map(({ range, boost }) => [range, range + boost].map((reach) =>
    routes.map((route) => route.slice(0, -1).reduce((mask, [px, py], step) =>
      (px - x) ** 2 + (py - y) ** 2 <= reach ** 2 ? mask | (1 << step) : mask, 0)))));
}

export function simulateFlow(wave, coverage, stations, cycles, travel, record = false) {
  const end = wave.at(-1)[0] + travel;
  const readyAt = stations.map(() => 0);
  const removed = new Set();
  const events = [];
  let caught = 0;
  let first = 0;
  let last = 0;
  for (let tick = 0; tick <= end; tick++) {
    while (last < wave.length && wave[last][0] <= tick) last++;
    while (first < last && tick - wave[first][0] >= travel) {
      if (record && !removed.has(first)) events.push([tick, first, -1]);
      first++;
    }
    for (let site = 0; site < stations.length; site++) {
      const [kind, level] = stations[site];
      if (kind < 0 || readyAt[site] > tick) continue;
      const masks = coverage[site][kind][level];
      // Earlier items have less track left. Each defender can service one compatible item at a time.
      for (let id = first; id < last; id++) {
        const [arrival, lane, type] = wave[id];
        if (type !== kind || removed.has(id) || !(masks[lane] & (1 << (tick - arrival)))) continue;
        removed.add(id);
        readyAt[site] = tick + cycles[kind][level];
        caught++;
        if (record) events.push([tick, id, site]);
        break;
      }
    }
  }
  return { caught, end, events };
}

export function buildStations(stations, { site, kind }) {
  return stations.map((station, i) => i !== site ? station : kind === undefined ? [station[0], 1] : [kind, 0]);
}
