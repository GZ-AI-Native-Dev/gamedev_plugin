import { oval, line, poly, rect } from './draw.js';
import { paintWater, paintLife, paintSpecimen } from './water.js';
import art from './art-settings.js';

export const quotaKey = 'quota';
export const roundKey = 'ticks';
export const winKey = 'fishWin';
export const lossKey = 'fishMiss';

const sites = [0, 1];
const point = (layout, spot) => ({
  x: layout.w * (spot === 0 ? .29 : .70),
  y: layout.h * (layout.phone ? .52 : .535) + spot * layout.h * .055,
});
const releaseCopy = (t, { fish, size }) => t('releaseCard', { fish: t('fish' + fish), size });

export function record(log, t) {
  return log.map((entry) => releaseCopy(t, entry));
}

let paintedRig;

export function resultArt(canvas, log) {
  paintSpecimen(canvas, log, art);
}

window.__GA_LIFE__ = () => ({ actors: paintedRig ? [paintedRig.pose] : [] });
window.__GA_ART_STAGE__ = () => ({ scene: art.site, subjects: paintedRig ? [paintedRig.subject] : [] });

export function view({ S, config, layout, status, t, button, label, stat, legal }) {
  if (status !== 'playing') return;
  const { w, h, phone } = layout;
  const deck = h * .87;
  const { x, y } = point(layout, S.spot);
  const light = t(S.light === 'soft' ? 'early' : S.light === 'fading' ? 'fading' : 'midday');
  stat(t('conditions', { light, wind: t('wind' + S.weather) }), { style: 'weather' });
  if (S.mode === 'ready') {
    for (const site of sites) {
      const at = point(layout, site);
      label(t('site' + site), { x: at.x, y: phone ? h * .441 : at.y - 60 },
        { style: 'site-name' });
      if (site === S.spot) {
        button('cast', t('cast'), { x, y: y + 37, w: phone ? 113 : 150 }, { style: 'cast-action', hot: true });
      } else if (legal.has('spot-' + site)) {
        button('spot-' + site, t('cue' + site), { x: at.x, y: at.y + 37 }, {
          style: 'move-action', sub: t('timeCost'), label: t('site' + site) + ' · ' + t('timeCost'),
        });
      } else label(t('cue' + site), { x: at.x, y: at.y + 36 }, { style: 'site-cue' });
    }
    label(t('rig', { bait: t('bait-' + S.bait), depth: t('depth-' + S.depth) }),
      { x: w * .5, y: deck - 46 }, { style: 'rig' });
    if (legal.has('bait-' + (1 - S.bait))) {
      button('bait-' + (1 - S.bait), t('bait-' + (1 - S.bait)), { x: w * .27, y: deck + 13 },
        { style: 'tackle bait', symbol: '◒' });
      button('depth-' + (1 - S.depth), t('depth-' + (1 - S.depth)), { x: w * .59, y: deck + 13 },
        { style: 'tackle depth', symbol: '↧' });
    }
    button('wait', t('wait'), { x: w * .87, y: deck + 13 }, { object: false, style: 'idle' });
    return;
  }

  if (S.mode === 'fight') {
    const load = S.tension + S.fight[S.pulse % S.fight.length] + 16;
    const max = config.lineLimit[S.tier] - (S.round >= config.beats[1] ? 8 : 0);
    const surge = load >= max || S.fight[S.pulse % S.fight.length] >= 20;
    label(t(surge ? 'run' : 'lull'), { x, y: y - 86 }, { style: 'tug ' + (surge ? 'surge' : 'lull') });
    const meter = label(t('load', { load: Math.max(0, load), max }), { x, y: y - 33 },
      { style: 'line-gauge', attrs: { 'data-ga-hud': 'line', 'aria-label': t('tension') } });
    meter.dataset.gaLevel = surge ? 'danger' : 'ok';
    label(t('distance', { length: S.distance }), { x, y: y + 72 }, { style: 'distance' });
    button('yield', t('yield'), { x: w * .24, y: deck + 13, w: phone ? 135 : 164 },
      { style: 'fight-action', hot: surge });
    button('reel', t('reel'), { x: w * .61, y: deck + 13, w: phone ? 123 : 164 },
      { style: 'fight-action', hot: !surge });
    button('wait', t('hold'), { x: w * .88, y: deck + 13 }, { object: false, style: 'idle' });
    return;
  }

  const bite = S.mode === 'bite';
  const guiding = legal.has('mend');
  const primary = guiding ? 'mend' : bite ? 'strike' : 'wait';
  button(primary, t(primary), { x, y: y + 47, w: phone ? 140 : 165 }, { style: 'cast-action', hot: true });
  const other = bite ? 'wait' : 'strike';
  if (legal.has(other)) button(other, t(other), { x: w * .25, y: deck + 13 }, { style: 'tackle' });
  if (legal.has('recast')) button('recast', t('recast'), { x: w * .56, y: deck + 13 }, { style: 'tackle' });
  if (guiding) button('wait', t('wait'), { x: w * .87, y: deck + 13 }, { object: false, style: 'idle' });
}

