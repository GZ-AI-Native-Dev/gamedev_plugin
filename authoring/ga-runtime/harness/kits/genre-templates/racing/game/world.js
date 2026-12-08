import { line, oval, poly, rect, seeded, sparks } from './draw.js';
import art from './art-settings.js';

const trackWidth = 58;
const routes = [
  // The starting gate is at the lower edge. Each cubic joins at a timing stripe.
  [
    [294, 355], [177, 341, 158, 315, 164, 261], [165, 211, 171, 156, 171, 112],
    [183, 55, 286, 49, 342, 76], [385, 100, 405, 137, 450, 137], [504, 137, 566, 137, 621, 137],
    [689, 135, 738, 70, 803, 80], [864, 82, 918, 122, 895, 177],
    [876, 222, 852, 269, 837, 298], [795, 352, 746, 355, 684, 355],
    [571, 355, 414, 355, 294, 355],
  ],
  [
    [324, 339], [225, 349, 160, 315, 168, 258], [174, 224, 198, 161, 206, 120],
    [227, 73, 285, 61, 342, 71], [404, 82, 436, 142, 487, 141], [535, 141, 578, 141, 621, 141],
    [692, 126, 739, 66, 801, 74], [867, 83, 910, 123, 885, 178],
    [867, 217, 829, 246, 802, 279], [766, 324, 723, 340, 648, 340],
    [554, 340, 449, 341, 324, 339],
  ],
  [
    [321, 363], [217, 369, 152, 340, 155, 280], [158, 236, 167, 188, 180, 146],
    [197, 93, 247, 74, 312, 98], [362, 116, 377, 138, 426, 133], [484, 126, 560, 103, 632, 90],
    [693, 79, 746, 51, 801, 64], [882, 81, 914, 117, 870, 181],
    [847, 216, 822, 255, 803, 290], [779, 340, 744, 363, 678, 363],
    [563, 364, 440, 362, 321, 363],
  ],
];
const [start, ...segments] = routes[art.course];
const starts = [start, ...segments.map((segment) => segment.slice(4))];
const size = segments.length;

function pose(index, t) {
  const [x0, y0] = starts[index];
  const [x1, y1, x2, y2, x3, y3] = segments[index];
  const u = 1 - t;
  const f = (a, b, c, d) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
  const g = (a, b, c, d) => u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c);
  const angle = Math.atan2(g(y0, y1, y2, y3), g(x0, x1, x2, x3));
  return { x: f(x0, x1, x2, x3), y: f(y0, y1, y2, y3), angle };
}

function offset(index, t, side) {
  const a = pose(index, t);
  return [a.x - Math.sin(a.angle) * side, a.y + Math.cos(a.angle) * side];
}

function inner(index) {
  const a = pose(index, .17);
  const b = pose(index, .83);
  const angle = b.angle - a.angle;
  return Math.sin(angle) >= 0 ? 1 : -1;
}

const routePath = new Path2D();
routePath.moveTo(...start);
for (const points of segments) routePath.bezierCurveTo(...points);
routePath.closePath();

export function layoutFor({ w, h, phone }) {
  const compact = phone && h < 690;
  const mapWidth = phone ? w * 1.07 : Math.min(1110, w - 120);
  const mapHeight = phone ? Math.min(390, h * (compact ? .225 : .39)) : Math.min(480, h * .59);
  const left = (w - mapWidth) / 2;
  const top = phone ? (compact ? 184 : Math.max(164, h * .205)) : Math.max(105, h * .145);
  const sx = mapWidth / 1000, sy = mapHeight / 430;
  const map = (x, y) => [left + sx * x, top + sy * y];
  const dashW = Math.min(w - (phone ? 22 : 90), 840);
  const base = phone ? (compact ? h - 156 : h * .70) : Math.min(h * .775, top + mapHeight + 22);
  const pitch = phone ? Math.min(66, h * .083) : 58;
  const xs = phone ? [.31, .55, .79] : [.32, .49, .66];
  return { w, h, phone, compact, mapWidth, mapHeight, left, top, sx, sy, map, dashW, base, pitch,
    control: (col, row) => ({
      x: w / 2 + (xs[col] - .5) * dashW, y: base + row * pitch,
      w: dashW * (phone ? .215 : .151),
    }),
    labelX: w / 2 - dashW * (phone ? .43 : .32),
    coast: { x: phone ? w * .51 : w / 2 + dashW * .372, y: phone ? base + pitch * 1.93 : base + pitch / 2,
      w: phone ? dashW * .27 : dashW * .136 },
  };
}

