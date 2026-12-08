// Only the current gauge and the public marked band are used.
export function chooseAction({ observation, legal }) {
  const { phaseTick, anchor, half, period } = observation;
  const distance = Math.abs(phaseTick - anchor);
  const inBand = Math.min(distance, period - distance) <= half;
  return legal.find(({ idle }) => Boolean(idle) !== inBand)?.id;
}
