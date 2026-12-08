// The baseline reads the operator's public board. It never reads a task seed or hidden incidents.
const moves = new Map([['cut-50', -0.5], ['cut-25', -0.25], ['hold', 0], ['hike-25', 0.25], ['hike-50', 0.5]]);

export function act({ observation: o, legal }) {
  const queued = o.pipe.reduce((sum, move) => sum + move, 0);
  const core = o.core + 0.2 * (o.expectations - o.core) + 0.25 * o.activity - 0.15 * queued;
  const prescription = o.neutral + 1.5 * (core - o.target) + 0.5 * (o.activity - 0.8 * queued);
  const need = prescription - o.instrument;
  if (o.stage === 'press') {
    if (need >= 0.25) return 'say-tighten';
    if (need <= -0.25) return 'say-ease';
    return 'say-steady';
  }

  const candidates = legal.filter(({ id }) => {
    const move = moves.get(id);
    return !(o.promise === 'tighten' && move < 0) && !(o.promise === 'ease' && move > 0);
  });
  return candidates.reduce((best, { id }) => {
    const move = moves.get(id);
    const bestMove = moves.get(best);
    return Math.abs(need - move) < Math.abs(need - bestMove) ? id : best;
  }, 'hold');
}
