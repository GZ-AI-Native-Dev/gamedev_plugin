import { line, oval, poly, rect, seeded } from './draw.js';

const TAU = 2 * Math.PI;
const roles = 'sky surface ink accent on-accent danger success mid night ground'.split(' ');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const blend = (a, b, weight) => {
  const channels = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const from = channels(a), to = channels(b);
  return '#' + from.map((n, i) => Math.round(n + weight * (to[i] - n)).toString(16).padStart(2, '0')).join('');
};

function plate(c, x, y, w, h, fill, outline, radius = 10, width = 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
  if (!outline) return;
  c.strokeStyle = outline;
  c.lineWidth = width;
  c.stroke();
}

function geometry(w, h, dpr) {
  const phone = w < 680;
  const x = w / 2;
  const faceW = Math.min(w - (phone ? 40 : 104), 780);
  const top = h * (phone ? .29 : .28);
  const bottom = h * (phone ? .68 : .69);
  const pivot = top + (bottom - top) * .20;
  const radius = (bottom - top) * .49;
  return { w, h, phone, dpr, x, faceW, top, bottom, pivot, radius,
    faceX: x - faceW / 2, gaugeY: bottom - (phone ? 17 : 21),
    control: { x, y: h * .825 }, signal: h * .756,
    wait: { x: phone ? x + faceW * .38 : x + 176, y: h * .825 },
    receiptY: h * (phone ? .927 : .928),
  };
}

function tree(c, x, y, size, color, shade) {
  oval(c, x + size * .2, y + size * .24, size * 1.15, size * .24, shade);
  line(c, [[x, y], [x, y - size * 1.2]], shade, Math.max(2, size * .17));
  oval(c, x, y - size, size * .77, size * .90, color);
  oval(c, x - .38 * size, y - .79 * size, size * .61, size * .59, color);
  oval(c, x + .49 * size, y - .88 * size, size * .49, size * .62, color);
}

function orchard(c, g, p) {
  const { w, h, x } = g;
  rect(c, 0, 0, w, h, p.sky);
  oval(c, w * .82, h * .22, h * .081, h * .081, blend(p.surface, p.ground, .55));
  const hills = [
    [h * .37, h * .068, 210, blend(p.sky, p.mid, .47)],
    [h * .41, h * .074, 300, blend(p.ground, p.mid, .54)],
    [h * .51, h * .082, 400, blend(p.ground, p.accent, .35)],
  ];
  for (const [y, height, period, color] of hills) {
    const edge = Array.from({ length: Math.ceil(w / 16) + 1 }, (_, i) =>
      [i * 16, y + Math.sin(i * 16 / period * Math.PI) * height + Math.sin(i * .15) * height * .3]);
    poly(c, [...edge, [w, h], [0, h]], color);
  }
  for (let row = 0; row < 6; row++) {
    const y = h * (.55 + row * .071);
    const offset = h * (.03 + row * .012);
    c.beginPath();
    c.moveTo(0, y + offset);
    c.bezierCurveTo(w * .23, y - offset, w * .72, y + offset, w, y - offset);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fillStyle = blend(p.ground, p.night, .18 + row * .053);
    c.fill();
    for (let i = 0; i < 24; i++) {
      const px = i / 23 * w + (row % 2) * 14;
      const yy = y + offset * Math.cos(px / w * Math.PI) * .55 + seeded(i + row * 23) * 18;
      const s = (7 + row * 1.7) * (.62 + seeded(i * 5 + row) * .6);
      tree(c, px, yy, s, blend(p.accent, p.ground, .23 + seeded(i + 9) * .16), blend(p.night, p.ground, .45));
    }
  }
  const earth = blend(p.accent, p.night, .43);
  poly(c, [[0,h*.86],[x-w*.38,h*.80],[x+w*.37,h*.79],[w,h*.86],[w,h],[0,h]], earth);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const px = x + side * (g.faceW * .53 + i * 41);
      tree(c, px, h * (.825 + i * .024), 26 + i * 5, blend(p.accent, p.night, i * .095), p.night);
    }
    const roofX = x + side * (g.faceW * .59 + 34);
    const roofY = h * (.53 + (side > 0 ? .045 : 0));
    const size = side > 0 ? 54 : 40;
    rect(c, roofX - size / 2, roofY, size, size * .66, p.surface, 3);
    poly(c, [[roofX - size * .63, roofY+3], [roofX, roofY - size * .58],
      [roofX + size * .63, roofY + 3]], p.danger);
    rect(c, roofX - 5, roofY + size * .22, 10, size * .44, p.night, 2);
  }
  // Broad path lines converge on the station.
  for (const dx of [-1, 1]) line(c, [[x+dx*22,h*.71],[x+dx*44,h*.79],[x+dx*w*.29,h]],
    blend(p.ground, earth, .45), 2);
}

