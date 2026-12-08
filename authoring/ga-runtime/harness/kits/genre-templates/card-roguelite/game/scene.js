import { backdrop, line, oval, poly, rect, seeded, sparks } from './draw.js';
import { createCast, depth, person } from './cast.js';
import style from './art-settings.js';

export const quotaKey = 'quotaCard';
export const roundKey = 'cardShift';
export const firstAction = 'card-0';
export const winKey = 'cardWin';
export const lossKey = 'cardMiss';

const art = style.slots;
let speak;
let latest;
window.__GA_LIFE__ = () => latest;
const trailCast = {
  opening: [
    { speaker: 'scout', to: 'rope-handler', line: 'pathTaken' },
    { speaker: 'rope-handler', to: 'scout', line: 'readyCrew' },
  ],
  bark: { speaker: 'lookout', line: 'readyCrew' },
  reply: (S) => S.turn === 1,
};
const energyCost = (id) => id % 2 === 0 ? 2 : 1;

function geometry({ w, h, phone }) {
  const field = Math.min(w * .69, 950);
  const ground = h * (phone ? .56 : .62);
  return { w, h, phone, field, ground, left: w * (phone ? .24 : .30), right: w * (phone ? .73 : .70),
    scale: Math.min(w / (phone ? 495 : 1240), h / 800),
    handY: h * (phone ? .76 : .83), mapY: h * (phone ? .37 : .37) };
}

export const opening = () => '';
export function view({ S, config, layout, status, t, locale, tutorial, button, label, stat, legal, cues, palette }) {
  const g = geometry(layout);
  if (status !== 'playing') { speak = null; return; }
  speak = createCast(label, cues, t, trailCast);
  const intent = S.encounter.intents[(S.beat + S.path) % 4];
  const cards = Array.from(legal).filter((id) => id.startsWith('card-'));
  const meter = stat(t('condition', S), { style: 'health', meter: { max: config.health[S.tier] + 2,
    threshold: 2, now: S.hp, key: 'hp', title: t('condition', { hp: '' }), warn: S.hp <= 2 ? '!' : '' } });
  meter.dataset.gaTurn = 'turn';
  stat(t('opponent', S));
  if (S.relic.some(Boolean)) stat(t('relics', { n: S.relic[0] + S.relic[1] }));
  if (S.banked) stat(t('trophies', { n: S.banked }));
  if (S.mode === 'fight') {
    label(t('intent', { name: locale.names[intent] }), { x: g.right, y: g.ground - (g.phone ? 132 : 192),
      w: g.phone ? 168 : 240 }, { style: 'intent' });
    stat(t('energy', { n: S.energy, max: 2 }));
    label(t('drawPile', { n: Math.max(0, S.draw - cards.length) }), { x: g.phone ? 64 : g.w * .13, y: g.h * (g.phone ? .88 : .76) }, { style: 'stack' });
    label(t('discardPile', { n: S.discard }), { x: g.phone ? g.w - 132 : g.w * .87, y: g.h * (g.phone ? .88 : .76) }, { style: 'stack' });
    const correct = config.counters[intent];
    const step = g.phone ? g.w * .239 : Math.min(155, g.w * .125);
    cards.forEach((id, slot) => {
      const card = (Number(id.at(-1)) + S.encounter.hand + S.beat) % 4;
      const prompt = tutorial && card === correct;
      const face = button(id, locale.objects[card], { x: g.w / 2 + (slot - (cards.length - 1) / 2) * step, y: g.handY, w: step - 9 },
        { style: 'playing-card', hot: prompt,
          sub: t('cardCost', { n: energyCost(card) }),
          label: locale.objects[card] + ', ' + t('cardStrong', { name: locale.names[config.counters.indexOf(card)] }) });
      const icon = document.createElement('canvas');
      icon.width = 112;
      icon.height = 50;
      icon.className = 'card-figure';
      icon.setAttribute('aria-hidden', 'true');
      face.prepend(icon);
      tool(icon.getContext('2d'), card, palette);
      const matchup = document.createElement('small');
      matchup.className = 'card-matchup';
      matchup.textContent = locale.names[config.counters.indexOf(card)];
      face.append(matchup);
    });
    button('wait', t('waitCard'), { x: g.w - (g.phone ? 45 : 71), y: g.h - (g.phone ? 77 : 66) },
      { object: false, style: 'idle' });
    return;
  }
  const route = S.mode === 'route';
  if (route) label(t('runMap'), { x: g.w / 2, y: g.h * .32 }, { style: 'map-title' });
  label(t(route ? 'routeTitle' : S.lastResult ? 'rewardTitle' : 'lostReward'),
    { x: g.w * .5, y: g.h * (route ? .64 : .66) }, { style: 'intent' });
  const choices = Array.from(legal).filter((id) => id !== 'wait');
  choices.forEach((id, i) => {
    const upgrade = (S.round + S.path + i) % 4;
    const copy = route ? t(i ? 'riskyRoute' : 'safeRoute') : S.round % 2 === 0
      ? t(i ? 'toolGuard' : 'toolAttack') : t('cardBoost', { name: locale.objects[upgrade] });
    button(id, copy, { x: g.w * (i ? .73 : .27), y: g.h * (route ? .75 : .78), w: g.phone ? 151 : 204 },
      { style: 'choice', symbol: route ? (i ? '⤴' : '→') : (i ? '◇' : '✦') });
  });
  button('wait', t(route ? 'waitCard' : 'skipReward'), { x: g.w - (g.phone ? 45 : 70), y: g.h - (g.phone ? 77 : 66) },
    { object: false, style: 'idle' });
}

