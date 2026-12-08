const LETTERS = 'ABC';
const MATERIALS = {
  lane: {
    wall: '#f1e4c3', floor: '#ddd3ac', line: '#ada47c', frame: '#47715e', rim: '#29483e',
    deck: '#faefcc', idle: '#e4d9ab', active: '#fff6dc', dark: '#203d36', wires: ['#ad4935', '#356684', '#4f7243'],
    distance: '#b0bd8b', roofs: '#c17455', sky: '#eab895', light: '#ffdb80', shadow: '#73684d',
  },
  stage: {
    wall: '#e4d1aa', floor: '#d4bd92', line: '#b89d73', frame: '#58473b', rim: '#3e312a',
    deck: '#f4e3bd', idle: '#d9bd95', active: '#fff0ce', dark: '#332a25', wires: ['#92392c', '#465c57', '#7c602a'],
    distance: '#c5a479', roofs: '#884236', sky: '#d5b089', light: '#f6cf7d', shadow: '#695039',
  },
  ridge: {
    wall: '#4c2b44', floor: '#38243a', line: '#664357', frame: '#a1584f', rim: '#3a2335',
    deck: '#efbf91', idle: '#d69a78', active: '#ffd8a8', dark: '#352133', wires: ['#9c303b', '#315969', '#405531'],
    distance: '#685970', roofs: '#874a56', sky: '#9b6574', light: '#ffdc88', shadow: '#261e31',
  },
};

export function geometry(w, h, n, count) {
  const phone = w < 680;
  const short = phone && h < 690;
  const margin = phone ? 12 : Math.max(42, Math.min(108, w * .077));
  const y = phone ? (short ? Math.max(166, h * .315) : Math.max(230, h * .307)) : Math.max(225, h * .374);
  const bh = phone ? (short ? 174 : 226) : Math.min(259, h * .34);
  const x = margin;
  const bw = w - 2 * x;
  const left = x + (phone ? 42 : 83);
  const right = w - x - (phone ? 30 : 66);
  const span = (right - left) / n;
  const rowGap = phone ? (short ? 31 : 43) : 52;
  const rows = [0, 1, 2].map((row) => y + (phone ? (short ? 55 : 67) : 78) + row * rowGap);
  const currentX = left + (Math.min(count, n - 1) + .5) * span;
  const trayMargin = phone ? w / 2 : 260;
  const controlX = Math.min(w - trayMargin, Math.max(trayMargin, currentX));
  return { w, h, phone, short, x, y, bw, bh, left, right, span, rows, currentX, controlX,
    controlsY: y + bh + (short ? 13 : phone ? 27 : 33), buttonWidth: phone ? Math.min(110, (w - 38) / 3) : 152,
    gap: phone ? 7 : 12 };
}

function shape(ctx, pts, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  for (const point of pts.slice(1)) ctx.lineTo(...point);
  if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function box(ctx, x, y, w, h, radius, fill, stroke, line = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), radius);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); }
}

function dot(ctx, x, y, r, fill, stroke, line = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); }
}