function dotTile(c, x, y, w, h, step, dot, color) {
  c.fillStyle = color;
  for (let i = 0; i < h / step; i++) {
    for (let j = 0; j < w / step; j++) {
      c.fillRect(x + j * step + (i % 2) * step * .46, y + i * step, dot, dot);
    }
  }
}

function studio(c, g, p) {
  const { w, h, x, faceW, top, bottom } = g;
  rect(c, 0, 0, w, h, p.night);
  const bright = blend(p.mid, p.surface, .56);
  const dark = blend(p.mid, p.ink, .64);
  for (const side of [-1, 1]) {
    poly(c, [[x + side * faceW * .54, top - 27], [x + side * w * .51, top - 86],
      [x + side * w * .51, h * .85], [x + side * faceW * .54, bottom + 6]], dark);
    for (let i = 0; i < 12; i++) {
      const ix = faceW * .54 + i / 12 * (w / 2 - faceW * .54);
      line(c, [[x + side * ix, top - 24 - i * 4], [x + side * (ix + side * i), bottom + 35 + i * 6]], p.night, 1.5);
    }
    const spotX = x + side * faceW * .435;
    poly(c, [[spotX, top - 24],[x + side * faceW * .27,bottom-30],[x + side * faceW * .60,bottom-30]], dark);
    plate(c, spotX - 13, top - 12, 26, 20, bright, p.ink, 0, 3);
  }
  rect(c, 0, bottom + 16, w, h - bottom, p.night);
  for (let i = 0; i < 7; i++) {
    const y = bottom + 20 + i * i * 5;
    line(c, [[0, y], [w, y]], dark, 1);
  }
  for (let i = -7; i <= 7; i++) line(c, [[x + i * 30, bottom + 20], [x + i * 100, h]], dark, 1);
  for (const side of [-1, 1]) {
    const boothX = x + side * (faceW * .55 + 93);
    plate(c, boothX - 49, h * .50, 98, h * .18, p.ink, bright, 2, 3);
    dotTile(c, boothX - 38, h * .58, 73, 44, 7, 2, p.mid);
    line(c, [[boothX - 20, h * .54], [boothX + 23, h * .54]], p.surface, 4);
  }
}

function switchBay(c, g, p) {
  const { w, h, x, faceW, top, bottom } = g;
  rect(c, 0, 0, w, h, p.sky);
  poly(c, [[0, top + 47], [w, top - 54], [w, h*.65], [0, h*.79]], p.ground, p.ink, 5);
  poly(c, [[0, h*.69], [w, h*.58], [w,h], [0,h]], p.mid, p.ink, 5);
  const stack = Math.max(88, (w - faceW) * .32);
  for (const side of [-1, 1]) {
    const boxX = x + side * (faceW / 2 + stack * .53);
    plate(c, boxX - stack / 2, top + 16, stack, bottom - top + 38, p.sky, p.ink, 1, 5);
    for (let i = 0; i < 4; i++) {
      const y = top + 33 + i * ((bottom - top - 28) / 4);
      plate(c, boxX - stack * .37, y, stack * .74, (bottom - top - 46) / 4, i % 2 ? p.ground : p.surface, p.ink, 0, 3);
      dotTile(c, boxX - stack * .3, y + 10, stack * .56, 13, 8, 3, p.ink);
    }
  }
  for (let i = 0; i < 8; i++) {
    const y = h * (.756 + i * .031);
    line(c, [[0, y + 33], [w, y - 2]], i % 3 ? p.ink : p.accent, i % 3 ? 2 : 4);
  }
}

