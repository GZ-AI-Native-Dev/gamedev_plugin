import settings from './art-settings.js';

const scenery = {
  glass: { wall: '#252d3d', dark: '#1e2030', line: '#303c4c', brick: '#785161', tile: '#58464e',
    seam: '#372d3e', pale: '#ffe7aa', light: '#ddab6e', green: '#57846b', shade: '#325a58', hot: '#d1625d' },
  kiln: { wall: '#3b2545', dark: '#261e3a', line: '#552f4e', brick: '#924f6a', tile: '#68415b',
    seam: '#302035', pale: '#fff3aa', light: '#f9bd59', green: '#8eb69e', shade: '#5c756a', hot: '#ef7254' },
  clock: { wall: '#b7a682', dark: '#594d43', line: '#84765f', brick: '#cfbb94', tile: '#d9c5a1',
    seam: '#a18c71', pale: '#fff1c8', light: '#e8c28b', green: '#7d8b71', shade: '#687161', hot: '#9e3b2b' },
};
const colors = scenery[settings.decor];
const comic = settings.pack === 'bold-comic';
const ink = settings.pack === 'ink-and-paper';
const pixel = settings.pack === 'cozy-pixel';
const TAU = Math.PI * 2;
const ease = (t) => 1 - Math.pow(1 - t, 3);
const unit = (n) => Math.min(1, Math.max(0, n));
const hash = (index) => ((Math.imul(index + 19, 1597334677) ^ Math.imul(index + 3, 3812015801)) >>> 0) / 0xffffffff;
const board = document.createElement('canvas');
const painted = document.createElement('canvas');
let boardKey = '';

export function floorPlan({ w, h }) {
  const small = w < 680;
  const compact = h < 600;
  const dx = Math.min(small ? (w - 38) / 7 : (w - 140) / 8.5, 98);
  const dy = Math.max(22, Math.min(56, (h - (compact ? 294 : 400)) / 7));
  const cx = Math.round(w / 2);
  const cy = Math.round(h * (small ? .568 : .562));
  const top = cy - 3.5 * dy;
  const end = cy + 3.5 * dy;
  return { cx, cy, dx, dy, top, end, small, compact, controls: Math.min(h - 73, end + (small ? 44 : 36)) };
}

function rect(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}
function polygon(ctx, points, fill, outline, width = 2) {
  ctx.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.stroke(); }
}
function line(ctx, x, y, ex, ey, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function ellipse(ctx, x, y, rx, ry, color, outline, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.stroke(); }
}
function roundBox(ctx, x, y, w, h, radius, fill, border, width = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = width; ctx.stroke(); }
}

function lamp(ctx, x, y, scale, withGlow = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (withGlow) {
    const light = ctx.createRadialGradient(0, 3, 1, 0, 3, 85);
    light.addColorStop(0, colors.light + (ink ? '84' : '9a'));
    light.addColorStop(1, colors.light + '00');
    rect(ctx, -85, -82, 170, 170, light);
  }
  line(ctx, 0, -43, 0, -13, colors.dark, 5);
  polygon(ctx, [[-13, 1], [-8, -12], [8, -12], [13, 1]], colors.light, colors.dark, 3);
  rect(ctx, -10, 2, 20, 4, colors.pale);
  ctx.restore();
}

function plants(ctx, x, y, scale, seed) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ellipse(ctx, 0, 14, 35, 8, colors.dark + '9c');
  polygon(ctx, [[-28, -1], [28, -1], [21, 16], [-21, 16]], colors.brick, colors.dark, 3);
  rect(ctx, -28, -3, 56, 5, colors.light);
  for (let i = 0; i < 8; i++) {
    const h = 16 + hash(seed + 13 * i) * 27;
    const target = (i < 4 ? -1 : 1) * (7 + i % 4 * 7);
    line(ctx, i * 6 - 21, 0, target, -h, colors.green, 3);
    polygon(ctx, [[target - 8, -h + 4], [target - 5, -h - 4], [target + 4, -h - 6],
      [target + 8, -h + 1], [target + 3, -h + 7]], i % 2 ? colors.green : colors.shade);
    if ((seed + i) % 3 === 0) rect(ctx, target - 2, -h - 7, 5, 5, colors.pale);
  }
  ctx.restore();
}

