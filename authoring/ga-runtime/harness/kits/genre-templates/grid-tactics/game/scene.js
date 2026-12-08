import { line, oval, poly, rect, seeded } from './draw.js';
import style from './art-settings.js';

const { column, row, width, height, destinations, firstObstruction, spread } = window.GAME_RULES.geometry;
export const clock = false;
export const quotaKey = 'quotaSurvey';
export const roundKey = 'surveyRound';
export const winKey = 'surveyWon';
export const lossKey = 'surveyMiss';
export const opening = () => '';

let preview = null;
let cache;
let posed;
let slip;
window.__GA_ART_STAGE__ = () => posed?.stage;
window.__GA_LIFE__ = () => posed?.life;

function field({ w, h, phone }) {
  const tile = Math.max(19, Math.floor(Math.min(phone ? (w - 30) / width : (w - 320) / width, h * .59 / height, 88)));
  const boardW = tile * width, boardH = tile * height;
  const x = Math.round((w - boardW) / 2);
  const y = Math.round(phone ? Math.min(Math.max(198, h * .279), h - boardH - 112) : (h - boardH) * .62);
  const point = (cell) => [x + (column(cell) + .5) * tile, y + (row(cell) + .5) * tile];
  return { x, y, tile, point, boardW, boardH, w, h, phone, right: x + boardW, bottom: y + boardH };
}

export function view({ S, layout, status, t, button, label, legal, tutorial }) {
  preview = null;
  const f = field(layout);
  document.querySelector('#news').style.top = f.phone ? (f.bottom + 100) + 'px' : '';
  const edge = t('subtitle');
  label(edge, { x: f.phone ? f.x + 2 : f.x - 25, y: f.phone ? f.y - 24 : f.y + 23 },
    { style: 'site-slip', attrs: { 'data-ga-copy': 'subtitle' } });

  if (status !== 'playing') {
    const tally = [t('siteResults'), t('finishedCount', S), t('failedCount', S)].join(' · ');
    document.querySelector('#site-results').setAttribute('aria-label', tally);
    return;
  }
  const unit = ['A', 'B'][S.part];
  const center = f.x + f.boardW / 2;
  const commandY = f.phone ? f.bottom + 44 : f.bottom + 48;
  const occluded = S.team.some((cell) => firstObstruction(S.board, cell, S.clearance).cell >= 0);
  const angular = spread(S.team, S.board.marker) >= S.minimum;
  const hint = S.part < 2 ? t('drive', { unit }) : t(occluded ? 'blockedPair' : angular ? 'readyPair' : 'nearPair');
  label(hint, { x: f.phone ? f.x : center, y: commandY }, { style: 'dispatch' });
  if (S.part < 2) {
    const choices = destinations(S.board, S.team, S.part);
    for (const [id, cell] of Object.entries(choices)) {
      if (!legal.has(id)) continue;
      const [x, y] = f.point(cell);
      const isHold = id === 'wait';
      const description = isHold ? t('stay', { unit }) : t('land', { unit, direction: t(id) });
      const prompted = tutorial && ((S.turn === 0 && id === 'east') || (S.turn === 1 && id === 'south'));
      const target = button(id, prompted ? t('moveHere') : '', { x, y, w: f.tile - 3 },
        { style: prompted ? 'tile guide-target' : 'tile', hot: prompted, label: description });
      target.onpointerenter = target.onfocus = () => { preview = cell; };
      target.onpointerleave = target.onblur = () => { if (preview === cell) preview = null; };
    }
  } else {
    const [x, y] = f.point(S.board.marker);
    button('record', '', { x, y, w: f.tile - 3 }, { hot: true, label: t('record') + ' · ' + t('marker'), style: 'tile capture' });
    button('wait', t('pass'), { x: f.right, y: commandY }, { object: false, style: 'pass' });
  }

  const legend = ['terrainLow', 'terrainHigh', 'terrainPad', 'terrainSweep'];
  for (const [i, key] of legend.entries()) {
    const x = f.phone ? f.x + 23 + (i % 2) * f.boardW / 2 : f.right + 54;
    const y = f.phone ? f.bottom + 154 + Math.floor(i / 2) * 26 : f.y + 76 + i * 35;
    label(t(key), { x, y }, { style: 'legend legend-' + i });
  }
  const note = label('', { x: f.phone ? f.x : f.right + 35, y: f.phone ? f.bottom + 225 : f.y + 265 },
    { style: 'field-note' });
  const advice = document.createElement('span');
  advice.textContent = t('rule');
  note.append(advice);
}