const lanePaths = segments.map((_, index) => [
  [inner(index) * 11, []], [-inner(index) * 13, [7, 6]],
].map(([side, dash]) => {
  const path = new Path2D();
  for (let i = 0; i < 31; i++) {
    const point = offset(index, .11 + i * .028, side);
    if (i) path.lineTo(...point);
    else path.moveTo(...point);
  }
  return { path, dash };
}));
const wetPaths = segments.map((_, index) =>
  Array.from({ length: 24 }, (_, i) => offset(index, i / 23, 0)));

function mapTransform(c, V) {
  c.translate(V.left, V.top);
  c.scale(V.sx, V.sy);
}

function stroke(c, path, ink, width, dash = []) {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.setLineDash(dash);
  c.stroke(path);
  c.setLineDash([]);
}

function dotField(c, x, y, w, h, step, ink, scale = 1) {
  for (let row = 0; row * step < h; row++) {
    for (let col = 0; col * step < w; col++) {
      const r = ((row + col) % 2 ? .65 : 1.25) * scale;
      c.fillStyle = ink;
      c.fillRect(x + col * step + (row % 2) * step / 2, y + row * step, r * 2, r * 2);
    }
  }
}

function tree(c, x, y, variant, p) {
  const r = 8 + variant * 1.7;
  oval(c, x + 6, y + 5, r + 6, r * .68, p.ink + '21');
  rect(c, x - 1.5, y - 3, 3, 14, p.ink + '84', 1);
  const color = [p.accent, p.success, p.mid][variant % 3];
  oval(c, x, y - 6, r, r + 2, color);
  oval(c, x - r * .31, y - 9, r * .50, r * .68, p.ground + '75');
  for (const [dx, dy] of [[3, -9], [-2, -5], [6, -3]]) oval(c, x + dx, y + dy, 1.8, 2, art.mark);
}

function roof(c, x, y, w, h, p, heavy = false) {
  const outline = heavy ? 3 : 1.3;
  poly(c, [[x, y], [x + w, y], [x + w + 12, y + h + 9], [x + 13, y + h + 9]], p.night + '52');
  poly(c, [[x + w, y], [x + w, y + h], [x+w, y + h + 9], [x + w + 10, y + h + 3]], p.ink, p.ink, outline);
  rect(c, x, y + 4, w, h + 5, p.surface, 1);
  poly(c, [[x - 4, y], [x + w * .40, y - 10], [x + w + 6, y], [x + w + 6, y + h], [x - 4, y + h]], p.danger, p.ink, outline);
  poly(c, [[x - 4, y], [x + w * .4, y - 10], [x + w + 6, y], [x + w * .4, y + 7]], p.mid, p.ink, outline);
  for (let i = 11; i < w - 6; i += 13) line(c, [[x + i, y + h + 1], [x + i, y + h + 7]], p.ink, 2);
}

function orchard(c, p) {
  rect(c, 0, 12, 1000, 402, p.ground, 28);
  poly(c, [[0, 43], [118, 10], [260, 15], [365, 77], [486, 82], [563, 19], [804, 11], [997, 72],
    [997, 146], [797, 69], [658, 56], [551, 121], [331, 108], [126, 67], [0, 118]], p.mid + '49');
  poly(c, [[0, 336], [138, 287], [226, 325], [383, 413], [564, 394], [709, 324],
    [878, 299], [1000, 321], [1000, 414], [0, 414]], p.success + '5d');
  for (let i = 0; i < 8; i++) {
    const a = 18 + i * 9;
    line(c, [[0, 139 + a], [68, 103 + a], [135, 113 + a]], p.accent + '35', 2);
    line(c, [[856, 306 + a * .45], [914, 266 + a * .75], [1000, 274 + a * .98]], p.accent + '30', 2);
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 13; col++) {
      const x = 240 + col * 37 + row * 10;
      const y = 215 + row * 26 - Math.sin(col * .53) * 12;
      tree(c, x, y, (row + col) % 3, p);
    }
  }
  for (let i = 0; i < 32; i++) {
    const x = 13 + seeded(i * 2) * 75;
    const y = 80 + seeded(i * 2 + 1) * 320;
    tree(c, x, y, i % 3, p);
  }
  roof(c, 707, 179, 57, 46, p);
  roof(c, 645, 192, 43, 36, p);
  roof(c, 721, 250, 39, 23, p);
  rect(c, 389, 163, 91, 23, p.sky, 6);
  for (let i = 0; i < 6; i++) rect(c, 395 + 13 * i, 166, 9, 16, i % 2 ? p.mid : p.danger, 2);
}

