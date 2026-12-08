const steps = {
  'move-n': [0, -1], 'move-e': [1, 0], 'move-s': [0, 1], 'move-w': [-1, 0],
};

function danger(e, x, y) {
  if (e.attack === 'jab') return x === e.aimX && y === e.aimY;
  if (e.attack === 'burst') return Math.abs(x) + Math.abs(y) <= 2;
  return (e.aimRow ? y === e.aimY : x === e.aimX) ||
    (e.attack === 'split' && Math.abs(x) + Math.abs(y) <= 1);
}

export function chooseAction(config, { observation: S, legal }) {
  const available = new Set(legal.map(({ id }) => id));
  if (S.mode === 'bench') {
    return config.gear.quick.force * config.gear.quick.arm >= S.nextThreshold ? 'fit-quick' : 'fit-long';
  }
  if (S.guide === 0) return 'strike';
  if (S.guide === 1 && available.has('dodge')) return 'dodge';

  const e = S.enemy;
  const tool = config.gear[S.gear];
  const contact = (x, y, cross = false) => {
    const leg = e.axis === 'x' ? (cross ? x : y) : (cross ? y : x);
    return Math.hypot(x, y) <= tool.reach &&
      Math.floor(tool.force * tool.arm * Math.abs(leg) * (cross ? .92 : 1) / Math.hypot(x, y)) >= e.threshold;
  };
  const dangerNow = e.stance === 'warn' && e.clock === 1;
  if (available.has('patch') && S.hp <= S.hpMax - config.patchHeal && (!dangerNow || !danger(e, S.x, S.y))) {
    return 'patch';
  }
  if (available.has('strike') && e.stance === 'open' && contact(S.x, S.y)) return 'strike';
  if (available.has('cross-strike') && e.stance === 'open' && contact(S.x, S.y, true)) return 'cross-strike';
  if (dangerNow && danger(e, S.x, S.y) && available.has('dodge')) return 'dodge';

  // Find a nearby cell from which the equipped bar can release this latch.
  const work = [];
  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      if (contact(x, y) || contact(x, y, true)) work.push([x, y]);
    }
  }
  const score = (x, y) => {
    const risk = Number(dangerNow && danger(e, x, y));
    return 8 * risk + Math.min(...work.map(([i, j]) => Math.abs(x - i) + Math.abs(y - j)), 9) +
      0.015 * Math.hypot(x, y);
  };
  let best = 'wait';
  let bestCost = score(S.x, S.y) - 0.001;
  for (const [id, [dx, dy]] of Object.entries(steps)) {
    if (!available.has(id)) continue;
    const cost = score(S.x + dx, S.y + dy);
    if (cost < bestCost) { best = id; bestCost = cost; }
  }
  return best;
}
