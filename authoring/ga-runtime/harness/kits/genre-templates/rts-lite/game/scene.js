import { line, oval, poly, rect, seeded } from './draw.js';
import art from './art-settings.js';
import { createCast, depth } from './cast.js';

export const clock = true;
export const quotaKey = 'dryCrossings';
export const roundKey = 'wave';
export const winKey = 'winReason';
export const lossKey = 'overflowReason';
export const opening = () => '';

const sides = [0, 1];
const layers = { 'flat-vector': 'flat', 'textured-wash': 'wash', 'bold-comic': 'comic' };
const lerp = (a, b, f) => a + (b - a) * f;
const crossX = [0.25, 0.75];
const stockX = [0.19, 0.81];
const bend = [-1, 1];

function place(layout) {
  const { w, h, phone } = layout;
  const wide = Math.min(w, h * 1.95);
  const frame = { x: (w - wide) / 2, w: wide, scale: Math.min(w / 880, h / 680) };
  const X = (fraction) => frame.x + wide * fraction;
  const Y = (fraction) => h * fraction;
  const pos = (x, y) => ({ x: X(x), y: Y(y) });
  const short = phone && h < 680;
  const band = (desktop, portrait, narrow) => short ? narrow : phone ? portrait : desktop;
  return {
    ...frame, X, Y, W: w, H: h,
    posts: crossX.map((x) => pos(x, band(.302, .296, .368))),
    crosses: crossX.map((x) => pos(x, band(.485, .427, .513))),
    builds: crossX.map((x) => pos(x, band(.397, .37, .438))),
    sends: crossX.map((x) => [pos(phone ? x : x - .067, band(.641, .534, .614)),
      pos(phone ? x : x + .067, band(.641, .604, .698))]),
    pumps: crossX.map((x) => [pos(x - .06, band(.569, .473, .551)), pos(x + .055, band(.569, .477, .553))]),
    stocks: stockX.map((x) => pos(x, band(.835, .822, .87))),
    piles: stockX.map((x) => pos(x, band(.756, .762, .806))),
    yard: pos(.5, band(.785, .705, .782)),
  };
}

function capacity(S, config, lane) {
  return config.base + config.build.gain * Number(S.built[lane]) +
    S.units.reduce((sum, unit, i) => sum +
      (unit.lane === lane && unit.eta === 0 ? config.pumps[i].gain : 0), 0);
}

let speak;

export function view({ S, config, layout, status, t, tutorial, button, label, stat, legal }) {
  const map = place(layout);
  document.querySelector('.tagline').textContent = t('subtitle');
  const etaLabel = (cost, time) => t(time === 1 ? 'etaOne' : 'eta', { cost, time });
  const nowPlaying = status === 'playing';
  stat(t('supplies', { n: S.stock }));
  const clockLabel = t('surgeIn', { time: Math.max(0, S.time * 7) });
  const clock = stat(clockLabel, { style: 'surge-clock', meter: { max: Math.max(...config.windows) * 7,
    threshold: 14, key: 'crest-timer', now: S.time * 7, warn: nowPlaying && S.time <= 2 && '!',
    title: t('surgeIn', { time: '' }) } });
  if (!clock.querySelector('b')) clock.id = 'clock';
  if (!nowPlaying) {
    speak = null;
    const captions = S.report.map(([west, east], index) =>
      t('crestReport', { n: index + 1, west: t(west.spill ? 'spillMark' : 'dryMark'), east: t(east.spill ? 'spillMark' : 'dryMark') }));
    crossingReport.setAttribute('aria-label', captions.join(' '));
    return;
  }
  speak = createCast(label, null, t, {
    opening: [
      { speaker: 'scout-tech', to: 'rig-tech', line: 'signalHeadsUp', group: 'yard-radio' },
      { speaker: 'rig-tech', to: 'scout-tech', line: 'signalCopy', group: 'yard-radio' },
    ],
    bark: { speaker: 'driver', line: 'signalDispatch' },
  });

  const width = layout.phone ? Math.min(148, layout.w * .35) : Math.min(155, map.w * .13);
  const mark = (id, key, values, place, symbol, style, sub) => {
    if (!legal.has(id)) return;
    button(id, t(key, values), { ...place, w: width }, { symbol, style, sub,
      hot: tutorial && (id === 'gather-0' && S.turn === 0 || id === 'build-0' && S.turn === 1) });
  };
  if (S.turn > 1) {
    const duty = S.hauler.job === 'idle' ? 'idleCrew' : S.hauler.job === 'build' ? 'crewBuilding' : 'crewMoving';
    label(t(duty, { n: S.hauler.eta }), map.yard, { style: 'crew-duty' });
  }

  for (const lane of sides) {
    const ready = capacity(S, config, lane);
    const name = t(lane === 0 ? 'left' : 'right');
    label(name + ' · ' + t('flow', { available: ready, needed: S.flow[lane] }), map.posts[lane],
      { style: 'flow-tag ' + (ready >= S.flow[lane] ? 'ready' : 'short') });
    mark('build-' + lane, 'build', { n: config.build.gain }, map.builds[lane], '▤', 'map-order build-order',
      etaLabel(config.build.cost, config.build.ticks));
    if (S.built[lane]) label(t('builtMarker'), map.builds[lane], { style: 'built-tag' });
    for (const index of sides) {
      const pump = config.pumps[index];
      const ticks = config.travel[lane] + pump.lag + Number(S.units[index].lane >= 0);
      mark('send-' + index + '-' + lane, index === 0 ? 'small' : 'large', { n: pump.gain },
        map.sends[lane][index], index === 0 ? '●' : '■', 'map-order unit-order', etaLabel(pump.cost, ticks));
    }
  }
  for (const index of sides) {
    const parts = config.sources[index];
    mark('gather-' + index, index === 0 ? 'near' : 'far', {}, map.stocks[index], '◆', 'map-order stock-order',
      etaLabel('+' + parts.yield, parts.first));
  }
  button('wait', t('waitClock'), { x: layout.w - (layout.phone ? 46 : 58), y: layout.h - 32 },
    { object: false, style: 'idle' });
}