function greenhouse(ctx, w, wallBottom, seed) {
  const stride = w < 680 ? 73 : 118;
  const horizon = wallBottom - 20;
  for (let x = -20, n = 0; x < w + stride; x += stride, n++) {
    const height = Math.min(horizon - 30, 182);
    const y = horizon - height;
    rect(ctx, x + 5, y, stride - 8, height, colors.dark);
    rect(ctx, x + 7, y + 7, stride - 14, height - 13, n % 3 === 1 ? '#384553' : '#2c4047');
    line(ctx, x + 7, y + height * .38, x + stride - 9, y + height * .38, colors.line, 4);
    line(ctx, x + stride / 2, y, x + stride / 2, horizon, colors.dark, 5);
    polygon(ctx, [[x + 9, y + 7], [x + 34, y + 7], [x + stride - 9, horizon - 33], [x + stride - 9, horizon - 18]],
      '#a3c1b419');
    for (let i = 0; i < 5; i++) {
      const spotX = x + 12 + (stride - 20) * hash(seed + n * 41 + i);
      const spotY = y + 12 + (height - 25) * hash(seed * 3 + n * 47 + i);
      rect(ctx, spotX, spotY, 2, 2, i % 2 ? '#aac5c15b' : '#e5d6a050');
    }
    line(ctx, x, wallBottom, x, Math.max(-12, y - 44), colors.dark, 7);
  }
  rect(ctx, 0, horizon - 3, w, 10, colors.brick);
  rect(ctx, 0, horizon - 3, w, 2, colors.light + '80');
}

function brickwork(ctx, w, wallBottom, seed) {
  for (let y = -12, j = 0; y < wallBottom; y += 25, j++) {
    for (let x = j % 2 ? -38 : 0, i = 0; x < w; x += 73, i++) {
      rect(ctx, x + 2, y + 2, 69, 21, hash(seed + i * 11 + j * 27) > .68 ? colors.brick : colors.line);
      if (comic && (i + j) % 3 === 0) for (let p = 0; p < 7; p++) ellipse(ctx, x + 7 + p * 8, y + 18, 1.5, 1.5, colors.dark);
    }
  }
  const count = w < 680 ? 2 : 5;
  for (let i = 0; i < count; i++) {
    const x = w * (i + .5) / count;
    const y = wallBottom - 91;
    roundBox(ctx, x - 29, y - 32, 58, 86, 20, colors.dark, colors.light, 4);
    roundBox(ctx, x - 18, y - 18, 36, 62, 9, colors.hot, colors.dark, 3);
    for (let bar = -11; bar <= 11; bar += 11) line(ctx, x + bar, y - 19, x + bar, y + 45, colors.dark, 4);
  }
}
function clockwork(ctx, w, wallBottom) {
  for (let x = -40; x < w + 60; x += 100) {
    rect(ctx, x + 7, 0, 86, wallBottom, colors.brick);
    line(ctx, x + 5, 0, x + 5, wallBottom, colors.dark, 4);
    for (let i = 0; i < 10; i++) {
      const y = wallBottom - 10 - i * 19;
      line(ctx, x + 9 + hash(i) * 12, y, x + 47 + hash(i + 45) * 23, y - 4, colors.line + '60');
    }
  }
  const count = w < 680 ? 2 : 4;
  for (let i = 0; i < count; i++) {
    const x = w * (i + .5) / count;
    const y = wallBottom - 104;
    ellipse(ctx, x + 3, y + 5, 48, 48, colors.line + 'b0');
    ellipse(ctx, x, y, 40, 40, colors.pale, colors.dark, 3);
    for (let a = 0; a < TAU - .01; a += TAU / 12) {
      line(ctx, x + Math.cos(a) * 28, y + Math.sin(a) * 28,
        x + Math.cos(a) * 35, y + Math.sin(a) * 35, colors.dark, 2);
    }
    line(ctx, x, y, x - 8, y - 23, colors.dark, 3);
    line(ctx, x, y, x + 21, y + 11, colors.hot, 2);
    ellipse(ctx, x, y, 4, 4, colors.dark);
  }
}