function type(ctx, value, x, y, color, px, font, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = '700 ' + px + 'px ' + font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function windowBox(g) {
  if (g.short) return { x: g.w * .53, y: 60, w: g.w * .42, h: 63 };
  return g.phone ? { x: g.x + 3, y: g.y - 94, w: g.bw - 6, h: 75 } :
    { x: g.w * .515, y: 75, w: g.w * .406, h: g.y - 113 };
}

function apparatusWindow(ctx, g, m, facade, won) {
  const view = windowBox(g);
  const { x, y, w, h } = view;
  const ridge = facade === 'ridge', stage = facade === 'stage';
  const radius = ridge ? 0 : stage ? 4 : 19;
  box(ctx, x - 8, y - 7, w + 16, h + 16, radius + 3, m.shadow);
  box(ctx, x - 4, y - 4, w + 8, h + 8, radius, m.frame, m.rim, 2);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = m.sky;
  ctx.fillRect(x, y, w, h);
  const scale = Math.min(1, h / 125);
  if (facade === 'lane') {
    dot(ctx, x + w * .72, y + h * .24, h * .17, '#f6dda5');
    shape(ctx, [[x, y+h*.71], [x+w*.16,y+h*.43], [x+w*.37,y+h*.32], [x+w*.63,y+h*.58],
      [x+w*.83,y+h*.45], [x+w,y+h*.57], [x+w,y+h], [x,y+h]], m.distance);
    const widths = [.13, .16, .13, .18, .15];
    for (const [i, frac] of widths.entries()) {
      const house = x + w * (.048 + i * .184);
      const a = w * frac;
      const wall = y + h * (.53 + i % 2 * .052);
      const floor = y + h - 12 * scale;
      box(ctx, house, wall, a, floor - wall, 2, i % 2 ? '#f2d6a1' : '#f9e6bd');
      shape(ctx, [[house - 4, wall + 2], [house + a * .5, wall - h * .14], [house + a + 5, wall + 2]], m.roofs);
      for (let j = 0; j < 2; j++) {
        box(ctx, house + a * (.18 + j * .42), wall + 7 * scale, a * .17, Math.min(16, h * .19), 2,
          won ? m.light : (i + j) % 3 === 0 ? '#d6a761' : m.rim);
      }
    }
    ctx.fillStyle = m.rim; ctx.fillRect(x, y + h - 10 * scale, w, 10 * scale);
  } else if (stage) {
    const floor = y + h * .78;
    box(ctx, x + w * .11, y + 6, w * .78, h * .86, 55 * scale, '#edce97', m.rim, 3);
    box(ctx, x + w * .22, y + 13, w * .56, h * .74, 34 * scale, '#f0dcb7', m.shadow, 1);
    for (let i = 0; i < 14; i++) {
      shape(ctx, [[x, floor + i * 2], [x + w, floor + i * 2]], null, i % 3 ? '#b1906d' : m.rim);
      shape(ctx, [[x+w*.14+i*4,y+h*.15], [x+w*.1+i*4,y+h*.72]], null, '#85594140');
    }
    const opening = won ? w * .21 : w * .04;
    for (const side of [-1, 1]) {
      const center = x + w / 2;
      shape(ctx, [[center + side * opening, y + 11], [center + side * w * .42, y + 11],
        [center + side * w * .42, floor], [center + side * opening * .72, floor]], m.roofs, m.rim, 2);
      for (let i = 1; i < 7; i++) {
        const bias = i * w * .015;
        shape(ctx, [[center + side * (opening + bias), y + 12],
          [center + side * (opening * .72 + bias * 1.6), floor]], null, '#5c3027a0', 1.6);
      }
    }
    for (let i = 0; i < 5; i++) dot(ctx, x+w*(.2+i*.15), floor + 4, 4 * scale, won ? m.light : m.shadow);
  } else {
    const pixel = Math.max(3, Math.floor(h / 17));
    const ridgeShape = (route, color) => {
      const step = w / route.length;
      const contour = [[x,y+h]];
      for (const [i, height] of route.entries()) {
        const upper = y + h - height * pixel;
        contour.push([x+i*step, upper], [x+(i+1)*step, upper]);
      }
      shape(ctx, [...contour,[x+w,y+h]], color);
    };
    ridgeShape([2,4,7,9,6,5,8,10,8,5,6,7,6,3,2], '#c5989a');
    ridgeShape([2,2,3,6,7,5,4,2,2,5,6,4,3,2,1], m.distance);
    for (let i = 0; i < 3; i++) {
      const bx = x + w * (.29 + i *.23);
      const by = y + h - pixel * (i === 2 ? 5 : 6);
      box(ctx, bx - pixel, by, pixel * 2, pixel * 3, 0, m.rim);
      box(ctx, bx - pixel, by - pixel, pixel * 2, pixel, 0, won ? m.light : m.frame);
      box(ctx, bx - pixel * .5, by - pixel * 3, pixel, pixel * 2, 0, '#ead5b2');
    }
    for (let i = 0; i < 22; i++) box(ctx, x + w * ((i * 31 % 101) / 101), y + h * ((i * 19 % 55) / 100), 2, 2, 0, '#f7ccac');
  }
  ctx.restore();
}

function surface(ctx, g, m, facade) {
  const { w, h } = g;
  ctx.fillStyle = m.wall;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = m.floor;
  ctx.fillRect(0, g.y + 10, w, h - g.y);
  if (facade === 'stage') {
    ctx.strokeStyle = '#65503425';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 260; i++) {
      const x = (i * 757) % Math.round(w);
      const y = (i * 509) % Math.round(h);
      ctx.moveTo(x, y);
      ctx.lineTo(x + 3 + i % 8, y - i % 3);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const y = g.y + 25 + i * (g.h - g.y) / 7;
    shape(ctx, [[0, y], [w, y]], null, m.line, facade === 'ridge' ? 2 : 1);
  }
  const seam = g.phone ? 12 : g.x;
  const yf = h - 16;
  if (facade === 'ridge') {
    box(ctx, seam, yf - 5, w - seam * 2, 4, 0, m.frame);
    box(ctx, seam, yf - 16, w - seam * 2, 2, 0, m.line);
  } else {
    shape(ctx, [[seam, yf - 7], [w - seam, yf - 7]], null, m.line, 2);
    shape(ctx, [[seam, yf], [w - seam, yf]], null, m.line, 1);
  }
}

function symbol(ctx, x, y, n, size, m, fill) {
  const stroke = m.wires[n];
  if (!n) dot(ctx, x, y, size, fill, stroke, 2);
  else if (n === 1) box(ctx, x - size, y - size, size * 2, size * 2, 2, fill, stroke, 2);
  else shape(ctx, [[x, y-size-2],[x+size+2,y],[x,y+size+2],[x-size-2,y]], fill, stroke, 2);
}

function cable(ctx, x, y, endX, endY, ink, width, square) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  if (square) {
    const run = endX - x;
    ctx.lineTo(x + run * .27, y);
    ctx.lineTo(x + run * .72, endY);
  } else {
    const center = (x + endX) / 2;
    ctx.bezierCurveTo(center, y, center, endY, endX, endY);
  }
  ctx.lineTo(endX, endY);
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.stroke();
}