function tackle(c, layout, S, effect, age, motion) {
  if (S.mode !== 'ready' || !S.casts) return;
  const { w, h, phone } = layout;
  const deck = h * .841;
  const r = phone ? 18 : 25;
  const ease = Math.sin(Math.PI * Math.max(0, Math.min(1, age / 680)));
  const lift = (type) => motion && effect?.id.startsWith(type + '-') ? -ease * (phone ? 30 : 43) : 0;

  const bx = w * .27;
  oval(c, bx, deck + 2, r + 12, r * .48 + 2, art.trim);
  oval(c, bx, deck - 2, r + 9, r * .46, art.glint);
  c.save();
  c.translate(bx, deck - 4 + lift('bait'));
  if (S.bait === 0) {
    oval(c, 1, -1, 11, 5.5, art.shore);
    for (const side of [-1, 1]) line(c, [[-3, 0], [-14, side * 8], [-20, side * 8]], art.shore, 2.2);
    line(c, [[7, -1], [16, -7], [22, -9]], art.trim, 1.6);
    oval(c, 7, -3, 2, 2, art.sun);
  } else {
    poly(c, [[-18, 4], [-10, -8], [12, -7], [21, 1], [10, 7]], art.float, art.trim, 2);
    line(c, [[-8, -5], [-2, 4], [8, 5]], art.sun, 2);
  }
  c.restore();

  const dx = w * .59, offset = lift('depth');
  rect(c, dx - r - 5, deck - 7, r * 2 + 10, 14, art.trim, 4);
  line(c, [[dx - r, deck + 1], [dx + r, deck + 1]], art.sun, 2);
  line(c, [[dx - r, deck - 1], [dx, deck - 13 + offset], [dx + r - 4, deck - 3]], art.glint, 2);
  oval(c, dx, deck - (S.depth ? 19 : 13) + offset, 4, 9, art.float);
}