function floor(ctx, { w, h }, f, index) {
  const { cx, cy, dx, dy, top, end, small } = f;
  const left = cx - 3.5 * dx;
  const right = cx + 3.5 * dx;
  rect(ctx, 0, top, w, h - top, colors.wall);
  rect(ctx, 0, top, w, 5, colors.dark);
  rect(ctx, 0, top + 7, w, 3, colors.light + '70');
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) {
      const x = cx + (i - .5) * dx;
      const y = cy + (j - .5) * dy;
      const middle = Math.abs(i) <= 1 && Math.abs(j) <= 1;
      rect(ctx, x, y, dx + 1, dy + 1, middle ? colors.brick : colors.tile);
      rect(ctx, x + 1, y + 1, dx - 2, dy - 2, (i + j) % 2 ? '#2b213111' : '#fff3db0c');
      line(ctx, x + 1, y + 1, x + dx, y + 1, colors.line, ink ? .8 : 2);
      line(ctx, x + 1, y + 1, x + 1, y + dy, colors.seam + 'a6', 1);
      for (let n = 0; n < 5; n++) {
        const seed = index * 359 + (i + 3) * 41 + (j + 3) * 43 + n * 7;
        const u = x + 6 + (dx - 13) * hash(seed);
        const v = y + 4 + (dy - 7) * hash(seed + 60);
        if (ink) line(ctx, u, v, u + 5 + 10 * hash(seed + 33), v - 1, colors.seam + '5a');
        else rect(ctx, u, v, 2 + Math.floor(hash(seed + 8) * 5), comic ? 3 : 2, colors.dark + '5a');
      }
    }
  }
  rect(ctx, left - 5, top, 4, end - top, colors.light);
  rect(ctx, right + 1, top, 4, end - top, colors.light);
  rect(ctx, left - 4, end, right - left + 8, 5, colors.dark);
  rect(ctx, left - 4, end + 6, right - left + 8, 2, colors.light);
  if (index === 0) {
    for (const sign of [-1, 1]) {
      const edge = cx + sign * (dx * 1.58);
      const far = cx + sign * (dx * 3.25);
      line(ctx, edge, cy + dy * .28, edge, cy + dy * 1.55, colors.dark, 6);
      line(ctx, edge, cy + dy * 1.55, far, cy + dy * 1.55, colors.dark, 6);
      line(ctx, edge, cy + dy * .28, edge, cy + dy * 1.55, colors.light, 2);
      line(ctx, edge, cy + dy * 1.55, far, cy + dy * 1.55, colors.light, 2);
      if (settings.decor === 'glass') plants(ctx, cx + sign * dx * 2.5, cy + 1.45 * dy, small ? .7 : 1.2, sign + 9);
    }
  }
  for (const sign of [-1, 1]) {
    const edge = cx + sign * (dx * 3.5 + (small ? 18 : 48));
    for (let n = 0; n < 5; n++) {
      const y = top + 19 + n * ((end - top - 30) / 4);
      if (settings.decor === 'glass') plants(ctx, edge, y, small ? .56 : 1.06, index * 83 + n * 10 + sign);
      else if (settings.decor === 'kiln') {
        ellipse(ctx, edge, y + 8, small ? 14 : 33, 11, colors.dark + 'a0');
        for (let k = -1; k <= 1; k++) {
          const x = edge + k * (small ? 7 : 14);
          polygon(ctx, [[x - 9, y - 30], [x + 8, y - 30], [x + 10, y + 5], [x - 8, y + 9]], colors.brick, colors.dark, 2.5);
          rect(ctx, x - 4, y - 26, 3, 22, colors.light);
        }
      } else {
        line(ctx, edge, y - 44, edge, y - 5, colors.dark, 2);
        roundBox(ctx, edge - 12, y - 5, 24, 31, 5, colors.line, colors.dark, 2);
        line(ctx, edge - 7, y - 2, edge - 7, y + 21, colors.pale, 2);
      }
    }
  }
  for (let x = 10; x < w; x += 29) {
    if ((x < left || x > right) && !small) rect(ctx, x, end + 18, 15, 3, colors.brick);
    rect(ctx, x, end + (small ? 115 : 93), 12, 2, colors.line);
  }
  const apron = ctx.createLinearGradient(0, end, 0, h);
  apron.addColorStop(0, colors.wall + '00');
  apron.addColorStop(1, colors.dark + 'aa');
  rect(ctx, 0, end + 8, w, h - end - 8, apron);
}

