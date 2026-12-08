import { localMatch } from './local-match.mjs';
import { seats } from './market-view.mjs';

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const g = canvas.getContext('2d');
const query = new URLSearchParams(location.search);
const lang = query.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
const fast = query.has('fast');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, fast ? 0 : ms));
const copy = await fetch(`i18n/${lang}.json`).then((reply) => reply.json());
const t = (key, args = {}) => copy[key].replace(/\{(\w+)\}/g, (_, name) => args[name]);
const money = (amount) => (amount < 0 ? '−$' + -amount : '$' + amount);
const names = Object.fromEntries(seats.map((seat) => [seat, t(seat)]));
document.documentElement.lang = lang;
document.title = $('title').textContent = t('title');
canvas.setAttribute('aria-label', t('world'));
for (const seat of seats) $(seat + '-sign').textContent = names[seat];

const live = query.get('live') === '1';
let local;
let queuedView;
let view;
let pending = false;
let failed = false;
let shownEvent;
let arrival = 0;
let sizing;
const hotspots = {
  'crate-half': [55, 257], 'crate-full': [147, 284], discount: [80, 176], premium: [160, 176], open: [245, 228],
};
const palette = {
  player: ['#42695b', '#294b44', '#719688'], rival: ['#985c47', '#643e37', '#c37858'],
};
const size = (el, x, y) => {
  el.style.left = x + 'px';
  el.style.top = y + 'px';
};
function point(seat, [x, y]) {
  const { x: left, y: top, scale } = sizing[seat];
  return [left + x * scale, top + y * scale];
}
function resize() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const portrait = width < 735 && width / height < 1.13;
  const scale = portrait ? Math.min(width / 355, (height - 85) / 505, 1.4)
    : Math.min(width / 670, (height - 85) / 365, 2.2);
  const mid = width / 2;
  const top = portrait ? (height - 490 * scale) / 2 + 24 : (height - 328 * scale) / 2 + 22;
  sizing = {
    width, height, portrait,
    player: { x: mid - (portrait ? 174 : 305) * scale, y: top + (portrait ? 205 : 0) * scale, scale },
    rival: { x: mid + (portrait ? -117 : 27) * scale, y: top, scale },
  };
  if (view) layout();
}