function cavity(ctx, g, m, square, active, installed, index) {
  const { left, span, rows } = g;
  const x = left + index * span + 1;
  const y = rows[0] - 25;
  const w = span - 2;
  const h = rows[2] - rows[0] + 48;
  box(ctx, x, y, w, h, square ? 0 : 5, active ? m.active : installed ? m.deck : m.idle,
    active ? m.rim : '#00000029', active ? 2 : 1);
  if (active) box(ctx, x + 2, y-5, w - 4, 5, 1, m.frame);
  if (installed) return;
  const cx = x + w / 2;
  for (let i = 0; i < 3; i++) box(ctx, cx-3, rows[i]-3, 6, 6, square ? 0 : 3, m.line);
}

export function paintBench(ctx, g, palette, facade, { board, orders, probes, hint, state, status, labels, lang }) {
  const m = MATERIALS[facade];
  const square = facade === 'ridge';
  const typeface = square ? 'monospace' : facade === 'stage' ? 'Georgia, serif' : 'system-ui, sans-serif';
  surface(ctx, g, m, facade);
  apparatusWindow(ctx, g, m, facade, status === 'won');
  const { x, y, bw, bh, left, right, span, rows } = g;
  const radius = square ? 0 : facade === 'stage' ? 7 : 16;
  box(ctx, x + 2, y + 9, bw, bh + 3, radius, m.shadow);
  box(ctx, x, y, bw, bh, radius, m.frame, m.rim, square ? 4 : 2);
  box(ctx, x + 7, y + 34, bw - 14, bh - 43, radius * .7, m.deck, m.rim, 1.5);
  const screw = square ? 4 : 3;
  for (const sx of [x + 14, x + bw - 14]) {
    for (const sy of [y + 17, y + bh - 15]) {
      dot(ctx, sx, sy, screw + 2, m.rim);
      shape(ctx, [[sx - screw, sy + screw / 2], [sx + screw, sy - screw / 2]], null, m.deck, 1);
    }
  }
  type(ctx, labels.bays, x + 33, y + 18, m.active, 15, lang === 'zh-CN' ? 'sans-serif' : typeface, 'left');
  const lightsX = x + bw - (g.phone ? 148 : 177);
  for (let i = 0; i < state.target; i++) {
    const checked = i < state.receipts.length;
    const passed = checked && state.receipts[i].length === state.boards[i].slots.length &&
      window.GAME_RULES.view.inspect(state.boards[i], state.receipts[i]).every(({ ok }) => ok);
    const shade = checked ? passed ? m.light : '#d8755c' : m.rim;
    dot(ctx, lightsX - (state.target - i - 1) * 15, y + 17, 4, shade, m.active, .9);
  }
  type(ctx, labels.source, left - (g.phone ? 15 : 32), rows[0] - 33, m.dark, 13, typeface);
  const current = state.pieces.length;
  for (const [index] of board.slots.entries()) {
    cavity(ctx, g, m, square, index === current && status === 'playing', index < current, index);
    type(ctx, String(index + 1).padStart(2, '0'), left + (index + .5) * span, rows[0] - 33, m.dark, g.phone ? 12 : 14, typeface);
    const scale = g.phone ? .66 : 1;
    const cx = left + (index + .5) * span;
    const cy = rows[2] + (g.phone ? 20 : 23);
    for (let piece = 0; piece < 3; piece++) {
      if (!(board.slots[index] & (1 << piece))) continue;
      const px = cx + (piece - 1) * 13 * scale;
      const marks = piece === 0 ? [[-4,-2,4,-2],[-4,2,4,2]] :
        piece === 1 ? [[-4,-3,4,1],[-4,1,4,-3],[-4,4,4,4]] :
          [[-4,3,4,-1],[-4,-1,4,3],[-4,-4,4,-4]];
      for (const [ax, ay, bx, by] of marks) shape(ctx,
        [[px + ax * scale, cy + ay * scale], [px + bx * scale, cy + by * scale]], null, m.rim, 1.1);
    }
  }
  const from = left - (g.phone ? 15 : 32);
  const width = g.phone ? 4.5 : 7;
  for (const [lane, signal] of board.source.entries()) {
    cable(ctx, from, rows[lane], left, rows[lane], m.wires[signal], width, square);
    symbol(ctx, from, rows[lane], signal, 10, m, m.active);
    type(ctx, LETTERS[signal], from, rows[lane], m.dark, 13, typeface);
  }
  for (let index = 0; index < current; index++) {
    const start = left + index * span;
    for (const [lane, signal] of orders[index].entries()) {
      const exit = orders[index + 1].indexOf(signal);
      cable(ctx, start, rows[lane], start + span, rows[exit], m.deck, width + 4, square);
      cable(ctx, start, rows[lane], start + span, rows[exit], m.wires[signal], width, square);
    }
  }
  for (const [socket, lane, want] of board.checks) {
    const px = left + socket * span;
    const py = rows[lane];
    const probe = probes.find((row) => row.socket === socket && row.lane === lane);
    const selected = hint?.socket === socket && hint.lane === lane;
    if (selected) dot(ctx, px, py, 18, m.light, m.rim, 1);
    const radius = g.phone ? 9.5 : 12;
    symbol(ctx, px, py, want, radius, m, probe?.ok ? m.light : m.active);
    type(ctx, LETTERS[want], px, py, m.dark, g.phone ? 12 : 15, typeface);
    if (probe) {
      const tx = px + (g.phone ? 12 : 17);
      const ty = py + (g.phone ? 12 : 16);
      dot(ctx, tx, ty, g.phone ? 5 : 7, probe.ok ? m.rim : palette.danger, m.active, 1.3);
      if (probe.ok) shape(ctx, [[tx-3,ty],[tx-1,ty+2],[tx+3,ty-2]], null, m.active, 1.4);
      else {
        shape(ctx, [[tx-2,ty-2],[tx+2,ty+2]], null, m.active, 1.5);
        shape(ctx, [[tx-2,ty+2],[tx+2,ty-2]], null, m.active, 1.5);
      }
    }
  }
  if (status === 'playing') {
    const px = current === board.slots.length ? right : g.currentX;
    ctx.lineCap = square ? 'square' : 'round';
    shape(ctx, [[px,y+bh-12],[px,y+bh+10],[g.controlX,y+bh+10],[g.controlX,g.controlsY+3]], null, m.rim, 5);
    shape(ctx, [[px,y+bh-12],[px,y+bh+10],[g.controlX,y+bh+10],[g.controlX,g.controlsY+3]], null, m.light, 2);
    ctx.lineCap = 'butt';
  }
}