function colors(p) {
  const mono = style.pack === 'monochrome-dither';
  return {
    ...p, mono, pixel: style.pack === 'cozy-pixel',
    paper: p.surface, dark: p.ink,
    land: mono ? p.surface : p.ground,
    trace: mono ? p.ink : p.success,
    threat: mono ? p.ink : p.danger,
    light: p.surface,
  };
}

function pathEllipse(c, cx, cy, rx, ry) {
  c.beginPath();
  c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}

function ring(c, x, y, radius, ink, weight = 1) {
  pathEllipse(c, x, y, radius, radius);
  c.strokeStyle = ink;
  c.lineWidth = weight;
  c.stroke();
}

function dither(c, x, y, w, h, ink, pitch = 5, size = 1) {
  c.fillStyle = ink;
  for (let yy = 0; yy < h; yy += pitch) {
    for (let xx = (yy / pitch % 2) * (pitch / 2 | 0); xx < w; xx += pitch) c.fillRect(x + xx, y + yy, size, size);
  }
}

function quarry(c, f, p) {
  const { w, h } = f;
  c.fillStyle = p.sky;
  c.fillRect(0, 0, w, h);
  poly(c, [[0,h*.64],[w*.11,h*.48],[w*.29,h*.50],[w*.45,h*.72],[w*.79,h*.5],[w,h*.39],[w,h],[0,h]], p.ground);
  poly(c, [[0,h*.74],[w*.16,h*.64],[w*.25,h*.65],[w*.37,h*.85],[w*.72,h*.72],[w*.89,h*.59],[w,h*.62],[w,h],[0,h]], p.mid);
  poly(c, [[0,h*.94],[w*.21,h*.85],[w*.31,h*.9],[w*.56,h*.85],[w*.82,h*.8],[w,h*.84],[w,h],[0,h]], p.accent);
  for (let i = 0; i < 6; i++) {
    const inset = i * 17;
    line(c, [[-35, h*.75+inset],[w*.12,h*.64+inset],[w*.19,h*.64+inset],[w*.27,h*.69+inset],[w*.40,h*.89+inset]],
      i % 3 ? p.ground : p.paper, i % 3 ? 1 : 2);
    line(c, [[w*.68,h*.86+inset],[w*.77,h*.73+inset],[w*.85,h*.64+inset],[w*.99,h*.57+inset],[w+25,h*.58+inset]],
      i % 3 ? p.ground : p.paper, i % 3 ? 1 : 2);
  }
  for (let i = 0; i < 25; i++) {
    const x = w * seeded(i + 50);
    const y = h * (.76 + .22 * seeded(i + 87));
    if (x > f.x - 36 && x < f.right + 36) continue;
    const k = 9 + 22 * seeded(i + 181);
    oval(c, x + 4, y, k * .64, k * .19, p.ground);
    line(c, [[x, y], [x, y-k]], p.dark, 2);
    for (let layer = 0; layer < 3; layer++) {
      const base = y - layer * k * .22;
      poly(c, [[x-k*.28,base],[x,base-k*.56],[x+k*.28,base]], layer === 1 ? p.accent : p.dark);
    }
  }
  if (!f.phone) {
    const x = f.x * .49, y = f.bottom - 177, k = 47;
    ring(c, x, y, k, p.ground, 1);
    ring(c, x, y, k + 12, p.mid, 1);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      line(c, [[x+Math.cos(a)*23,y+Math.sin(a)*23],[x+Math.cos(a)*53,y+Math.sin(a)*53]], p.ground, 1);
    }
    poly(c, [[x,y-44],[x+11,y+6],[x,y+2],[x-11,y+6]], p.ink);
    poly(c, [[x,y+44],[x+11,y-6],[x,y-2],[x-11,y-6]], p.ground);
  }
}

