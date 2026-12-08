import { buildStations, simulateFlow } from '../game/flow.mjs';

export function chooseAction(config, { observation: o, legal }) {
  if (legal.length <= 1) return legal[0]?.id;
  const cycles = config.tools.map((tool) => tool.cycles);
  const score = (stations) => simulateFlow(o.wave, o.coverage, stations, cycles, config.travel).caught;
  const current = score(o.stations);
  let best = 'launch';
  let value = 0;
  for (const { id } of legal) {
    const [type, index, role] = id.split('-');
    if (type !== 'place' && type !== 'upgrade') continue;
    const site = Number(index);
    const kind = role === undefined ? undefined : Number(role);
    const price = kind === undefined ? config.tools[o.stations[site][0]].upgrade
      : config.tools[kind].price + config.surcharges[site];
    const candidate = (score(buildStations(o.stations, { site, kind })) - current) / price;
    if (candidate > value) {
      value = candidate;
      best = id;
    }
  }
  return best;
}