function kiln(c, p) {
  rect(c, 0, 10, 1000, 410, p.sky);
  poly(c, [[0, 70], [126, 11], [320, 25], [488, 78], [695, 15], [834, 13], [1000, 74],
    [1000, 194], [739, 116], [552, 206], [357, 155], [0, 198]], p.ground, p.ink, 3);
  poly(c, [[0, 315], [191, 297], [365, 403], [693, 331], [818, 309], [1000, 334], [1000, 420], [0, 420]], p.mid, p.ink, 4);
  c.save();
  c.globalAlpha = .58;
  dotField(c, 16, 24, 116, 135, 8, p.ink, 1.45);
  dotField(c, 891, 282, 109, 129, 8, p.ink, 1.35);
  dotField(c, 308, 201, 374, 101, 9, p.ink, 1.1);
  c.restore();
  for (let i = 0; i < 3; i++) {
    const x = 310 + i * 148;
    roof(c, x, 212 - i * 13, 96, 58 + i * 4, p, true);
    rect(c, x + 12, 202 - i * 13, 20, 69, p.ink, 2);
    rect(c, x + 15, 196 - i * 13, 16, 69, p.danger, 1);
    rect(c, x + 10, 188 - i * 13, 25, 12, p.ink);
  }
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 9; i++) {
      const x = 338 + 20 * i + 8 * (row % 2), y = 282 + row * 11;
      poly(c, [[x, y], [x + 17, y], [x + 20, y + 8], [x + 3, y + 8]], p.ground, p.ink, 1.6);
    }
  }
}

const lamps = [[65, 188], [303, 29], [480, 174], [753, 24], [955, 237], [652, 402], [278, 286]];
function night(c, p) {
  rect(c, 0, 11, 1000, 408, p.ink);
  poly(c, [[0, 95], [200, 34], [531, 145], [788, 43], [1000, 117], [1000, 393], [822, 361], [599, 406], [207, 386], [0, 423]], p.accent);
  for (const [x, y] of lamps) {
    poly(c, [[x, y], [x - 79, y + 108], [x + 100, y + 105]], p.mid + '55');
    c.save();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - 70, y + 96);
    c.lineTo(x + 88, y + 95);
    c.clip();
    dotField(c, x - 70, y + 18, 158, 79, 8, p.surface + '75');
    c.restore();
  }
  for (let i = 0; i < 4; i++) {
    const x = 334 + i * 102;
    rect(c, x, 235, 77, 53, p.ink);
    rect(c, x + 2, 228, 73, 52, p.mid);
    dotField(c, x + 8, 232, 58, 42, 5, p.ink, 1.25);
    rect(c, x + 8, 246, 58, 5, p.surface);
  }
}

function checker(c, x, y, width, height, a, b) {
  const cell = width / 8;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 2; j++) {
      rect(c, x + i * cell, y + j * height / 2, cell + .2, height / 2 + .2, (i + j) % 2 ? a : b);
    }
  }
}

function gate(c, index, p, finish = false) {
  const at = pose(index, 0);
  c.save();
  c.translate(at.x, at.y);
  c.rotate(at.angle + Math.PI / 2);
  if (finish) checker(c, -27, -5, 54, 10, p.ink, p.surface);
  else line(c, [[-25, 0], [25, 0]], p.surface + 'a6', 2);
  for (const side of [-1, 1]) {
    rect(c, side * 30 - 3, -4, 6, 8, finish ? art.mark : p.surface, 1);
  }
  c.restore();
}

