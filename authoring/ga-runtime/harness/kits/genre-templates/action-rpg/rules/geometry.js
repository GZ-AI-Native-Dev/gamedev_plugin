  const wait = { id: 'wait', type: 'wait', idle: true };
  const strike = { id: 'strike', type: 'strike' };
  const crossStrike = { id: 'cross-strike', type: 'strike', cross: true };
  const dodge = { id: 'dodge', type: 'dodge' };
  const patch = { id: 'patch', type: 'patch' };
  const fits = ['quick', 'long'].map((gear) => ({ id: 'fit-' + gear, type: 'fit', gear }));
  const moves = [
    { id: 'move-n', type: 'move', dx: 0, dy: -1 },
    { id: 'move-e', type: 'move', dx: 1, dy: 0 },
    { id: 'move-s', type: 'move', dx: 0, dy: 1 },
    { id: 'move-w', type: 'move', dx: -1, dy: 0 },
  ];
  const copy = (value) => JSON.parse(JSON.stringify(value));
  function walkable(S, x, y) {
    if (S.bay === 0) return (y === 1 && Math.abs(x) <= 1) || (y === 2 && x === 0);
    const span = S.tier === 0 ? 2 : 3;
    return Math.abs(x) <= span && Math.abs(y) <= span && Boolean(x || y);
  }
  const distance = (x, y) => Math.hypot(x, y);
  const perpendicular = (axis, x, y) => axis === 'x' ? Math.abs(y) : Math.abs(x);

  // |r × F| in the plane. The capped input force is directed toward the pivot.
  const torque = (gear, axis, x, y, cross = false) => {
    const component = cross ? perpendicular(axis, y, x) * .92 : perpendicular(axis, x, y);
    return Math.floor(gear.force * gear.arm * component / distance(x, y));
  };
  const threatens = (enemy, x, y) => {
    if (enemy.attack === 'jab') return enemy.aimX === x && enemy.aimY === y;
    if (enemy.attack === 'burst') return Math.abs(x) + Math.abs(y) <= 2;
    const lane = enemy.aimRow ? y === enemy.aimY : x === enemy.aimX;
    return lane || (enemy.attack === 'split' && Math.abs(x) + Math.abs(y) <= 1);
  };