function mixed(a, b, ratio) {
  const channels = (color) => [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));
  const other = channels(b);
  return '#' + channels(a).map((value, i) => Math.round(lerp(value, other[i], ratio)).toString(16).padStart(2, '0')).join('');
}

function junction(map, lane, f) {
  const flowX = crossX[lane] + bend[lane] * ((f - .52) ** 2 * .45 + .023 * Math.sin((f - .52) * 10));
  return [map.X(flowX), lerp(map.posts[lane].y - map.H * .062, map.H * .755, f)];
}

function hillside(c, map, p, variant) {
  const { X, Y, W, H } = map;
  const wash = variant === 'wash', comic = variant === 'comic';
  if (wash) {
    const sky = c.createLinearGradient(0, 0, W * .18, H);
    sky.addColorStop(0, p.surface);
    sky.addColorStop(.7, p.sky);
    sky.addColorStop(1, mixed(p.sky, p.ground, .49));
    c.fillStyle = sky;
  } else c.fillStyle = p.sky;
  c.fillRect(0, 0, W, H);

  const ridge = (points, color, stroke) => {
    if (!wash) { poly(c, points.concat([[W, H], [0, H]]), color, stroke, 3); return; }
    const shadow = c.createLinearGradient(0, Math.min(...points.map(([, y]) => y)), 0, H);
    shadow.addColorStop(0, mixed(color, p.sky, .48));
    shadow.addColorStop(.58, color);
    shadow.addColorStop(1, mixed(color, p.success, .34));
    c.fillStyle = shadow;
    c.beginPath();
    c.moveTo(...points[0]);
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i], [nextX, nextY] = points[i + 1];
      c.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    }
    c.lineTo(...points.at(-1));
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.fill();
  };
  ridge([[0, Y(.315)], [X(.1), Y(.247)], [X(.22), Y(.198)], [X(.36), Y(.258)],
    [X(.46), Y(.224)], [X(.52), Y(.225)], [X(.61), Y(.187)], [X(.70), Y(.171)], [X(.84), Y(.236)],
    [W, Y(.264)]], mixed(p.sky, p.ground, .66), comic ? p.ink : null);
  ridge([[0, Y(.42)], [X(.12), Y(.313)], [X(.29), Y(.332)], [X(.42), Y(.278)],
    [X(.54), Y(.306)], [X(.65), Y(.261)], [X(.79), Y(.303)], [W, Y(.322)]], p.ground);
  const grass = mixed(p.ground, wash ? p.success : p.accent, wash ? .23 : .22);
  ridge([[0, Y(.64)], [X(.1), Y(.53)], [X(.35), Y(.59)], [X(.53), Y(.48)],
    [X(.67), Y(.61)], [X(.86), Y(.56)], [W, Y(.62)]], grass);
  ridge([[0, Y(.862)], [X(.19), Y(.89)], [X(.33), Y(.83)], [X(.45), Y(.875)],
    [X(.61), Y(.845)], [X(.84), Y(.894)], [W, Y(.855)]], mixed(p.sky, p.surface, .54));

  const ink = comic ? p.ink : mixed(p.success, p.ground, .52);
  if (wash) {
    for (let i = 0; i < 94; i++) {
      const x = W * seeded(i * 5 + 77);
      const y = Y(.18 + .78 * seeded(i * 5 + 78));
      const brush = i % 4 === 0 ? p.surface : i % 4 === 1 ? p.success : p.mid;
      c.globalAlpha = .11;
      oval(c, x, y, 10 + 44 * seeded(i * 5 + 79), 3 + 12 * seeded(i * 5 + 80), brush);
    }
  }
  for (let i = 0; i < (wash ? 3300 : comic ? 550 : 85); i++) {
    const f = seeded(i * 3 + 11);
    const g = seeded(i * 3 + 12);
    const x = W * f, y = Y(.18 + g * .71);
    c.globalAlpha = wash ? .12 : comic ? .15 : .20;
    if (wash || comic) oval(c, x, y, wash ? 1 + 2.2 * seeded(i + 16) : 1.6, wash ? 1 + g * 1.15 : 1.6, ink);
    else line(c, [[x - 4, y + 2], [x - 1, y - 1], [x + 6, y - 1]], ink, 1.2);
  }
  c.globalAlpha = 1;
}

