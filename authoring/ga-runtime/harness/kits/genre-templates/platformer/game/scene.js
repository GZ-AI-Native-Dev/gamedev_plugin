import { line, oval, poly, rect, seeded, sparks } from './draw.js';

const width = 284;
let layer, pixel, key;

export function layoutFor(w, h, dpr) {
  const phone = w <= 700;
  const scale = Math.min((w - (phone ? 14 : 48)) / width, h * 1.8 / width);
  const left = (w - width * scale) / 2;
  const floor = h * (phone ? .56 : h < 535 ? .56 : .61);
  const rail = Math.min(h - (phone ? 147 : 90), floor + Math.max(93, h * .155));
  const at = (x, y) => [left + x * scale, floor - y * scale];
  return { w, h, dpr, phone, scale, left, floor, at,
    controls: Object.fromEntries([['run', 48], ['jump', 135], ['wait', 227]].map(([id, x]) =>
      [id, { x: Math.round(at(x, 0)[0]), y: Math.round(rail) }])) };
}

function shade(a, b, t) {
  const channel = (source, start) => parseInt(source.slice(start, start + 2), 16);
  return '#' + [1, 3, 5].map((start) =>
    Math.round(channel(a, start) * (1 - t) + channel(b, start) * t).toString(16).padStart(2, '0')).join('');
}

function hills(c, layout, p, room) {
  const { w, h, floor } = layout;
  const horizon = floor - h * .19;
  rect(c, 0, 0, w, h, p.sky);
  const gradient = c.createLinearGradient(0, h * .12, 0, floor + h * .23);
  gradient.addColorStop(0, p.sky);
  gradient.addColorStop(.52, shade(p.sky, p.ground, .44));
  gradient.addColorStop(1, p.mid);
  c.fillStyle = gradient;
  c.fillRect(0, h * .12, w, h);
  oval(c, w * .76, floor - h * .235, h * .138, h * .138, p.surface);
  for (let j = 0; j < 2; j++) {
    const ridge = Array.from({ length: 11 }, (_, i) => {
      const x = w * i / 10;
      return [x, horizon + j * h * .09 + Math.sin(i * .84 + j + room * .64) * h * .047 + seeded(i + j * 17) * h * .06];
    });
    poly(c, [...ridge, [w, h], [0, h]], j ? shade(p.ground, p.mid, .28) : shade(p.sky, p.mid, .37));
  }
  // The greenhouse ribs run behind both decks and frame the gap.
  for (let i = -1; i < 8; i++) {
    const x = (i / 6) * (w + h * .18) - h * .03;
    c.beginPath();
    c.moveTo(x, h * .93);
    c.lineTo(x, floor - h * .015);
    c.bezierCurveTo(x, floor - h * .34, x + w * .09, h * .14, x + w * .21, h * .14);
    c.strokeStyle = shade(p.mid, p.ink, .24) + '60';
    c.lineWidth = layout.phone ? 3 : 5;
    c.stroke();
  }
  for (const [i, k] of [.24, .35, .48, .72].entries()) {
    const y = h * k;
    line(c, [[0, y + h * .016], [w, y - h * .025]], p.surface + (i === 2 ? '72' : '3e'), i === 2 ? 4 : 2);
  }
  for (let i = 0; i < 25; i++) {
    const x = seeded(i + 15) * w, y = floor + h * (.06 + seeded(i + 117) * .36);
    plant(c, x, y, (h * .065 + seeded(i + 86) * h * .105), i,
      [shade(p.ground, p.accent, .63), shade(p.mid, p.accent, .48), p.ground]);
  }
}

function plant(c, x, y, size, index, colors) {
  const direction = index % 2 ? 1 : -1;
  line(c, [[x, y], [x + direction * size * .16, y - size * .58], [x, y - size]], colors[0], size * .022);
  for (let i = 0; i < 5; i++) {
    const stem = y - size * (.2 + .15 * i), bend = (i % 2 ? -1 : 1) * direction;
    c.save();
    c.translate(x + direction * size * .11, stem);
    c.rotate(bend * .78);
    oval(c, size * .11 * bend, -size * .16, size * .068, size * (.24 - i * .022), colors[(i + index) % colors.length]);
    c.restore();
  }
}

