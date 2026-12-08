import { line, oval, poly, rect, seeded } from './draw.js';

export const waterline = (h) => h * .337;
let terrain;

function ramp(c, top, bottom, from, to) {
  const fade = c.createLinearGradient(0, top, 0, bottom);
  fade.addColorStop(0, from);
  fade.addColorStop(1, to);
  return fade;
}

function ridge(c, w, horizon, amplitude, phase, color, pixel) {
  const pts = [[0, horizon + 19]];
  for (let i = 0; i <= 64; i++) {
    const u = i / 64;
    const wave = .51 + .25 * Math.sin(u * 7 + phase) + .16 * Math.sin(u * 12 - phase * 2)
      + (seeded(i + phase * 47) - .5) * .10;
    let y = horizon - amplitude * wave;
    if (pixel) y = Math.round(y / 5) * 5;
    if (pixel && i) pts.push([u * w, pts.at(-1)[1]]);
    pts.push([u * w, y]);
  }
  pts.push([w, horizon + 19]);
  poly(c, pts, color);
}

function reeds(c, x, y, k, a, salt, pixel) {
  const nx = pixel ? Math.round(x / 4) * 4 : x;
  const count = pixel ? 9 : 13;
  for (let i = 0; i < count; i++) {
    const seed = i + salt * 21;
    const dx = (seeded(seed) - .5) * 48 * k;
    const height = (13 + seeded(seed + 88) * 39) * k;
    const tip = dx * 1.3 + (seeded(seed + 9) - .3) * 20 * k;
    const color = i % 3 ? a.shore : a.lightLeaf;
    if (pixel) {
      for (let j = 0; j < 5; j++) {
        const lean = Math.round((nx + dx + (tip - dx) * j / 5) / 3) * 3;
        rect(c, lean, Math.round((y - height * (j + 1) / 5) / 3) * 3, 3, height / 5 + 3, color);
      }
    } else {
      c.beginPath();
      c.moveTo(nx + dx, y);
      c.quadraticCurveTo(nx + dx - 3 * k, y - height * .65, nx + tip, y - height);
      c.lineWidth = (i % 3 + 1.65) * k;
      c.strokeStyle = color;
      c.stroke();
      if (i % 3 === 1) oval(c, nx + tip, y - height, 2.2 * k, 6.2 * k, a.trim);
    }
  }
}

function bank(c, w, h, l, a) {
  const wash = a.site === 'willow';
  const pixel = a.site === 'lantern';
  const width = Math.min(w * .37, 466);
  const edge = [[0, l - 5], [.12 * width, l - 17], [.27 * width, l + 3],
    [.52 * width, l + 23], [.83 * width, l + 77], [width, l + 87],
    [.88 * width, l + 106], [.56 * width, l + 113], [.3 * width, l + 137], [0, l + 160]];
  poly(c, edge, a.shore);
  const lit = edge.slice(0, 6).concat(edge.slice(5).reverse().map(([x, y]) => [x, y - 9]));
  poly(c, lit, a.lightLeaf + '8f');
  for (let i = 0; i < 16; i++) {
    const x = seeded(i + 68) * width * .87;
    const y = l + 58 + x * .08 + seeded(i + 23) * 45;
    const side = (14 + seeded(i + 71) * 31) * (w < 650 ? .43 : .82);
    if (pixel) rect(c, Math.floor(x / 4) * 4, Math.floor(y / 4) * 4, side, 4, a.near);
    else oval(c, x, y, side, side * .21, a.near + (wash ? '85' : 'd0'));
  }
  for (let i = 0; i < 10; i++) {
    const x = i * width / 10;
    const y = l + 143 - (i * 5) + seeded(i + 81) * 15;
    reeds(c, x, y, (w < 650 ? .55 : .89) * (1 - i * .031), a, i, pixel);
  }
  if (wash) {
    for (let i = 0; i < 33; i++) {
      const x = (seeded(i + 10) - .07) * width * .68;
      const y = l - 12 - seeded(i + 12) * h * .083 + x * .1;
      oval(c, x, y, 8 + seeded(i + 63) * 24, 11 + seeded(i + 64) * 17, a.lightLeaf + '69');
    }
    for (let j = 0; j < 6; j++) {
      const x = j * width * .082;
      line(c, [[x, l + 54], [x + 2, l + 4], [x + 10, l - 27]], a.trim + 'b2', 2.3);
    }
  }
}