function tree(c, x, y, size, p, variant, n) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  const wash = variant === 'wash';
  const comic = variant === 'comic';
  const dark = mixed(p.ground, p.success, .66);
  const light = mixed(p.ground, p.surface, .54);
  oval(c, 4, 3, 18, 5, p.night + '28');
  line(c, [[0, 2], [0, -19]], mixed(p.ink, p.ground, .3), 3.5);
  if (art.site === 'orchard') {
    oval(c, 0, -24, 20, 15, dark + (wash ? 'db' : 'ff'));
    oval(c, -6, -29, 13, 12, mixed(dark, p.sky, .28) + 'd5');
    for (let i = 0; i < 5; i++) oval(c, -13 + seeded(n + i) * 26, -30 + seeded(i + n * 3) * 13, 2.1, 2.1, p.accent);
  } else {
    poly(c, [[-18, -8], [-11, -19], [-15, -19], [0, -46], [14, -19], [9, -19], [18, -8]],
      dark, comic ? p.ink : null, 2);
    poly(c, [[0, -43], [-11, -10], [-17, -9]], light);
  }
  c.restore();
}

function station(c, at, scale, p, comic) {
  c.save();
  c.translate(at.x, at.y);
  c.scale(scale, scale);
  rect(c, -34, -26, 70, 36, p.night + '26', 4);
  poly(c, [[-36, -49], [-38, -2], [23, -2], [42, -16], [42, -49]],
    p.surface, p.ink, comic ? 3 : 1.5);
  poly(c, [[23, -48], [42, -49], [42, -16], [23, -2]], mixed(p.surface, p.ground, .55));
  poly(c, [[-45, -45], [-20, -69], [26, -69], [47, -43], [25, -35], [-43, -36]],
    p.accent, p.ink, comic ? 3 : 1.5);
  line(c, [[-20, -69], [0, -37]], p.onAccent, 2);
  rect(c, -20, -24, 17, 22, p.ink, 2);
  rect(c, 5, -27, 12, 11, p.mid, 2);
  if (art.site === 'mill') {
    oval(c, -42, -16, 21, 21, p.ink);
    oval(c, -42, -16, 16, 16, p.ground);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      line(c, [[-42, -16], [-42 + Math.cos(a) * 15, -16 + Math.sin(a) * 15]], p.ink, 2.5);
    }
    oval(c, -42, -16, 5, 5, p.ink);
  } else {
    line(c, [[32, -46], [32, -79]], p.ink, 2);
    poly(c, [[33, -79], [51, -74], [33, -69]], p.success);
  }
  c.restore();
}