function rect(fill, x, y, w, h) {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
}
function poly(fill, points) {
  g.beginPath();
  for (const [index, [x, y]] of points.entries()) {
    if (index) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
function ellipse(fill, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}
function box(x, y, w, h, depth, front, top, side) {
  rect(front, x, y, w, h);
  poly(top, [[x,y],[x+depth,y-depth/2],[x+w+depth,y-depth/2],[x+w,y]]);
  poly(side, [[x+w,y],[x+w+depth,y-depth/2],[x+w+depth,y+h-depth/2],[x+w,y+h]]);
}
function crate(x, y, full, shades) {
  box(x, y, 41, 16, 10, '#a86647', '#6c4c38', '#593f33');
  for (let i = 0; i < full; i++) {
    const xx = x + 6 + i % 5 * 8 + Math.floor(i / 5) * 3;
    const yy = y - 1 - Math.floor(i / 5) * 6;
    ellipse(shades[i % shades.length], xx, yy, 4.6, 4.1);
    ellipse('#ffedb782', xx - 1, yy - 1, 1.6, 1.2);
  }
  rect('#d4925f', x + 2, y + 4, 37, 2);
  rect('#6b4337', x + 16, y + 8, 9, 2);
}
function person(x, y, coat, stride, hat) {
  g.save();
  g.translate(x, y);
  ellipse('#33373366', 0, 1, 13, 4);
  poly('#2e3330', [[-8,-25],[8,-25],[7+stride,1],[1+stride,1],[0,-15],[-5-stride,1],[-11-stride,1]]);
  poly(coat, [[-8,-44],[8,-44],[15,-31],[9,-23],[-11,-22],[-16,-31]]);
  if (hat) poly('#eed8a3', [[-5,-39],[4,-39],[7,-23],[-6,-23]]);
  ellipse('#c28460', -12, -29, 3, 4);
  ellipse('#b67352', 10, -28, 3, 4);
  ellipse('#c88e64', 0, -51, 8, 9);
  ellipse(hat ? '#e5ba70' : '#443932', 0, -57, 9, 4);
  if (hat) ellipse('#d39559', 2, -56, 12, 2);
  ellipse('#342f29', 3, -51, 1.3, 1.3);
  g.restore();
}

function store(seat, pace, now) {
  const { x, y, scale } = sizing[seat];
  const stock = view.shops[seat];
  const [wall, dark, light] = palette[seat];
  const event = shownEvent?.seat === seat ? shownEvent : undefined;
  const active = !reduced && !fast && event ? Math.max(0, 1 - (now - arrival) / 420) : 0;
  const clerk = event?.kind === 'delivery' ? [107, 200] : event?.kind === 'price' ? [158, 184] : [238, 222];
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  ellipse('#27333072', 154, 274, 147, 21);
  const floor = [[16,237],[75,144],[273,144],[290,239],[84,282]];
  poly('#dbbe91', floor);
  g.save();
  g.clip();
  for (let row = 0; row < 7; row++) for (let col = -2; col < 11; col++) {
    const xx = col * 30 - row * 12, yy = 142 + row * 23;
    poly((col + row) % 2 ? '#b09e7b' : '#ddc29a', [[xx,yy],[xx+29,yy],[xx+17,yy+22],[xx-12,yy+22]]);
  }
  g.restore();
  poly('#86644d', [[16,237],[84,282],[290,239],[290,246],[84,289],[16,244]]);
  poly(dark, [[16,237],[16,149],[75,55],[75,144]]);
  rect(wall, 75, 54, 198, 90);
  for (let i = 0; i < 6; i++) rect('#292d2630', 76, 58 + i * 16, 196, 1);
  box(92, 76, 154, 47, 6, dark, light, dark);
  const glass = g.createLinearGradient(98, 77, 98, 122);
  glass.addColorStop(0, view.weather === 'rain' ? '#a2bbb6' : '#f0d5a2');
  glass.addColorStop(1, '#57746b');
  rect(glass, 99, 80, 141, 38);
  for (let i = 0; i < 4; i++) rect(dark, 107 + i * 35, 80, 3, 39);
  for (let i = 0; i < 10; i++) {
    const xx = 66 + i * 21;
    poly(i % 2 ? '#e6c591' : wall, [[xx,57],[xx+21,57],[xx+34,36],[xx+13,36]]);
  }
  rect('#3b352b', 66, 57, 211, 4);
  box(55, 150, 150, 39, 15, '#885a43', '#c4875d', '#644735');
  for (let i = 0; i < 3; i++) {
    const lift = event?.kind === 'delivery' ? Math.sin(active * Math.PI) * 16 : 0;
    crate(64 + i * 46, 151 - lift, Math.min(9, Math.max(0, stock.fresh * 2 - i * 9)),
      ['#d28248','#839759','#d6a34d']);
    crate(59 + i * 46, 188, Math.min(9, Math.max(0, stock.aged * 2 - i * 9)),
      ['#ad8e53','#9d7f49','#b8a567']);
  }
  // Price controls sit on the two shelf labels.
  rect('#664a38', 68, 172, 30, 9);
  rect('#664a38', 144, 172, 30, 9);
  const stride = Math.sin(pace * 4) * 2;
  person(clerk[0] + active * 12, clerk[1], light, stride, seat === 'rival');
  box(212, 218, 58, 36, 15, '#936446', '#d5a77c', '#654535');
  box(228, 209, 25, 12, 7, '#3d574b', '#83916e', '#283f37');
  const slip = event?.kind === 'register' ? 5 + active * 14 : 3;
  rect('#f6dcac', 234, 206 - slip, 14, slip);
  if (seat === 'player') {
    box(36, 247, 114, 17, 13, '#5f6c55', '#949574', '#3e4a3a');
    ellipse('#322e28', 47, 267, 6, 6);
    ellipse('#322e28', 141, 267, 6, 6);
    crate(41, 246, 6, ['#d28248','#839759','#d6a34d']);
    crate(99, 246, 10, ['#d28248','#839759','#d6a34d']);
  }
  g.restore();
}

function draw(now) {
  if (!view || !sizing) return;
  const { width, height, portrait } = sizing;
  const rain = view.weather === 'rain';
  const sky = g.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, rain ? '#465e66' : '#70867d');
  sky.addColorStop(1, rain ? '#3b4f50' : '#c2a180');
  rect(sky, 0, 0, width, height);
  for (let i = 0; i < 15; i++) {
    const x = width * i / 14;
    const y = height * (0.21 + (i * 31 % 13) * 0.013);
    rect('#253b3b60', x, y, width / 13, height * 0.55 - y);
    for (let j = 0; j < 3; j++) rect('#f2c88b6a', x + width * .017, y + 14 + 14 * j, width * .018, 7);
  }
  rect(rain ? '#7d8780' : '#b0a181', 0, height * .49, width, height);
  for (let i = 0; i < 11; i++) rect('#645c4b42', 0, height * (.51 + i * .055), width, 2);
  const pace = reduced || fast ? 0 : now / 1000;
  if (portrait) {
    if (view.shops.rival) store('rival', pace, now);
    store('player', pace, now);
  } else {
    store('player', pace, now);
    if (view.shops.rival) store('rival', pace, now);
  }
  for (let i = 0; i < 3; i++) {
    const loop = (pace * .046 + .18 + i * .32) % 1;
    const shopperScale = Math.min(1.45, Math.max(.62, width / 840));
    g.save();
    g.translate(width * loop, height * (.85 + (i % 2) * .03));
    g.scale(shopperScale, shopperScale);
    person(0, 0, ['#ac7556','#62624c','#5b505b'][i], Math.sin(pace * 8 + i) * 4, false);
    g.restore();
  }
}
function layout() {
  for (const seat of seats) {
    $(seat + '-front').hidden = !view.shops[seat];
    if (!view.shops[seat]) continue;
    size($(seat + '-front'), ...point(seat, [165, 36]));
    $(seat + '-tag').textContent = t('price', { price: money(view.shops[seat].price) });
  }
  $('day').textContent = t('day', view) + ' · ' + t(view.weather) + ' · ' + t('till-cash', { cash: money(view.shops.player.cash) });
  const actions = view.active === 'player' && !view.outcomes && !pending && !failed ? view.legal : [];
  const previous = document.activeElement?.dataset.gaAction;
  const buttons = actions.map(({ id }) => {
    const button = document.createElement('button');
    button.dataset.gaAction = id;
    button.textContent = t(id, { price: money(id === 'discount' ? 8 : 14) });
    size(button, ...point('player', hotspots[id]));
    return button;
  });
  $('actions').replaceChildren(...buttons);
  if (previous) buttons.find((button) => button.dataset.gaAction === previous)?.focus();
  $('bubble').hidden = Boolean(view.outcomes) || (!shownEvent && view.active !== 'rival');
  if (!$('bubble').hidden) {
    const seat = shownEvent?.seat ?? 'rival';
    const anchor = shownEvent?.kind === 'delivery' ? [108, 136]
      : shownEvent?.kind === 'price' ? [161, 124] : [221, 157];
    size($('bubble'), ...point(seat, anchor));
    $('bubble').dataset.event = shownEvent?.kind ?? 'thinking';
    $('bubble').textContent = !shownEvent ? t('thinking') : shownEvent.kind === 'delivery'
      ? t('delivery', shownEvent) : shownEvent.kind === 'price'
        ? t('tag', { price: money(shownEvent.value) }) : t('register', { revenue: money(shownEvent.revenue) });
  }
  $('ending').hidden = !view.outcomes;
  if (view.outcomes) {
    const champion = seats.find((seat) => view.outcomes[seat]?.success);
    $('result').textContent = champion ? t('champion', { shop: names[champion] }) : t('draw');
    $('totals').replaceChildren(...Object.keys(view.outcomes).map((seat) => {
      const row = document.createElement('span');
      const label = document.createElement('span');
      const value = document.createElement('b');
      row.classList.toggle('champion', seat === champion);
      label.textContent = names[seat];
      value.textContent = money(view.outcomes[seat].score);
      row.append(label, value);
      return row;
    }));
    $('recap').replaceChildren(...view.recap.map((event) => {
      const item = document.createElement('li');
      item.textContent = t('recap-' + event.kind, {
        ...event, price: money(event.value), revenue: money(event.revenue),
      });
      return item;
    }));
    $('reopen').textContent = t('reopen');
  }
  $('error').hidden = !failed;
}
function show(next) {
  shownEvent = next.events.find((event) => event.seat === 'rival') ?? next.events[0];
  arrival = performance.now();
  view = next;
  layout();
}

async function move(op, action) {
  const reply = await fetch('/live', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, action, match: view.match, revision: view.revision }),
  });
  if (!reply.ok) throw new Error('Live request failed');
  show(await reply.json());
}
async function rivalTurns() {
  while (view.active === 'rival') {
    await pause(shownEvent ? 475 : 280);
    if (live) await move('agent');
    else {
      if (!local.rival()) throw new Error('Local policy returned an illegal move');
      show(local.view());
    }
  }
}
async function run(op, action) {
  if (pending || failed) return;
  pending = true;
  layout();
  try {
    if (live) await move(op, action);
    else {
      if (op === 'reset') local.resetMatch(Number(query.get('seed')) || 700041);
      else local.human(action);
      show(local.view());
    }
    await rivalTurns();
  } catch {
    failed = true;
  } finally {
    pending = false;
    layout();
  }
}
$('actions').onclick = (event) => {
  const target = event.target.closest('[data-ga-action]');
  if (target) void run('human', target.dataset.gaAction);
};
$('reopen').onclick = () => { void run('reset'); };
const reconnect = document.createElement('button');
reconnect.textContent = t('refresh');
reconnect.onclick = () => location.reload();
$('error').append(t('unavailable'), document.createElement('br'), reconnect);
resize();
addEventListener('resize', resize);
try {
  if (live) {
    const reply = await fetch('/live');
    if (!reply.ok) throw new Error('Live match unavailable');
    show(await reply.json());
    pending = true;
    try { await rivalTurns(); } finally { pending = false; }
    layout();
  } else {
    local = localMatch(Number(query.get('seed')) || 700041, () => { queuedView = true; });
    show(local.view());
  }
} catch {
  failed = true;
  $('error').hidden = false;
}
function frame(now) {
  if (queuedView) {
    queuedView = false;
    show(local.view());
  }
  draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