function nursery(c, f, p) {
  const { w, h } = f;
  c.fillStyle = p.sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = p.night;
  c.fillRect(0, h * .2, w, h * .8);
  const beam = 64;
  for (let x = 0; x < w; x += beam) {
    c.fillStyle = x % (beam * 2) ? p.sky : p.ink;
    c.fillRect(x, h * .199, 7, h * .8);
    c.fillStyle = p.mid;
    c.fillRect(x + 8, h * .205, 46, 4);
    for (let i = 0; i < 5; i++) {
      const y = h * .70 + i * (h * .062);
      if (x > f.x - 55 && x < f.right + 20 && y < f.bottom + 26) continue;
      c.fillStyle = p.ground;
      c.fillRect(x + 15, y, 26, 10);
      c.fillStyle = p.success;
      c.fillRect(x + 28, y - 14, 4, 14);
      c.fillRect(x + 18, y - 10, 11, 5);
      c.fillRect(x + 30, y - 16, 10, 6);
      c.fillStyle = p.mid;
      c.fillRect(x + 15, y + 8, 26, 3);
    }
  }
  c.fillStyle = p.accent;
  c.fillRect(0, h * .197, w, 4);
  c.fillStyle = p.mid;
  c.fillRect(0, h * .197 + 4, w, 3);
}

function archive(c, f, p) {
  c.fillStyle = p.ink;
  c.fillRect(0, 0, f.w, f.h);
  c.fillStyle = p.paper;
  c.fillRect(0, 0, f.w, f.y - (f.phone ? 39 : 29));
  dither(c, 0, f.y - 37, f.w, 34, p.ink, 6, 2);
  const lane = f.phone ? 32 : 76;
  for (let i = 0; i < 15; i++) {
    const x = i * (lane + 14);
    for (const y of [f.y + 44, f.bottom + 116]) {
      if (y < f.bottom && x > f.x - lane && x < f.right + 17) continue;
      c.fillStyle = p.paper;
      c.fillRect(x, y, lane, 2);
      c.fillRect(x, y + 49, lane, 2);
      for (let j = 0; j < 8; j++) {
        if (j * 9 > lane - 5) break;
        const tall = 18 + 23 * seeded(i * 12 + j);
        c.fillRect(x + j*9, y+47-tall, 4 + (j%3), tall);
      }
    }
  }
  if (!f.phone) dither(c, 0, f.bottom + 28, f.x - 34, 56, p.paper, 7, 1);
}

