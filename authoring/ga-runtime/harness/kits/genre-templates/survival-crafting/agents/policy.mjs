// Uses the same forecast, stocks and costs the player can see.
export function chooseAction(config, { observation: S, legal }) {
  const can = (id) => legal.some((move) => move.id === id);
  if (can('screen')) return 'screen';
  if (!S.round && !S.wood && S.screen < 0 && can('wood')) return 'wood';
  if (can('mat')) return 'mat';
  if (!S.mat && can('fiber') && S.time >= 2) return 'fiber';
  if (S.margin < 0 && can('stoke')) return 'stoke';
  if (S.margin < 0 && can('wood')) return 'wood';
  if (S.margin < 0 && S.time >= 3 && can('haul')) return 'haul';
  if (S.round < config.rounds - 1) {
    if (S.wood < config.maxFuel && can('wood')) return 'wood';
    if (S.wood < config.maxFuel && can('haul')) return 'haul';
  }
  return 'wait';
}