function equipment(c, g, p, device, render, color) {
  const { x, top, bottom, faceX, faceW, gaugeY, pivot } = g;
  const shell = render === 'vector' ? blend(p.accent, p.night, .32) : p.ink;
  const rim = render === 'dither' ? p.mid : color.trim;
  const inset = device === 'lantern' ? blend(p.sky, p.ground, .76) : p.night;
  const radius = render === 'vector' ? 20 : 1;
  const wire = render === 'vector' ? blend(p.mid, p.night, .5) : p.ink;
  const bodyHeight = bottom - top + 12;
  const footY = g.h * .885;
  const footX = faceW * .45;
  for (const sign of [-1, 1]) {
    const post = x + sign * footX;
    line(c, [[post, top + 15], [post, footY - 13], [post + sign * faceW * .059, footY - 13]], wire, 14);
    line(c, [[post, bottom - 20], [post - sign * faceW * .106, footY - 13]], wire, 7);
    plate(c, post - 18, footY - 11, 36, 11, shell, rim, radius / 3, 2);
  }
  plate(c, faceX + 7, top + 12, faceW, bodyHeight, shell, p.ink, radius, 3);
  plate(c, faceX, top, faceW, bodyHeight, shell, rim, radius, render === 'comic' ? 5 : 3);
  plate(c, faceX + 13, top + 13, faceW - 26, bodyHeight - 25, inset, p.ink, radius * .68, 2);
  if (device === 'lantern') orchardWindow(c, g, p, color);
  if (device === 'camera') {
    const vx = x - faceW * .31, vy = pivot + 3;
    plate(c, vx, vy, faceW * .62, gaugeY - vy - 22, blend(p.ink, p.mid, .32), p.mid, 0, 2);
    for (const [px, dx] of [[vx,1], [x+faceW*.31,-1]]) {
      for (const [py, dy] of [[vy,1], [gaugeY-22,-1]]) line(c, [[px+dx*20,py],[px,py],[px,py+dy*19]], p.surface, 3);
    }
    dotTile(c, vx + 10, gaugeY - 39, faceW * .62 - 19, 10, 6, 2, p.mid);
  }
  if (render === 'comic') {
    dotTile(c, faceX + 20, top + 16, faceW - 46, 22, 8, 2, blend(p.mid,p.ground,.44));
  }
  for (const sx of [faceX+22, faceX+faceW-22]) {
    for (const sy of [top+22,bottom-10]) {
      oval(c, sx, sy, 4.8, 4.8, rim);
      line(c, [[sx-2,sy+1],[sx+2,sy-1]], p.ink, 1.4);
    }
  }
  const cradleW = g.phone ? 182 : 200;
  plate(c, x - cradleW / 2, g.control.y - 37, cradleW, 74, shell, rim, radius * .8, 3);
  plate(c, g.wait.x - 39, g.wait.y - 28, 78, 56, shell, rim, radius * .8, 2);
  const stringY = g.receiptY - 11;
  c.beginPath();
  c.moveTo(x - faceW * .47, stringY - 11);
  c.quadraticCurveTo(x, stringY + 17, x + faceW * .47, stringY - 11);
  c.lineWidth = 2.5;
  c.strokeStyle = render === 'dither' ? p.mid : shell;
  c.stroke();
}