function ambient(c, f, p, time) {
  const { w, h, x, right, y, bottom } = f;
  const lights = f.phone
    ? [[36,y-15],[w-47,y-26],[w-25,bottom+61],[w-34,bottom+103],[w-38,h-31],[22,h-22]]
    : [[x*.43,y+22],[x*.29,y+116],[x*.56,bottom-82],[right+(w-right)*.48,y+23],
       [right+(w-right)*.54,bottom-70],[w*.30,h-36],[w*.70,h-30]];
  const scale = f.phone ? .86 : 1.53;
  for (const [i, [px, py]] of lights.entries()) {
    const phase = time * (3.7 + i*.23) + i*2.2;
    const shift = Math.sin(phase) * 16 * scale;
    const k = scale * (1 + .12 * Math.sin(phase + 1));
    if (style.site === 'quarry') {
      const pole = px - 15*k;
      const fly = pole + (42 + 8 * Math.cos(phase))*k;
      line(c, [[pole,py-12*k],[pole,py+23*k]], p.ink, 2*k);
      poly(c, [[pole,py-12*k],[fly,py-11*k+shift],[fly-6*k,py+5*k+shift],[pole,py+6*k]], p.accent, p.ink, k);
      poly(c, [[pole,py-12*k],[pole+15*k,py-12*k+shift*.32],[pole+15*k,py+6*k+shift*.32],[pole,py+6*k]], p.paper);
      oval(c, pole,py+23*k,7*k,2*k,p.ink);
    } else if (style.site === 'glasshouse') {
      const lx = px + shift;
      const ly = py - 12*k + Math.abs(shift)*.27;
      poly(c, [[lx-11*k,ly],[lx+11*k,ly],[lx+25*k,ly+29*k],[lx-25*k,ly+29*k]], p.mid + 'b0');
      line(c, [[px,py-26*k],[lx,ly]], p.ink, 2.5*k);
      rect(c, lx-13*k,ly-4*k,26*k,8*k,p.ink);
      rect(c, lx-10*k,ly+2*k,20*k,4*k,p.paper);
    } else {
      const lx = px + shift;
      const shape = [[px-4*k,py-12*k],[px+4*k,py-12*k],[lx+21*k,py+21*k],[lx-21*k,py+21*k]];
      poly(c, shape, p.paper, p.ink, k);
      c.save();
      c.clip();
      dither(c, lx-30*k,py-15*k,60*k,44*k,p.ink,5,1);
      c.restore();
      rect(c,px-6*k,py-17*k,12*k,6*k,p.ink);
    }
  }
}

function drawTerrain(c, x, y, tile, terrain, p, salt) {
  const k = tile / 80;
  const left = x - tile / 2, top = y - tile / 2;
  const fill = p.mono ? p.paper : p.pixel ? (salt % 2 ? p.surface : p.mid) : (salt % 3 ? p.paper : p.sky);
  c.fillStyle = fill;
  c.fillRect(left + 1, top + 1, tile - 2, tile - 2);

  if (p.mono && terrain === 0) {
    dither(c, left + 5, top + 5, tile - 10, tile - 10, p.ink, 9, 1);
  } else if (terrain === 0) {
    const dx = seeded(salt + 37) * 22 * k, dy = seeded(salt + 100) * 21 * k;
    c.fillStyle = p.pixel ? p.ground : p.ground + '70';
    c.fillRect(x + dx, y + dy, 4 * k, 2 * k);
    c.fillRect(x + dx + 6*k, y + dy - 2*k, 2*k, 2*k);
  }

  if (terrain === 1) {
    const size = 31 * k;
    rect(c, x-size, y-size+5*k, size*2, size*2, p.ink, p.pixel || p.mono ? 0 : 10*k);
    rect(c, x-size, y-size, size*2, size*2, p.mono ? p.paper : p.success, p.pixel || p.mono ? 0 : 10*k);
    rect(c, x-size+4*k, y-size+4*k, (size-4*k)*2, (size-4*k)*2, p.mono ? p.ink : p.accent, p.pixel || p.mono ? 0 : 8*k);
    line(c, [[x-15*k,y+4*k],[x,y-9*k],[x+15*k,y+4*k]], p.paper, 3*k);
    line(c, [[x-9*k,y+13*k],[x,y+5*k],[x+9*k,y+13*k]], p.paper, 2*k);
  } else if (terrain >= 2) {
    const high = terrain === 3, topY = y - (high ? 25 : 18) * k;
    const lowY = y + (high ? 26 : 17) * k;
    const fill = p.mono ? p.ink : high ? p.night : p.ground;
    if (p.pixel) {
      rect(c, x-28*k, topY-5*k, 56*k, lowY-topY+13*k, p.dark);
      rect(c, x-28*k, topY-5*k, 56*k, high ? 36*k : 25*k, fill);
      for (let n = 0; n < 4; n++) {
        rect(c, x+(-24+n*13)*k, topY-1*k, 9*k, high ? 25*k : 15*k, high ? p.accent : p.success);
        rect(c, x+(-23+n*13)*k, topY, 2*k, high ? 23*k : 13*k, p.mid);
      }
    } else {
      poly(c, [[x-31*k,topY],[x+24*k,topY],[x+32*k,topY+8*k],[x+32*k,lowY],[x-24*k,lowY],[x-31*k,lowY-7*k]], p.ink);
      poly(c, [[x-31*k,topY],[x+24*k,topY],[x+32*k,topY+8*k],[x-23*k,topY+8*k]], p.mono ? p.paper : p.mid, p.ink, 1*k);
      if (!p.mono || !high) rect(c, x-27*k, topY+9*k, 55*k, lowY-topY-13*k, p.mono ? p.paper : fill);
      for (let n = 0; n < 3; n++) {
        line(c, [[x-22*k,lowY-(6+n*7)*k],[x+24*k,lowY-(6+n*7)*k]], p.mono && high ? p.paper : p.ink, k);
      }
    }
  }
}