function plot(c, at, scale, p, color, count, comic) {
  c.save();
  c.translate(at.x, at.y);
  c.scale(Math.max(.65, scale), Math.max(.65, scale));
  oval(c, 0, 0, 44, 19, p.night + '29');
  for (let i = 0; i < count; i++) {
    const x = (i % 4) * 18 - 36 + Math.floor(i / 4) * 8;
    const y = Math.floor(i / 4) * -8 - 5;
    poly(c, [[x, y], [x, y - 13], [x + 15, y - 13], [x + 15, y], [x + 21, y - 4], [x + 21, y - 17],
      [x + 15, y - 13], [x, y - 13], [x + 7, y - 17], [x + 21, y - 17]], color, p.ink, comic ? 2.4 : 1.1);
    line(c, [[x + 2, y - 3], [x + 13, y - 11]], p.surface, 1.4);
  }
  c.restore();
}

function terrain(c, map, p, variant) {
  const { W, X, Y, crosses, yard } = map;
  const comic = variant === 'comic';
  hillside(c, map, p, variant);
  for (const lane of sides) {
    const stream = Array.from({ length: 31 }, (_, i) => junction(map, lane, i / 30));
    const width = Math.min(52, W * .09);
    line(c, stream, comic ? p.ink : mixed(p.ground, p.ink, .18), width + 9);
    line(c, stream, mixed(p.mid, '#306a7d', variant === 'flat' ? .13 : .54), width);
    line(c, stream.map(([x, y]) => [x - width * .25, y]), p.surface + '60', 2);
  }

  const y = crosses[0].y;
  const road = [[-15, y + 14], [X(.19), y], [X(.415), y], [X(.55), y - 10],
    [X(.81), y], [W + 16, y - 9]];
  for (const lane of sides) {
    const cross = crosses[lane];
    const track = [[yard.x, yard.y + 1], [lerp(yard.x, cross.x, .39), Y(.664)], [cross.x, cross.y + 12]];
    line(c, track, p.night + '36', 21);
    line(c, track, mixed(p.surface, p.ground, .38), 16);
    line(c, [[map.piles[lane].x, map.piles[lane].y], [yard.x, yard.y]], p.surface + '8f', 10);
  }

  line(c, road.map(([x, y]) => [x, y + 5]), p.night + '55', 54);
  line(c, road, p.ink, comic ? 51 : 46);
  line(c, road, mixed(p.night, p.sky, .27), comic ? 43 : 41);
  c.setLineDash([12, 15]);
  line(c, road, p.surface + 'c9', 2);
  c.setLineDash([]);
  for (const lane of sides) {
    const cross = crosses[lane];
    rect(c, cross.x - 33, cross.y - 23, 66, 6, p.surface, 1);
    rect(c, cross.x - 33, cross.y + 20, 66, 6, p.surface, 1);
    for (const dir of [-1, 1]) {
      line(c, [[cross.x + 33 * dir, cross.y + 34], [cross.x + 33 * dir, cross.y + 14]], p.ink, 3);
      rect(c, cross.x + 33 * dir - 4, cross.y + 8, 8, 9, p.surface, 1);
    }
  }

  const pockets = [[.07, .38], [.43, .38], [.58, .35], [.91, .361], [.09, .565], [.95, .594],
    [.39, .715], [.62, .69], [.12, .876], [.83, .893], [.42, .915], [.61, .9]];
  pockets.forEach(([x, y], j) => {
    for (let i = 0; i < 4; i++) {
      const scatter = seeded(j * 5 + i) - .5;
      const a = Math.max(.43, map.scale) * (.66 + seeded(i * 7 + j) * .45);
      tree(c, X(x + scatter * .08), Y(y + i * .012 - scatter * .016), a, p, variant, j * 7 + i);
    }
  });
  const home = { x: yard.x, y: yard.y - Math.min(31, map.W * .047) };
  station(c, home, Math.max(.77, map.scale * 1.13), { ...p, onAccent: p['on-accent'] }, comic);
}