function orchardWindow(c, g, p, color) {
  const { x, faceX, faceW, top, pivot, gaugeY } = g;
  const greenhouse = blend(p.ground, p.surface, .48);
  const above = blend(p.ground, p.accent, .28);
  const site = blend(p.ground, p.accent, .47);
  const left = faceX + 15, right = faceX + faceW - 15;
  poly(c, [[left,pivot+41],[x-faceW*.24,pivot+15],[x+faceW*.24,pivot+40],[right,pivot+6],
    [right,gaugeY-19],[left,gaugeY-19]], greenhouse);
  poly(c, [[left,pivot+111],[x-faceW*.29,pivot+76],[x+faceW*.19,pivot+110],[right,pivot+65],
    [right,gaugeY-19],[left,gaugeY-19]], blend(greenhouse,p.ground,.51));
  for (const side of [-1,1]) {
    for (let i = 0; i < 3; i++) {
      const px = x + side * faceW * (.269 + .064*i);
      tree(c, px, gaugeY - 78 + i * 15, (g.phone ? 11 : 17) + i * 3, above, site);
    }
    const postX = x + side * faceW * .40;
    const lower = pivot + (g.phone ? 64 : 94);
    poly(c, [[postX-7,top+15],[postX+7,top+15],[postX+7,gaugeY-19],[postX-7,gaugeY-19]],
      blend(color.trim,p.ground,.50), color.trim, 1.7);
    line(c, [[postX+side*5,lower],[postX-side*faceW*.116,pivot-18]], color.trim, 8);
  }
  plate(c, x - faceW*.43, pivot - 25, faceW*.86, 16, color.trim, blend(p.accent,color.trim,.58), 6, 1.6);
  for (const step of [.22,.4,.6,.77]) {
    const px = x - faceW*.43 + faceW*.86*step;
    line(c, [[px,pivot-20],[px+7,pivot-20],[px+10,pivot-15]], blend(p.accent,color.trim,.53), 1.4);
  }
}

function keeper(c, g, p, age, receipt, reduced) {
  if (g.phone) return;
  const x = g.faceX - Math.min(66, g.faceX * .32);
  const y = g.control.y + 43;
  const skin = blend(p.sky, p.danger, .38);
  const coat = blend(p.night, p.mid, .29);
  const motion = !reduced && receipt ? Math.sin(Math.min(1, age / 690) * Math.PI) : 0;
  oval(c, x+8,y+6,39,8,blend(p.night,p.accent,.32));
  line(c, [[x-12,y-31],[x-16,y-3],[x-5,y-3]], p.night, 11);
  line(c, [[x+4,y-27],[x+11,y],[x+23,y]], p.night, 12);
  poly(c, [[x-13,y-84],[x+10,y-81],[x+18,y-36],[x+11,y-26],[x-19,y-26],[x-23,y-57]], coat, p.night, 2);
  oval(c,x+2,y-92,14,16,skin);
  poly(c, [[x-16,y-94],[x-12,y-110],[x+6,y-115],[x+16,y-104],[x+17,y-96]],
    p.accent,p.night,2);
  line(c, [[x-16,y-96],[x+22,y-96]], p.night, 5);
  line(c, [[x-15,y-80],[x+15,y-80],[x+7,y-61]], blend(p.danger, p.sky, .24), 8);
  line(c, [[x+9,y-74],[x+19,y-57+motion*7],[x+35+motion*6,y-70-motion*12]], coat, 10);
  oval(c,x+35+motion*6,y-70-motion*12,5,6,skin);
  const crateX = g.faceX + g.faceW + Math.min(64,g.faceX*.30);
  plate(c, crateX-28,y-37,62,38,blend(p.danger, p.ground, .53),p.night,3,2.5);
  line(c, [[crateX-22,y-23],[crateX+28,y-23]], p.night, 2);
  line(c, [[crateX-22,y-9],[crateX+28,y-9]], p.night, 2);
  shapeLantern(c, crateX-7,y-53,18,blend(p.sky,p.danger,.19),blend(p.ground,p.danger,.35),p.night);
}