function stockLayer(S, f, p, dpr) {
  if (cache?.board === S.board && cache.w === f.w && cache.h === f.h && cache.dpr === dpr) return cache;
  const image = document.createElement('canvas');
  const scale = p.pixel ? .5 : dpr;
  image.width = Math.ceil(f.w * scale);
  image.height = Math.ceil(f.h * scale);
  const c = image.getContext('2d', { alpha: false });
  c.setTransform(scale, 0, 0, scale, 0, 0);
  if (style.site === 'quarry') quarry(c, f, p);
  if (style.site === 'glasshouse') nursery(c, f, p);
  if (style.site === 'archive') archive(c, f, p);

  const pad = f.phone ? 7 : 13;
  const bevel = p.pixel || p.mono ? 0 : 11;
  rect(c, f.x-pad+5, f.y-pad+8, f.boardW+2*pad, f.boardH+2*pad, p.dark, bevel);
  rect(c, f.x-pad, f.y-pad, f.boardW+2*pad, f.boardH+2*pad, p.paper, bevel);
  rect(c, f.x-4, f.y-4, f.boardW+8, f.boardH+8, p.dark, bevel / 3);
  S.board.terrain.forEach((terrain, index) => {
    const [x, y] = f.point(index);
    drawTerrain(c, x, y, f.tile, terrain, p, index);
  });
  const ticks = f.phone ? 8 : 18;
  for (let i = 0; i < ticks; i++) {
    const x = f.x + (i + .5) * f.boardW / ticks;
    c.fillStyle = p.dark;
    c.fillRect(x, f.y - pad, 1, pad - 4);
    c.fillRect(x, f.bottom + 4, 1, pad - 4);
  }
  return cache = { board: S.board, w: f.w, h: f.h, dpr, image };
}

function drawMarker(c, x, y, k, p, time, active) {
  const pulse = (1 + Math.sin(time * 7)) * .5;
  const scale = (.84 + pulse*.25) * k;
  if (p.pixel) rect(c, x-24*k, y-24*k, 48*k, 48*k, p.ink);
  else oval(c, x, y, 25*k, 25*k, p.ink);
  ring(c, x, y, (26 + pulse*4)*k, p.mono ? p.ink : p.threat, 2*k);
  ring(c, x, y, (20 + pulse*2)*k, p.paper, 2*k);
  poly(c, [[x,y-18*scale],[x+14*scale,y],[x,y+18*scale],[x-14*scale,y]], p.paper, p.ink, k);
  poly(c, [[x,y-15*scale],[x+10*scale,y],[x,y+1*scale],[x-10*scale,y]], p.mono ? p.ink : p.threat);
  if (active) {
    line(c, [[x-30*k,y],[x-24*k,y]], p.ink, 2*k);
    line(c, [[x+24*k,y],[x+30*k,y]], p.ink, 2*k);
  }
}

