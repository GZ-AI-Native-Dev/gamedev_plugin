import { line } from './calibration.mjs';

export function chooseAction(config, { observation, legal }, depth = config.work) {
  const { reading, hand, work, target, bands } = observation;
  const decision = line(reading, hand.map((id) => config.parts[id] ?? null),
    work, target, bands, depth);
  const id = decision.slot === -1 ? 'lock' : 'card-' + decision.slot;
  return legal.find((action) => action.id === id)?.id ?? legal[0]?.id;
}