function paintBoard(layout, f, index, resolution) {
  const { w, h } = layout;
  const physicalWidth = Math.ceil(w * resolution);
  const physicalHeight = Math.ceil(h * resolution);
  const key = [physicalWidth, physicalHeight, index, w, h].join('x');
  if (boardKey === key) return;
  boardKey = key;
  board.width = physicalWidth;
  board.height = physicalHeight;
  const ctx = board.getContext('2d', { alpha: false });
  ctx.scale(resolution, resolution);
  rect(ctx, 0, 0, w + 2, h + 2, colors.wall);
  if (settings.decor === 'glass') greenhouse(ctx, w, f.top, index * 97);
  else if (settings.decor === 'kiln') brickwork(ctx, w, f.top, index * 97);
  else clockwork(ctx, w, f.top);
  const shade = ctx.createLinearGradient(0, 0, 0, f.top);
  shade.addColorStop(0, (ink ? '#221b16' : colors.dark) + 'e8');
  shade.addColorStop(.65, colors.dark + '1d');
  shade.addColorStop(1, colors.dark + '02');
  rect(ctx, 0, 0, w, f.top, shade);
  floor(ctx, layout, f, index);
  for (const x of [w * .14, w * .86]) lamp(ctx, x, f.top - 27, f.small ? .72 : 1.22);
}

function footprint(e, x, y) {
  if (e.attack === 'jab') return e.aimX === x && e.aimY === y;
  if (e.attack === 'burst') return Math.abs(x) + Math.abs(y) <= 2;
  return (e.aimRow ? y === e.aimY : x === e.aimX) ||
    (e.attack === 'split' && Math.abs(x) + Math.abs(y) <= 1);
}

function marks(ctx, f, S, t) {
  const { cx, cy, dx, dy } = f;
  const e = S.enemy;
  if (e.stance === 'warn') {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      if (!footprint(e, i, j)) continue;
      const left = cx + (i - .5) * dx;
      const top = cy + (j - .5) * dy;
      ctx.globalAlpha = .44 + (e.clock === 1 ? .14 : 0) * Math.cos(t * 7);
      rect(ctx, left + 1, top + 1, dx - 2, dy - 2, colors.hot);
      ctx.globalAlpha = 1;
      for (let k = 11; k < dx - 9; k += 17) {
        line(ctx, left + k - 5, top + dy - 4, left + k + 4, top + dy - 13, colors.pale, 2);
      }
    }
  } else {
    for (const side of [-1, 1]) {
      const y = cy + (e.axis === 'x' ? side * dy : 0);
      const x = cx + (e.axis === 'y' ? side * dx : 0);
      const along = (e.axis === 'x' ? dy : dx) * .36;
      const across = (e.axis === 'x' ? dx : dy) * .34;
      const a = e.axis === 'x';
      const bounce = Math.round(Math.sin(t * 4.4) * 3) * side;
      ctx.save();
      ctx.translate(x + (a ? 0 : bounce), y + (a ? bounce : 0));
      if (!a) ctx.rotate(Math.PI / 2);
      line(ctx, -across, -along, -across, along, colors.light, 2);
      line(ctx, across, -along, across, along, colors.light, 2);
      ctx.restore();
    }
  }
  ellipse(ctx, cx + S.x * dx, cy + S.y * dy + 7, Math.min(dx * .28, 24), dy * .22,
    colors.dark + '99', colors.pale, 1.5);
}