function tool(c, card, p) {
  const x = 56, y = 25;
  c.clearRect(0, 0, 112, 50);
  oval(c, x, y, 36, 22, p.ground);
  if (art.actor === 'car') {
    const offsets = [-19, 18];
    poly(c, [[24, 30], [38, 19], [46, 12], [65, 11], [75, 23], [89, 28], [88, 38], [25, 38]], p.ink);
    poly(c, [[30, 33], [41, 23], [49, 16], [64, 16], [73, 28], [85, 32], [85, 35], [31, 35]], card % 2 ? p.success : p.accent);
    for (const offset of offsets) oval(c, x + offset, 37, 7, 7, p.night);
    for (let i = 0; i < card + 1; i++) line(c, [[19, 19 + i * 5], [28, 17 + i * 5]], p.accent, 2);
  } else if (art.scenery === 'curtains') {
    rect(c, 43, 11, 28, 30, p.ink, 4);
    for (let i = 0; i < 3; i++) line(c, [[48, 18 + i * 7], [64, 18 + i * 7]], i === card % 3 ? p.accent : p.surface, 3);
    line(c, [[70, 21], [81, 17 + card * 3]], p.ink, 3);
  } else if (card === 0) {
    for (let i = 0; i < 4; i++) oval(c, x + (i - 1.5) * 7, 24, 13, 10, i % 2 ? p.accent : p.ink);
    oval(c, x + 12, 24, 8, 6, p.ground);
    line(c, [[42, 30], [36, 40], [26, 40]], p.accent, 3);
  } else if (card === 1) {
    line(c, [[39, 40], [70, 10]], p.ink, 6);
    poly(c, [[68, 7], [77, 12], [70, 23], [62, 18]], p.accent, p.ink, 2);
    line(c, [[42, 39], [36, 34]], p.accent, 4);
  } else if (card === 2) {
    rect(c, 45, 14, 22, 26, p.ink, 4);
    rect(c, 49, 18, 14, 17, p.surface, 3);
    oval(c, x, 25, 5, 7, p.accent);
    line(c, [[48, 14], [49, 9], [62, 9], [64, 14]], p.ink, 3);
  } else {
    poly(c, [[38, 10], [55, 14], [74, 8], [74, 36], [56, 43], [38, 36]], p.surface, p.ink, 2);
    line(c, [[43, 30], [53, 22], [59, 30], [68, 16]], p.accent, 3);
  }
}