let cache;
function paintStatic(V, p) {
  const buffer = document.createElement('canvas');
  const scale = Math.min(2, devicePixelRatio || 1);
  buffer.width = Math.round(V.w * scale);
  buffer.height = Math.round(V.h * scale);
  const c = buffer.getContext('2d', { alpha: false });
  c.scale(scale, scale);
  rect(c, 0, 0, V.w, V.h, p.sky);
  c.save();
  mapTransform(c, V);
  c.fillStyle = p.ink + '29';
  c.fillRect(4, 21, 992, 403);
  ({ orchard, kiln, night })[art.setting](c, p);
  stroke(c, routePath, p.ink, trackWidth + 11);
  stroke(c, routePath, p.surface, trackWidth + 4);
  stroke(c, routePath, p.night, trackWidth);
  stroke(c, routePath, p.surface + '42', 2, [9, 17]);
  for (const index of [0, 2, 3, 5, 6, 8]) {
    for (let i = 0; i < 7; i++) {
      const side = inner(index) * 28;
      line(c, [offset(index, .09 + i * .10, side), offset(index, .13 + i * .10, side)],
        i % 2 ? p.surface : art.car, 5);
    }
  }
  for (let i = 0; i < size; i++) gate(c, i, p, i === 0);
  if (art.setting === 'night') {
    for (const [x, y] of lamps) {
      line(c, [[x + 5, y + 14], [x, y]], p.ink, 8);
      rect(c, x - 8, y - 4, 18, 6, p.surface, 1);
    }
  }
  c.restore();
  return buffer;
}

function routeCue(c, index, wet, p, time, upcoming) {
  c.save();
  if (wet) {
    line(c, wetPaths[index], p.mid, 47);
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      line(c, [offset(index, t, -23), offset(index, Math.min(1, t + .045), 23)], p.sky + '5c', 1.7);
    }
  }
  c.globalAlpha = upcoming ? .44 : 1;
  for (const [{ path, dash }, color] of lanePaths[index].map((entry, i) => [entry, i ? p.surface : art.mark])) {
    stroke(c, path, p.ink, 6, dash);
    stroke(c, path, color, 3, dash);
  }
  if (!upcoming) {
    const a = pose(index, .58 + .05 * Math.sin(time * 2.8));
    c.translate(a.x, a.y);
    c.rotate(a.angle);
    poly(c, [[-5, -5], [5, 0], [-5, 5], [-2, 0]], art.mark);
  }
  c.restore();
}

// Club pennants mark the outer paddock, the grandstand and the two timing huts.
const pennantPoles = [[52, 90], [90, 347], [390, 196], [496, 301], [688, 195], [772, 245], [932, 77], [924, 348]];
function pennants(c, p, time) {
  for (const [i, [x, y]] of pennantPoles.entries()) {
    const float = 11 * Math.sin(time * 6 + i * 1.71);
    const reach = 42 + 12 * Math.cos(time * 6 + i * 1.71);
    line(c, [[x, y + 4], [x, y - 32]], p.ink, 3);
    poly(c, [[x, y - 32], [x + reach * .51, y - 31 + float], [x + reach, y - 26 + float * 1.7],
      [x + reach * .56, y - 12 + float], [x, y - 15]], i % 2 ? p.surface : p.accent, p.ink, 1.5);
    line(c, [[x + 2, y - 27], [x + reach * .51, y - 26 + float], [x + reach * .87, y - 23 + float * 1.4]], i % 2 ? p.mid : p.surface, 2.5);
  }
}

function marshalFlag(c, index, p, time, won) {
  const [x, y] = offset(index, .09, -inner(index) * 41);
  const flutter = 8 * Math.sin(time * 5);
  line(c, [[x, y + 5], [x, y - 30]], p.ink, 4);
  poly(c, [[x, y - 30], [x + 12 + flutter, y - 32], [x + 28, y - 26 - flutter],
    [x + 18, y - 16 - flutter * .4], [x, y - 19]], won ? p.surface : art.mark, p.ink, 1.5);
  if (won) {
    for (let i = 0; i < 3; i++) rect(c, x + 4 + i * 5, y - 27 - (i % 2) * 3, 4, 4, p.ink);
  }
}