function drawScreen(c, f, S, p, time, age, status) {
  const [now, next] = S.board.sweep.map(f.point);
  const k = f.tile / 80;
  const easing = Math.min(1, Math.max(0, age / 340));
  const travel = status === 'playing' ? 0 : 1 - (1 - easing) ** 3;
  const x = now[0] + (next[0] - now[0]) * travel;
  const y = now[1] + (next[1] - now[1]) * travel;
  line(c, [now, next], p.dark, 4*k);
  if (status === 'playing') {
    c.save();
    c.strokeStyle = p.threat;
    c.lineWidth = 2*k;
    c.setLineDash([5*k, 4*k]);
    c.strokeRect(next[0]-29*k, next[1]-29*k, 58*k, 58*k);
    c.restore();
    for (let i = -1; i <= 1; i++) {
      const offset = i*10*k;
      line(c, [[next[0]+offset-7*k,next[1]+11*k],[next[0]+offset+7*k,next[1]-11*k]], p.threat, 2*k);
    }
  }
  rect(c, x-23*k, y-22*k, 46*k, 44*k, p.dark, p.pixel || p.mono ? 0 : 5*k);
  for (let i=0; i<4; i++) {
    const blink = i === Math.floor(time*4)%4;
    rect(c, x + (-17+i*9)*k, y-15*k, 6*k, 25*k, blink ? p.paper : p.mono ? p.paper : p.threat);
    if (p.mono && blink) rect(c, x + (-17+i*9)*k, y-8*k, 6*k, 10*k, p.ink);
  }
  line(c, [[x-25*k,y+26*k],[x+25*k,y+26*k]], p.dark, 3*k);
}

function drawRover(c, x, y, k, p, unit, active, time) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  const ink = p.ink, paper = p.paper, body = p.mono ? paper : unit ? p.mid : p.accent;
  if (active) {
    ring(c, 0, 0, 29, p.mono ? p.ink : p.trace, 2.7);
    if (p.mono) ring(c, 0, 0, 32, p.ink, 1);
  }
  const round = p.pixel || p.mono ? 0 : 5;
  for (const sx of [-20, 13]) {
    rect(c, sx, -15, 8, 34, ink, round);
    for (let j=0; j<3; j++) rect(c, sx+1, -11+j*10, 6, 2, p.mono ? paper : p.ground);
  }
  rect(c, -13, -19, 27, 38, ink, round);
  rect(c, -11, -17, 23, 31, body, round);
  if (p.pixel) rect(c, -8, -14, 16, 10, paper);
  else oval(c, 0, -10, 8, 6, paper);
  rect(c, -6, -12, 12, 5, ink, round);
  const diode = Math.sin(time*8 + unit*2) > 0;
  rect(c, -4, -11, 3, 3, diode ? paper : body);
  rect(c, 1, -11, 3, 3, p.mono ? paper : p.ground);
  if (unit === 0) {
    line(c, [[-5,11],[0,0],[5,11]], ink, 2);
    line(c, [[-3,7],[3,7]], ink, 2);
  } else {
    line(c, [[-4,11],[-4,1],[3,1],[4,3],[2,6],[-4,6],[3,6],[5,9],[3,11],[-4,11]], ink, 1.8);
  }
  c.restore();
}

function drawSightlines(c, f, S, p, motion, time) {
  const marker = f.point(S.board.marker);
  const cells = S.team.slice();
  if (preview !== null && S.part < 2) cells[S.part] = preview;
  const parallel = spread(cells, S.board.marker) < S.minimum;
  for (const cell of cells) {
    const from = f.point(cell);
    const stop = firstObstruction(S.board, cell, S.clearance);
    const at = [from[0] + (marker[0]-from[0])*stop.at, from[1]+(marker[1]-from[1])*stop.at];
    const k = f.tile/80;
    const ink = stop.cell < 0 && !parallel ? p.trace : p.threat;
    c.save();
    c.strokeStyle = ink;
    c.lineWidth = (preview === null ? 2 : 3) * k;
    if (stop.cell >= 0 || parallel) c.setLineDash([5*k, 4*k]);
    c.beginPath(); c.moveTo(...from); c.lineTo(...at); c.stroke();
    c.restore();
    if (stop.cell >= 0) {
      const d = 5*k;
      line(c, [[at[0]-d,at[1]-d],[at[0]+d,at[1]+d]], p.threat, 2*k);
      line(c, [[at[0]-d,at[1]+d],[at[0]+d,at[1]-d]], p.threat, 2*k);
    } else if (motion) {
      const u = (time*.9 + cell*.19)%1;
      oval(c, from[0] + (at[0]-from[0])*u, from[1] + (at[1]-from[1])*u, 6*k, 4*k, ink);
    }
  }
}

