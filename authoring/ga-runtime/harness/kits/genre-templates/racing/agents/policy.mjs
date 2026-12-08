import { legalIds, predict } from './model.mjs';

// Read the current sector and the next visible sector. No hidden course, seed or snapshots.
export function chooseAction({ observation: S, legal }) {
  let best;
  for (const { id } of legal) {
    const first = predict(S.sector, S.speed, S.charge, id);
    const nextValue = (next) => next.cost - next.charge * 220 - next.exit * 12;
    const tail = S.next ? Math.min(...legalIds(first.charge).map((id) =>
      nextValue(predict(S.next, first.exit, first.charge, id)))) : 0;
    const value = first.cost + tail - first.charge * 120;
    if (!best || value < best.value) best = { id, value };
  }
  return best.id;
}