function kart(c, p, x, y, angle, scale, boost) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);
  oval(c, -3, 3, 20, 12, p.ink + 'b5');
  if (boost) {
    for (let i = 0; i < 3; i++) line(c, [[-17, (i - 1) * 5], [-29 - boost * (19 + i * 6), (i - 1) * 8]], art.mark, 2.8 - i * .4);
  }
  for (const dx of [-12, 10]) {
    for (const dy of [-10, 5]) rect(c, dx - 4, dy, 9, 6.5, p.ink, 2);
  }
  poly(c, [[-18, -6], [-11, -9], [11, -8], [21, -4], [21, 4], [11, 8], [-11, 9], [-18, 6]],
    art.car, p.ink, 1.5);
  rect(c, -15, -2, 29, 4, art.mark, 1);
  rect(c, -8, -6, 9, 12, p.ink, 3);
  oval(c, -3, 0, 4.8, 4.9, p.surface);
  rect(c, 8, -5, 8, 10, art.mark, 2);
  oval(c, -15, -4, 1.7, 1.8, p.surface);
  oval(c, -15, 4, 1.7, 1.8, p.surface);
  c.restore();
}

function dashboard(c, V, p, S, time) {
  const { w, h, phone, dashW, base, pitch } = V;
  const left = (w - dashW) / 2, top = base - (phone ? 58 : 46);
  const bottom = Math.min(h - 48, base + pitch * (phone ? 2.32 : 1.62));
  const corner = p.pack === 'flat-vector' ? 15 : 2;
  rect(c, left + 4, top + 6, dashW, bottom - top, p.ink + '85', corner);
  rect(c, left, top, dashW, bottom - top, p.night, corner);
  c.save();
  c.beginPath();
  c.roundRect(left + 5, top + 5, dashW - 10, bottom - top - 10, corner);
  c.clip();
  poly(c, [[left, top], [left + dashW * .55, top], [left + dashW * .43, bottom], [left, bottom]], p.accent);
  poly(c, [[left + dashW * .56, top], [left + dashW, top], [left + dashW, bottom], [left + dashW * .65, bottom]], p.ink + '85');
  if (p.pack === 'monochrome-dither') dotField(c, left + 8, top + 9, dashW - 22, 28, 6, p.surface + '72');
  if (p.pack === 'bold-comic') dotField(c, left + 8, top + 9, dashW - 22, 20, 7, p.surface + '75');
  c.restore();
  for (const x of [left + 13, left + dashW - 13]) {
    for (const y of [top + 13, bottom - 13]) oval(c, x, y, 3, 3, p.surface);
  }
  for (const row of [0, 1]) {
    const y = base + pitch * row;
    line(c, [[left + 15, y], [left + dashW - 14, y]], p.surface + '4d', 1.5);
  }
  if (!phone) {
    const x = left + dashW * .098, y = base + pitch * .5, rad = 37;
    oval(c, x, y, rad, rad, p.ink);
    c.beginPath();
    c.arc(x, y, rad - 6, Math.PI * .78, Math.PI * 2.22);
    c.strokeStyle = p.surface + '90';
    c.lineWidth = 2;
    c.stroke();
    const a = Math.PI * (.78 + 1.44 * S.speed / 38);
    line(c, [[x, y], [x + Math.cos(a) * 28, y + Math.sin(a) * 28]], art.mark, 3);
    oval(c, x, y, 4, 4, p.surface);
  }
  const y = top + 10;
  const mid = (phone ? left + dashW * .70 : left + dashW * .83);
  for (let i = 0; i < 3; i++) {
    const lit = i < S.charge;
    const x = mid + i * (phone ? 17 : 19);
    rect(c, x, y, 13, 6, p.ink, 1);
    rect(c, x + 1, y + 1, 11, 4, lit ? art.mark : p.mid, 1);
    if (lit && i === S.charge - 1) oval(c, x + 7, y + 3, 2, 2, p.surface + (time % 2 > 1 ? '94' : '55'));
  }
}