export function paint(c, frame) {
  const { S, config, layout, time, motion, effect, age } = frame;
  const { w, h, phone } = layout;
  paintWater(c, frame, art, point(layout, 0), point(layout, 1));
  const { x, y } = point(layout, S.spot);
  const drawFish = S.notice === 'landed' && (age < 1600 || frame.status === 'won');
  const loaded = S.mode === 'fight';
  const bob = motion ? Math.sin(time * 3) : 0;
  const pulse = loaded ? S.fight[S.pulse % S.fight.length] : 0;
  const hookAge = motion ? Math.max(0, Math.min(1, age / 420)) : 1;
  const retrieval = effect?.id === 'recast';
  const retrieving = motion && retrieval && age >= 0 && age < 575;
  const showFloat = S.mode !== 'ready' || drawFish || retrieving;
  // The rod pivots in a deck socket. Its spool is the readable front of
  // this mechanical actor, and the socket stays fixed as the shaft flexes.
  const shoulder = [w * (phone ? .85 : .84), h * .83];
  const reel = { x: shoulder[0] - 13, y: shoulder[1] - 14 };
  const radius = phone ? 17 : 24;
  const moving = motion && effect?.id.startsWith('spot-') && age < 620;
  const reacts = motion && effect && age < 620 &&
    ['cast', 'mend', 'recast', 'strike', 'reel', 'yield'].includes(effect.id);
  const flex = reacts ? Math.sin(Math.PI * hookAge) * (effect.id === 'reel' ? 13 : 32) : 0;
  const lastX = moving ? point(layout, 1 - S.spot).x : x;
  const tipX = x + (lastX - x) * (1 - hookAge) + Math.min(w * .14, 148);
  const tip = [tipX, y - 110 + (loaded ? pulse * .82 : 0) + bob * 4 - flex];
  const rodBend = (loaded ? pulse * 1.4 + 15 : 9) - flex * .46;
  const splash = motion && age >= 0 && age < 470 &&
    (['cast', 'strike', 'reel', 'yield'].includes(effect?.id) || S.notice === 'firmBite');
  let fy = y + bob * 3;
  if (S.mode === 'nibble') fy += 5 + Math.abs(bob) * 4;
  if (S.mode === 'bite') fy += 17;
  if (S.mode === 'drift' && effect?.id === 'cast') fy -= 95 * Math.sin(Math.PI * hookAge);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(...shoulder);
  c.quadraticCurveTo(shoulder[0] - w * .2, y - 180 + rodBend, ...tip);
  c.strokeStyle = art.trim;
  c.lineWidth = phone ? 7 : 9;
  c.stroke();
  c.strokeStyle = art.glint;
  c.lineWidth = phone ? 2 : 2.8;
  c.stroke();
  rect(c, shoulder[0] - 14, shoulder[1] - 3, 28, 12, art.trim, 3);
  oval(c, reel.x, reel.y, radius, radius + 1, art.trim);
  oval(c, reel.x, reel.y, radius * .67, radius * .67, art.wood);
  const crank = reacts && ['reel', 'yield', 'recast'].includes(effect.id)
    ? hookAge * Math.PI * (effect.id === 'yield' ? -4 : 4) : -.32;
  const dx = Math.cos(crank) * radius * .54, dy = Math.sin(crank) * radius * .54;
  line(c, [[reel.x - dx, reel.y - dy], [reel.x + dx, reel.y + dy]], art.glint, 2);
  const root = { x: shoulder[0], y: shoulder[1] };
  const face = { x: reel.x - radius, y: reel.y - radius, width: radius * 2, height: radius * 2 };
  const rodTop = Math.min(tip[1], y - 130 + rodBend);
  const corners = { x: Math.min(tip[0], face.x), y: rodTop,
    width: Math.max(shoulder[0] + 14, tip[0] + 5) - Math.min(tip[0], face.x),
    height: root.y + 9 - rodTop };
  paintedRig = {
    subject: { id: 'rig', kind: 'actor', layer: c.canvas, bounds: corners, face, root,
      height: corners.height, contact: { point: root, surface: { x: shoulder[0], y: shoulder[1] - 3 } } },
    pose: { id: 'rig', role: 'player', x: corners.x, y: corners.y, height: corners.height,
      revision: S.turn, state: reacts ? 'work' : 'idle', action: reacts ? effect.id : null },
  };

  if (showFloat) {
    const driftBack = retrieving ? Math.min(1, age / 550) ** .88 : 0;
    const endX = x + (loaded ? bob * Math.max(6, pulse * .55) : 0) + (shoulder[0] - x) * driftBack;
    fy += (shoulder[1] - y) * driftBack - 23 * Math.sin(driftBack * Math.PI);
    c.beginPath();
    c.moveTo(...tip);
    c.quadraticCurveTo(endX + (loaded ? 5 : 22), fy - 39, endX, fy);
    c.strokeStyle = loaded && pulse > 20 ? art.float : art.sun;
    c.lineWidth = loaded ? 2.3 : 1.4;
    c.stroke();
    if (S.mode !== 'bite' && !loaded) {
      oval(c, endX, fy - 5, 7, 15, art.trim);
      oval(c, endX, fy - 7, 5.2, 12, art.float);
      rect(c, endX - 5, fy - 5, 10, 5, art.sun, 2);
    }
  }
  if (loaded || S.mode === 'bite' || S.mode === 'nibble' || splash || drawFish) {
    paintLife(c, { x, y: fy, S, config, art, motion, time, age, splash, drawFish, phone });
  }
  if (S.mode === 'ready' && !drawFish) {
    const r = 16 + (bob + 1) * 2;
    const yy = y - 1;
    c.beginPath(); c.ellipse(x, yy, r + 4, r * .46, 0, 0, Math.PI * 2);
    c.strokeStyle = art.glint; c.lineWidth = 2; c.stroke();
    oval(c, x, yy - 3, 4, 3, art.float);
  }
  tackle(c, layout, S, effect, age, motion);
  if (art.site === 'lantern') {
    const lampX = w * .09, lampY = h * .78;
    const glow = c.createRadialGradient(lampX, lampY, 2, lampX, lampY, 90);
    glow.addColorStop(0, art.lamp + '56');
    glow.addColorStop(1, art.lamp + '00');
    c.fillStyle = glow; c.fillRect(lampX - 90, lampY - 90, 180, 180);
    rect(c, lampX - 9, lampY - 15, 18, 26, art.trim, 2);
    rect(c, lampX - 6, lampY - 10, 12, 14, art.lamp, 1);
    line(c, [[lampX - 5, lampY - 17], [lampX, lampY - 24], [lampX + 5, lampY - 17]], art.wood, 2);
  }
}