function shapeLantern(c, x, y, s, body, rim, ink) {
  poly(c, [[x-s*.54,y-s*.55],[x+s*.54,y-s*.55],[x+s*.66,y-s*.29],
    [x+s*.59,y+s*.48],[x+s*.34,y+s*.65],[x-s*.34,y+s*.65],[x-s*.59,y+s*.48],
    [x-s*.66,y-s*.29]], body, ink, Math.max(1, s * .09));
  line(c, [[x-s*.5,y-s*.29],[x+s*.5,y-s*.29]], rim, Math.max(1, s * .08));
  line(c, [[x-s*.47,y+s*.39],[x+s*.47,y+s*.39]], rim, Math.max(1, s * .08));
  line(c, [[x,y-s*.25],[x,y+s*.35]], rim, Math.max(1, s * .075));
  plate(c, x-s*.47, y-s*.63, s*.94, s*.16, ink, null, 2);
}

function receipts(c, g, p, S, config, color, device) {
  const spacing = g.faceW * .90 / config.rounds;
  for (let i = 0; i < config.rounds; i++) {
    const x = g.x + (i - (config.rounds - 1) / 2) * spacing;
    const y = g.receiptY - spacing * Math.pow((i - (config.rounds - 1) / 2) / (config.rounds / 2), 2) * .52;
    const past = S.history[i];
    const material = past ? (past.ok ? color.hit : color.miss) : color.dim;
    if (device === 'lantern') shapeLantern(c, x, y, spacing * .61, material, color.trim, p.night);
    else {
      plate(c, x - spacing*.4, y - spacing*.51, spacing*.8, spacing*1.1, color.dim, color.trim, 1, 1.4);
      plate(c, x - spacing*.27, y - spacing*.28, spacing*.54, spacing*.61, material, null, 0);
      if (past?.ok) line(c, [[x-spacing*.15,y+1],[x-spacing*.02,y+spacing*.12],[x+spacing*.19,y-spacing*.14]], p.ink, 1.1);
    }
  }
}

function pointer(c, x, y, size, body, border) {
  poly(c, [[x,y+size*.8],[x-size*.61,y-.32*size],[x-size*.42,y-.72*size],
    [x+size*.42,y-.72*size],[x+size*.61,y-.32*size]], body, border, 2);
}

function gauge(c, g, p, S, active, color, frac) {
  const { x, gaugeY: y, faceW } = g;
  const { half, lead, period } = S.cue;
  const span = S.round < 2 ? 7 : period / 2;
  const step = faceW * .37 / span;
  const r = faceW * .375;
  const cueWidth = (2 * half + 1) * step;
  const pos = clamp(S.tick - lead + frac - .4, -span, span);
  plate(c, x - r - 11, y - 16, 2*r + 22, 29, color.board, color.trim, 4, 1.5);
  rect(c, x - r, y - 3, r * 2, 6, color.dim, 2);
  rect(c, x - cueWidth/2, y - 6, cueWidth, 12, color.hit, 2);
  for (let i = -span; i <= span; i += 2) {
    const at = x + step * i;
    line(c, [[at,y+7],[at,y+10]], color.trim, 1.3);
  }
  poly(c, [[x,y-11],[x+4,y-6],[x,y-1],[x-4,y-6]], color.trim);
  pointer(c, x + pos*step, y - 12, 10, active ? color.hit : color.pointer, p.ink);
}