function quarry(c, layout, p, room) {
  const { w, h, floor } = layout;
  rect(c, 0, 0, w, h, p.sky);
  const b = Math.max(3, Math.round(w / 170));
  const stair = (v) => Math.round(v / b) * b;
  // Clustered shade steps are aligned to the same raster grid as bolts and cliff strata.
  for (let i = 0; i < 8; i++) {
    const y = stair(h * (.19 + i * .065));
    rect(c, 0, y, w, stair(h * .07), shade(p.sky, p.mid, i / 9));
  }
  const moonX = stair(w * .8), moonY = stair(h * .31);
  for (let i = -5; i <= 5; i++) {
    const hw = Math.round(Math.sqrt(34 - i * i) * 2) * b;
    rect(c, moonX - hw, moonY + i * b * 2, hw * 2, b * 2, shade(p.surface, p.ground, .25));
  }
  for (let depth = 0; depth < 3; depth++) {
    const stepWidth = stair(w / (9 + depth * 6));
    for (let i = 0; i <= Math.ceil(w / stepWidth); i++) {
      const y = stair(floor - h * (.13 - depth * .074) - seeded(i + depth * 22 + room * 4) * h * .16);
      const x = i * stepWidth;
      const stone = shade(p.mid, p.night, .2 + depth * .23);
      rect(c, x, y, stepWidth, h - y, stone);
      rect(c, x, y, stepWidth, b * 2, shade(stone, p.ground, .19));
      for (let j = 0; j < 3; j++) {
        const seam = y + stair(h * (.033 + j * .042) + b * (i % 4));
        rect(c, x + b, seam, Math.max(b, stepWidth - b * (j + 2)), b, shade(stone, p.ink, .36));
      }
    }
  }
  for (const f of [.16, .49, .84]) {
    const x = stair(w * f), y = stair(floor + h * (.145 + seeded(f * 33) * .1));
    rect(c, x - b * 5, y - b * 6, b * 10, b * 22, p.night);
    rect(c, x - b * 3, y - b * 4, b * 6, b * 4, p.ground);
    rect(c, x - b * 2, y - b * 3, b * 4, b * 2, p.surface);
  }
}