function landmark(c, w, h, l, a) {
  if (a.site === 'willow') {
    const base = w * .82;
    for (let i = 0; i < 6; i++) {
      const x = base + i * w * .027;
      const lean = (i % 3 - 1) * 12;
      const size = 20 + seeded(i + 18) * h * .062;
      line(c, [[x, l + 43 + i * 6], [x + lean, l + 41 + i * 6 - size]], a.shore, 3 + i % 2 * 2.4);
      line(c, [[x + lean * .42, l + 36 + i * 6 - size * .43],
        [x + lean * .6 - 12, l + 31 + i * 6 - size * .72]], a.shore, 1.8);
      line(c, [[x - 17, l + 43 + i * 6], [x + 14, l + 43 + i * 6]], a.glint + '86', 1.2);
    }
  } else if (a.site === 'dam') {
    const left = w * .015, right = w * .43, top = l - h * .061;
    poly(c, [[left, top + 17], [right, top], [right, l + 72], [left, l + 95]], a.far);
    poly(c, [[left, top + 17], [right, top], [right, top + 11], [left, top + 27]], a.sun);
    for (let j = 0; j < 5; j++) {
      const x = left + (right - left) * (j + .5) / 5;
      poly(c, [[x - 7, top + 23], [x + 7, top + 21], [x + 12, l + 69], [x - 12, l + 73]], a.deep);
      line(c, [[x + 5, l + 42], [x + 1, l + 73], [x + 17, l + 88]], a.glint, 2);
    }
  } else {
    const right = w * .975, left = w * .57;
    for (let j = 0; j < 5; j++) {
      const x = left + j * (right - left) / 4;
      const y = l - h * .017 - (j % 2) * 3;
      rect(c, x, y, 6, 63 + j * 4, a.trim);
      rect(c, x + 6, y, 4, 56 + j * 4, a.wood);
      rect(c, x - 1, y - 14, 9, 16, a.trim);
      if (j % 2 === 1) {
        rect(c, x - 4, y - 12, 10, 10, a.wood);
        rect(c, x - 2, y - 10, 6, 6, a.lamp);
        rect(c, x - 6, y + 73 + j * 4, 21, 3, a.lamp + '69');
      }
    }
    rect(c, left - 3, l - h * .017, right - left + 16, 12, a.wood);
    rect(c, left - 3, l - h * .017 + 8, right - left + 16, 4, a.trim);
  }
}