function wave(c, g, p, S, phase, active, color) {
  const { x, faceW, top, gaugeY } = g;
  const y = (top + gaugeY) / 2 + 2;
  const width = faceW * .38;
  const height = (gaugeY - top) * .27;
  const left = x - width, right = x + width;
  plate(c, left - 10, y-height-19, right-left+20, height*2+38, p.night, color.trim, 3, 2);
  for (let i = -6; i <= 6; i++) {
    const px = x + width*i/6;
    line(c, [[px,y-height-9],[px,y+height+9]], p.mid, 1);
  }
  for (let i = -2; i <= 2; i++) line(c, [[left,y+i*height/2],[right,y+i*height/2]], i ? p.mid : color.trim, i ? 1 : 2);
  const cueWidth = width * 2 * (S.cue.half + .55) / S.cue.period;
  c.save();
  c.globalAlpha = active ? .32 : .16;
  rect(c, x-cueWidth, y-height-9, cueWidth*2, height*2+18, color.hit);
  c.restore();
  const direction = S.cue.anchor === 0 ? 1 : -1;
  const nodes = Array.from({ length: 65 }, (_, i) => [left + (right-left)*i/64, y - direction * Math.sin((i/64 - .5) * TAU) * height]);
  line(c, nodes, color.pointer, 3);
  const px = x + clamp((phase - S.cue.anchor) / S.cue.period, -.48, .48) * width * 2;
  const py = y - Math.sin(phase / S.cue.period * TAU) * height;
  oval(c, px, py, 10, 10, active ? color.hit : color.trim);
  oval(c, px, py, 3.5, 3.5, p.night);
  return [px, py];
}

function swing(c, g, p, S, phase, active, color, device) {
  const { x, pivot, radius, phone, faceW } = g;
  const maxAngle = Math.min(.84, Math.asin(Math.min(.9, faceW * .30 / radius)));
  const point = (angle, length = radius) => [x + Math.sin(angle) * length, pivot + Math.cos(angle) * length];
  const angleAt = (tick) => Math.sin(tick / S.cue.period * TAU) * maxAngle;
  const angle = angleAt(phase);
  const [bx, by] = point(angle);
  const scale = phone ? 39 : 59;
  const curve = Array.from({length: 27}, (_, i) => point(maxAngle*(i/13-1), radius + scale*.93));
  line(c, curve, color.dim, 2);
  const edge = S.cue.half + .55;
  const guide = Array.from({length: 15}, (_, i) =>
    point(angleAt(S.cue.anchor + edge * (i/7-1)), radius + scale*.93));
  line(c, guide, device === 'camera' ? color.trim : color.marker, active ? 8 : 5);

  const target = angleAt(S.cue.anchor);
  const [mx, my] = point(target, radius + scale * 1.14);
  poly(c, [[mx, my-7], [mx+7, my], [mx, my+7], [mx-7, my]], color.marker, p.ink, 1.6);
  if (device === 'lantern') {
    line(c, [[mx + 14, my], [mx + 29, my], [mx + 24, my-5]], p.accent, 2.5);
  }
  line(c, [[x-4,pivot], [bx-4,by-scale*.51]], color.trim, 4);
  line(c, [[x+5,pivot], [bx+4,by-scale*.51]], p.ink, 4);
  oval(c, x, pivot, phone ? 12 : 15, phone ? 12 : 15, color.trim);
  oval(c, x, pivot, 5, 5, p.ink);
  if (device === 'lantern') {
    if (active) {
      c.save();
      c.globalAlpha = .28;
      oval(c, bx, by, scale*1.12, scale*1.02, color.hit);
      c.restore();
    }
    shapeLantern(c, bx, by, scale, active ? color.hit : color.pointer, color.trim, p.ink);
  } else {
    oval(c, bx, by, scale*.7, scale*.7, color.trim);
    oval(c, bx, by, scale*.61, scale*.61, active ? color.hit : p.night);
    oval(c, bx, by, scale*.38, scale*.38, active ? p.night : color.pointer);
    oval(c, bx-5, by-6, scale*.105, scale*.105, color.trim);
  }
  return [bx, by];
}

