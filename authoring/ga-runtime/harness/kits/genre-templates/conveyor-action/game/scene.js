import settings from './art-settings.js';
import tokens from './style-pack/tokens.mjs';

// One renderer serves every theme of the conveyor template. The theme picks the item
// (apple, mail, bag), the bin (crate, hamper, cart), the render mode (vector, pixel,
// dither, comic) and ships its own backdrop and cast sheet under assets/art/.
const { config } = window.GAME_RULES;
const { art } = settings;
const mode = art.render ?? (art.shape === 'pixel' ? 'pixel' : 'vector');
// Pixel mode renders into a coarse buffer; phones get a finer grid so the cast keeps readable faces.
let PIXEL = 1;
const OUTLINE = mode === 'comic' ? 4 : mode === 'pixel' ? 3 : 2.6;
const STOP = 90, SLIDE = 520, LAND = 760, REACT = 1300;
const low = Math.min(...config.sizes), high = Math.max(...config.sizes);
const pad = (high - low) * .1;
const dialRange = [low - pad, high + pad];
let canvas, screen, c, palette, view, back, buffer, font;
const images = {};
const patterns = {};
let gateShown = null, lastTime = 0;

const load = (name) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = './assets/art/' + name;
});

export async function mount(surface, colors) {
  canvas = surface;
  screen = canvas.getContext('2d', { alpha: false });
  palette = colors;
  font = getComputedStyle(document.documentElement).getPropertyValue('--ga-font').trim() || 'system-ui, sans-serif';
  [images.wide, images.tall, images.cast] = await Promise.all(['wide.webp', 'tall.webp', 'cast.webp'].map(load));
  await Promise.all(Object.values(images).filter(Boolean).map((img) => img.decode?.().catch(() => {})));
  await document.fonts?.load(`${tokens.type.weight} ${TYPE_BODY}px ${font}`).catch(() => {});
}

function pattern(kind) {
  if (patterns[kind]) return patterns[kind];
  const tile = document.createElement('canvas');
  const unit = mode === 'comic' ? 6 : 2;
  tile.width = tile.height = unit * 2;
  const t = tile.getContext('2d');
  t.fillStyle = palette.ink;
  if (mode === 'comic') {
    t.beginPath();
    t.arc(unit / 2, unit / 2, unit * (kind === 'dither75' ? .5 : kind === 'dither50' ? .36 : .24), 0, Math.PI * 2);
    t.arc(unit * 1.5, unit * 1.5, unit * (kind === 'dither75' ? .5 : kind === 'dither50' ? .36 : .24), 0, Math.PI * 2);
    t.fill();
  } else {
    t.fillRect(0, 0, unit, unit);
    if (kind !== 'dither25') t.fillRect(unit, unit, unit, unit);
    if (kind === 'dither75') t.fillRect(unit, 0, unit, unit);
  }
  patterns[kind] = c.createPattern(tile, 'repeat');
  return patterns[kind];
}

const paint$ = (value) => typeof value === 'string' && value.startsWith('dither') ? pattern(value) : value;
// A shade is a translucent ink layer in vector modes and a dot or dither pattern in print modes.
function shade(strength = .22) {
  if (mode === 'dither' || mode === 'comic') return pattern(strength > .3 ? 'dither50' : 'dither25');
  return palette.ink + Math.round(strength * 255).toString(16).padStart(2, '0');
}

export function resize({ width, height, pixelRatio }) {
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  view = { width, height, pixelRatio };
  PIXEL = mode === 'pixel' ? (width < 680 ? 2 : 3) : 1;
  const ratio = PIXEL > 1 ? 1 / PIXEL : pixelRatio;
  buffer = PIXEL > 1 ? Object.assign(document.createElement('canvas'),
    { width: Math.ceil(width / PIXEL), height: Math.ceil(height / PIXEL) }) : null;
  c = buffer ? buffer.getContext('2d') : screen;
  for (const key of Object.keys(patterns)) delete patterns[key];
  back = document.createElement('canvas');
  back.width = Math.ceil(width * ratio);
  back.height = Math.ceil(height * ratio);
  const b = back.getContext('2d');
  const tall = width < height;
  const img = tall ? images.tall : images.wide;
  if (img) {
    const crisp = mode === 'pixel' || mode === 'dither';
    b.imageSmoothingEnabled = !crisp;
    const s = Math.max(back.width / img.width, back.height / img.height);
    const floorAt = tall ? .36 : .44;
    const ox = (back.width - img.width * s) / 2;
    const oy = Math.min(0, Math.max(back.height - img.height * s, back.height * floorAt - img.height * floorAt * s));
    b.drawImage(img, ox, oy, img.width * s, img.height * s);
  } else {
    b.fillStyle = palette.ground;
    b.fillRect(0, 0, back.width, back.height);
  }
  gateShown = null;
  // Outlined glyphs are rasterised on first use; draw every label size once now (the next
  // frame paints over it) so the first sort does not stall on it.
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  for (const role of ['small', 'body', 'label', 'title']) {
    text('0123456789+✕', width / 2, height / 2, role, palette.danger, palette.ink);
    text('0123456789+✕', width / 2, height / 2, role, palette.surface, palette.ink);
  }
}

