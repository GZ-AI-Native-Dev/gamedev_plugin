import { line, oval, poly, rect, seeded } from './draw.js';
import art from './art-settings.js';
import { person } from './cast.js';

export const winKey = 'townWin';
export const lossKey = 'townLoss';
export const quotaKey = 'familyLabel';
export const roundKey = 'season';
export const opening = ({ t }) => t('watchWater');
const fast = new URLSearchParams(location.search).has('fast');

function map({ w, h, phone }) {
  const compact = h < 610;
  const top = compact ? (phone ? 215 : 142) : phone ? 278 : Math.max(182, h * .245);
  const base = h - (compact ? 77 : phone ? 111 : 102);
  const length = phone ? base - top : w * .78;
  const spread = phone ? w * .37 : Math.max(36, (base - top) * .43);
  const p = (u, v) => phone
    ? [w * .5 + v * spread, top + u * length]
    : [w * .11 + u * length, (top + base) * .5 + v * spread];
  const lots = Array.from({ length: 8 }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const u = .29 + Math.floor(i / 2) * .197;
    const center = p(u, side * .45);
    return { u, side, center, stop: p(u - .035, side * .35) };
  });
  const unit = Math.min(phone ? 1.05 : 1.36, length / (phone ? 344 : 680), spread / (phone ? 112 : 140));
  return { p, lots, unit, top, base, hall: p(.024, 0), crossing: p(.137, 1), phone, compact };
}

const at = ([x, y], dx, dy) => [x + dx, y + dy];
const toBox = ([x, y], w) => ({ x, y, w });
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function controls(layout, lot, g, stage) {
  const [x, y] = lot.center;
  const width = g.phone ? 116 : 157;
  const gap = g.phone ? 62 : 86;
  const midpoint = clamp(x, gap + width / 2 + 12, layout.w - gap - width / 2 - 12);
  return [
    { x: midpoint - gap, y: y + (stage === 1 ? 11 : 28) * g.unit, w: width },
    { x: midpoint + gap, y: y + (stage === 1 ? 11 : 28) * g.unit, w: width },
  ];
}

export function view({ S, config, layout, status, t, button, label, stat, legal, tutorial }) {
  document.querySelector('.subtitle').textContent = t('subtitle');
  const g = map(layout);
  const active = g.lots[S.plot];
  stat(t('cash', S), { style: 'cash', meter: { max: 200, threshold: S.reserve, now: S.cash,
    key: 'cash', title: t('cashLabel'), warn: S.cash < S.reserve ? '!' : '' } });
  const water = stat(t('water', S), { style: 'water', meter: { max: 240, threshold: S.limit, now: S.pressure,
    key: 'water', title: t('waterLabel'), warn: S.flood ? '!' : '', fail: 'above' } });
  water.style.setProperty('--water-fill', Math.min(100, S.pressure / S.limit * 100) + '%');
  stat(t('weather', S), { style: 'weather' });
  stat(t('upkeep', S), { style: 'upkeep' });

  if (status !== 'playing') return;
  const lot = S.lots[S.plot];
  const spots = controls(layout, active, g, S.stage);
  const forecastFlood = (extraPaved, extraStorage) => Number(S.peak * (S.paved + extraPaved) - S.storage - extraStorage > S.limit);
  const picks = S.stage === 0 ? [
    ['road-low', 'lowRoad', lot.lowCost, t('roadForecast', { water: config.roadRunoff[0] })],
    ['road-ridge', 'ridgeRoad', lot.highCost, t('ridgePreview', { water: config.roadRunoff[1] })],
  ] : S.stage === 1 ? [
    ['zone-homes', 'homes', config.zoneCost[0], t('homesPreview', { water: config.roofRunoff })],
    ['zone-basin', 'basin', config.zoneCost[1], t('basinPreview', { storage: lot.storage })],
  ] : [];
  for (const [i, [id, key, cost, preview]] of picks.entries()) {
    if (!legal.has(id)) continue;
    const title = t(key);
    const press = button(id, title, spots[i], {
      hot: i === 0, style: 'project', label: t('actionCost', { name: title, cost, preview }),
    });
    press.title = preview;
    const price = document.createElement('span');
    price.className = 'price';
    price.dataset.gaPreview = '';
    price.dataset.gaDelta = 'cash';
    price.textContent = '−' + cost;
    press.append(price);
  }

  // Explain the selected plot in place. The tutorial owns the opening space.
  if ((!tutorial || (S.stage === 1 && S.last !== 'road-low')) && picks.length) {
    const both = S.basinAllowed && (S.lowCount || lot.road === 1) && forecastFlood(config.roofRunoff, 0) && !forecastFlood(0, lot.storage);
    let tip = t('shortOfCash');
    if (picks.some(([id]) => legal.has(id))) {
      tip = S.stage === 0 ? t('chooseRoad') : both ? t('basinWarning')
        : S.basinAllowed ? t('chooseZone', { storage: lot.storage }) : t('homesOnly');
    }
    const px = clamp((spots[0].x + spots[1].x) / 2, g.phone ? 118 : 150, layout.w - (g.phone ? 118 : 150));
    label(tip, { x: px, y: spots[0].y - 49, w: g.phone ? 223 : 295 }, { style: 'plan-note' });
  }

  const waitX = g.phone ? layout.w - 77 : layout.w - 126;
  const waitY = layout.h - (g.compact ? 39 : 44);
  button('wait', t(S.stage === 2 ? 'deliver' : 'pass'), { x: waitX, y: waitY, w: g.phone ? 130 : 187 },
    { hot: S.stage === 2, style: 'settle idle-control',
      label: S.stage === 2 ? t('grantHint', { grant: config.grant }) : t('pass') });

  const [bx, by] = g.crossing;
  if (!g.phone || S.floodLast || S.flood) {
    label(t(S.flood ? 'floodRisk' : S.floodLast ? 'floodCleared' : 'crossing'),
      toBox([bx + (g.phone ? -58 : 2), by + (g.phone ? -27 : 24)], g.phone ? 136 : 159),
      { style: 'map-sign' + (S.flood ? ' alert' : '') });
  }
}