function contact(c, g, p, receipt, age, reduced, color, device) {
  if (!receipt || age >= 1170) return;
  const { x, pivot, radius, top, gaugeY } = g;
  const a = (receipt.anchor + receipt.delta) / receipt.period * TAU;
  const ax = device === 'relay' ? x : x + Math.sin(Math.sin(a)*.7) * radius;
  const ay = device === 'relay' ? (top + gaugeY) / 2 : pivot + Math.cos(Math.sin(a)*.7) * radius;
  const tone = receipt.ok ? color.hit : color.miss;
  const progress = reduced ? .35 : age / 1170;
  const size = (receipt.ok ? 39 : 29) + 106 * (1 - (1 - progress) ** 2);
  c.save();
  c.globalAlpha = reduced ? .94 : 1 - progress * .83;
  if (receipt.ok && device === 'camera') {
    for (const u of [-1,1]) for (const v of [-1,1]) {
      line(c, [[ax+size*u,ay+(size-20)*v],[ax+size*u,ay+size*v],[ax+(size-20)*u,ay+size*v]], tone, 4);
    }
  } else {
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * TAU + seeded(i) * .2;
      const d = (receipt.ok ? 1 : .62) * (size + 51 * seeded(i+3));
      const tail = 13 + i % 4 * 3;
      const dx = Math.cos(angle), dy = Math.sin(angle)*.68;
      line(c, [[ax+dx*d,ay+dy*d], [ax+dx*(d+tail),ay+dy*(d+tail)]], tone, reduced ? 4 : 4 - progress*2);
    }
  }
  if (!receipt.ok) {
    const y = ay - 48;
    const lateral = receipt.delta > 0 ? 1 : -1;
    line(c, [[ax-lateral*8,y],[ax+lateral*18,y],[ax+lateral*8,y-9]], tone, 5);
  }
  c.restore();
}

function ambient(c, g, p, time, reduced, color, device) {
  const { x, top, faceW, phone } = g;
  for (let i = 0; i < 6; i++) {
    const at = x + (i - 2.5) * faceW * .151;
    const cycle = i * TAU / 6 + time * TAU;
    const pulse = reduced ? .46 : .50 + .50 * Math.sin(cycle);
    const y = top + (device === 'lantern' ? 39 : 53);
    const width = faceW * (phone ? .065 : .054);
    const fill = blend(device === 'lantern' ? p.ground : p.night, color.trim, .22 + .73 * pulse);
    if (device === 'lantern') {
      // The suspended glass washes light across the inside of the timber canopy.
      oval(c, at, y, width * .68, phone ? 13 : 22, fill);
      line(c, [[at,y-15],[at,y-6]], color.trim, 1.4);
      oval(c, at, y + 2, 5 + pulse * 3, 5 + pulse * 3, color.pointer);
    } else {
      plate(c, at - width / 2, y - 9, width, 20, fill, color.trim, 2, 1);
      rect(c, at - width*.35, y-3, width*.70*pulse, 6, color.pointer, 1);
    }
  }
  for (const [i, side] of [-1, 1].entries()) {
    const px = x + side * faceW * .426;
    const py = (top + g.gaugeY) * .5 + (phone ? 8 : 20);
    const pulse = reduced ? .42 : .48 + .48 * Math.sin(time * TAU + i * 1.6 + .75);
    const radius = phone ? 12 : 30;
    c.save();
    c.globalAlpha = .25 + .56 * pulse;
    if (device === 'lantern') oval(c, px, py, radius*.84, radius * 1.2, color.pointer);
    else rect(c, px-radius*.62, py-radius*.75, radius*1.24, radius*1.5, color.trim, 1);
    c.restore();
  }
}