function toothRing(ctx, x, y, radius, teeth, angle, fill, lineColor) {
  const points = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = angle + TAU * i / (teeth * 4);
    const r = i % 4 < 2 ? radius : radius - radius * .17;
    points.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  polygon(ctx, points, fill, lineColor, comic ? 4 : 2);
}

function vent(ctx, y, locked, idle, p) {
  polygon(ctx, [[-36, -14], [-53, 3], [-58, 14], [-43, 16], [-21, 5],
    [22, 5], [45, 17], [58, 10], [45, -1], [35, -17]], colors.green, colors.dark, 3);
  roundBox(ctx, -43, -31, 86, 38, 10, colors.shade, colors.dark, 4);
  rect(ctx, -33, -16, 66, 12, colors.green);
  line(ctx, -34, -17, 34, -17, colors.light, 3);
  for (const sign of [-1, 1]) {
    polygon(ctx, [[sign * 23, y + 10], [sign * 59, y - 2], [sign * 56, y - 13],
      [sign * 38, y - 18], [sign * 16, y - 9]], p.mid, colors.dark, 3);
    rect(ctx, sign > 0 ? 39 : -55, y - 10, 16, 3, colors.light);
  }
  toothRing(ctx, 0, y - 1, 35, 8, idle, colors.light, colors.dark);
  ellipse(ctx, 0, y - 1, 26, 25, p.night, colors.dark, 3);
  for (let n = 0; n < 5; n++) {
    ctx.save();
    ctx.translate(0, y - 1);
    ctx.rotate(idle * 2 + TAU * n / 5);
    polygon(ctx, [[0, 1], [18, -6], [20, -16], [8, -20], [-3, -7]], locked ? p.mid : colors.green);
    ctx.restore();
  }
  ellipse(ctx, 0, y - 1, 8, 8, locked ? colors.hot : colors.pale, colors.dark, 2);
}

function furnace(ctx, y, locked, idle, p) {
  polygon(ctx, [[-52, 10], [-45, -25], [-22, -27], [23, -27], [46, -22], [53, 10]], colors.line, colors.dark, 4);
  polygon(ctx, [[-48, y + 24], [-42, y - 11], [-28, y - 31], [29, y - 31],
    [43, y - 11], [47, y + 24]], p.ground, colors.dark, 5);
  line(ctx, -31, y - 24, 30, y - 24, colors.light, 5);
  roundBox(ctx, -29, y - 13, 58, 39, 9, colors.dark, colors.dark, 4);
  roundBox(ctx, -23, y - 7, 46, 28, 4, locked ? p.accent : colors.hot);
  const flame = Math.sin(idle * 8) * 3;
  polygon(ctx, [[-19, y + 18], [-16, y + 4], [-6, y + 10], [2, y - 6 + flame],
    [10, y + 12], [19, y + 3], [20, y + 18]], colors.light);
  for (let i = -18; i <= 18; i += 9) line(ctx, i, y - 9, i, y + 21, colors.dark, 3);
  rect(ctx, -26, y + 29, 52, 4, colors.pale);
}