const blends = new Map();
function tint(a, b, weight) {
  const key = a + b + weight;
  if (!blends.has(key)) {
    const channel = (i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - weight) +
      parseInt(b.slice(i, i + 2), 16) * weight).toString(16).padStart(2, '0');
    blends.set(key, '#' + [1, 3, 5].map(channel).join(''));
  }
  return blends.get(key);
}

function channel(g) {
  const firstBend = g.p(.77, 1.25);
  return [
    [g.p(g.phone ? -.05 : -.30, .77), g.p(-.04, .78), g.p(.066, .85), g.crossing],
    [g.crossing, g.p(.27, 1.35), g.p(.52, 1.48), firstBend],
    [firstBend, g.p(.88, 1.15), g.p(1.10, 1.17), g.p(1.33, 1.20)],
  ];
}

function riverPoint(curve, t) {
  const left = 1 - t;
  const weights = [left ** 3, 3 * left * left * t, 3 * left * t * t, t ** 3];
  return curve.reduce(([x, y], [cx, cy], i) => [x + cx * weights[i], y + cy * weights[i]], [0, 0]);
}

function current(c, g, p, time) {
  const foam = tint(art.water, p.surface, .46);
  for (const [index, curve] of channel(g).entries()) {
    const stripes = [12, 22, 15][index];
    for (let i = 0; i < stripes; i++) {
      const t = (i / stripes + time * (index === 1 ? .095 : .13) + seeded(i * 7) * .04) % 1;
      if (t > .97) continue;
      const [x, y] = riverPoint(curve, t);
      const [nx, ny] = riverPoint(curve, Math.min(1, t + .035));
      const length = Math.hypot(nx - x, ny - y);
      if (length < 1) continue;
      const across = (seeded(i + 430) - .5) * 27 * g.unit;
      const ox = (ny - y) / length * across;
      const oy = (x - nx) / length * across;
      line(c, [[x + ox, y + oy], [nx + ox, ny + oy]], foam, (2 + (i % 3) * .82) * g.unit);
    }
  }
}