export function mountScene(canvas, { device, pack }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const background = document.createElement('canvas');
  const cached = background.getContext('2d', { alpha: false });
  const tokens = getComputedStyle(document.documentElement);
  const p = Object.fromEntries(roles.map((role) => [role, tokens.getPropertyValue('--ga-' + role).trim()]));
  const render = ({ 'flat-vector':'vector', 'monochrome-dither':'dither', 'bold-comic':'comic' })[pack];
  const colors = {
    vector: { hit: blend(p.surface, p.danger, .27), miss: p.danger, dim: blend(p.accent, p.ground, .37),
      trim: blend(p.ground, p.danger, .34), pointer: p.surface, board: blend(p.night, p.accent, .46), marker: p.accent },
    dither: { hit: p.surface, miss: p.mid, dim: blend(p.ink, p.mid, .33), trim: blend(p.mid, p.surface, .51),
      pointer: p.ground, board: blend(p.ink, p.mid, .23), marker: p.surface },
    comic: { hit: p.surface, miss: blend(p.danger, p.ground, .48), dim: blend(p.mid, p.ground, .26), trim: p.ground,
      pointer: blend(p.surface, p['on-accent'], .3), board: blend(p.ink, p.mid, .55), marker: p.surface },
  }[render];
  const drawBackground = ({ lantern: orchard, camera: studio, relay: switchBay })[device];
  let g;
  let witness;

  function resize() {
    const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
    if (g?.w === w && g.h === h && g.dpr === dpr) return g;
    g = geometry(w, h, dpr);
    canvas.width = background.width = Math.round(w * dpr);
    canvas.height = background.height = Math.round(h * dpr);
    cached.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground(cached, g, p);
    equipment(cached, g, p, device, render, colors);
    return g;
  }

  function paint({ S, config, status, time, age, recovering, receipt, fraction, reduced }) {
    ctx.setTransform(1,0,0,1,0,0);
    ctx.drawImage(background,0,0);
    ctx.setTransform(g.dpr,0,0,g.dpr,0,0);
    const delta = S.tick - S.cue.lead;
    const moving = status === 'playing' && S.round >= 2 && !recovering;
    const actualFraction = moving ? fraction : 0;
    const pos = S.cue.anchor + delta + actualFraction;
    const active = status === 'playing' && Math.abs(delta) <= S.cue.half;
    ambient(ctx, g, p, reduced ? 0 : time, reduced, colors, device);
    if (device === 'lantern') keeper(ctx, g, p, age, receipt, reduced);
    const [bx, by] = device === 'relay' ? wave(ctx, g, p, S, pos, active, colors)
      : swing(ctx, g, p, S, pos, active, colors, device);
    const diameter = device === 'relay' ? 20 : g.phone ? 52 : 77;
    const bounds = { x: bx - diameter / 2, y: by - diameter / 2, width: diameter, height: diameter };
    // The swing hangs from its fixed pin. The trace scanner moves within its fixed housing.
    const pivot = { x: g.x, y: device === 'relay' ? (g.top + g.gaugeY) / 2 + 2 : g.pivot };
    witness = { scene: device, subjects: [{ id: 'instrument', kind: 'actor', layer: canvas, bounds, face: bounds,
      root: pivot, height: diameter, contact: { point: pivot, surface: pivot } }] };
    gauge(ctx, g, p, S, active, colors, actualFraction);
    receipts(ctx, g, p, S, config, colors, device);
    contact(ctx, g, p, receipt, reduced && (S.round < 2 || recovering) ? 150 : age, reduced, colors, device);
  }

  function paintReceipt(element, S) {
    const { width, height } = element.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    element.width = Math.round(width * g.dpr);
    element.height = Math.round(height * g.dpr);
    const c = element.getContext('2d');
    c.scale(g.dpr, g.dpr);
    const midpoint = height / 2;
    const step = (width - 22) / S.history.length;
    plate(c, 1, 1, width - 2, height - 2, colors.board, p.ink, 3, 2);
    line(c, [[11,midpoint],[width-11,midpoint]], colors.trim, 1.4);
    for (const [i, { ok, delta, period }] of S.history.entries()) {
      const x = 11 + step * i + step / 2;
      const bar = Math.max(4, Math.abs(delta) / (period / 2) * midpoint * .86);
      const floor = delta < 0 ? midpoint : midpoint - bar;
      rect(c, x - step*.31, floor, step*.62, bar, ok ? colors.hit : colors.miss, 1);
      if (delta === 0) oval(c, x, midpoint-8, Math.min(2.6, step*.2), 2.6, colors.hit);
    }
  }

  return { resize, paint, paintReceipt, stage: () => witness };
}