export function paintSignals(ctx, g, palette, facade, time, age, effect, reduced) {
  const m = MATERIALS[facade];
  if (!reduced) {
    const view = windowBox(g);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(view.x, view.y, view.w, view.h, facade === 'ridge' ? 0 : 9);
    ctx.clip();
    const pixel = facade === 'ridge' ? 4 : 1;
    const span = view.w / 5;
    for (let i = 0; i < 5; i++) {
      const offset = Math.round((span * (.50 + .40 * Math.sin(time * 1.34 + i * 2.21))) / pixel) * pixel;
      const beam = view.x + i * span + offset;
      ctx.globalAlpha = .21;
      shape(ctx, [[beam - 19,view.y], [beam+11,view.y], [beam+34,view.y+view.h], [beam-10,view.y+view.h]], m.light);
      ctx.globalAlpha = .83;
      box(ctx, view.x + i * span + offset, view.y + view.h * (.28 + (i % 3) * .18), 5, 3, 1, m.light);
    }
    ctx.restore();
    // Low-voltage tracer pulses are separate from the deterministic wiring and its probe state.
    for (let lane = 0; lane < 3; lane++) {
      const x = g.left - 15 + ((time * 33 + lane * 13) % 24);
      box(ctx, x-3, g.rows[lane]-2, 8, 4, 2, m.light);
    }
  }
  if (!effect || age > 1080 || reduced) return;
  const fraction = Math.max(0, age) / 1080;
  const atTest = effect.id === 'test';
  const anchor = atTest ? g.left + g.span * (.16 + fraction * (g.right - g.left) / g.span) : g.currentX;
  const color = effect.ok ? m.light : palette.danger;
  const cy = g.rows[1];
  ctx.save();
  ctx.globalAlpha = .85 - fraction * .43;
  const sweep = 10 + (facade === 'ridge' ? Math.floor(fraction * 11) * 4 : fraction * 44);
  for (const [i, row] of g.rows.entries()) {
    const px = anchor - (atTest ? i * 16 : 10) + (atTest ? 0 : Math.sin(fraction * 6 + i) * 28);
    const py = row - 10 + (atTest ? 0 : sweep * .38);
    if (facade === 'ridge') box(ctx, px, py, 8, 7, 0, color);
    else dot(ctx, px, py, atTest ? 5 : 6 + fraction * 4, color);
  }
  box(ctx, anchor - sweep, cy - 64 - fraction * 19, sweep * 2, 129 + fraction * 38,
    facade === 'ridge' ? 0 : 6, null, color, 2);
  ctx.restore();
}