function terrain(c, layout, g, p) {
  const { w, h, phone } = layout;
  const ridge = tint(p.ground, p.success, .25);
  c.fillStyle = p.sky;
  c.fillRect(0, 0, w, h);
  const meadow = new Path2D();
  meadow.moveTo(-20, h * .47);
  meadow.bezierCurveTo(w * .17, h * .29, w * .6, h * .08, w + 20, h * .33);
  meadow.lineTo(w + 20, h + 30);
  meadow.lineTo(-20, h + 30);
  meadow.closePath();
  c.fillStyle = tint(p.ground, p.sky, .28);
  c.fill(meadow);
  for (let i = 0; i < 4; i++) {
    const high = g.p(-.19, -1.10 - i * .16);
    const end = g.p(1.22, -1.12 - i * .15);
    const swell = g.p(.42, -1.43 - i * .17);
    const hill = new Path2D();
    hill.moveTo(...high);
    hill.quadraticCurveTo(...swell, ...end);
    c.lineWidth = g.unit * (i === 0 ? 13 : 1.4);
    c.strokeStyle = i === 0 ? ridge : tint(ridge, p.sky, .40 + .11 * i);
    c.stroke(hill);
  }

  const stream = new Path2D();
  const curves = channel(g);
  stream.moveTo(...curves[0][0]);
  for (const [, control1, control2, end] of curves) {
    stream.bezierCurveTo(...control1, ...control2, ...end);
  }
  c.lineCap = 'round';
  for (const [width, color] of [
    [62, tint(p.ground, art.water, .24)], [48, tint(art.water, p.surface, .26)], [36, art.water],
  ]) {
    c.strokeStyle = color;
    c.lineWidth = width * g.unit;
    c.stroke(stream);
  }
  const soil = [tint(p.surface, p.ground, .53), tint(p.ground, p.success, .14), tint(p.ground, art.roof, .21)];
  for (const [i, lot] of g.lots.entries()) {
    const [x, y] = lot.center;
    oval(c, x + 1, y + g.unit * 8, 53 * g.unit, 31 * g.unit, soil[i % soil.length]);
  }

  for (let i = 0; i < 10; i++) {
    const [x, y] = g.p(.17 + i * .092, -.72 - seeded(i + 235) * .16);
    const s = g.unit;
    if (art.terrain === 'thaw') {
      poly(c, [[x - 24 * s, y + 4 * s], [x - 12 * s, y - 7 * s], [x + 8 * s, y - 11 * s],
        [x + 18 * s, y - 3 * s], [x + 21 * s, y + 6 * s], [x - 5 * s, y + 9 * s]],
      tint(p.surface, art.water, .18));
    } else {
      for (let furrow = 0; furrow < 4; furrow++) {
        const offset = (furrow - 1) * 4 * s;
        line(c, [[x - 21 * s, y + offset + 3 * s], [x - 3 * s, y + offset - 3 * s],
          [x + 21 * s, y + offset - 5 * s]], tint(ridge, p.ink, .13), .9 * s);
      }
    }
  }

  for (let i = 0; i < (phone ? 50 : 79); i++) {
    const u = seeded(i + 11) * 1.34 - .14;
    const v = (1.12 + seeded(i + 12) * .44) * (i % 4 ? -1 : 1);
    const xy = g.p(u, v);
    if (i % 4 === 0 && (u < .40 || v < 1.54)) continue;
    const s = (4 + seeded(i + 14) * 6) * g.unit;
    tree(c, xy[0], xy[1], s, p, i);
  }
  const grit = p.pack === 'ink-and-paper' ? 1030 : p.pack === 'cozy-pixel' ? 420 : 180;
  c.fillStyle = tint(p.ink, p.ground, .62);
  c.globalAlpha = p.pack === 'ink-and-paper' ? .23 : .18;
  for (let i = 0; i < grit; i++) {
    const x = seeded(i + 120) * w, y = seeded(i + 39) * h;
    if (y > g.top) c.fillRect(x, y, 1 + seeded(i + 19) * (p.pack === 'ink-and-paper' ? 5 : 2), 1);
  }
  c.globalAlpha = 1;
  const wash = c.createLinearGradient(0, 0, 0, g.top);
  wash.addColorStop(0, p.sky);
  wash.addColorStop(phone ? .64 : .60, p.sky);
  wash.addColorStop(1, p.sky + '00');
  c.fillStyle = wash;
  c.fillRect(0, 0, w, g.top);
}

function tree(c, x, y, r, p, idx) {
  oval(c, x + r * .35, y + r * .4, r * 1.1, r * .41, p.ink + '20');
  line(c, [[x, y + r * .63], [x, y - r * .1]], p.night, Math.max(1, r * .25));
  const leaf = idx % 3 ? p.success : tint(p.success, p.ground, .38);
  if (art.trees === 'fir') {
    poly(c, [[x - r, y + r * .35], [x, y - r * 1.65], [x + r, y + r * .35]], leaf);
    poly(c, [[x, y - r * 1.65], [x + r, y + r * .35], [x, y + r * .12]], p.ink + '50');
  } else {
    oval(c, x, y - r * .36, r, r * .92, leaf);
    oval(c, x - r * .28, y - r * .64, r * .56, r * .47, tint(leaf, p.surface, .23));
  }
}