function makeTerrain(layout, art) {
  const { w, h, phone } = layout;
  const wash = art.site === 'willow';
  const pixel = art.site === 'lantern';
  const unit = pixel ? 3 : 1;
  const sheet = document.createElement('canvas');
  sheet.width = Math.ceil(w / unit);
  sheet.height = Math.ceil(h / unit);
  const c = sheet.getContext('2d', { alpha: false });
  c.scale(1 / unit, 1 / unit);
  const horizon = waterline(h);
  c.fillStyle = pixel ? art.sky : ramp(c, 0, horizon, art.sky, art.horizon);
  c.fillRect(0, 0, w + 3, horizon + 2);
  const sx = w * (phone ? .84 : .695), sy = h * (phone ? .245 : .168);
  const sr = Math.min(w * .073, h * .074);
  if (pixel) {
    for (let row = -9; row <= 9; row++) {
      const half = Math.floor(Math.sqrt(100 - row * row)) * 3;
      rect(c, Math.round(sx / 3) * 3 - half, Math.round(sy / 3) * 3 + row * 3, half * 2, 3, art.sun);
    }
    for (let j = 0; j < 30; j++) {
      const x = Math.floor(seeded(j) * w / 4) * 4;
      const y = Math.floor((.04 + seeded(j + 21) * .21) * h / 3) * 3;
      rect(c, x, y, 3 * (j % 7 ? 1 : 2), 3, art.horizon + 'ad');
    }
  } else {
    oval(c, sx, sy, sr, sr, art.sun);
    if (wash) {
      oval(c, sx, sy, sr * 1.15, sr * 1.15, art.sun + '38');
      for (let j = 0; j < 20; j++) {
        const y = sy + (seeded(j + 50) - .5) * sr * 3;
        const x = sx + (seeded(j + 80) - .5) * sr * 4.4;
        line(c, [[x, y], [x + sr * .7, y - 1]], art.horizon + '37', 1 + seeded(j) * 2);
      }
    }
  }
  ridge(c, w, horizon - h * .045, h * .142, 2, art.far, pixel);
  ridge(c, w, horizon - h * .017, h * .119, 7, art.near, pixel);
  ridge(c, w, horizon + 1, h * .084, 13, art.shore + '93', pixel);
  c.fillStyle = pixel ? art.water : ramp(c, horizon, h * .86, art.water, art.deep);
  c.fillRect(0, horizon, w + 3, h);
  if (pixel) {
    poly(c, [[0, h * .62], [w * .38, h * .61], [w * .38, h * .63], [w * .77, h * .63],
      [w * .77, h * .61], [w, h * .61], [w, h], [0, h]], art.deep);
  }
  for (let i = 0; i < (wash ? 525 : 123); i++) {
    const u = seeded(i + 219), y = horizon + u ** 1.55 * h * .55;
    const x = seeded(i + 783) * w;
    const stride = (3 + u * 38) * (w < 680 ? .65 : 1);
    if (pixel) rect(c, Math.round(x / 3) * 3, Math.round(y / 3) * 3, Math.max(3, Math.round(stride / 3) * 3), 3, art.glint + '35');
    else line(c, [[x, y], [x + stride, y + (wash ? .62 : 0)]], art.glint + (wash ? '2c' : '51'), u * 1.4 + .4);
  }
  bank(c, w, h, horizon, art);
  landmark(c, w, h, horizon, art);
  if (wash) {
    const total = Math.ceil(w * h / 155);
    for (let i = 0; i < total; i++) {
      const x = seeded(i + 184) * w;
      const y = seeded(i + 113) * h;
      c.fillStyle = i % 3 ? art.sun + '22' : art.trim + '1a';
      c.fillRect(x, y, .7 + seeded(i) * 1.7, .7 + seeded(i + 1));
    }
  }
  return { sheet, w, h, unit };
}

function boat(c, w, h, art) {
  const bow = [[w * -.06, h * .93], [w * .17, h * .827], [w * .46, h * .81], [w * .75, h * .783], [w * 1.035, h * .772]];
  const bottom = [[w * 1.035, h + 5], [w * -.06, h + 5]];
  poly(c, [...bow, ...bottom], art.trim, art.deep, 4);
  poly(c, [...bow.map(([x, y]) => [x, y + 9]), ...bottom], art.wood);
  line(c, bow.map(([x, y]) => [x, y + 5]), art.glint, 3);
  for (let i = 1; i <= 7; i++) {
    const x = w * i / 7;
    const y = h * (.849 - .058 * i / 7);
    line(c, [[x + 10, y], [x - w * .14, h + 4]], art.trim + '92', 2);
  }
  for (let i = 0; i < 20; i++) {
    const x = w * seeded(i + 989), y = h * (.874 + .12 * seeded(i + 911));
    const d = 5 + seeded(i + 969) * 24;
    line(c, [[x, y], [x - d * .3, y + d]], art.glint + '50', .8);
  }
}

