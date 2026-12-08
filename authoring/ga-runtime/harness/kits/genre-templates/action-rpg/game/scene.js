import { drawStage, floorPlan } from './stage.js';

export const roundKey = 'bay';
export const quotaKey = 'quota';
export const winKey = 'allClear';
export const lossKey = 'timeOut';

const keys = {
  ArrowUp: 'move-n', KeyW: 'move-n', ArrowRight: 'move-e', KeyD: 'move-e',
  ArrowDown: 'move-s', KeyS: 'move-s', ArrowLeft: 'move-w', KeyA: 'move-w',
  Space: 'strike', KeyZ: 'cross-strike', ShiftLeft: 'dodge', ShiftRight: 'dodge', KeyX: 'dodge',
  KeyC: 'patch', KeyQ: 'wait', Digit1: 'fit-quick', Digit2: 'fit-long',
};
export const keyAction = (code) => keys[code];
export const actionInterval = (state, config) => state.mode === 'fight' && state.guide > 1 ? config.tickMs : 0;
export const opening = () => '';

const moves = [
  ['move-n', 'moveN', '↑', 0, -1],
  ['move-e', 'moveE', '→', 1, 0],
  ['move-s', 'moveS', '↓', 0, 1],
  ['move-w', 'moveW', '←', -1, 0],
];
const power = (tool) => tool.force * tool.arm;

export function view({ S, config, layout, status, t, locale, button, label, stat, legal }) {
  const plan = floorPlan(layout);
  const { cx, cy, dx, dy, top, controls, small } = plan;
  const tool = config.gear[S.gear];
  const hpLow = S.hp <= 3;
  stat(t('hp', S), { style: 'stamina', meter: { key: 'hp', title: t('stamina'), min: 0,
    max: S.hpMax, threshold: 1, now: S.hp, warn: hpLow && '!' } });
  if (S.mode === 'fight') stat(t('beats', S), { style: 'beats', meter: { key: 'time',
    title: t('time'), min: 0, max: config.tiers[S.tier].limits[S.round] ?? config.tiers[S.tier].limits.at(-1),
    threshold: 1, now: S.time, warn: S.time <= 4 && '!' } });
  if (status !== 'playing') return;

  label(locale.rooms[S.round], { x: cx, y: top - 25 }, { style: 'bay-name' });
  if (S.mode === 'bench') {
    const next = S.route[S.round];
    label(t('bench'), { x: cx, y: cy - 100 }, { style: 'plate-label' });
    for (const [index, gear] of ['quick', 'long'].entries()) {
      const x = cx + (index ? 1 : -1) * (small ? 86 : 144);
      const rating = power(config.gear[gear]);
      const weak = rating < next.threshold;
      button('fit-' + gear, t(gear), { x, y: cy + 61, w: small ? 150 : 210 }, {
        style: 'fitting' + (weak ? ' weak' : ''), symbol: index ? '╱' : '⌁',
        sub: t(weak ? 'weakStat' : gear + 'Stat', { power: rating }),
      });
    }
    label(t('benchHint', { need: next.threshold, window: next.window }),
      { x: cx, y: cy + 130 }, { style: 'bench-hint' });
    button('wait', t('wait'), { x: cx, y: controls }, { style: 'command idle', object: false });
    return;
  }

  const e = S.enemy;
  const x = cx + S.x * dx;
  const y = cy + S.y * dy;
  const ranged = Math.hypot(S.x, S.y) <= tool.reach;
  const twist = Math.floor(power(tool) * Math.abs(e.axis === 'x' ? S.y : S.x) / Math.hypot(S.x, S.y));
  const cross = Math.floor(.92 * power(tool) * Math.abs(e.axis === 'x' ? S.x : S.y) / Math.hypot(S.x, S.y));
  const info = e.stance === 'warn' ? t('warn', e) : t('plate', e);
  label(info, { x: cx - (small ? 60 : 87), y: cy - 64 }, {
    style: 'drive-label' + (e.stance === 'warn' ? ' warning' : ''),
  });
  if (S.guide > 1) label(ranged ? t('force', { torque: twist, cross, need: e.threshold }) : t('reach'),
    { x: cx - (small ? 60 : 87), y: cy - 34 }, { style: 'torque' });

  if (legal.has('strike')) {
    if (S.guide < 2) button('strike', t('strike'), { x: cx + (small ? 62 : 87), y: cy - 52 },
      { style: 'strike', hot: S.guide === 0, symbol: '✦' });
    else button('strike', '', { x: cx, y: cy - 1 }, { style: 'footstep pivot', label: t('strike'), symbol: '✦' });
  }
  for (const [id, key, icon, deltaX, deltaY] of moves) {
    if (!legal.has(id)) continue;
    button(id, '', { x: x + deltaX * dx, y: y + deltaY * dy + 4 }, {
      style: 'footstep', symbol: icon, label: t(key),
    });
  }

  const spacing = small ? Math.min(layout.w / 5, 71) : 122;
  label(t('gearCurrent', { gear: t(S.gear), power: power(tool) }),
    { x: cx - 2 * spacing, y: controls }, { style: 'equipped' });
  if (legal.has('cross-strike')) button('cross-strike', t('crossStrike'), { x: cx - spacing, y: controls },
    { style: 'command cross', object: false });
  if (legal.has('dodge')) button('dodge', t('dodge'), { x: cx, y: controls },
    { style: 'command dodge', hot: S.guide === 1, symbol: small ? '' : '↷', object: false });
  if (legal.has('patch')) button('patch', t('patch', S), { x: cx + 2 * spacing, y: controls },
    { style: 'command patch', object: false });
  button('wait', t('wait'), { x: cx + spacing, y: controls }, { style: 'command idle', object: false });
  label(t(small ? 'touchKeys' : 'keys'), { x: cx, y: controls + 45 }, { style: 'controls-hint' });
}

export function paint(ctx, frame) { drawStage(ctx, frame); }