function geo() {
  const { width: w, height: h } = view;
  const phone = w < 680;
  const beltY = h * (phone ? .45 : .5);
  const gx = w * .5;
  const spread = phone ? w * .32 : Math.min(w * .26, 330);
  const crateW = phone ? Math.min(w * .28, 118) : Math.min(spread * .7, 220);
  const crateH = crateW * (phone ? 1 : .62);
  const unit = phone ? Math.min(w * .058, 24) : Math.min(h * .044, 34);
  const gauge = phone ? { x: w * .25, y: h * .335, r: Math.min(w * .13, 50) }
    : { x: gx - Math.min(w * .13, 170), y: h * .25, r: Math.min(h * .11, 88) };
  return { w, h, phone, beltY, gx, spread, crateW, crateH, crateTop: h * (phone ? .69 : .73), unit, gauge,
    beltH: unit * 1.7, x0: -unit * 3, crate: (i) => gx + (i - 1) * spread };
}

export function points(layout) {
  view = layout;
  const g = geo();
  return {
    'bin-1': [g.crate(0), g.crateTop + g.crateH * .4], 'bin-2': [g.crate(1), g.crateTop + g.crateH * .4],
    'bin-3': [g.crate(2), g.crateTop + g.crateH * .4],
    wait: g.phone ? [g.w * .2, g.beltY + 66] : [g.w * .16, g.beltY + g.h * .11],
  };
}

export function promptPoint(id, [x], layout) {
  view = layout;
  const g = geo();
  const edge = g.phone ? 96 : 120;
  return [Math.max(edge, Math.min(g.w - edge, x)), g.crateTop - (g.phone ? 28 : 36)];
}

export function readouts(state, positions, layout, pending) {
  view = layout;
  const g = geo();
  const clockRunning = state.round >= 2;
  const gateLabel = state.warmup ? 'gateReady' : clockRunning && (state.remaining < config.settle ? 'gateLocked' :
    state.settle || (pending && pending !== 'wait') ? 'gateMoving' : null);
  const seconds = Math.ceil(state.warmup * config.tickMs / 1000);
  const gatePoint = g.phone ? [g.w * .73, g.beltY - g.beltH - 30] : [g.gx + g.w * .11, g.beltY - g.beltH - 34];
  return [
    { key: 'size', values: state, point: [g.gauge.x, g.gauge.y + g.gauge.r * .36] },
    ...(gateLabel ? [{ key: gateLabel, values: { seconds }, point: gatePoint }] : []),
    ...[0, 1, 2].map((i) => ({
      key: ['cutLow', 'cutMid', 'cutHigh'][i],
      values: { low: config.cuts[0], last: config.cuts[1] - 1, high: config.cuts[1], top: config.cuts[0] - 1 },
      point: [g.crate(i), g.crateTop + g.crateH * .83],
    })),
  ];
}