function house(c, x, y, s, p, roof, inhabited) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  oval(c, 3, 2, 26, 10, p.ink + '2a');
  poly(c, [[-18, -20], [9, -22], [20, -30], [20, -6], [9, 2], [-18, 1]], p.surface);
  poly(c, [[9, -22], [20, -30], [20, -5], [9, 2]], tint(p.surface, p.ink, .24));
  poly(c, [[-23, -19], [-11, -36], [15, -39], [25, -29], [11, -19]], roof, p.ink + '55', 1.1);
  poly(c, [[-11, -36], [15, -39], [25, -29], [11, -19]], tint(roof, p.ink, .24));
  line(c, [[-17, -23], [10, -24], [20, -31]], tint(roof, p.surface, .37), 1.4);
  rect(c, -14, -13, 7, 7, inhabited ? art.lamp : p.night, 1);
  rect(c, 0, -12, 6, 13, p.ink, 1);
  rect(c, 12, -16, 5, 5, inhabited ? art.lamp : p.night, 1);
  c.restore();
}

function station(c, g, p, time) {
  const [x, y] = g.hall;
  const s = g.unit;
  oval(c, x, y + 6 * s, 42 * s, 24 * s, tint(p.ground, art.road, .48));
  house(c, x - 7 * s, y + 4 * s, 1.35 * s, p, art.roof, true);
  rect(c, x + 22 * s, y - 17 * s, 17 * s, 19 * s, art.road, 2 * s);
  line(c, [[x - 12 * s, y - 47 * s], [x - 12 * s, y - 66 * s]], p.ink, 1.5 * s);
  poly(c, [[x - 12 * s, y - 65 * s], [x + 10 * s, y - 62 * s + Math.sin(time * 5) * 4 * s],
    [x - 12 * s, y - 54 * s]], art.roof);
  for (let i = 0; i < 3; i++) {
    rect(c, x + (18 + i * 6) * s, y + (11 + i * 2) * s, 6 * s, 6 * s, art.lamp, 1 * s);
  }
}

function route(g, side) {
  return [g.hall, g.p(.066, side * .42), g.p(.115, side), g.p(.98, side)];
}

function track(c, points, width, p, active, outside) {
  const edge = active ? tint(art.road, p.ink, .36) : tint(p.ground, p.ink, .28);
  const fill = active ? art.road : tint(p.ground, art.road, .48);
  line(c, points, edge, width + 3.3);
  line(c, points, fill, width);
  if (outside) {
    c.setLineDash([5, 9]);
    line(c, points, p.surface + '9a', 1.6);
    c.setLineDash([]);
  }
}

function branch(g, shell, side) {
  const bend = shell.u + (shell.side === side ? -.055 : .063);
  return [g.p(bend, side), g.p(bend, shell.side * .56), at(shell.stop, 0, 7 * g.unit)];
}