function truck(c, x, y, size, p, kind, active, time) {
  const rig = kind === 2, loader = kind === 0;
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  oval(c, 3, 8, rig ? 27 : 22, 8, p.night + '55');
  rect(c, -19, -5, 38, 14, p.ink, rig ? 6 : 4);
  for (const wheel of [-12, 12]) oval(c, wheel, 4, 5, 5, p.ground);
  const color = loader ? p.accent : rig ? mixed(p.danger, p.accent, .25) : p.success;
  const shoulder = rig ? 21 : 17;
  poly(c, [[-shoulder, -8], [-shoulder, -21], [-10, -25], [10, -25],
    [shoulder, -19], [shoulder, -8]], color, p.ink, 1.7);
  rect(c, -13, -22, 11, 8, p.surface, 1);
  if (loader) {
    line(c, [[9, -14], [21, -16], [27, -9]], p.ink, 5);
    poly(c, [[23, -8], [32, -6], [29, 3], [24, 2]], p.mid, p.ink, 1.5);
  } else {
    line(c, [[3, -12], [11, -12], [20, -6]], p.surface, rig ? 5 : 3);
    oval(c, rig ? 11 : 9, -22, rig ? 8 : 5, 3, p.mid);
  }
  if (active) oval(c, 3, -27, 3 + 1.5 * Math.sin(time * 8), 2.5, p.surface);
  c.restore();
}

function person(c, x, y, k, p, step, jacket, signal) {
  oval(c, x + 1, y + 1, 7 * k, 3 * k, p.ink + '38');
  line(c, [[x - 2 * k, y], [x - (2 + step) * k, y - 8 * k]], p.ink, 2.6 * k);
  line(c, [[x + 2 * k, y], [x + (2 + step) * k, y - 8 * k]], p.ink, 2.6 * k);
  rect(c, x - 4.5 * k, y - 18 * k, 9 * k, 11 * k, jacket, 2 * k);
  oval(c, x, y - 19 * k, 3.3 * k, 4.3 * k, p.surface);
  rect(c, x - 5 * k, y - 25 * k, 10 * k, 4 * k, jacket, 2 * k);
  if (signal) line(c, [[x + 3 * k, y - 15 * k], [x + 9 * k, y - 18 * k], [x + 10 * k, y - 24 * k]], jacket, 3 * k);
}

let ground;
let groundKey;
let priorPose = new Map();
let life = { actors: [], depth: null };
let stage;
window.__GA_LIFE__ = () => life;
window.__GA_ART_STAGE__ = () => stage;

function actorFrame(id, role, x, y, height, state, action, turn) {
  const previous = priorPose.get(id);
  const changed = previous?.state !== state || previous?.turn !== turn && action;
  const actor = { id, role, x, y, height, state, action, turn,
    revision: (previous?.revision ?? 0) + Number(Boolean(changed)) };
  priorPose.set(id, actor);
  return actor;
}

function unitAt(from, to, unit, age) {
  if (!unit.total || !unit.eta) return to;
  const settle = Math.max(0, Math.min(1, age / 950));
  const moved = Math.max(0, Math.min(1, (unit.total - unit.eta - 1 + settle) / unit.total));
  return { x: lerp(from.x, to.x, moved), y: lerp(from.y, to.y, moved) };
}

function ripples(c, map, p, S, time) {
  for (const lane of sides) {
    const water = mixed(p.mid, '#287184', .56);
    const reach = 0.40 + (8 - S.time) * .015;
    const [crestX, crestY] = junction(map, lane, reach);
    const pulse = 1 + .10 * Math.sin(time * 3);
    oval(c, crestX, crestY, (9 + S.flow[lane] * 1.4) * pulse, 7, water);
    for (let index = 0; index < 7; index++) {
      const f = (index / 7 + time * (.145 + .009 * S.flow[lane])) % 1;
      const [x, y] = junction(map, lane, f);
      if (Math.abs(y - map.crosses[lane].y) < 31) continue;
      const width = Math.min(map.W * .054, 43) * (.4 + .6 * Math.sin(f * Math.PI));
      const lean = Math.sin(f * 10) * 4;
      const crest = [[x - width / 2, y], [x - width / 5, y + 3], [x + width / 6, y + lean],
        [x + width / 2, y - 2], [x + width / 5, y + lean + 7], [x - width / 5, y + 10]];
      poly(c, crest, index % 2 === 0 ? p.surface + '78' : p.night + '55');
    }
    for (let index = 0; index < 22; index++) {
      const v = (index / 22 + time * (.13 + .008 * S.flow[lane])) % 1;
      if (Math.abs(junction(map, lane, v)[1] - map.crosses[lane].y) < 27) continue;
      const [x, y] = junction(map, lane, v);
      const spread = Math.min(15, map.W * .033) * (seeded(17 + index) - .5) * 2;
      line(c, [[x + spread, y], [x + spread + 2, y + 5 + 3 * seeded(index + 9)]],
        index % 4 === 0 ? p.surface : p.surface + '9f', index % 4 === 0 ? 2.8 : 1.5);
    }
  }
}