function drawCandidates(c, f, S, p, time) {
  if (S.part >= 2) return;
  const options = destinations(S.board, S.team, S.part);
  const k = f.tile / 80;
  for (const [id, cell] of Object.entries(options)) {
    if (id === 'wait') continue;
    const [x, y] = f.point(cell);
    const clear = firstObstruction(S.board, cell, S.clearance).cell < 0;
    const color = clear ? p.trace : p.threat;
    const hot = S.turn === 0 && id === 'east' || S.turn === 1 && id === 'south';
    c.save();
    c.strokeStyle = color;
    c.lineWidth = (hot ? 2.8 : 1.8)*k;
    if (!clear) c.setLineDash([4*k, 3*k]);
    const r = (hot ? 24+2*Math.sin(time*5) : 19)*k;
    c.strokeRect(x-r, y-r, r*2, r*2);
    c.restore();
    poly(c, [[x,y-6*k],[x+6*k,y],[x,y+6*k],[x-6*k,y]], color);
  }
}

function progressStrip(c, f, S, config, p) {
  const size = f.phone ? 16 : 21;
  const length = config.rounds * (size + 5) - 5;
  const x = f.phone ? f.x : f.x - length - 24;
  const y = f.phone ? f.bottom + 75 : f.y + 56;
  for (let i = 0; i < config.rounds; i++) {
    const lx = x + i * (size + 5);
    const marked = i < S.results.length;
    rect(c, lx, y, size, size, p.ink, p.pixel || p.mono ? 0 : 3);
    rect(c, lx+2, y+2, size-4, size-4, marked && S.results[i] ? (p.mono ? p.ink : p.trace) : p.paper, p.pixel || p.mono ? 0 : 2);
    if (marked) {
      const ink = S.results[i] ? p.paper : p.threat;
      if (S.results[i]) line(c, [[lx+4,y+size*.54],[lx+size*.42,y+size-5],[lx+size-4,y+4]], ink, 2);
      else {
        line(c, [[lx+5,y+5],[lx+size-5,y+size-5]], ink, 2);
        line(c, [[lx+5,y+size-5],[lx+size-5,y+5]], ink, 2);
      }
    } else if (i === S.round) oval(c, lx+size/2, y+size/2, 3, 3, p.ink);
  }
}

function drawResultStrip(S, p, dpr) {
  const canvas = document.querySelector('#site-results');
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (slip?.results === S.results && slip.width === width && slip.height === height && slip.dpr === dpr) return;
  slip = { results: S.results, width, height, dpr };
  canvas.width = Math.round(width*dpr);
  canvas.height = Math.round(height*dpr);
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = p.paper;
  c.fillRect(0, 0, width, height);
  const stroke = p.mono ? p.ink : p.ground;
  c.strokeStyle = stroke;
  c.lineWidth = 1;
  c.strokeRect(.5,.5,width-1,height-1);
  const size = 25;
  const gap = width / S.results.length;
  for (const [i, won] of S.results.entries()) {
    const x = (i+.5)*gap, y = height*.43;
    const ink = won ? p.trace : p.threat;
    const radius = p.pixel || p.mono ? 0 : 4;
    rect(c, x-size/2, y-size/2, size, size, won ? ink : p.paper, radius);
    if (!won) c.strokeRect(x-size/2, y-size/2, size, size);
    if (won) line(c, [[x-6,y],[x-2,y+5],[x+7,y-5]], p.paper, 2.5);
    else {
      line(c, [[x-5,y-5],[x+5,y+5]], ink, 2);
      line(c, [[x-5,y+5],[x+5,y-5]], ink, 2);
    }
    line(c, [[x,height*.71],[x,height*.83]], stroke, 1);
    if (i < S.results.length-1) line(c, [[x+gap/2,10],[x+gap/2,height-10]], stroke, .7);
  }
}

