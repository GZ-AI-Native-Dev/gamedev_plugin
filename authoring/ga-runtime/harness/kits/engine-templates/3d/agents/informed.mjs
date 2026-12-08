export function act({ observation: { scoutActive, keeper, relayActive, shieldOpen, z, x, scout }, legal }) {
  if (relayActive && z > -2.1 && (!keeper || (!scoutActive && z > -1))) return 'forward';
  if (scoutActive && scout && Math.abs(scout.x - x) < 0.9) return 'fire';
  if (shieldOpen && legal.some(({ id }) => id === 'pulse')) return 'pulse';
  if (z > -1.6) return 'forward';
  return 'wait';
}