function bell(ctx, y, locked, idle, p) {
  polygon(ctx, [[-50, 11], [-43, -18], [-29, -25], [29, -25], [43, -18], [50, 11]], colors.seam, colors.dark, 2.5);
  toothRing(ctx, 26, y + 10, 31, 9, idle, colors.line, colors.dark);
  toothRing(ctx, -40, y + 14, 22, 8, -idle * 1.3, colors.brick, colors.dark);
  polygon(ctx, [[-36, y + 26], [-26, y + 9], [-21, y - 15], [-10, y - 29],
    [11, y - 29], [23, y - 15], [26, y + 8], [36, y + 26]], colors.light, colors.dark, 3);
  line(ctx, -18, y + 11, -11, y - 16, colors.pale, 3);
  line(ctx, 17, y - 13, 24, y + 13, colors.seam, 4);
  ellipse(ctx, 0, y + 26, 36, 7, colors.dark);
  ellipse(ctx, 0, y + 28, 24, 3, colors.seam);
  ellipse(ctx, Math.round(Math.sin(idle * 4) * (locked ? 8 : 2)), y + 29, 8, 8,
    locked ? p.danger : colors.pale, colors.dark, 2);
}

function drive(ctx, f, S, p, time, effect, age, motion, status) {
  const { cx, cy, small } = f;
  const e = S.enemy;
  const locked = e.stance === 'warn';
  const gone = status === 'won';
  const hit = effect?.id.endsWith('strike') && effect.good;
  const bounce = (time ? Math.sin(time * (locked ? 8 : 3.3)) : 0) * (locked ? 3.5 : 2);
  const jolt = motion && hit && age < 420 ? 8 * (1 - ease(age / 420)) * Math.sin(age / 19) : 0;
  const scale = (small ? .87 : 1.2) * (1 + .085 * Math.min(S.round, 3));
  const y = -31 + bounce + jolt;
  ctx.save();
  ctx.translate(cx, cy - 1);
  ctx.scale(scale, scale);
  ellipse(ctx, 0, 5, 65, 22, colors.dark + 'a0');
  ellipse(ctx, 0, 2, 54, 15, colors.seam, colors.dark, comic ? 3 : 2);
  const idle = time * (gone ? 1.5 : locked ? .8 : .53);
  if (settings.decor === 'glass') vent(ctx, y, locked, idle, p);
  else if (settings.decor === 'kiln') furnace(ctx, y, locked, idle, p);
  else bell(ctx, y, locked, idle, p);
  const by = -3;
  if (e.axis === 'x') {
    line(ctx, -38, by, 38, by, colors.dark, 9);
    line(ctx, -38, by - 1, 38, by - 1, colors.light, 4);
    for (const side of [-1, 1]) polygon(ctx,
      [[side * 36, by - 8], [side * 44, by], [side * 36, by + 8], [side * 31, by]], colors.pale, colors.dark, 1);
  } else {
    line(ctx, 0, -27, 0, 13, colors.dark, 10);
    line(ctx, 0, -26, 0, 12, colors.light, 4);
    polygon(ctx, [[0, 17], [7, 8], [0, 2], [-7, 8]], colors.pale, colors.dark, 1);
  }
  for (let i = 0; i < e.latches; i++) {
    const lx = (i - (e.latches - 1) / 2) * 13;
    const freed = i >= e.left || gone;
    roundBox(ctx, lx - 4, 15, 9, 9, pixel ? 0 : 2, freed ? colors.shade : locked ? colors.hot : colors.pale, colors.dark);
  }
  ctx.restore();
}