export function plugIcon(index) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 34 24');
  svg.setAttribute('aria-hidden', 'true');
  const tracks = [
    ['M2 5H32', 'M2 12H32', 'M2 19H32'],
    ['M2 5H8L26 12H32', 'M2 12H8L26 5H32', 'M2 19H32'],
    ['M2 5H32', 'M2 12H8L26 19H32', 'M2 19H8L26 12H32'],
  ];
  for (const line of tracks[index]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', line);
    svg.append(path);
  }
  return svg;
}

export function paintTester(ctx, g, facade, time, age, effect, reduced, status) {
  const m = MATERIALS[facade];
  const view = windowBox(g);
  const pixel = facade === 'ridge';
  const size = g.short ? 34 : g.phone ? 44 : 56;
  const x = view.x + view.w - size * .60;
  const feet = view.y + view.h - 2;
  const acting = !!effect && age < 1020;
  const bright = status === 'won' || acting && effect.ok;
  const worried = status === 'lost' || acting && !effect.ok;
  const lift = reduced || !acting ? 0 : Math.sin(Math.min(1, age / 360) * Math.PI) * size * .12;
  const top = feet - size + 5 - lift;
  const width = size * .76;
  ctx.save();
  ctx.globalAlpha = .27;
  box(ctx, x - size * .47, feet - 2, size * .94, 6, 2, m.rim);
  ctx.restore();
  for (const side of [-1, 1]) {
    box(ctx, x + side * size * .21 - 4, feet - 10, 8, 10, pixel ? 0 : 3, m.dark);
  }
  shape(ctx, [[x - 2, top + 3], [x - 2, top - 6]], null, m.dark, 2);
  dot(ctx, x - 2, top - 7, pixel ? 3 : 4, bright ? m.light : m.active, m.dark, 1.2);
  box(ctx, x - width / 2, top, width, feet - 6 - top, pixel ? 1 : size * .16, m.frame, m.dark, 2);
  const face = { left: x - width * .35, top: top + 6, right: x + width * .35, bottom: feet - 13 };
  box(ctx, face.left, face.top, face.right - face.left, face.bottom - face.top,
    pixel ? 0 : size * .105, bright ? m.light : m.active, m.dark, 1.5);
  const blink = !reduced && !acting && time % 3.4 > 3.20;
  const eyeY = top + size * .33;
  for (const side of [-1, 1]) {
    const px = x + side * size * .12;
    if (pixel) box(ctx, px - 2, eyeY - 2, 4, blink ? 1 : 5, 0, m.dark);
    else if (blink) shape(ctx, [[px-3,eyeY],[px+3,eyeY]], null, m.dark, 1.6);
    else dot(ctx, px, eyeY, 2.2, m.dark);
  }
  const mouth = eyeY + size * .16;
  shape(ctx, [[x-4,mouth], [x,mouth + (worried ? -2 : bright ? 2.5 : 0)], [x+4,mouth]], null, m.dark, 1.5);
  return {
    id: 'tester', kind: 'actor', face, height: size,
    bounds: { left: x - width / 2, top: top - 11, right: x + width / 2, bottom: feet },
    root: { x, y: feet }, contact: { point: { x, y: feet }, surface: { x, y: view.y + view.h } },
    pose: worried ? 'warn' : bright ? 'light' : blink ? 'blink' : 'idle',
  };
}
