import { timing } from './timing.mjs';

const { saturation, lanes, lostPerPhase, cycle, split, offsetStep } = timing;

function ratios(junction) {
  const flow = junction.flows.map((v, i) => Math.max(v, junction.forecast[i]) / (saturation * lanes[i]));
  return [Math.max(flow[0], flow[1]), Math.max(flow[2], flow[3])];
}

export function act({ observation: o, legal }) {
  const ids = new Set(legal.map((a) => typeof a === 'string' ? a : a.id));
  const open = o.junctions.map((j, index) => ({ ...j, index })).filter((j) => j.open);
  const maxRatio = Math.max(...open.map((j) => ratios(j).reduce((a, b) => a + b)));
  const optimum = maxRatio >= .95 ? cycle.max :
    Math.min(cycle.max, Math.max(cycle.min, (3 * lostPerPhase + 5) / (1 - maxRatio)));
  const wants = [];
  if (Math.abs(o.cycle - optimum) > cycle.step / 2) {
    wants.push([Math.abs(o.cycle - optimum) / cycle.step, o.cycle < optimum ? 'cycle-up' : 'cycle-down']);
  }
  for (const j of open) {
    const [main, cross] = ratios(j);
    const target = 100 * main / (main + cross);
    if (Math.abs(j.share - target) > split.step / 2) {
      wants.push([Math.abs(j.share - target) / split.step * 1.2, j.share < target ? `main-${j.index}` : `cross-${j.index}`]);
    }
    if (j.index > 0) {
      const error = ((j.offset - j.travel) % o.cycle + o.cycle) % o.cycle;
      const distance = Math.min(error, o.cycle - error);
      if (distance > offsetStep / 2) wants.push([distance / offsetStep * .8,
        error <= o.cycle / 2 ? `early-${j.index}` : `late-${j.index}`]);
    }
  }
  wants.sort((a, b) => b[0] - a[0]);
  return wants.find(([, id]) => ids.has(id))?.[1] ?? 'run';
}

export default { act };