export function paintWater(c, { layout, S, config, time, motion }, a, left, right) {
  const { w, h } = layout;
  if (!terrain || terrain.w !== w || terrain.h !== h) terrain = makeTerrain(layout, a);
  c.imageSmoothingEnabled = terrain.unit === 1;
  c.drawImage(terrain.sheet, 0, 0, w, h);
  c.imageSmoothingEnabled = true;
  const pixel = a.site === 'lantern';
  const l = waterline(h);
  const waveStep = pixel ? Math.floor(time * 6) / 6 : time;
  for (let i = 0; i < 53; i++) {
    const u = (i + .7) / 54, y = l + u ** 1.12 * h * .47;
    const x = (seeded(i + 49) * (w + 130) + waveStep * (6 + S.weather * 3) * (.6 + u) + 50) % (w + 130) - 90;
    const width = (4 + 28 * seeded(i + 68)) * (u + .35);
    if (pixel) rect(c, Math.round(x / 3) * 3, Math.round(y / 3) * 3, Math.round(width / 3) * 3, 3, a.glint + '74');
    else line(c, [[x - width, y], [x + width, y]], a.glint + (i % 4 === 0 ? 'a0' : '5e'), 1.3 + u);
  }
  const glintX = w * (layout.phone ? .84 : .695);
  for (let i = 0; i < 17; i++) {
    const yy = l + 6 + (i / 17) ** 1.37 * h * .33;
    const xx = glintX + (seeded(i + 143) - .5) * (10 + i * 6) + Math.sin(waveStep * 1.6 + i) * 8;
    const len = 4 + seeded(i + 303) * i * 2.9;
    if (pixel) rect(c, Math.round(xx / 3) * 3, Math.round(yy / 3) * 3, Math.round(len / 3) * 3, 3, a.lamp + '83');
    else line(c, [[xx - len, yy], [xx + len, yy]], a.sun + '77', i % 4 === 0 ? 2.4 : 1.4);
  }
  for (let i = 0; i < 22; i++) {
    const u = (i + 1) / 24;
    const travel = waveStep * (19 + u * 23);
    const x = (seeded(i + 205) * (w + 145) + travel) % (w + 145) - 82;
    const y = l + h * (.055 + u * .38) + Math.sin(waveStep * 1.35 + i) * (2 + u * 4);
    const span = 21 + 61 * u;
    if (pixel) {
      const xx = Math.round(x / 3) * 3;
      const yy = Math.round(y / 3) * 3;
      rect(c, xx, yy, span * .81, 3, a.glint + '85');
      rect(c, xx + span * .81, yy + 3, span * .42, 3, a.glint + '64');
    } else {
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + span * .61, y - 5, x + span, y + 1);
      c.strokeStyle = a.glint + '87';
      c.lineWidth = 1.9 + u * 2.25;
      c.stroke();
    }
  }
  const cover = config.sites[0] === 0 ? left : right;
  const deep = config.sites[0] === 1 ? left : right;
  for (let i = 0; i < 6; i++) {
    const u = (motion ? (waveStep * .38 + i / 6) % 1 : i / 6);
    const x = cover.x + (seeded(i + 13) - .5) * 90, y = cover.y - 26 + seeded(i + 9) * 59;
    c.beginPath(); c.ellipse(x, y, 5 + u * 25, 2 + u * 7.5, 0, 0, Math.PI * 2);
    c.strokeStyle = a.glint + (u < .64 ? '87' : '40'); c.lineWidth = 1.6; c.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const x = deep.x + (i - 1.5) * 16;
    const y = deep.y + 10 + (i % 3) * 8;
    line(c, [[x - 27, y], [x + 28, y + 5]], a.deep + 'a5', 4);
  }
  boat(c, w, h, a);
}

function fish(c, x, y, k, species, a, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(k, k);
  const tall = species === 0 ? 15 : 8;
  poly(c, [[-11, -2], [-30, -16], [-25, 0], [-32, 14], [-10, 7]], a.near, a.trim, 2);
  poly(c, [[-13, -tall + 3], [-6, -tall - 9], [13, -tall - 5], [20, 1]], a.near, a.trim, 1.3);
  oval(c, 5, 0, species ? 27 : 22, tall, a.trim);
  oval(c, 5, 0, species ? 25 : 20, tall - 1, a.lightLeaf);
  oval(c, 7, tall * .4, species ? 22 : 17, tall * .59, a.glint);
  oval(c, 20, -4, 3.5, 3.5, a.trim);
  oval(c, 21.4, -5, 1.2, 1.2, a.sun);
  if (species) {
    line(c, [[25, 3], [35, 2], [40, -3]], a.trim, 1.1);
    line(c, [[24, 4], [35, 8], [41, 9]], a.trim, 1.1);
  } else {
    for (let i = 0; i < 4; i++) line(c, [[i * 5 - 8, -11], [i * 5 - 11, 6]], a.shore + '93', 1.5);
    oval(c, 14, 1, 3.5, 4.6, a.deep);
  }
  c.restore();
}