function parcel(c, g, p, S, i, time, current) {
  const shell = g.lots[i];
  const lot = S.lots[i];
  const [x, y] = shell.center;
  const s = g.unit;
  const soil = [p.surface, p.ground, tint(p.ground, art.roof, .28)][lot.ground];
  if (lot.road) {
    const side = lot.road === 1 ? 1 : -1;
    const pts = branch(g, shell, side);
    track(c, pts, 5 * s, p, lot.supplied || lot.road === 2 || !S.floodLast, false);
    if ((lot.supplied || (current && !S.flood)) && time) {
      const [from, to] = pts;
      const u = (time * .45 + i * .29) % 1;
      oval(c, from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, 3.5 * s, 3.5 * s, art.lamp);
    }
  } else if (current) {
    c.setLineDash([5 * s, 4 * s]);
    for (const side of [1, -1]) line(c, branch(g, shell, side), side === 1 ? p.accent : p.mid, 2.5 * s);
    c.setLineDash([]);
  }
  const bounds = [[x - 48 * s, y - 20 * s], [x + 32 * s, y - 26 * s],
    [x + 46 * s, y + 15 * s], [x - 34 * s, y + 23 * s]];
  poly(c, bounds.map(([px, py]) => [px, py + 4 * s]), p.ink + '22');
  poly(c, bounds, tint(soil, p.ground, lot.use ? .13 : .44), current ? p.accent : p.ink + '29', current ? 2.4 : 1);
  if (lot.use === 1) {
    house(c, x - 17 * s, y + 3 * s, .69 * s, p, art.roof, lot.people >= 1 && lot.supplied);
    house(c, x + 11 * s, y - 6 * s, .60 * s, p, art.secondRoof, lot.people >= 2 && lot.supplied);
    house(c, x + 22 * s, y + 11 * s, .55 * s, p, art.roof, lot.people >= 3 && lot.supplied);
    for (let n = 0; n < lot.people; n++) {
      oval(c, x + (n * 8 - 9) * s, y + 16 * s, 2.9 * s, 2.6 * s, art.lamp);
    }
    if (lot.road === 1 && S.floodLast) {
      c.strokeStyle = p.danger;
      c.lineWidth = 2.5 * s;
      c.beginPath();
      c.arc(x + 34 * s, y - 23 * s, 7 * s, 0, Math.PI * 2);
      c.stroke();
      line(c, [[x + 30 * s, y - 23 * s], [x + 38 * s, y - 23 * s]], p.danger, 2.5 * s);
    }
  } else if (lot.use === 2) {
    oval(c, x, y, 31 * s, 13 * s, p.success);
    oval(c, x, y - 1 * s, 26 * s, 10 * s, tint(art.water, p.surface, .12));
    oval(c, x + 4 * s, y - 3 * s, 16 * s, 2 * s, tint(art.water, p.surface, .67));
    for (let n = 0; n < 5; n++) {
      const nx = x + (n - 2) * 11 * s;
      const ny = y + (9 + Math.sin(n * 2) * 3) * s;
      tree(c, nx, ny, (2 + n % 2) * s, p, n);
    }
  } else {
    c.setLineDash([4 * s, 4 * s]);
    poly(c, bounds.map(([px, py]) => [x + (px - x) * .68, y + (py - y) * .63]), null, p.ink + '55', 1.3);
    c.setLineDash([]);
    if (!current) {
      tree(c, x - 27 * s, y + 8 * s, 4.5 * s, p, i);
      tree(c, x + 27 * s, y - 8 * s, 3.5 * s, p, i + 1);
    }
  }
}

function freight(c, g, p, time, S) {
  const s = g.unit;
  for (const side of [-1, 1]) {
    const blocked = side === 1 && S.floodLast;
    for (let i = 0; i < (blocked ? 1 : 2); i++) {
      const u = blocked ? .10 : .15 + ((time * .105 + i * .51 + (side === 1 ? .25 : 0)) % .79);
      const [x, y] = g.p(u, side);
      c.save();
      c.translate(Math.round(x), Math.round(y));
      if (g.phone) c.rotate(Math.PI / 2);
      rect(c, -9 * s, -5 * s, 18 * s, 10 * s, p.ink, 2 * s);
      rect(c, -8 * s, -4 * s, 10 * s, 7 * s, i % 2 ? art.secondRoof : art.roof, 1 * s);
      rect(c, 2 * s, -4 * s, 6 * s, 7 * s, art.lamp, 1 * s);
      c.restore();
    }
  }
  const [x, y] = g.crossing;
  if (S.floodLast) {
    oval(c, x, y, 26 * s, 15 * s, art.water);
    for (let i = 0; i < 3; i++) {
      const off = Math.sin(time * 5 + i * 2) * 7 * s;
      line(c, [[x - 14 * s + off, y + (i - 1) * 5 * s], [x + 14 * s + off, y + (i - 1) * 5 * s]], p.surface + '95', 2 * s);
    }
  }
  for (const i of [0, 1]) {
    const cx = x + (g.phone ? (i * 2 - 1) * 12 * s : 0);
    const cy = y + (g.phone ? 0 : (i * 2 - 1) * 8 * s);
    line(c, [[cx - (g.phone ? 0 : 13 * s), cy - (g.phone ? 13 * s : 0)],
      [cx + (g.phone ? 0 : 13 * s), cy + (g.phone ? 13 * s : 0)]], p.night, 2.5 * s);
  }
}