function ceremony(c, map, p, S, status, age, motion) {
  const last = S.report.at(-1);
  if (!last) return;
  const ending = status !== 'playing';
  const crestAge = Math.max(0, Math.min(1, age / 950));
  for (const entry of last) {
    const { x, y } = map.crosses[entry.lane];
    if (entry.spill) {
      const width = Math.min(map.w * .118, 155);
      const flood = mixed(p.mid, '#2a6577', .45);
      poly(c, [[x - width, y - 9], [x - width * .63, y - 22], [x + width * .8, y - 18],
        [x + width, y + 5], [x + width * .69, y + 27], [x - width * .42, y + 22]], flood);
      for (let i = 0; i < 7; i++) {
        const fx = x - width * .64 + i * width * .24;
        line(c, [[fx - 5, y + 1], [fx, y + 6], [fx + 7, y + 3]], p.surface + 'cf', 2.2);
      }
    }
    if (ending || age < 950) {
      const spread = 33 + (motion ? 35 * crestAge : 0);
      const color = entry.spill ? p.danger : p.success;
      line(c, [[x - spread, y + 32], [x - spread, y + 24], [x + spread, y + 24], [x + spread, y + 32]],
        color, 3.4);
    }
  }
}

function laneDisplay(c, map, p, S) {
  for (const lane of sides) {
    const cross = map.crosses[lane];
    const complete = S.built[lane];
    const building = S.hauler.job === 'build' && S.hauler.place === lane;
    if (!complete && !building) continue;
    const { x, y } = cross;
    rect(c, x - 24, y - 12, 48, 24, complete ? p.surface : p.ground, 3);
    for (let index = -1; index <= 1; index++) {
      rect(c, x + index * 14 - 5, y - 8, 10, 16, complete ? p.ink : p.accent, 3);
    }
  }
}

function actionPulse(c, map, p, age, effect, motion) {
  if (!motion || !effect || age < 0 || age >= 1030 || effect.id === 'wait') return;
  const [type, a, b] = effect.id.split('-');
  const at = type === 'gather' ? map.piles[Number(a)] : type === 'build' ? map.crosses[Number(a)] :
    map.pumps[Number(b)][Number(a)];
  const fraction = age / 1030;
  c.save();
  c.globalAlpha = 1 - fraction * .78;
  const radius = 14 + 66 * fraction;
  for (let index = 0; index < 12; index++) {
    const angle = index * Math.PI / 6 + fraction;
    const x = at.x + Math.cos(angle) * radius, y = at.y + Math.sin(angle) * radius * .6;
    line(c, [[x, y], [x + 6 * Math.cos(angle), y + 5 * Math.sin(angle)]],
      index % 3 === 0 ? p.ink : p.surface, 3.8);
  }
  c.restore();
}

function route(c, a, b, color) {
  c.setLineDash([5, 8]);
  line(c, [[a.x, a.y], [lerp(a.x, b.x, .65), lerp(a.y, b.y, .35)], [b.x, b.y]], color, 2.6);
  c.setLineDash([]);
}

const crossingReport = document.querySelector('#crossing-report');
let reportKey;

function paintReport(rows, p, dpr) {
  const { width, height } = crossingReport.getBoundingClientRect();
  if (!width || !height) return;
  const key = JSON.stringify([width, height, dpr, rows]);
  if (key === reportKey) return;
  reportKey = key;
  crossingReport.width = Math.round(width * dpr);
  crossingReport.height = Math.round(height * dpr);
  const c = crossingReport.getContext('2d');
  c.scale(dpr, dpr);
  const column = width / rows.length;
  for (const [index, crest] of rows.entries()) {
    const x = index * column + 2;
    const y = 2;
    rect(c, x, y, column - 4, height - 4, p.ground, 5);
    line(c, [[x + 9, height / 2], [x + column - 13, height / 2]], p.ink + '78', 3);
    for (const { lane, spill } of crest) {
      const cx = x + (lane === 0 ? .29 : .69) * column;
      const cy = height / 2;
      oval(c, cx, cy, 13, 13, spill ? p.danger : p.success);
      const marks = spill ? [[cx - 5, cy - 4], [cx + 5, cy + 4]] :
        [[cx - 5, cy], [cx - 1, cy + 4], [cx + 5, cy - 4]];
      line(c, marks, p.surface, 2.4);
      if (spill) line(c, [[cx - 5, cy + 4], [cx + 5, cy - 4]], p.surface, 2.4);
    }
  }
}