function presses(c, layout, p, room) {
  const { w, h, floor } = layout;
  rect(c, 0, 0, w, h, p.sky);
  poly(c, [[w * .63, 0], [w, 0], [w, h], [w * .19, h]], shade(p.sky, p.ground, .54));
  poly(c, [[0, h * .47], [w, h * .21], [w, h * .59], [0, h * .84]], shade(p.sky, p.mid, .32));
  poly(c, [[0, h * .69], [w, h * .5], [w, h], [0, h]], p.night);
  const step = layout.phone ? 9 : 13;
  for (let y = Math.round(h * .26); y < h; y += step) {
    for (let x = (y % 2) * step * .5; x < w; x += step) {
      if (x / w + y / h * .8 > .64 && seeded(x + y * 7) > .13) {
        oval(c, x, y, (y / h + x / w) * 1.7, (y / h + x / w) * 1.7, p.ink + '2b');
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = w * (i / 3), y = floor - h * (.17 + .05 * ((i + room) % 3));
    const s = h * (layout.phone ? .07 : .12);
    poly(c, [[x - s, y], [x + s, y - s * .3], [x + s, h], [x - s, h]], shade(p.mid, p.ink, .35), p.ink, s * .05);
    oval(c, x - s * .32, y + s * .63, s * .43, s * .47, shade(p.ground, p.mid, .32));
    oval(c, x - s * .32, y + s * .63, s * .25, s * .28, p.ink);
    poly(c, [[x - s * .62, y - s * .1], [x + s * .7, y - s * .5], [x + s * .44, y - s * .15],
      [x - s * .62, y + s * .18]], shade(p.sky, p.surface, .5), p.ink, s * .04);
  }
}

const surrounds = { greenhouse: hills, quarry, pressworks: presses };

function decking(c, layout, p, room, setting) {
  const { at, scale: s, w, h, floor } = layout;
  const comic = p.pack === 'bold-comic', raster = p.pack === 'cozy-pixel';
  const [a, b] = [at(room.edge, 0)[0], at(room.from, room.rise)[0]];
  const hazardFloor = floor + s * 23;
  const danger = shade(p.danger, p.ink, .22);
  const opening = shade(p.ink, p.night, .7);
  const platform = setting === 'quarry' ? shade(p.mid, p.night, .42)
    : setting === 'pressworks' ? p.mid : shade(p.accent, p.ink, .42);
  const strip = setting === 'greenhouse' ? p.surface : shade(p.surface, p.ground, .18);

  // The lower hazard bay has a V-cut and stripes. It remains legible without color.
  const lowerLip = floor + s * 8;
  poly(c, [[a + s * 2, lowerLip], [b - s * 2, lowerLip], [b + s * 14, hazardFloor + s * 9],
    [a - s * 13, hazardFloor + s * 9]], opening);
  line(c, [[a + s * 1.8, lowerLip], [b - s * 1.8, lowerLip]], opening, s * .5);
  if (hazardFloor < h) {
    line(c, [[a - s * 8, hazardFloor], [b + s * 8, hazardFloor]], danger, s * 4);
    for (let x = a - s * 5; x < b + s * 5; x += s * 5) {
      line(c, [[x, hazardFloor + s * 1.7], [x + 2.8 * s, hazardFloor - s * 1.7]], strip, Math.max(1, s * .7));
    }
  }
  function deck(lo, hi, top, first) {
    const [x, y] = at(lo, top), [right] = at(hi, top);
    const thick = s * (raster ? 7 : 6);
    rect(c, x, y, right - x, thick, platform);
    rect(c, x, y, right - x, Math.max(2, s * (comic ? .95 : 1.1)), strip);
    if (comic || raster) {
      rect(c, x, y + thick - s, right - x, s, p.ink);
      rect(c, first ? right - 2 * s : x, y, 2 * s, thick, p.ink);
    }
    for (let i = 0; i < 12; i++) {
      const sx = (first ? right - 5 * s - i * 9 * s : x + 5 * s + i * 9 * s);
      if (sx < x + 2 * s || sx > right - 2 * s) break;
      if (raster) rect(c, sx, y + 3 * s, 1.4 * s, 1.4 * s, p.ground);
      else oval(c, sx, y + 3.3 * s, s * .53, s * .53, p.ground);
    }
    const end = Math.min(h, y + s * 49);
    for (const rel of first ? [.14, .52, .83] : [.19, .57, .83]) {
      const x0 = x + (right - x) * rel;
      if (x0 < -s * 18 || x0 > w + s * 18) continue;
      const lean = (rel < .4 ? 1 : -1) * s * 9;
      poly(c, [[x0, y + thick], [x0 + s * 4, y + thick], [x0 + s * 4 + lean, end], [x0 + lean, end]], platform);
      line(c, [[x0 + s * 2, y + thick], [x0 + s * 2 + lean, end]], shade(p.mid, p.ink, .16), Math.max(1, s * .55));
    }
    if (first) {
      const pitch = room.brake > 1.15 ? 4 : 8;
      for (let tx = right - s * 7; tx >= Math.max(x + s * 3, right - 29 * s); tx -= pitch * s) {
        line(c, [[tx, y + s * 5.8], [tx + s * 2, y + s * 1.9]], p.surface + '8b', Math.max(1, s * .42));
      }
    }
    const lip = first ? right - s * 4 : x;
    rect(c, lip, y, s * 4, s * 1.25, p.danger);
  }
  deck(-35, room.edge, 0, true);
  deck(room.from, room.to, room.rise, false);

  for (const [id, point] of Object.entries(layout.controls)) {
    const x = point.x, y = point.y;
    const startY = id === 'jump' ? floor + s * 8 : floor + s * 4;
    const stem = Math.max(1, s * .56);
    line(c, [[x, startY], [x, y - 26]], p.ink + '80', stem);
    const tab = layout.phone ? 13 : 20;
    line(c, [[x - tab, startY + 1], [x + tab, startY + 1]], strip + 'ad', stem);
  }
  const [checkpoint, ground] = at(21, 0);
  rect(c, checkpoint - s, ground - s * 21, 2 * s, 21 * s, platform);
  poly(c, [[checkpoint, ground - s * 21], [checkpoint + s * 12, ground - s * 19],
    [checkpoint + s * 10, ground - s * 15], [checkpoint, ground - s * 16]], p.danger, p.ink, s * .45);
}

function dock(c, layout, p, room, setting, time, complete) {
  const { at, scale: s } = layout;
  const [x, y] = at(room.to - 8, room.rise);
  const round = p.pack !== 'cozy-pixel';
  const glow = round ? (Math.sin(time * 4) + 1) * .5 : Math.floor(time * 3) % 2;
  const metal = p.ink, beam = complete ? p.success : p.danger;
  rect(c, x - s * 5, y - s * 23, s * 10, s * 23, metal, round ? s * 1.6 : 0);
  rect(c, x - s * 4, y - s * 21, s * 8, s * 13, p.surface, round ? s * 1.4 : 0);
  if (setting === 'greenhouse') {
    oval(c, x, y - s * (15.6 + glow), s * 2.25, s * 3.8, beam);
    line(c, [[x - s * 1.6, y - s * 13.7], [x + s * 1.8, y - s * 17]], p.surface, s * .55);
  } else if (setting === 'quarry') {
    poly(c, [[x, y - 20 * s], [x + 3 * s, y - 16 * s], [x + s, y - 11 * s], [x - 3 * s, y - 14 * s]], beam);
    rect(c, x - 1.3 * s, y - 16.5 * s, 1.1 * s, 3 * s, p.surface);
  } else {
    poly(c, [[x - s * 2.8, y - s * 18.5], [x + s * 2.6, y - s * 19.4], [x + s * 3.3, y - s * 13],
      [x - s * 2, y - s * 12.4]], beam, metal, s * .35);
    line(c, [[x - s * 1.5, y - s * 15.6], [x + s * 1.7, y - s * 16.1]], p.surface, s * .5);
  }
  const halo = round ? s * (1.6 + glow * .32) : s * (1.6 + glow * .4);
  if (round) oval(c, x, y - s * 26, halo, halo, p.surface);
  else rect(c, x - halo, y - s * 26 - halo, halo * 2, halo * 2, p.surface);
  rect(c, x - s * 2, y - s * 5, s * 4, s * 2, beam);
}

function courier(c, layout, p, { x, y, stride, airborne, rising, crouch, failed }) {
  const [cx, foot] = layout.at(x, y);
  const s = layout.scale * (layout.phone ? 1.37 : 1);
  const flex = airborne ? 2.8 : stride * 2.5;
  const raster = p.pack === 'cozy-pixel', comic = p.pack === 'bold-comic';
  const ink = p.ink, suit = p.danger, light = p.surface;
  if (!airborne) oval(c, cx + s * 1.8, foot + s * 1.1, s * 6.15, s * 1.32, ink + '7b');
  c.save();
  c.translate(cx, foot);
  c.scale(s, s);
  if (raster) {
    rect(c, -6, -16, 11, 12, ink);
    rect(c, -6, -22, 13, 8, ink);
    rect(c, -5, -21, 10, 3, p.ground);
    rect(c, -3, -18, 10, 3, light);
    rect(c, 3, -18, 2, 2, ink);
    rect(c, -6, -14, 10, 8, suit);
    rect(c, -9, -15, 4, 10, p.ground);
    rect(c, -3 + Math.round(flex), -6, 3, airborne ? 4 : 6, ink);
    rect(c, 1 - Math.round(flex), -5, 3, airborne ? 3 : 5, light);
    rect(c, 3, -13, 4, 3, light);
    c.restore();
    return;
  }
  if (failed) c.rotate(-.16);
  if (airborne) c.rotate(rising ? -.08 : .13);
  c.translate(0, crouch + (airborne ? -1.1 : 0));
  line(c, [[-1.6, -7.8], [-2.5 + flex, -4.1], [-3.8 + flex, -1.1]], ink, 2.65);
  line(c, [[1.7, -7.8], [2.9 - flex, -4.3], [1.4 - flex, -.9]], ink, 2.9);
  line(c, [[-3.9 + flex, -.8], [-1.3 + flex, -.8]], light, 1.15);
  line(c, [[1.1 - flex, -.75], [4.5 - flex, -.75]], light, 1.15);
  rect(c, -7.0, -16.1, 5.3, 10.1, ink, 1.45);
  rect(c, -6.4, -15.4, 3.6, 7.4, p.mid, 1.02);
  poly(c, [[-3.1, -16.8], [3.4, -16.1], [5, -10.7], [2.1, -6.6], [-3.2, -7.3]], suit, ink, comic ? 1.1 : .72);
  line(c, [[1.5, -14.5], [3.0, -11.3 + stride], [5.4, -11.3 + stride]], light, 1.15);
  oval(c, 1, -18.8, 5.0, 4.1, ink);
  oval(c, 2, -18.95, 3.7, 3.05, light);
  poly(c, [[-4.35, -19.2], [-2.7, -23.6], [4.3, -23.2], [6, -19.7]], suit, ink, comic ? 1.1 : .55);
  rect(c, 4.5, -20.1, 3.4, 1.1, ink, .45);
  oval(c, 4.05, -18.1, .62, .81, ink);
  c.restore();
}

function ambient(c, layout, p, setting, time) {
  const { w, h, floor } = layout;
  if (setting === 'greenhouse') {
    for (let i = 0; i < 17; i++) {
      const x = (seeded(i + 4) * w + time * (8 + i % 3 * 4)) % w;
      const y = floor - h * (.055 + seeded(i + 52) * .39) + Math.sin(time + i * .8) * 17;
      oval(c, x, y, 1.5 + i % 3, 1.1 + i % 2 * 1.2, i % 3 ? p.surface : p.ink + '4b');
    }
  } else if (setting === 'quarry') {
    for (let i = 0; i < 14; i++) {
      const x = Math.floor((seeded(i + 1) * w + time * (18 + i % 4 * 8)) % w / 4) * 4;
      const y = Math.floor((floor - h * (.08 + seeded(i + 25) * .25) + Math.sin(i + time * 2) * 11) / 4) * 4;
      rect(c, x, y, i % 4 ? 4 : 8, 4, i % 4 ? p.ground : p.surface);
    }
  } else {
    for (let i = 0; i < 13; i++) {
      const x = (seeded(i + 25) * w + time * (11 + i % 3 * 6)) % w;
      const y = floor - h * (.06 + seeded(i + 76) * .18) + Math.sin(time * 3 + i) * 9;
      line(c, [[x, y], [x + 7 + i % 4 * 3, y - 3]], p.surface + '9e', 1.8);
    }
  }
}

function workingScenery(c, layout, p, setting, time) {
  const { w, h, floor } = layout;
  const baseline = floor + h * .20;
  for (let i = 0; i < 6; i++) {
    const x = w * (.07 + i * .172), y = baseline + h * (i % 3) * .055;
    const wave = Math.sin(time * 3 + i * 1.72);
    if (setting === 'greenhouse') {
      c.save();
      c.translate(x, y + h * .13);
      c.rotate(wave * .26 + (i % 2 ? .15 : -.15));
      plant(c, 0, 0, h * (.16 + i % 3 * .016), i,
        [p.accent, shade(p.accent, p.ink, .30), p.success]);
      c.restore();
    } else if (setting === 'quarry') {
      const stride = Math.max(3, Math.round(w / 240));
      const ax = Math.round((x + wave * w * .055) / stride) * stride;
      const wide = w * .055, high = Math.round(h * .028 / stride) * stride;
      rect(c, ax - wide * .48, y - high, wide, high, p.ink);
      rect(c, ax - wide * .40, y - high + stride, wide * .82, high - stride * 2, p.ground);
      rect(c, ax - stride, y - high + stride * 2, stride * 2, high - stride * 3, p.surface);
    } else {
      const span = w * .061, high = h * .023;
      const ax = x + wave * w * .05;
      poly(c, [[ax - span * .5, y], [ax + span * .45, y - high * .22],
        [ax + span * .50, y + high * .65], [ax - span * .4, y + high]], p.surface, p.ink, Math.max(1, span * .038));
      line(c, [[ax - span * .24, y + high * .36], [ax + span * .24, y + high * .25]], p.accent, Math.max(1, high * .13));
    }
  }
}

function wake(c, layout, palette, effect, age, x, y, motion) {
  if (!effect || age > 1080 || effect.id === 'wait' && !effect.events.length) return;
  const [ax, ay] = layout.at(x, y + 5);
  const scale = layout.scale;
  const fall = effect.events.includes('fall');
  const landed = effect.events.includes('land') || effect.events.includes('sample');
  const beat = motion ? age / 1080 : .16;
  const dist = beat * scale * 24;
  c.save();
  c.globalAlpha = motion ? (1 - beat) ** 1.7 : .77;
  const color = fall ? palette.danger : landed ? palette.surface : palette.ink;
  if (palette.pack === 'cozy-pixel') {
    for (let i = 0; i < 10; i++) {
      const px = Math.round((ax - scale * (8 + i * 1.4) - dist * seeded(i)) / 3) * 3;
      const py = Math.round((ay - Math.sin(i * 1.3) * (dist + scale * 3)) / 3) * 3;
      rect(c, px, py, 3 + (i % 3) * 3, 3, i % 3 ? palette.surface : color);
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const px = ax - scale * (6 + i * 1.8) - dist * seeded(i);
      const py = ay + Math.sin(i * 2.1) * (dist + scale * 3);
      const length = scale * (3 + seeded(i + 14) * 10) * (1 + beat);
      line(c, [[px, py], [px - length, py + scale * .85]], i % 3 ? palette.surface : color, scale * (.45 + i % 3 * .18));
    }
  }
  c.restore();
  if (motion && landed) sparks(c, ax, ay, age, palette.surface, .58);
}

export function paint(c, { state: S, before, layout, palette: p, time, setting, status, effect, age, motion, frameMs, config }) {
  const { w, h, dpr } = layout;
  const room = S.rooms[S.round];
  const raster = p.pack === 'cozy-pixel';
  const zoom = raster ? (w > 800 ? 3 : 2) : 1;
  const cacheKey = [w, h, dpr, setting, p.pack, S.round, room.edge, room.from, room.to, room.rise].join('/');
  if (key !== cacheKey) {
    key = cacheKey;
    layer ??= document.createElement('canvas');
    layer.width = Math.ceil(w / zoom);
    layer.height = Math.ceil(h / zoom);
    const bg = layer.getContext('2d', { alpha: false });
    bg.setTransform(layer.width / w, 0, 0, layer.height / h, 0, 0);
    surrounds[setting](bg, layout, p, S.round);
    decking(bg, layout, p, room, setting);
  }
  let target = c;
  if (raster) {
    pixel ??= document.createElement('canvas');
    if (pixel.width !== layer.width || pixel.height !== layer.height) {
      pixel.width = layer.width;
      pixel.height = layer.height;
    }
    target = pixel.getContext('2d', { alpha: false });
    target.setTransform(pixel.width / w, 0, 0, pixel.height / h, 0, 0);
  }
  target.drawImage(layer, 0, 0, w, h);
  ambient(target, layout, p, setting, time);
  workingScenery(target, layout, p, setting, time);
  dock(target, layout, p, room, setting, time, status === 'won');
  const reset = !before || before.round !== S.round || S.events.includes('fall');
  const blend = motion && !reset ? Math.min(1, (age + frameMs * .22) / frameMs) : 1;
  const x = S.x * blend + (before?.x ?? S.x) * (1 - blend);
  const y = S.y * blend + (before?.y ?? S.y) * (1 - blend);
  const sprint = Math.min(1, S.vx / config.physics.speed);
  const stride = Math.sin(time * (5 + 14 * sprint)) * (.26 + sprint * .74);
  const crouch = motion && effect?.id === 'run' && age < 120 ? Math.sin(age / 120 * Math.PI) * 1.4 : 0;
  const recentFall = S.events.includes('fall') && age < 660;
  wake(target, layout, p, effect, age, x, y, motion);
  courier(target, layout, p, { x, y, stride, airborne: !S.ground, rising: S.vy > 0, crouch, failed: recentFall });
  if (raster) {
    c.imageSmoothingEnabled = false;
    c.drawImage(pixel, 0, 0, w, h);
  }
  const [rootX, rootY] = layout.at(x, y);
  const [dockX, dockY] = layout.at(room.to - 8, room.rise);
  const unit = layout.scale * (layout.phone ? 1.37 : 1);
  const ground = S.ground && y === S.y && !recentFall;
  return {
    actor: {
      root: { x: rootX, y: rootY }, height: 24 * unit,
      bounds: { x: rootX - 9 * unit, y: rootY - 24 * unit, width: 17 * unit, height: 25 * unit },
      face: { x: rootX - unit, y: rootY - 22 * unit, width: 7 * unit, height: 6 * unit },
      contact: ground ? {
        point: { x: rootX, y: rootY + (raster ? 0 : (crouch - .75) * unit) },
        surface: { x: rootX, y: rootY },
      } : null,
      state: S.ground ? (effect?.id === 'run' && age < 140 ? 'run' : 'idle') : 'jump',
    },
    pickup: {
      x: dockX - 5 * layout.scale, y: dockY - 23 * layout.scale,
      width: 10 * layout.scale, height: 23 * layout.scale,
    },
  };
}