export function paintSpecimen(canvas, log, a) {
  const box = canvas.getBoundingClientRect();
  const density = devicePixelRatio || 1;
  canvas.width = Math.round(box.width * density);
  canvas.height = Math.round(box.height * density);
  const c = canvas.getContext('2d');
  c.scale(density, density);
  const { width: w, height: h } = box;
  c.fillStyle = a.deep;
  c.fillRect(0, 0, w, h);
  rect(c, 8, 8, w - 16, h - 16, a.water, 4);
  const scaleY = h * .83;
  line(c, [[20, scaleY], [w - 20, scaleY]], a.glint, 1.5);
  for (let i = 0; i <= 16; i++) {
    const x = 20 + (w - 40) * i / 16;
    line(c, [[x, scaleY], [x, scaleY - (i % 4 === 0 ? 8 : 4)]], a.glint, 1.3);
  }
  const species = [...new Set(log.map(({ fish: id }) => id))];
  for (const [i, type] of species.entries()) {
    const x = w * (i + 1) / (species.length + 1);
    fish(c, x, h * .44, Math.min(w * .0066, 2.12), type, a, -.09);
  }
  if (!species.length) {
    const x = w / 2, y = h * .46;
    c.beginPath(); c.ellipse(x, y + 7, 42, 12, 0, 0, Math.PI * 2);
    c.strokeStyle = a.glint; c.lineWidth = 2; c.stroke();
    oval(c, x, y, 8, 19, a.trim);
    oval(c, x, y - 2, 6, 15, a.float);
    rect(c, x - 6, y + 1, 12, 5, a.sun, 2);
  }
}

export function paintLife(c, { x, y, S, config, art: a, motion, time, age, splash, drawFish, phone }) {
  const hard = S.mode === 'bite' || S.mode === 'fight' || drawFish;
  const u = Math.max(0, Math.min(1, age / 480));
  const size = (hard ? 41 : 14) + (motion ? u * 19 : 5);
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.ellipse(x, y + 2, Math.max(5, size - i * 9), Math.max(3, size * .32 - i * 2.5), -.08, 0, Math.PI * 2);
    c.strokeStyle = i % 2 ? a.sun + 'c9' : a.glint;
    c.lineWidth = 2;
    c.stroke();
  }
  if (splash) {
    for (let i = 0; i < 17; i++) {
      const dx = (seeded(i + 62) - .5) * 184 * u;
      const dy = (7 + seeded(i + 21) * 48) * Math.sin(u * Math.PI);
      const r = (2 + seeded(i + 44) * 4) * (1 - .66 * u);
      oval(c, x + dx, y - dy + (i % 5) * 4, r * 1.15, r, a.sun);
    }
  }
  if (S.mode === 'fight') {
    const species = config.sites[S.spot];
    const tug = S.fight[S.pulse % S.fight.length] >= 20;
    const shift = motion ? Math.sin(time * (tug ? 10 : 3)) * (tug ? 12 : 4) : 0;
    c.save(); c.globalAlpha = .67;
    fish(c, x + shift, y + 22, phone ? .8 : 1.05, species, a, tug ? -.32 : .12);
    c.restore();
  } else if (drawFish) {
    const k = phone ? 1.45 : 1.85;
    const wobble = motion && age < 1200 ? Math.sin(age / 115) * .18 * (1 - age / 1200) : 0;
    const cy = y - 31 - (motion ? Math.sin(u * 2.8) * 36 : 0);
    c.beginPath(); c.ellipse(x, y - 5, 49 * k, 22 * k, -.12, 0, Math.PI * 2);
    c.fillStyle = a.deep + 'ae'; c.fill(); c.strokeStyle = a.wood; c.lineWidth = 3; c.stroke();
    for (let i = -3; i <= 3; i++) line(c, [[x + i * 10 - 10, y - 23], [x + i * 12 + 12, y + 12]], a.glint + '5d', 1.2);
    fish(c, x, cy, k, S.catchLog.at(-1).fish, a, -.2 + wobble);
  }
}
