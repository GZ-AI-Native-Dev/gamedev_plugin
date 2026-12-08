// Predict a swept landing using only the current room and visible movement constants.
export function chooseAction({ observation: S, legal }) {
  const can = (id) => legal.some((action) => action.id === id);
  if (!can('run')) return legal[0]?.id;
  if (S.ground === 2) return 'run';
  if (!S.ground && !S.coyote) return 'wait';
  const discriminant = S.jump ** 2 - 2 * S.gravity * (S.rise - S.y);
  if (discriminant >= 0) {
    const land = S.x + S.vx * (S.jump + Math.sqrt(discriminant)) / S.gravity;
    if (land >= S.from + 1 && land < S.to - 1) return 'jump';
    if (land >= S.to - S.vx && S.ground === 1) return 'wait';
  }
  return 'run';
}