function worker(ctx, f, S, p, time, effect, age, motion, status) {
  const { cx, cy, dx, dy, small } = f;
  const kind = effect?.id || '';
  const settling = motion && age < 245 ? 1 - ease(age / 245) : 0;
  const glide = kind.startsWith('move-') || kind === 'dodge';
  const x = cx + (S.x + (glide ? (effect.fromX - S.x) * settling : 0)) * dx;
  const y = cy + (S.y + (glide ? (effect.fromY - S.y) * settling : 0)) * dy;
  const face = S.x < 0 ? 1 : -1;
  const gesture = kind.endsWith('strike') && motion && age < 285 ? Math.sin(unit(age / 285) * Math.PI) * 9 : 0;
  const sway = Math.sin(time * 3.8) * 1.65;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(small ? .80 : 1.08, small ? .80 : 1.08);
  ellipse(ctx, 0, 11, 24, 9, colors.dark + 'a5');
  if (glide && settling > .03) {
    for (let n = 0; n < 4; n++) {
      const driftX = (effect.fromX - S.x) * n * 4;
      const driftY = (effect.fromY - S.y) * n * 3;
      ctx.globalAlpha = settling * (1 - n * .15);
      line(ctx, driftX - 13, driftY + 4 - n * 3, driftX + 10, driftY + 4 - n * 3, colors.pale, 2);
    }
    ctx.globalAlpha = 1;
  }
  const crouch = status === 'lost' ? 15 : kind === 'dodge' ? 14 * settling : 0;
  rect(ctx, -13, -11 + crouch / 3, 11, 19 - crouch / 3, colors.dark);
  rect(ctx, 5, -11 + crouch / 3, 11, 19 - crouch / 3, colors.dark);
  rect(ctx, -15, 4, 16, 5, colors.seam);
  rect(ctx, 4, 4, 16, 5, colors.seam);
  ctx.translate(face * gesture, sway + crouch);
  polygon(ctx, [[-17, -28], [-10, -37], [11, -37], [20, -24], [13, -8], [-13, -7]],
    p.accent, colors.dark, comic ? 4 : 2);
  polygon(ctx, [[-15, -26], [-5, -27], [-1, -10], [-12, -9]], p.mid);
  line(ctx, -12, -9, 13, -9, colors.dark, 4);
  rect(ctx, -5, -12, 8, 6, colors.light);
  roundBox(ctx, -12, -53, 25, 25, pixel ? 1 : 7, colors.light, colors.dark, 2.5);
  polygon(ctx, [[-16, -43], [-12, -57], [11, -58], [17, -49], [23, -47], [23, -42]],
    p.surface, colors.dark, comic ? 3.5 : 2.5);
  line(ctx, -11, -51, 11, -51, colors.pale, 2);
  rect(ctx, face * 6 - 1, -39, 4, 3, colors.dark);
  const gripX = face * (19 + gesture);
  const toolY = -20 - gesture * .7;
  line(ctx, face * 9, -24, gripX, toolY, colors.dark, 11);
  line(ctx, face * 9, -24, gripX, toolY, colors.light, 6);
  const reach = S.gear === 'long' ? 43 : 28;
  line(ctx, gripX - face * 4, toolY + 12, gripX + face * reach, toolY - 27, colors.dark, 9);
  line(ctx, gripX, toolY + 7, gripX + face * reach, toolY - 27, colors.pale, 4);
  rect(ctx, gripX + face * reach - 5, toolY - 30, 10, 7, colors.light);
  ctx.restore();
}

function bench(ctx, f, p) {
  const { cx, cy, small } = f;
  const width = small ? 268 : 410;
  ctx.save();
  ctx.translate(cx, cy);
  ellipse(ctx, 0, 60, width * .56, 22, colors.dark + 'aa');
  for (const x of [-width / 2 + 16, width / 2 - 16]) {
    rect(ctx, x - 8, -10, 16, 65, colors.dark);
    rect(ctx, x - 4, -6, 4, 57, colors.line);
  }
  polygon(ctx, [[-width / 2, -50], [width / 2, -50], [width / 2 + 15, 15], [-width / 2 - 15, 15]],
    p.ground, colors.dark, 4);
  rect(ctx, -width / 2 - 13, 16, width + 26, 13, p.mid);
  line(ctx, -width / 2 - 12, 15, width / 2 + 12, 15, colors.light, 2);
  for (let i = 0; i < 7; i++) {
    line(ctx, -width / 2 + 9, -43 + i * 7, width / 2 - 9, -43 + i * 7, colors.dark + '45');
  }
  for (const dir of [-1, 1]) {
    const x = dir * (small ? 85 : 140);
    const r = dir > 0 ? 48 : 29;
    line(ctx, x - r, -3, x + r, -29, colors.dark, 13);
    line(ctx, x - r, -5, x + r, -31, colors.pale, 5);
    ellipse(ctx, x + r, -30, 8, 8, colors.light, colors.dark, 3);
  }
  ctx.restore();
}