export function paint(c, { S, config, p, layout, time, motion, status, effect, age }) {
  const map = place(layout);
  const { W, H, yard, piles } = map;
  const variant = layers[p.pack] ?? 'flat';
  const key = [W, H, layout.dpr, p.pack].join(':');
  if (key !== groundKey) {
    groundKey = key;
    ground = document.createElement('canvas');
    ground.width = Math.round(W * layout.dpr);
    ground.height = Math.round(H * layout.dpr);
    const base = ground.getContext('2d');
    base.scale(layout.dpr, layout.dpr);
    terrain(base, map, p, variant);
  }
  c.drawImage(ground, 0, 0, W, H);
  ripples(c, map, p, S, time);
  laneDisplay(c, map, p, S);
  if (effect?.newRound || status !== 'playing') ceremony(c, map, p, S, status, age, motion);

  const k = Math.max(.57, Math.min(1.37, map.scale * 1.03));
  plot(c, piles[0], k, p, p.surface, S.nearLeft * 2, variant === 'comic');
  plot(c, piles[1], k, p, mixed(p.surface, p.accent, .2), 7, variant === 'comic');
  const truckHome = { x: yard.x + 38 * k, y: yard.y - 12 };
  const target = S.hauler.job === 'build' ? map.crosses[S.hauler.place] :
    S.hauler.place >= 0 ? piles[S.hauler.place] : truckHome;
  const hauler = S.hauler.job === 'idle' ? truckHome :
    S.hauler.job === 'gather' && S.events.includes('delivered') ? truckHome : unitAt(truckHome, target, S.hauler, age);
  if (S.hauler.job !== 'idle') route(c, truckHome, target, p.accent);
  truck(c, hauler.x, hauler.y, k, p, 0, S.hauler.job !== 'idle', time);

  const actors = [];
  for (const index of sides) {
    const unit = S.units[index];
    const home = { x: yard.x + (index ? 108 : -112) * k, y: yard.y - 17 };
    const destination = unit.lane >= 0 ? map.pumps[unit.lane][index] : home;
    const origin = unit.from >= 0 ? map.pumps[unit.from][index] : home;
    if (unit.eta > 0) route(c, origin, destination, index === 0 ? p.success : p.danger);
    const at = unitAt(origin, destination, unit, age);
    truck(c, at.x, at.y, k, p, index + 1, unit.lane >= 0, time);
    const px = at.x - 27 * k;
    const action = effect?.id.startsWith('send-' + index + '-') ? effect.id : null;
    const state = unit.eta > 0 ? 'walk' : unit.lane >= 0 ? 'work' : 'idle';
    person(c, px, at.y, k, p, Math.sin(time * 5 + index) * .7, index === 0 ? p.success : p.accent, Boolean(action));
    actors.push(actorFrame(index ? 'rig-tech' : 'scout-tech', 'npc', px, at.y - 25 * k, 25 * k, state, action, S.turn));
  }
  const action = effect && !effect.id.startsWith('send-') ? effect.id : null;
  const signal = Boolean(action) && age < 360;
  const driverState = signal ? 'react' : S.hauler.job === 'build' ? 'work' : S.hauler.job === 'gather' ? 'walk' : 'idle';
  const px = hauler.x + 28 * k;
  person(c, px, hauler.y, k, p, Math.sin(time * 6) * .65, p.accent, signal);
  const driver = actorFrame('driver', 'player', px, hauler.y - 25 * k, 25 * k, driverState, action, S.turn);
  life = { actors: [driver, ...actors], depth: depth(yard.x, yard.y) };
  stage = { scene: art.site, subjects: life.actors.map(({ id, x, y, height }) => {
    const feet = { x, y: y + height };
    return { id, kind: 'actor', layer: c.canvas, height, root: feet, contact: { point: feet, surface: feet },
      bounds: { x: x - height * .23, y, width: height * .46, height },
      face: { x: x - height * .13, y: y + height * .08, width: height * .26, height: height * .28 } };
  }) };
  speak?.({ S, time, age: S.last === 'wait' ? Infinity : age, width: W, actors: life.actors, palette: p, status });
  actionPulse(c, map, p, age, effect, motion);
  if (status !== 'playing') paintReport(S.report, p, layout.dpr);
}