export function drawWorld(c, V, S, p, { time, age, motion, status, effect }) {
  const key = [V.w, V.h, p.pack, p.sky].join('/');
  if (!cache || cache.key !== key) cache = { key, buffer: paintStatic(V, p) };
  c.drawImage(cache.buffer, 0, 0, V.w, V.h);
  c.save();
  mapTransform(c, V);
  pennants(c, p, time);
  c.restore();
  const active = S.round % size;
  if (status === 'playing') {
    c.save();
    mapTransform(c, V);
    if (S.next) routeCue(c, (active + 1) % size, S.next.wet, p, time, true);
    routeCue(c, active, S.sector.wet, p, time, false);
    marshalFlag(c, active, p, time, false);
    c.restore();
  }
  const duration = 640;
  const moved = motion && effect && age >= 0 && age < duration;
  const u = moved ? age / duration : 0;
  const t = u * u * (3 - 2 * u);
  const past = (active + size - 1) % size;
  const position = moved ? .13 + (status === 'playing' ? t : .87 * t) : status === 'playing' ? .13 : 0;
  const index = moved && position < 1 ? past : active;
  const progress = moved && index === active ? position - 1 : position;
  const a = pose(index, progress);
  const drift = moved && !effect.good ? 12 * Math.sin(Math.PI * t) : 0;
  const side = (moved ? (S.previousLine ? -7 : 8) * (1 - t) : 0) * inner(index) + drift;
  const [x, y] = V.map(...offset(index, progress, side));
  const angle = Math.atan2(Math.sin(a.angle) * V.sy, Math.cos(a.angle) * V.sx);
  const carScale = V.phone ? .76 : 1.09;
  const idle = motion ? Math.sin(time * 8) * .34 : 0;
  const heading = angle + drift * .026;
  const reacting = effect && age >= 0 && age < duration;
  const boost = reacting && effect.id.startsWith('boost');
  kart(c, p, x, y + idle, heading, carScale, moved && boost ? Math.sin(t * Math.PI) : 0);
  recordKart(c.canvas, x, y + idle, heading, carScale, S.turn, effect,
    reacting ? !effect.good ? 'skid' : boost ? 'boost' : 'roll' : 'idle');
  if (moved && !effect.good) {
    line(c, [[x + 6, y + 4], [x + 15 + drift, y + 10], [x + 25 + drift, y + 6]], p.surface, 2);
    sparks(c, x, y, age, art.mark, V.phone ? .25 : .4);
  }
  if (status === 'playing') {
    c.beginPath();
    c.arc(x, y, (V.phone ? 18 : 25) + (motion ? Math.sin(time * 3.2) * 1.4 : 0), angle - .65, angle + .65);
    c.lineWidth = 2;
    c.strokeStyle = art.mark;
    c.stroke();
  } else if (status === 'won') {
    c.save();
    mapTransform(c, V);
    marshalFlag(c, 0, p, time, true);
    c.restore();
    if (moved) sparks(c, x, y, age, art.mark, 1);
  }
  if (status === 'playing') dashboard(c, V, p, S, time);
}

let paintedKart;
function recordKart(layer, x, y, angle, scale, revision, effect, state) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const halfW = (Math.abs(cos) * 22 + Math.abs(sin) * 12) * scale;
  const halfH = (Math.abs(sin) * 22 + Math.abs(cos) * 12) * scale;
  const helmet = { x: x - cos * 3 * scale, y: y - sin * 3 * scale };
  const tire = { x: x + (cos * 10 - sin * 8) * scale, y: y + (sin * 10 + cos * 8) * scale };
  paintedKart = {
    id: 'kart', role: 'player', kind: 'actor', layer, state, revision, action: effect?.id,
    x: helmet.x, y: helmet.y, height: halfH * 2, root: { x, y },
    bounds: { x: x - halfW, y: y - halfH, width: halfW * 2, height: halfH * 2 },
    face: { x: helmet.x - 5 * scale, y: helmet.y - 5 * scale, width: 10 * scale, height: 10 * scale },
    contact: { point: tire, surface: tire },
  };
}

export function kartWitness() {
  return paintedKart;
}
