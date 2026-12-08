import { arrangements } from './geometry.mjs';

export function chooseAction({ observation, legal }) {
  const { board, team, part, clearance, minimum } = observation;
  const ranked = arrangements(board, team, part, clearance, minimum)
    .filter(({ result }) => result === 'recorded').sort((a, b) => b.angle - a.angle);
  if (part === 2) return ranked.length ? 'record' : 'wait';
  const desired = ranked[0]?.[part === 0 ? 'a' : 'b'];
  return legal.some(({ id }) => id === desired) ? desired : legal[0].id;
}