function peaks(c, g, p, S, time) {
  const { w, h, ground } = g;
  const sunset = S.round > 12;
  const sun = g.phone ? [w * .76, ground - 180] : [w * .77, ground - 255];
  oval(c, ...sun, 61 * g.scale, 61 * g.scale, (sunset ? p.danger : p.surface) + 'df');
  for (let level = 0; level < 4; level++) {
    const shape = [[-60, h]];
    for (let i = 0; i <= 19; i++) {
      const stretch = i / 19;
      const x = w * stretch;
      const height = (.42 - .079 * level) * (.39 + .61 * Math.abs(Math.sin(stretch * (5.2 + level) + 1.6 * level)));
      const edge = seeded(i * 3 + level * 22) * .067;
      shape.push([x, ground - h * (height + edge)]);
    }
    shape.push([w, h]);
    poly(c, shape, [p.mid, p.success, p.night, p.ink][level]);
    const ridge = shape.slice(1, -1);
    line(c, ridge, p.surface + (level === 0 ? 'b5' : '35'), 2);
    for (let i = 1; i < ridge.length - 2; i++) {
      const [x, y] = ridge[i];
      const [a, b] = ridge[i + 1];
      if (level < 2 && y < b && y < ridge[i - 1][1]) {
        poly(c, [[x, y + 1], [a, b], [a + w * .026, b + h * .09], [x + w * .012, y + h * .05]],
          p.surface + (level ? '45' : '9a'));
      }
    }
  }
  for (let i = 0; i < 24; i++) {
    const x = w * seeded(i + 80), y = ground - seeded(i + 205) * 92 * g.scale;
    const k = (17 + i % 5 * 5) * g.scale;
    const drift = Math.sin(time * 1.2 + i) * g.scale * 2;
    line(c, [[x, y], [x + drift, y - k * 1.23]], p.night, k * .12);
    poly(c, [[x - k * .37, y - k * .25], [x + drift, y - k * 1.31], [x + k * .42, y - k * .22]], p.night);
    poly(c, [[x - k * .22, y - k * .38], [x + drift, y - k * 1.24], [x + k * .1, y - k * .28]], p.mid + 'a4');
  }
}
function stadium(c, g, p, isStage) {
  const { w, h, ground } = g;
  const horizon = h * .26;
  poly(c, [[0, horizon], [w, horizon], [w, h], [0, h]], p.night);
  if (isStage) {
    for (let i = 0; i < 23; i++) {
      const x = w * i / 22;
      poly(c, [[x, 0], [x + w / 36, 0], [x + w / 42, ground + 44], [x - 6, ground + 44]],
        i % 2 ? p.mid : p.ink);
    }
    poly(c, [[w * .31, 0], [w * .36, 0], [w * .89, ground + 73], [w * .40, ground + 73]], p.surface + '2a');
    poly(c, [[w * .73, 0], [w * .76, 0], [w * .48, ground + 86], [w * .08, ground + 86]], p.surface + '22');
  } else {
    for (let i = 0; i < 90; i++) {
      const x = seeded(i) * w, y = horizon + seeded(i + 51) * 53;
      rect(c, x, y, 7, 6, i % 3 ? p.mid : p.surface);
    }
    for (let i = 0; i < 7; i++) {
      const x = i * w / 6;
      line(c, [[x, horizon - 33], [x, ground + 20]], p.ink, 5);
      rect(c, x - 17, horizon - 33, 34, 12, p.surface, 2);
    }
    for (let i = 0; i < 6; i++) line(c, [[0, horizon + i * 15], [w, horizon + i * 15]], p.mid + '99', 1);
  }
}