// ---------- drawing helpers ----------
function path(points) {
  c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.closePath();
}
function fillStroke(fill, stroke = palette.ink, width = OUTLINE) {
  if (fill) { c.fillStyle = paint$(fill); c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.lineJoin = 'round'; c.stroke(); }
}
function box(x, y, w, h, fill, radius = 4, stroke = palette.ink, width = OUTLINE) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  fillStroke(fill, stroke, width);
}
function ellipse(x, y, rx, ry, fill, stroke, width = OUTLINE) {
  c.beginPath();
  c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, Math.PI * 2);
  fillStroke(fill, stroke, width);
}
function line(points, color, width) {
  c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.strokeStyle = paint$(color);
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
// Canvas labels use the pack type scale: small (dial digits), body (badges), title (score pops).
const TYPE_SMALL = tokens.type.scale[0], TYPE_BODY = tokens.type.scale[1], TYPE_LABEL = tokens.type.scale[2], TYPE_TITLE = tokens.type.scale[3];
function text(value, x, y, role, color, stroke) {
  const weight = tokens.type.weight;
  let size = TYPE_BODY;
  if (role === 'small') { c.font = `${weight} ${TYPE_SMALL}px ${font}`; size = TYPE_SMALL; }
  else if (role === 'label') { c.font = `${weight} ${TYPE_LABEL}px ${font}`; size = TYPE_LABEL; }
  else if (role === 'title') { c.font = `${weight} ${TYPE_TITLE}px ${font}`; size = TYPE_TITLE; }
  else c.font = `${weight} ${TYPE_BODY}px ${font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = size * .22; c.strokeStyle = stroke; c.lineJoin = 'round'; c.strokeText(value, x, y); }
  c.fillStyle = color;
  c.fillText(value, x, y);
}
const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const ease = (u) => u * u * (3 - 2 * u);

// ---------- items ----------
function itemScale(size) {
  if (art.item === 'letter') return .7 + .42 * Math.log10(size / low) / Math.log10(high / low);
  if (art.item === 'bag') return .72 + .55 * (size - low) / (high - low);
  return size / config.cuts[1];
}
// Returns the drawn half-height so callers can rest items on surfaces.
function item(x, y, size, unit, squash = 1, seed = 0, flag = 0) {
  const k = itemScale(size);
  c.save();
  c.translate(x, y);
  c.scale(squash, 1 / squash);
  let half;
  if (art.item === 'letter') {
    const w = unit * 2.3 * k, h = w * .6;
    const depth = unit * (.12 + .75 * Math.max(0, Math.log10(size / 100)) / Math.log10(high / 100 || 2));
    half = (h * .55 + depth) / 2 + 2;
    const top = -h * .55 / 2 - depth / 2;
    box(-w / 2, top + depth, w, depth + 1, shade(.45), 2);
    path([[-w / 2, top + depth], [-w / 2 + w * .08, top], [w / 2 + w * .08, top], [w / 2, top + depth]]);
    fillStroke(art.fruit);
    box(-w / 2, top + depth, w, h * .55, art.fruit, 3);
    if (depth < unit * .3) {
      line([[-w / 2 + 3, top + depth + 2], [0, top + depth + h * .3], [w / 2 - 3, top + depth + 2]], palette.ink, 1.6);
    } else {
      line([[0, top + depth], [0, top + depth + h * .55]], palette.ink, 2);
      line([[-w / 2, top + depth + h * .27], [w / 2, top + depth + h * .27]], palette.ink, 2);
    }
    box(w / 2 - w * .2, top + depth + 4, w * .13, w * .13 * .9, art.highlight ?? palette.ink, 1, palette.ink, 1.4);
  } else if (art.item === 'bag') {
    const colors = art.bags ?? [art.fruit];
    const w = unit * 2.1 * k, h = w * .72;
    half = h / 2 + unit * .25;
    line([[-w * .18, -h / 2], [-w * .18, -h / 2 - unit * .45], [w * .18, -h / 2 - unit * .45], [w * .18, -h / 2]], palette.ink, OUTLINE * 1.6);
    ellipse(-w * .32, h / 2, unit * .18, unit * .18, palette.ink);
    ellipse(w * .32, h / 2, unit * .18, unit * .18, palette.ink);
    box(-w / 2, -h / 2, w, h, colors[Math.floor(hash(seed) * colors.length)], unit * .28);
    box(-w / 2 + 3, h * .06, w - 6, h * .4, shade(.25), unit * .2, null);
    line([[-w / 2, -h * .05], [w / 2, -h * .05]], art.highlight ?? palette.surface, unit * .2);
    for (const x of [-w * .18, w * .18]) line([[x, -h / 2 + 4], [x, h / 2 - 4]], palette.ink + '66', 2);
    if (size >= config.cuts[1]) box(w * .08, -h * .42, w * .3, h * .3, palette.danger, 2, palette.ink, 2);
  } else {
    const r = unit * k;
    half = r;
    ellipse(0, 0, r, r * .96, art.fruit);
    c.save();
    c.beginPath();
    c.ellipse(0, 0, r, r * .96, 0, 0, Math.PI * 2);
    c.clip();
    ellipse(r * .45, r * .42, r * .9, r * .8, shade(.2), null);
    c.restore();
    ellipse(0, 0, r, r * .96, null, palette.ink);
    ellipse(-r * .38, -r * .38, r * .25, r * .15, art.highlight, null);
    line([[0, -r * .78], [r * .14, -r * 1.18]], palette.ink, Math.max(2, r * .13));
    path([[r * .08, -r * .9], [r * .62, -r * 1.25], [r * .5, -r * .76]]);
    fillStroke(art.leaf ?? palette.success, palette.ink, 1.6);
  }
  if (flag) {
    line([[-unit * .35, -unit * .35], [unit * .35, unit * .35]], palette.danger, 4);
    line([[unit * .35, -unit * .35], [-unit * .35, unit * .35]], palette.danger, 4);
  }
  c.restore();
  return half * (art.item === 'apple' || !art.item ? 1 : 1);
}

// ---------- world ----------
function belt(g, state, time) {
  const top = g.beltY - g.beltH * .55;
  const end = g.gx - g.unit * .4;
  const rush = state.round >= config.rounds / 2;
  for (let x = g.x0 + 80; x < end; x += g.phone ? 110 : 170) {
    line([[x, g.beltY + g.beltH * .4], [x - 6, g.beltY + g.h * .12]], palette.ink, OUTLINE * 2.6);
    line([[x, g.beltY + g.beltH * .4], [x - 6, g.beltY + g.h * .12]], art.metal ?? palette.mid, OUTLINE * 1.2);
  }
  c.beginPath();
  c.ellipse(g.gx - g.w * .22, g.beltY + g.h * .125, g.w * .3, g.unit * .7, 0, 0, Math.PI * 2);
  c.fillStyle = shade(.18);
  c.fill();
  box(g.x0, top, end - g.x0, g.beltH * .55, art.belt, 3);
  c.save();
  c.beginPath();
  c.rect(g.x0, top, end - g.x0, g.beltH * .55);
  c.clip();
  const pitch = g.unit * .7;
  const speed = (rush ? 1.7 : 1) * g.unit * 1.6;
  for (let x = g.x0 + ((time * speed) % pitch); x < end; x += pitch) line([[x, top], [x - pitch * .35, g.beltY]], shade(.3), 2.2);
  c.restore();
  box(g.x0, g.beltY - 2, end - g.x0, g.beltH * .5, art.metal ?? palette.night, 3);
  line([[g.x0, g.beltY + g.beltH * .12], [end, g.beltY + g.beltH * .12]], palette.surface + '55', 2);
  for (let x = g.x0 + 20; x < end; x += g.unit * 1.4) ellipse(x, g.beltY + g.beltH * .25, 2.2, 2.2, palette.surface + 'aa', null);
  // Cut-off stripe painted across the belt.
  const span = state.round < 2 ? config.travel[state.tier][0] : state.travel;
  const tc = 1 - (config.settle - 1) / span;
  const xc = g.x0 + (end - g.x0) * tc;
  c.save();
  c.beginPath();
  c.rect(xc - g.unit * .32, top - 3, g.unit * .64, g.beltH * .55 + 6);
  c.clip();
  c.fillStyle = art.stripe ?? '#f2c84b';
  c.fillRect(xc - g.unit, top - 4, g.unit * 2, g.beltH);
  for (let k = -4; k < 6; k++) line([[xc - g.unit + k * 9, top + g.beltH * .6], [xc - g.unit + k * 9 + 12, top - 6]], palette.ink, 4);
  c.restore();
  box(xc - g.unit * .32, top - 3, g.unit * .64, g.beltH * .55 + 6, null, 2);
  return { top, end, xc };
}

// The feed hopper at the head of the belt: a heap of unsorted stock (decorative, never the queue).
function hopper(g, time, motion, rush) {
  const right = g.gx * (g.phone ? .2 : .27);
  const left = -g.unit;
  const base = g.beltY - g.beltH * .55;
  const tall = g.unit * (g.phone ? 2.6 : 3.2);
  const unit = g.unit * .72;
  const per = Math.max(3, Math.floor((right - left) / (unit * 1.9)));
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < per - row; k++) {
      const n = row * 11 + k;
      const x = left + unit * 1.3 + (k + row * .5) * (right - left - unit * 1.6) / per;
      const bob = motion && rush ? Math.sin(time * 14 + n) * 1.2 : 0;
      item(x, base - tall + unit * .2 - row * unit * 1.2 + bob, config.sizes[Math.floor(hash(n + 7) * config.sizes.length)], unit, 1, n + 50);
    }
  }
  path([[left, base - tall], [right, base - tall], [right - g.unit * .5, base + g.beltH * .2], [left, base + g.beltH * .2]]);
  fillStroke(art.binBody ?? '#c98a4b');
  for (let k = 1; k < 3; k++) line([[left, base - tall + tall * k / 3], [right - g.unit * .5 * k / 3, base - tall + tall * k / 3]], shade(.45), 3);
  box(left, base - tall - 6, right - left + 4, 10, art.metal ?? palette.night, 3);
}

function chutes(g, state, pending, time) {
  const from = [g.gx, g.beltY + g.beltH * .35];
  const queued = state.settle > 0 ? state.command : pending && pending !== 'wait' ? Number(pending.at(-1)) - 1 : -2;
  for (let i = 0; i < 3; i++) {
    const to = [g.crate(i), g.crateTop + 4];
    const width = g.phone ? 20 : 30;
    line([from, to], palette.ink, width + OUTLINE * 2);
    line([from, to], state.gate === i ? art.active ?? palette.success : art.chute ?? palette.mid, width);
    line([[from[0], from[1] - width * .2], [to[0], to[1] - width * .2]], palette.surface + '66', 2);
    if (queued === i && state.gate !== i && Math.floor(time * 4) % 2 === 0) {
      c.setLineDash([10, 8]);
      line([from, to], palette.surface, 4);
      c.setLineDash([]);
    }
  }
}

function gate(g, state, time, motion, dt) {
  const angleOf = (i) => i < 0 ? 0 : [-.95, 0, .95][i];
  const target = angleOf(state.gate);
  if (gateShown === null || !motion) gateShown = target;
  else gateShown += (target - gateShown) * Math.min(1, dt * 14);
  const x = g.gx, y = g.beltY;
  const size = g.unit * 1.5;
  box(x - size * .55, y - g.beltH * .95, size * 1.1, g.beltH * 1.55, art.metal ?? palette.night, 5);
  box(x - size * .38, y - g.beltH * .78, size * .76, g.beltH * .35, palette.surface, 3, palette.ink, 2);
  const locked = state.round >= 2 && state.remaining < config.settle;
  const lamp = locked ? palette.danger : state.settle ? (Math.floor(time * 6) % 2 ? art.stripe ?? '#f2c84b' : palette.surface) : state.gate >= 0 ? palette.success : palette.mid;
  ellipse(x, y - g.beltH * .6, size * .14, size * .14, lamp, palette.ink, 2);
  c.save();
  c.translate(x, y + g.beltH * .35);
  c.rotate(gateShown);
  box(-size * .13, -size * .1, size * .26, size * 1.05, art.highlight ?? palette.surface, 4);
  c.restore();
  ellipse(x, y + g.beltH * .35, size * .16, size * .16, palette.ink, null);
  if (state.round >= config.rounds / 2 && motion) {
    const a = time * 5;
    c.save();
    c.globalAlpha = .28;
    c.beginPath();
    c.moveTo(x, y - g.beltH * 1.1);
    c.arc(x, y - g.beltH * 1.1, g.unit * 5, a, a + .5);
    c.closePath();
    c.fillStyle = art.stripe ?? '#f2c84b';
    c.fill();
    c.restore();
  }
  if (state.round >= config.rounds / 2) ellipse(x, y - g.beltH * 1.1, size * .2, size * .14, art.stripe ?? '#f2c84b', palette.ink, 2);
}

function gaugeDial(g, state, result, age, time, motion) {
  const { x, y, r } = g.gauge;
  line([[x, y + r * .6], [x, g.beltY - g.beltH * .55]], palette.ink, OUTLINE * 3);
  line([[x, y + r * .6], [x, g.beltY - g.beltH * .55]], art.metal ?? palette.mid, OUTLINE * 1.3);
  box(x - r * .9, y - r * .05, r * 1.8, r * .72, art.metal ?? palette.night, 6);
  c.beginPath();
  c.arc(x, y, r, Math.PI, 0);
  c.closePath();
  fillStroke(palette.surface, palette.ink, OUTLINE * 1.3);
  const [lo, hi] = dialRange;
  const at = (v) => Math.PI + Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * Math.PI;
  const edges = [lo, config.cuts[0], config.cuts[1], hi];
  const tags = art.tags ?? [palette.mid, palette.accent, palette.danger];
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.arc(x, y, r * .8, at(edges[i]), at(edges[i + 1]));
    c.strokeStyle = paint$(tags[i]);
    c.lineWidth = r * .2;
    c.stroke();
  }
  c.beginPath();
  c.arc(x, y, r * .9, Math.PI, 0);
  c.arc(x, y, r * .7, 0, Math.PI, true);
  c.closePath();
  fillStroke(null, palette.ink, 2);
  for (const cut of config.cuts) {
    const a = at(cut - .5);
    line([[x + Math.cos(a) * r * .62, y + Math.sin(a) * r * .62], [x + Math.cos(a) * r * 1.04, y + Math.sin(a) * r * 1.04]], palette.ink, 4);
  }
  for (let i = 0; i < 3; i++) {
    const a = at((edges[i] + edges[i + 1]) / 2);
    const disc = Math.max(r * .1, TYPE_SMALL * .62);
    ellipse(x + Math.cos(a) * r * .52, y + Math.sin(a) * r * .52, disc, disc, palette.surface, palette.ink, 1.5);
    text(String(i + 1), x + Math.cos(a) * r * .52, y + Math.sin(a) * r * .52 + 1, 'small', palette.ink);
  }
  let value = state.size;
  if (result?.size && age < 700 && motion) {
    const u = age / 700;
    const spring = 1 - Math.exp(-6 * u) * Math.cos(11 * u);
    value = result.size + (state.size - result.size) * spring;
  }
  const jitter = motion ? Math.sin(time * 9) * (hi - lo) * .003 : 0;
  const a = at(value + jitter);
  line([[x - Math.cos(a) * r * .12, y - Math.sin(a) * r * .12], [x + Math.cos(a) * r * .86, y + Math.sin(a) * r * .86]], palette.ink, 5);
  line([[x, y], [x + Math.cos(a) * r * .82, y + Math.sin(a) * r * .82]], palette.danger, 2.5);
  ellipse(x, y, r * .09, r * .09, palette.ink, null);
}

function bin(g, i, items, state, time) {
  const x = g.crate(i), w = g.crateW, h = g.crateH, top = g.crateTop;
  const tags = art.tags ?? [palette.mid, palette.accent, palette.danger];
  const kind = art.bin ?? 'crate';
  ellipse(x + w * .06, top + h + 4, w * .58, h * .1, shade(.3), null);
  box(x - w / 2 + 6, top - h * .18, w - 12, h * .3, art.binBack ?? palette.night, 6);
  // Pile: rows rise above the rim as the bin fills.
  const per = g.phone ? 4 : 5;
  const unit = g.unit * .74;
  const shown = items.slice(-per * 3);
  shown.forEach((entry, k) => {
    const row = Math.floor(k / per);
    const col = k % per;
    const px = x + (col - (per - 1) / 2) * (w - 24) / per + (row % 2 ? (w - 24) / per / 2 : 0) - (row % 2 ? (w - 24) / per / 4 : 0);
    const py = top - unit * .35 - row * unit * 1.05;
    item(px, py, entry.size, unit, 1, entry.seed, entry.ok ? 0 : 1);
  });
  if (kind === 'cart') {
    box(x - w / 2, top, w, h * .78, art.binBody ?? palette.mid, 4);
    for (let k = 1; k < 5; k++) line([[x - w / 2 + w * k / 5, top + 4], [x - w / 2 + w * k / 5, top + h * .78 - 4]], palette.ink, 2);
    box(x - w / 2, top + h * .62, w, h * .16, art.stripe ?? '#f2c84b', 2);
    for (const wx of [x - w * .34, x + w * .34]) {
      ellipse(wx, top + h * .88, h * .11, h * .11, palette.ink, null);
      ellipse(wx, top + h * .88, h * .04, h * .04, palette.surface, null);
    }
  } else if (kind === 'hamper') {
    c.beginPath();
    c.moveTo(x - w / 2, top);
    c.lineTo(x + w / 2, top);
    c.lineTo(x + w * .45, top + h * .76);
    c.quadraticCurveTo(x, top + h * .9, x - w * .45, top + h * .76);
    c.closePath();
    fillStroke(art.binBody ?? palette.surface);
    c.save();
    c.clip();
    c.fillStyle = shade(.3);
    c.fillRect(x + w * .12, top, w * .4, h);
    c.restore();
    line([[x - w / 2 - 4, top], [x + w / 2 + 4, top]], palette.ink, OUTLINE * 2.2);
    for (const wx of [x - w * .38, x + w * .38]) ellipse(wx, top + h * .93, h * .08, h * .08, palette.ink, null);
  } else {
    box(x - w / 2, top, w, h * .9, art.binBody ?? '#c98a4b', 4);
    for (let k = 1; k < 4; k++) line([[x - w / 2 + 3, top + h * .9 * k / 4], [x + w / 2 - 3, top + h * .9 * k / 4]], shade(.45), 3);
    box(x - w / 2 + 4, top + h * .02, w * .07, h * .86, shade(.2), 2, null);
    box(x + w / 2 - 4 - w * .07, top + h * .02, w * .07, h * .86, shade(.2), 2, null);
    box(x - w / 2, top, w, h * .9, null, 4);
  }
  box(x - w / 2 - 3, top - 6, w + 6, 10, tags[i], 3);
  const good = items.filter((entry) => entry.ok).length;
  if (good) {
    const bx = x + w / 2 - 4, by = top - 10;
    ellipse(bx, by, 15, 15, palette.ink, null);
    ellipse(bx, by, 12, 12, tags[i] === palette.ink ? palette.surface : paint$(tags[i]), null);
    text(String(good), bx, by + 1, 'body', palette.ink, palette.surface);
  }
}

function packer(g, k, pose, time, age, motion) {
  const img = images.cast;
  const places = g.phone
    ? [[g.w * .13, g.h * .995, .17, 'left'], [g.w * .88, g.h * .62, .16, 'right'], [g.w * .87, g.h * .995, .17, 'right']]
    : [[g.w * .075, g.h * .985, .3, 'left'], [g.w * .835, g.h * .64, .26, 'right'], [g.w * .93, g.h * .985, .3, 'right']];
  const [x, feet, size, side] = places[k];
  const height = g.h * size;
  ellipse(x, feet - 2, height * .22, height * .045, shade(.3), null);
  if (!img) return;
  const cw = img.width / 4, ch = img.height / 3;
  const flip = side === 'right' ? pose !== 3 : pose === 3;
  let dy = 0, dx = 0, sy = 1;
  if (motion) {
    if (pose === 0) sy = 1 + Math.sin(time * 2.6 + k * 1.7) * .014;
    if (pose === 1) dy = -Math.abs(Math.sin(age / 150 + k)) * height * .08;
    if (pose === 2) dx = Math.sin(age / 22 + k) * 2.5;
    if (pose === 3) dx = (side === 'right' ? -1 : 1) * Math.min(1, age / 260) * height * .08;
  }
  const scale = height / ch;
  c.save();
  c.translate(x + dx, feet + dy);
  c.scale(flip ? -scale : scale, scale * sy);
  // Shrinking a pixel sheet with nearest-neighbour drops whole rows; average it, the buffer upscale restores the grid.
  c.imageSmoothingEnabled = mode !== 'pixel' || scale < 1;
  c.drawImage(img, pose * cw, k * ch, cw, ch, -cw / 2, -ch, cw, ch);
  c.restore();
}

function burst(x, y, age, ok, unit, motion) {
  if (age < SLIDE || age > SLIDE + 900) return;
  const u = motion ? (age - SLIDE) / 900 : .35;
  c.save();
  c.globalAlpha = Math.max(0, 1 - u * 1.1);
  if (mode === 'comic') {
    const spikes = [];
    for (let k = 0; k < 18; k++) {
      const a = k / 18 * Math.PI * 2;
      const r = unit * (k % 2 ? 1.3 : 2.4) * (.6 + Math.min(1, u * 4) * .5);
      spikes.push([x + Math.cos(a) * r, y - unit * 1.6 + Math.sin(a) * r * .7]);
    }
    path(spikes);
    fillStroke(ok ? art.highlight ?? '#ffe174' : palette.danger, palette.ink, 3);
  }
  for (let k = 0; k < 14; k++) {
    const a = -Math.PI * (.1 + .8 * hash(k + 3));
    const d = unit * (1 + 4 * (1 - (1 - u) ** 2)) * (.6 + hash(k) * .6);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d + u * u * unit * 3;
    if (ok) {
      c.save();
      c.translate(px, py);
      c.rotate(u * 6 + k);
      path([[0, -5], [2, -1], [6, 0], [2, 1], [0, 6], [-2, 1], [-6, 0], [-2, -1]]);
      fillStroke(k % 3 ? art.highlight ?? palette.surface : art.tags?.[1] ?? palette.surface, palette.ink, 1.2);
      c.restore();
    } else {
      ellipse(px, py + unit, 6 + u * 10, 4 + u * 6, k % 2 ? palette.surface : shade(.3), null);
    }
  }
  text(ok ? '+1' : '✕', x, y - unit * (1.6 + u * 1.6), unit > 26 ? 'title' : 'label', ok ? palette.surface : palette.danger, palette.ink);
  c.restore();
}

const floorX = (g) => g.gx - g.spread * .5;
const floorY = (g) => g.crateTop + g.crateH * (g.phone ? .2 : .55);

function flight(g, result, age, unit, surface) {
  const ix = result.routed;
  const start = [g.gx - unit * .2, surface];
  const mouth = ix < 0 ? [floorX(g), floorY(g)] : [g.crate(ix), g.crateTop - unit * .1];
  if (age < STOP) return { x: start[0], y: start[1], squash: 1.18 };
  if (age < SLIDE) {
    const u = (age - STOP) / (SLIDE - STOP);
    const e = u * u;
    const lift = ix < 0 ? Math.sin(Math.PI * Math.min(1, u * 1.3)) * unit * 2.4 : Math.sin(Math.PI * u) * unit * .6;
    return { x: start[0] + (mouth[0] - start[0]) * e, y: start[1] + (mouth[1] - start[1]) * e - lift, squash: 1 };
  }
  const v = Math.min(1, (age - SLIDE) / (LAND - SLIDE));
  const hop = Math.sin(Math.PI * v) * unit * (1 - v) * 1.4;
  return { x: mouth[0], y: mouth[1] - hop, squash: v < .2 ? 1.25 - v : 1 };
}

export function paint({ state, status, layout, time, age, result, history = [], motion, fraction, pending }) {
  view = layout;
  const g = geo();
  const dt = Math.max(0, Math.min(.1, time - lastTime));
  lastTime = time;
  const ratio = PIXEL > 1 ? 1 / PIXEL : layout.pixelRatio;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(back, 0, 0);
  let shakeX = 0, shakeY = 0;
  if (motion && result && age > SLIDE && age < SLIDE + 420) {
    const amp = result.ok ? 2.5 : 7;
    const u = age - SLIDE;
    shakeX = Math.sin(u * .11) * amp * Math.exp(-u / 140);
    shakeY = Math.cos(u * .13) * amp * .6 * Math.exp(-u / 140);
  }
  c.setTransform(ratio, 0, 0, ratio, shakeX * ratio, shakeY * ratio);
  // Warm light pools that drift a little over the floor.
  if (mode !== 'dither') {
    c.save();
    c.globalAlpha = .1 + (motion ? Math.sin(time * 1.3) * .03 : 0);
    ellipse(g.gx + Math.sin(time * .4) * 20, g.h * .78, g.w * .42, g.h * .16, art.glow ?? '#ffd27a', null);
    c.restore();
  }
  const playing = status === 'playing';
  const reacting = playing && result && age < REACT;
  const poses = [0, 1, 2].map((k) => {
    if (status === 'won') return 1;
    if (status === 'lost') return 2;
    if (!reacting) return 0;
    if (result.ok) return age > SLIDE - 140 ? 1 : 0;
    if (result.routed < 0) return 3;
    const nearest = result.routed === 0 ? 0 : 2;
    return k === nearest ? 3 : 2;
  });
  packer(g, 1, poses[1], time, age, motion);
  gaugeDial(g, state, playing ? result : null, age, time, motion);
  const { end } = belt(g, state, time);
  chutes(g, state, pending, time);
  const unit = g.unit;
  const surface = (size) => g.beltY - g.beltH * .55 - (art.item === 'letter' ? unit * .45 : art.item === 'bag' ? unit * .85 * itemScale(size) + unit * .2 : unit * itemScale(size) * .92);
  const landed = (entry, k) => k < history.length - 1 || !result || age >= LAND || !motion || status !== 'playing';
  const settled = history.filter(landed);
  for (let i = 0; i < 3; i++) bin(g, i, settled.filter((entry) => entry.routed === i), state, time);
  const spill = [[0, 0], [-1, 0], [1, 0], [-.5, 1], [.5, 1], [0, 2]];
  settled.filter((entry) => entry.routed < 0).slice(-6).forEach((entry, k) => {
    const [dx, row] = spill[k];
    item(floorX(g) + dx * unit * 1.25, floorY(g) - row * unit * 1.05, entry.size, unit * .7, 1, entry.seed, 1);
  });
  gate(g, state, time, motion, dt);
  if (playing) {
    const waiting = state.round < 2 || state.warmup;
    const t = waiting ? 0 : Math.max(0, Math.min(1, (state.travel - state.remaining + fraction) / state.travel));
    const from = waiting ? g.gx * (g.phone ? .3 : .38) : g.x0;
    const x = from + (end - unit * .6 - from) * t;
    const wobble = motion ? Math.sin(time * 9) * .02 : 0;
    item(x, surface(state.size), state.size, unit, 1 + wobble, state.round);
  }
  hopper(g, time, motion, state.round >= config.rounds / 2);
  if (result && history.length && playing && motion && age < LAND) {
    const last = history.at(-1);
    const p = flight(g, result, age, unit, surface(last.size));
    if (age < STOP) {
      c.save();
      c.globalAlpha = 1 - age / STOP;
      ellipse(p.x, p.y, unit * 1.9, unit * 1.9, null, palette.surface, 5);
      c.restore();
    }
    item(p.x, p.y, last.size, age < SLIDE ? unit : unit * (1 - .38 * Math.min(1, (age - SLIDE) / 200)), p.squash, last.seed, 0);
  }
  if (result && playing) {
    const ix = result.routed;
    const x = ix < 0 ? floorX(g) : g.crate(ix);
    burst(x, g.crateTop, motion ? age : SLIDE + 300, result.ok, unit, motion);
  }
  packer(g, 0, poses[0], time, age, motion);
  packer(g, 2, poses[2], time, age, motion);
  if (status === 'won' && motion) {
    for (let k = 0; k < 40; k++) {
      const x = hash(k) * g.w;
      const y = ((time * (60 + hash(k + 9) * 80) + hash(k + 4) * g.h) % (g.h + 40)) - 20;
      item(x, y, config.sizes[k % config.sizes.length], unit * .55, 1, k);
    }
  }
  if (buffer) {
    screen.setTransform(1, 0, 0, 1, 0, 0);
    screen.imageSmoothingEnabled = false;
    screen.drawImage(buffer, 0, 0, buffer.width * PIXEL * layout.pixelRatio, buffer.height * PIXEL * layout.pixelRatio);
  }
}
