import { advice } from './policy.mjs';

export function act({ observation, legal }) {
  const { board, pieces } = observation;
  const { move } = advice(board, pieces);
  if (legal.some(({ id }) => id === move)) return move;
  throw new Error(`Public wire map suggests an unavailable move: ${move}`);
}