function actionEffect(c, f, S, p, effect, age, motion) {
  if (!effect || !S.lastMark || (motion && (age < 0 || age > 1150))) return;
  const settled = motion ? Math.min(1, age / 1100) : .45;
  const k = f.tile/80;
  const target = effect.newRound ? S.board.marker : S.lastMark.to;
  const [x, y] = f.point(target);
  const r = (20 + 65 * settled) * k;
  const color = effect.good ? p.trace : p.threat;
  c.save();
  c.globalAlpha = p.mono ? 1 : 1 - settled*.57;
  for (let i=0; i<4; i++) {
    const theta = Math.PI/2*i + (motion ? settled*1.5 : .7);
    const vx = Math.cos(theta), vy = Math.sin(theta);
    const x1 = x+vx*r, y1 = y+vy*r;
    line(c, [[x1,y1],[x1+vx*16*k,y1+vy*16*k]], color, 3.8*k);
    oval(c, x1, y1, 3.7*k, 3.7*k, color);
  }
  if (effect.newRound) ring(c, x, y, r + 8*k, color, 3*k);
  c.restore();
}

export function paint(c, { S, config, p: palette, layout, time, motion, status, effect, age }) {
  const f = field(layout), p = colors(palette), k = f.tile/80;
  const { image } = stockLayer(S, f, p, layout.dpr);
  c.imageSmoothingEnabled = !p.pixel;
  c.drawImage(image, 0, 0, f.w, f.h);
  ambient(c, f, p, time);
  progressStrip(c, f, S, config, p);
  drawScreen(c, f, S, p, time, age, status);
  if (status === 'playing') {
    drawSightlines(c, f, S, p, motion, time);
    drawCandidates(c, f, S, p, time);
  }
  const moving = effect && !effect.newRound && S.lastMark && S.lastMark.unit < 2 && motion;
  const subjects = [], actors = [];
  const layer = c.canvas;
  const bounds = (x, y, width, height) => ({ x: x - width/2, y: y - height/2, width, height });
  for (const [unit, cell] of S.team.entries()) {
    const [x, y] = f.point(cell);
    const from = moving && S.lastMark.unit === unit ? f.point(S.lastMark.from) : [x, y];
    const u = motion ? Math.min(1, Math.max(0, age/410)) : 1;
    const ease = u*u*(3-2*u);
    const rx = from[0]+(x-from[0])*ease, ry = from[1]+(y-from[1])*ease;
    drawRover(c, rx, ry, k, p, unit, unit === S.part, time);
    const id = unit ? 'rover-b' : 'rover-a';
    const root = { x: rx, y: ry+18*k };
    const face = bounds(rx, ry-10*k, 15*k, 9*k);
    const height = 38*k;
    subjects.push({ id, kind: 'actor', layer, height, root, face, bounds: bounds(rx, ry, 42*k, height),
      contact: { point: root, surface: { x: rx, y: ry+18*k } } });
    const acting = effect && !effect.newRound && S.lastMark?.unit === unit && (age < 820 || !motion);
    actors.push({ id, role: 'player', height, x: rx, y: face.y, depth: ry,
      state: acting ? 'move' : 'idle', revision: S.turn, action: acting ? effect.id : null });
  }
  const [mx, my] = f.point(S.board.marker);
  drawMarker(c, mx, my, k, p, time, status === 'playing' && S.part === 2);
  subjects.push({ id: 'marker', kind: 'target', layer, bounds: bounds(mx, my, 50*k, 50*k) });
  posed = { stage: { scene: 'site-' + S.round, subjects }, life: { actors, depthBasis: 'screen-y' } };
  actionEffect(c, f, S, p, effect, age, motion);
  if (status !== 'playing') drawResultStrip(S, p, layout.dpr);
}