function hero(c, x, y, k, p, time, hit) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  oval(c, 0, 0, 76, 18, '#1114254a');
  const offset = Math.sin(time * 4) * 4;
  c.translate(hit, offset);
  if (art.actor === 'car') {
    poly(c, [[-87, -12], [-79, -55], [-41, -60], [-18, -93], [42, -91], [66, -55], [96, -45], [103, -14]], p.ink, p.surface, 4);
    poly(c, [[-73, -33], [-59, -56], [-29, -60], [-13, -84], [35, -81], [59, -50], [94, -42], [95, -29]], p.accent);
    poly(c, [[-20, -58], [-8, -78], [31, -75], [50, -56]], p.mid);
    for (const a of [-57, 66]) {
      oval(c, a, -10, 24, 22, p.ink);
      oval(c, a, -10, 12, 12, p.ground);
      oval(c, a, -10, 5, 5, p.surface);
    }
    rect(c, 78, -37, 19, 8, p.surface, 2);
  } else {
    line(c, [[-17, -48], [-25, -18], [-43, -4]], p.ink, 24);
    line(c, [[13, -50], [23, -16], [40, -4]], p.ink, 24);
    poly(c, [[-41, -101], [-22, -126], [27, -123], [48, -75], [26, -39], [-39, -40]], p.accent, p.ink, 4);
    rect(c, -62, -111, 33, 60, p.mid, 8);
    line(c, [[17, -110], [40, -79], [69, -81]], p.accent, 20);
    rect(c, 60, -91, 36, 28, p.ink, 4);
    rect(c, 69, -88, 22, 20, p.surface, 3);
    oval(c, 2, -141, 29, 31, p.ink);
    oval(c, 7, -135, 22, 22, style.pack === 'monochrome-dither' ? p.ground : '#f4b68b');
    poly(c, [[-30, -146], [-22, -168], [10, -174], [30, -162], [37, -143]], p.surface, p.ink, 4);
    rect(c, 11, -140, 8, 7, p.ink, 3);
  }
  c.restore();
}
function obstacle(c, x, y, k, p, time, intent) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  oval(c, 0, 0, 91, 20, '#11142552');
  c.translate(0, Math.sin(time * 3) * 5);
  if (art.obstacle === 'car') {
    poly(c, [[-102, -13], [-100, -49], [-70, -61], [-39, -90], [23, -90], [58, -59], [95, -46], [99, -14]], p.ink, p.surface, 4);
    poly(c, [[-96, -36], [-70, -54], [-43, -67], [-31, -81], [20, -82], [59, -56], [88, -47], [93, -31]], p.danger);
    for (const a of [-67, 65]) {
      oval(c, a, -13, 23, 23, p.ink);
      oval(c, a, -13, 11, 11, p.mid);
    }
    line(c, [[-96, -34], [-71, -35]], p.surface, 7);
  } else if (art.obstacle === 'stage-rack') {
    poly(c, [[-85, -9], [-69, -111], [-30, -132], [74, -113], [90, -11]], p.ink, p.surface, 4);
    for (let i = 0; i < 48; i++) rect(c, -63 + 18 * (i % 8), -105 + Math.floor(i / 8) * 16, 7, 7, i % 3 ? p.mid : p.surface);
    if (intent === 0) line(c, [[-95, -30], [-58, -38], [-5, -94], [18, -142], [32, -151]], p.surface, 6);
  } else {
    for (let i = 0; i < 6; i++) {
      const dx = i * 29 - 75, dy = 45 + seeded(i + 9) * (intent === 3 ? 100 : 70);
      poly(c, [[dx - 41, 0], [dx - 18, -dy * .62], [dx + 4, -dy], [dx + 29, -dy * .55], [dx + 43, 0]],
        i % 2 ? p.ground : p.mid, p.ink, 3);
      poly(c, [[dx - 18, -dy * .62], [dx + 4, -dy], [dx + 29, -dy * .55], [dx + 5, -dy * .65]], p.surface + '89');
    }
  }
  c.restore();
}
export function paint(c, { S, config, layout, p, time, motion, age, effect, status }) {
  const g = geometry(layout);
  const { w, h, ground, scale: k } = g;

  backdrop(c, w, h, p.sky, p.mid);
  if (art.scenery === 'peaks') peaks(c, g, p, S, time);
  else stadium(c, g, p, art.scenery === 'curtains');
  poly(c, [[-50, ground + h * .16], [w * .26, ground - 14], [w * .72, ground - 40], [w + 40, ground + h * .11], [w + 40, h], [-40, h]],
    status === 'lost' ? p.night : p.ground, p.ink, 2);
  for (let i = 0; i < 110; i++) {
    const x = seeded(i + 50) * w;
    const y = ground + seeded(i + 90) * (h - ground);
    line(c, [[x, y], [x + 3 + seeded(i) * 13, y - 2]], p.ink + '29', 1 + i % 2);
  }
  const map = S.mode === 'route' && status === 'playing';
  const cardY = g.handY;
  poly(c, [[0, cardY - 66], [w, cardY - 84], [w, h], [0, h]], p.night, p.ink, 4);
  for (let i = 0; i < 35; i++) {
    const x = seeded(i * 7) * w, y = cardY - 45 + seeded(i) * (h - cardY + 45);
    line(c, [[x, y], [x + 26, y - 1]], p.surface + '20', 1);
  }
  if (map) {
    const x0 = w / 2 - g.field / 2, mapY = h * .48;
    const pts = Array.from({ length: config.rounds }, (_, i) => [x0 + i * g.field / (config.rounds - 1), mapY + Math.sin(i * 1.15) * (g.phone ? 30 : 66)]);
    poly(c, [[x0 - 27, mapY - 95], [w - x0 + 28, mapY - 106], [w - x0 + 35, mapY + 104], [x0 - 42, mapY + 96]], p.surface, p.ink, 4);
    line(c, pts, p.mid, 5);
    for (const [[x, y], i] of pts.map((xy, i) => [xy, i])) {
      oval(c, x, y, i === S.round ? 11 : 5, i === S.round ? 11 : 5, p.ink);
      oval(c, x, y, i === S.round ? 7 : 3, i === S.round ? 7 : 3, i < S.round ? p.success : p.accent);
    }
    const here = pts[S.round];
    const fork = [[here[0], here[1]], [Math.min(w - x0, here[0] + 45), here[1] - 42]];
    line(c, fork, p.danger, 4);
    oval(c, ...fork[1], 6, 6, p.accent);
  }
  const intent = S.encounter.intents[(S.beat + S.path) % 4];
  const impact = age > 25 && age < 620 ? Math.sin(Math.PI * Math.min(1, age / 620)) * 21 : 0;
  const animated = effect && age < 780;
  const pose = animated ? (effect.good ? S.mode === 'reward' ? 'celebrate' : 'work' : 'fail') : motion && Math.sin(time * 3) > .8 ? 'walk' : 'idle';
  const cast = [];
  if (!map) {
    for (const [index, id, x, y] of [[0, 'scout', g.left - k * (g.phone ? 66 : 96), ground - k * 18],
      [2, 'rope-handler', g.left + k * 41, ground - k * 12], [1, 'lookout', g.left - k * 34, ground + k * 14]]) {
      const projected = person(c, x, y, k * (index === 2 ? 103 : 118), p, { index, time, state: pose });
      cast.push({ id, role: 'npc', ...projected, revision: S.turn, action: effect?.id });
    }
    hero(c, g.left + k * (g.phone ? 74 : 123), ground + 22, k * .74, p, time, effect?.good ? impact : -impact * .4);
  } else {
    const x = g.left, y = ground + k * 15;
    const projected = person(c, x, y, 112 * k, p, { time, state: pose });
    cast.push({ id: 'lookout', role: 'npc', ...projected, revision: S.turn, action: effect?.id });
  }
  latest = { depth: depth(w * .4, ground), actors: cast };
  speak?.({ S, time, age, width: w, actors: cast, palette: p, status });
  if (S.mode === 'fight' || status !== 'playing') obstacle(c, g.right, ground - 14, k, p, time, intent);
  if (S.mode === 'fight' && status === 'playing') {
    for (const [x, value, maximum] of [[g.left, S.hp, config.health[S.tier] + S.relic[1]],
      [g.right, S.enemy, config.integrity + S.path + Math.floor(S.round / 3)]]) {
      const width = k * 132;
      rect(c, x - width / 2, ground + 23, width, 9, p.ink, 4);
      rect(c, x - width / 2 + 2, ground + 25, Math.max(0, (width - 4) * value / maximum), 5, p.surface, 3);
    }
  }
  if ((p.pack === 'monochrome-dither' || p.pack === 'bold-comic') && !map) {
    for (let i = 0; i < 110; i++) {
      const band = i % 5;
      const x = w * seeded(i * 3 + 14), y = ground * (.80 + band * .032);
      const shade = p.pack === 'monochrome-dither' ? p.surface + '89' : p.ink + '75';
      rect(c, x, y, p.pack === 'monochrome-dither' ? 2 : 4, p.pack === 'monochrome-dither' ? 2 : 4, shade);
    }
  }
  if (effect) sparks(c, effect.good ? g.right : g.left, ground - 88 * k, age, effect.good ? p.surface : p.danger, k);
  for (let i = 0; i < 22; i++) {
    const x = (seeded(i + 90) * (w + 60) + (motion ? time * (17 + i % 5) : 0)) % (w + 60) - 30;
    const y = ground - 38 - seeded(i + 28) * (g.phone ? 142 : 240);
    line(c, [[x, y], [x + 12 + (i % 4) * 4, y - 2]], p.surface + '6a', 1.5);
  }
}