function motionMark(c, xy, g, p, time, age, effect, S, motion) {
  const [x, y] = xy;
  const s = g.unit;
  if (S.stage < 2) {
    const bob = motion ? Math.sin(time * 5) * 3 * s : 0;
    const tip = y - 29 * s + bob;
    poly(c, [[x - 10 * s, tip - 12 * s], [x + 10 * s, tip - 12 * s], [x, tip]],
      art.lamp, p.ink, 1.25);
  }
  if (!effect || !motion || age < 0 || age > 800) return;
  const u = age / 800;
  const [cx, cy] = effect.id === 'wait' ? g.crossing : [x, y];
  const color = effect.good ? art.lamp : p.danger;
  c.save();
  c.globalAlpha = (1 - u) * .84;
  c.beginPath();
  c.ellipse(cx, cy, (21 + 110 * u) * s, (10 + 60 * u) * s, 0, 0, 2 * Math.PI);
  c.strokeStyle = color;
  c.lineWidth = (8 - 5 * u) * s;
  c.stroke();
  for (let n = 0; n < 10; n++) {
    const theta = n * Math.PI / 5;
    const dx = Math.cos(theta) * (29 + 86 * u) * s;
    const dy = Math.sin(theta) * (18 + 43 * u) * s - 20 * u;
    rect(c, cx + dx, cy + dy, 6 * s, 5 * s, color);
  }
  c.restore();
}

let surveyor;
window.__GA_ART_STAGE__ = () => ({ scene: 'borough', subjects: surveyor ? [surveyor.subject] : [] });
window.__GA_LIFE__ = () => ({ actors: surveyor ? [surveyor.life] : [] });

function surveyCrew(c, layer, g, p, time, effect, age, S) {
  const [hx, hy] = g.hall;
  const x = hx + (g.phone ? -53 : 43) * g.unit;
  const feet = hy + (g.phone ? 15 : 27) * g.unit;
  const height = 31 * g.unit;
  const state = effect && age >= 0 && age < 720 ? (effect.good ? 'work' : 'fail') : 'idle';
  const actor = person(c, x, feet, height, p, { index: 0, time, state });
  const id = 'surveyor';
  surveyor = {
    subject: {
      id, kind: 'actor', layer, height,
      bounds: { x: x - height * .22, y: actor.y, width: height * .51, height: feet - actor.y + 1 },
      face: { x: x - height * .11, y: actor.y + height * .03, width: height * .31, height: height * .26 },
      root: { x, y: feet }, contact: { point: { x, y: feet }, surface: { x, y: feet } },
    },
    life: { id, role: 'npc', x, y: actor.y, height, state, revision: S.turn, action: effect?.id ?? '' },
  };
}

let backdrop;
let raster;
let still;
function buffer(w, h, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(scale, scale);
  return { canvas, ctx, w, h, scale };
}

export function paint(c, { S, p, layout, time, motion, status, effect, age }) {
  const g = map(layout);
  if (fast) { time = 0; motion = false; }
  const { w, h } = layout;
  const dpr = devicePixelRatio || 1;
  if (!motion && still?.state === S && still.turn === S.turn &&
      still.w === w && still.h === h && still.dpr === dpr) return;
  still = motion ? null : { state: S, turn: S.turn, w, h, dpr };
  const width = Math.round(w * dpr), height = Math.round(h * dpr);
  if (c.canvas.width !== width || c.canvas.height !== height) {
    c.canvas.width = width;
    c.canvas.height = height;
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pixel = p.pack === 'cozy-pixel';
  const scale = pixel ? (g.phone ? .5 : 1 / 3) : 1;
  if (backdrop?.w !== w || backdrop.h !== h) {
    backdrop = buffer(w, h, scale);
    terrain(backdrop.ctx, layout, g, p);
    raster = pixel ? buffer(w, h, scale) : null;
  }
  const draw = raster?.ctx ?? c;
  draw.imageSmoothingEnabled = false;
  draw.drawImage(backdrop.canvas, 0, 0, w, h);
  current(draw, g, p, time);
  track(draw, route(g, -1), 12 * g.unit, p, true, true);
  track(draw, route(g, 1), 12 * g.unit, p, !S.floodLast, true);
  for (let i = 0; i < g.lots.length; i++) parcel(draw, g, p, S, i, time, status === 'playing' && S.plot === i);
  station(draw, g, p, time);
  surveyCrew(draw, c.canvas, g, p, time, effect, age, S);
  freight(draw, g, p, time, S);
  if (status === 'playing') motionMark(draw, g.lots[S.plot].center, g, p, time, age, effect, S, motion);
  if (raster) {
    c.imageSmoothingEnabled = false;
    c.drawImage(raster.canvas, 0, 0, w, h);
  }
}