function ambient(ctx, layout, f, time) {
  const { cx, cy, dx, dy, top } = f;
  const range = Math.min(layout.w - 15, dx * 8.8);
  for (let i = 0; i < 25; i++) {
    const phase = hash(651 + i * 71);
    const x = cx - range * .5 + hash(i * 379 + 9) * range + Math.sin(time * .9 + i) * (4 + i % 9);
    const y = top - 72 + (cy - top + dy * 2.6) * phase + Math.cos(time * 1.15 + i) * (3 + (i % 4) * 2);
    const glow = .08 + .22 * (.5 + .5 * Math.cos(time * 1.9 + i * .7));
    ctx.globalAlpha = glow;
    if (pixel) rect(ctx, x, y, i % 4 ? 3 : 5, i % 4 ? 3 : 5, colors.pale);
    else ellipse(ctx, x, y, i % 4 ? 2 : 4, i % 4 ? 2 : 4, colors.pale);
  }
  ctx.globalAlpha = 1;
}

function feedback(ctx, f, S, age, effect, motion) {
  if (!effect || (motion && (age < 0 || age > 640))) return;
  const { id, good } = effect;
  const { cx, cy, dx, dy } = f;
  const part = motion ? unit(age / 640) : .34;
  const strength = motion ? Math.pow(1 - part, .8) : .86;
  const contact = id.endsWith('strike');
  const x = contact ? cx : cx + S.x * dx;
  const y = contact ? cy - 30 : cy + S.y * dy + 4;
  ctx.save();
  ctx.globalAlpha = strength;
  const tint = good || id.startsWith('move-') ? colors.pale : colors.hot;
  if (contact) {
    const theta = Math.atan2(S.y * dy, S.x * dx) + (id === 'cross-strike' ? Math.PI / 2 : 0);
    ctx.strokeStyle = tint;
    ctx.lineWidth = comic ? 7 : 4;
    ctx.beginPath();
    ctx.ellipse(x, y, 33 + part * 91, 21 + part * 46, 0, theta - 1.25, theta + 1.25);
    ctx.stroke();
  } else {
    const rx = 15 + part * (id === 'dodge' ? 63 : 42);
    const ry = 7 + part * 16;
    ctx.strokeStyle = tint;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.stroke();
  }
  if (contact || id === 'patch' || id === 'dodge') {
    for (let i = 0; i < 13; i++) {
      const a = i * TAU / 13 + .31;
      const r = (contact ? 27 : 13) + part * (38 + hash(i * 7) * 77);
      const xx = x + Math.cos(a) * r;
      const yy = y + Math.sin(a) * r * .68 - 7 * part;
      line(ctx, xx, yy, xx + Math.cos(a) * (comic ? 13 : 8), yy + Math.sin(a) * 8, tint, pixel ? 3 : 2);
    }
  }
  ctx.restore();
}

export function drawStage(output, { S, layout, p, time, age, effect, motion, status }) {
  const { w, h } = layout;
  const f = floorPlan(layout);
  const resolution = pixel ? .5 : 1;
  paintBoard(layout, f, S.round, resolution);
  if (painted.width !== board.width || painted.height !== board.height) {
    painted.width = board.width;
    painted.height = board.height;
  }
  const ctx = painted.getContext('2d', { alpha: false });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(board, 0, 0);
  ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
  ambient(ctx, layout, f, time);
  if (S.mode === 'bench') {
    bench(ctx, f, p);
  } else {
    marks(ctx, f, S, time);
    if (S.y < 0) {
      worker(ctx, f, S, p, time, effect, age, motion, status);
      drive(ctx, f, S, p, time, effect, age, motion, status);
    } else {
      drive(ctx, f, S, p, time, effect, age, motion, status);
      worker(ctx, f, S, p, time, effect, age, motion, status);
    }
  }
  feedback(ctx, f, S, age, effect, motion);
  output.imageSmoothingEnabled = !pixel;
  output.drawImage(painted, 0, 0, w, h);
}
