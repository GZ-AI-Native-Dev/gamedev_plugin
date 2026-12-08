// Ideal series/parallel reduction for resistance or spring compliance.
export function connect(reading, card) {
  return card.join === 'series'
    ? reading + card.value
    : reading * card.value / (reading + card.value);
}

export function grade(reading, target, bands) {
  const error = Math.abs(reading - target);
  const index = bands.findIndex((band) => error <= band + 1e-9);
  return index === -1 ? 0 : bands.length - index;
}

// Evaluate every affordable sequence in this hand. The bench resets after a lock.
export function line(reading, hand, work, target, bands, depth = work) {
  let best = { slot: -1, score: grade(reading, target, bands), error: Math.abs(reading - target), cost: 0 };
  if (!depth) return best;
  for (const [slot, card] of hand.entries()) {
    if (!card || card.cost > work) continue;
    const remaining = hand.with(slot, null);
    const next = line(connect(reading, card), remaining, work - card.cost, target, bands, depth - 1);
    const cost = card.cost + next.cost;
    if (next.score > best.score || (next.score === best.score && (next.error < best.error - 1e-9
      || (Math.abs(next.error - best.error) <= 1e-9 && cost < best.cost)))) {
      best = { slot, score: next.score, error: next.error, cost };
    }
  }
  return best;
}
