import { drawCutout, drawSprite, poseAt, twoBone } from '../kit/character.js';
import { impactAt } from '../kit/feel.js';
import { clamp01, mix } from '../kit/motion.js';
import { createPartsAnimator, createSpriteAnimator } from '../kit/actors.js';

export const benchCenter = { x: 266, y: 191 };
export const handle = { x: 284, y: 163 };
export const actorFoot = { x: 224, y: 289 };
export const contact = { x: 325, y: 242 };
export const palettes = {
  clay: { wall: '#353845', top: '#56515c', floor: '#463139', edge: '#251f2c', light: '#ffcf78',
    dark: '#704946', wood: '#a4684e', rim: '#d49a68', metal: '#713e42', hot: '#ef9168',
    coat: '#32756c', seam: '#69a595', apron: '#d99857', skin: '#edaf76', hair: '#3a2839', pants: '#41364b' },
  paper: { wall: '#c7a78f', top: '#ead0a9', floor: '#c89677', edge: '#442e49', light: '#fff2bf',
    dark: '#65445a', wood: '#976376', rim: '#d08078', metal: '#644660', hot: '#b43959',
    coat: '#a64162', seam: '#cf7181', apron: '#f0be80', skin: '#f5c298', hair: '#433850', pants: '#675877' },
};
palettes.pixel = palettes.clay;

function fill(ctx, color, draw) {
  ctx.fillStyle = color;
  ctx.beginPath();
  draw();
  ctx.fill();
}

function poly(ctx, color, points) {
  fill(ctx, color, () => {
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
  });
}

function box(ctx, color, x, y, w, h, r = 0) {
  fill(ctx, color, () => ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)));
}

function oval(ctx, color, x, y, rx, ry) {
  fill(ctx, color, () => ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2));
}

function line(ctx, color, width, ...points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}

function texture(ctx) {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 128;
  const paint = sheet.getContext('2d');
  let state = 3701;
  for (let i = 0; i < 2300; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const x = state & 127;
    const y = (state >>> 17) & 127;
    paint.fillStyle = i % 3 ? '#30181916' : '#fff1ca24';
    paint.fillRect(x, y, 1 + (i % 3 === 1), 1);
  }
  return ctx.createPattern(sheet, 'repeat');
}

function vessel(ctx, p, x, y, factor, flipped = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(factor * (flipped ? -1 : 1), factor);
  fill(ctx, p.dark, () => {
    ctx.moveTo(-14, -34); ctx.bezierCurveTo(-8, -31, -11, -27, -17, -22);
    ctx.bezierCurveTo(-25, -13, -22, 0, 0, 0); ctx.bezierCurveTo(19, 0, 21, -13, 15, -21);
    ctx.bezierCurveTo(8, -28, 8, -32, 13, -34); ctx.closePath();
  });
  oval(ctx, p.rim, -1, -34, 14, 3);
  oval(ctx, p.edge, -1, -34, 10, 1.6);
  line(ctx, p.rim, 1.8, [-16, -18], [-11, -21], [-5, -18], [0, -21], [6, -18], [11, -21], [16, -18]);
  ctx.restore();
}

export function drawRoom(ctx, p, style, time, motion) {
  const paper = style === 'paper';
  const grad = ctx.createLinearGradient(0, 0, 0, 374);
  grad.addColorStop(0, p.top);
  grad.addColorStop(.74, p.wall);
  ctx.fillStyle = grad;
  ctx.fillRect(-90, -90, 710, 490);
  const sun = ctx.createRadialGradient(132, 116, 14, 171, 155, 222);
  sun.addColorStop(0, paper ? '#fff0b974' : '#f3ab644a');
  sun.addColorStop(1, '#f3ab6400');
  ctx.fillStyle = sun;
  ctx.fillRect(-100, -80, 730, 408);
  box(ctx, p.dark, -85, 229, 700, 8);
  box(ctx, p.floor, -100, 237, 730, 205);
  poly(ctx, paper ? '#71506055' : '#30273677', [[179,249],[410,249],[513,393],[83,393]]);
  for (const x of [-80, 5, 96, 185, 268, 355, 444, 534, 630]) {
    line(ctx, paper ? '#a47770' : '#58404a', 1.2, [267 + (x - 267) * .50, 239], [x, 402]);
  }
  for (const y of [251, 269, 298, 341, 388]) line(ctx, paper ? '#ac7e72' : '#563c44', 1, [-100, y], [650, y]);
  box(ctx, p.edge, 42, 62, 111, 96, 11);
  box(ctx, paper ? '#e5a974' : '#3e526b', 47, 67, 100, 84, 8);
  oval(ctx, paper ? '#fff0b2' : '#eec687', 110, 93, 11, 11);
  poly(ctx, paper ? '#ca947d' : '#56687b', [[48,132],[76,105],[99,126],[120,111],[146,137],[146,151],[48,151]]);
  poly(ctx, paper ? '#ad7883' : '#3d5367', [[49,139],[72,126],[94,138],[110,125],[145,145],[145,151],[49,151]]);
  box(ctx, p.edge, 94, 65, 5, 89);
  box(ctx, p.edge, 45, 111, 103, 4);
  box(ctx, p.rim, 36, 151, 124, 7, 2);
  line(ctx, p.dark, 4, [360,-20], [360,48]);
  const haze = ctx.createRadialGradient(359, 72, 4, 359, 95, 100);
  haze.addColorStop(0, '#ffcb7085');
  haze.addColorStop(1, '#ffcb7000');
  ctx.fillStyle = haze;
  ctx.fillRect(240, 34, 240, 167);
  poly(ctx, p.edge, [[335,67],[348,42],[373,42],[385,67]]);
  poly(ctx, p.hot, [[340,65],[352,46],[367,46],[380,65]]);
  oval(ctx, p.light, 360, 67, 25, 3);

  if (paper) {
    for (const [x, y, turn] of [[159,93,-.12],[202,65,.09],[251,103,-.05],[419,74,.12]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      box(ctx, '#694b5866', 4, 4, 41, 51, 1);
      box(ctx, '#f3dda9', 0, 0, 40, 50, 1);
      stamp(ctx, p, 20, 23, .50);
      box(ctx, '#a26468', 16, -4, 8, 6, 1);
      ctx.restore();
    }
  } else {
    box(ctx, p.edge, 416, 107, 104, 7, 2);
    box(ctx, p.dark, 417, 105, 101, 5, 2);
    vessel(ctx, p, 432, 105, .63);
    vessel(ctx, { ...p, dark: '#41706b' }, 466, 105, .92);
    vessel(ctx, p, 503, 104, .61);
    box(ctx, p.edge, -18, 195, 101, 11, 2);
    vessel(ctx, { ...p, dark: '#5b756f' }, 40, 194, .78);
    vessel(ctx, p, 67, 194, .42);
  }
  if (motion) {
    for (let i = 0; i < 10; i++) {
      const cycle = (time / 43 + i * 27) % 186;
      oval(ctx, paper ? '#fff1c868' : '#ffcb7666', 166 + i * 17 + Math.sin(cycle / 21) * 11,
        239 - cycle, i % 3 ? 1.35 : 2.1, i % 3 ? 1.35 : 2.1);
    }
  }
}

function stamp(ctx, p, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  const ink = p.hot;
  oval(ctx, ink, 0, -9, 9, 9);
  oval(ctx, p.light, 0, -11, 3, 3);
  line(ctx, ink, 2.4, [0,-2], [0,16]);
  poly(ctx, ink, [[0,10],[-14,4],[-13,10],[-3,15]]);
  poly(ctx, ink, [[0,15],[13,7],[12,14],[0,19]]);
  ctx.restore();
}

function hand(ctx, p, end) {
  box(ctx, p.edge, 0, -6, end, 13, 6);
  box(ctx, p.coat, 1, -5, end, 10, 5);
  oval(ctx, p.skin, end, 0, 7, 6);
}

function outfit(p) {
  return {
    id: 'root', children: [
      { id: 'rearLeg', x: -10, y: -42, draw(ctx) {
        box(ctx, p.pants, -8, 0, 16, 38, 6); box(ctx, p.edge, -10, 35, 23, 7, 3);
      } },
      { id: 'leg', x: 8, y: -40, draw(ctx) {
        box(ctx, p.pants, -9, 0, 17, 35, 7); box(ctx, p.dark, -9, 32, 26, 8, 3);
      } },
      { id: 'body', y: -68, children: [
        { id: 'rearArm', x: -13, y: -5, angle: 1.93, draw(ctx) { hand(ctx, p, 26); } },
        { id: 'shirt', draw(ctx) {
          box(ctx, p.edge, -28, -22, 58, 53, 15); box(ctx, p.coat, -26, -21, 54, 48, 14);
          box(ctx, p.seam, -18, -14, 7, 30, 3);
          poly(ctx, p.apron, [[-13,-16],[12,-16],[23,22],[16,32],[-20,32],[-21,22]]);
          box(ctx, p.rim, -12, 5, 20, 12, 3); line(ctx, p.dark, 1, [-12,5],[8,5]);
          oval(ctx, p.edge, -12, -14, 2, 2); oval(ctx, p.edge, 11, -14, 2, 2);
        } },
        { id: 'head', x: 0, y: -42, draw(ctx) {
          oval(ctx, p.hair, -5, -3, 32, 31);
          oval(ctx, p.skin, 4, 2, 27, 26);
          oval(ctx, p.skin, 29, 8, 7, 5);
          oval(ctx, p.hot, 15, 11, 6, 3);
          oval(ctx, p.edge, 15, 0, 2.2, 3.1);
          line(ctx, p.edge, 1.55, [20,13],[24,13],[26,11]);
          poly(ctx, p.hair, [[-35,-3],[-31,-24],[-12,-34],[16,-30],[26,-13],[7,-16],[-8,-8],[-18,5],[-20,21],[-32,13]]);
          line(ctx, p.apron, 5.3, [-32,-14],[-17,-23],[6,-25],[21,-21]);
          oval(ctx, p.hair, -26, 0, 10, 13);
          oval(ctx, p.skin, -20, 5, 6, 7);
        } },
        { id: 'arm', x: 12, y: -4, angle: .89, draw(ctx) { hand(ctx, p, 29); }, children: [
          { id: 'forearm', x: 28, angle: -.75, draw(ctx) { hand(ctx, p, 33); } },
        ] },
      ] },
    ],
  };
}

const curve = (duration, value) => [[0,0],[duration * .45,value,'inOut'],[duration,0,'inOut']];
const loop = (duration, bones, still = 0) => ({ duration, loop: true, still, bones });
const once = (duration, bones, still) => ({ duration, still, bones });
const empty = { idle: loop(960, { body: { y: curve(960, -3), angle: curve(960, -.043) },
  head: { angle: curve(960, .055) }, arm: { angle: curve(960, -.12) } }),
  walk: loop(480, { rearLeg: { angle: curve(480, .34) }, leg: { angle: curve(480, -.34) },
    body: { y: curve(480, -6) }, arm: { angle: curve(480, .23) } }),
  react: once(430, { body: { y: curve(430, -9), angle: curve(430, -.19) }, head: { angle: curve(430, -.18) } }, 168),
  celebrate: once(670, { body: { y: curve(670, -13) }, arm: { angle: curve(670, -1.38) },
    rearArm: { angle: curve(670, 1.50) }, forearm: { angle: curve(670, -.69) } }, 290),
};

function workClip(preset) {
  const duration = preset.settle - preset.stop;
  const { windup, contact: tap } = preset;
  const keys = (a, b, c = 0) => [[0,0],[windup,a,'in'],[tap,b,'out'],
    [tap + 80,c,'out'],[duration,0,'inOut']];
  return once(duration, {
    body: { angle: keys(-.11, .23, .04), y: keys(-5, 9, -1) },
    head: { angle: keys(-.18, .17, -.11) },
    arm: { angle: keys(-1.50, -.90, -.25) },
    forearm: { angle: keys(-.54, .76, .15) },
    rearArm: { angle: keys(.2, -.5) },
  }, tap);
}

function reachHandle(pose, reach) {
  const weight = clamp01((reach - .15) / .65);
  if (weight === 0) return pose;
  const turn = pose.body?.angle ?? 0;
  const dx = handle.x - actorFoot.x;
  const dy = handle.y + reach * 29 - actorFoot.y + 68 - (pose.body?.y ?? 0);
  const x = dx * Math.cos(turn) + dy * Math.sin(turn) - 12;
  const y = dy * Math.cos(turn) - dx * Math.sin(turn) + 4;
  const { shoulder, elbow } = twoBone(x, y, 28, 33, -1);
  return { ...pose, arm: { angle: mix(pose.arm?.angle ?? 0, shoulder - .89, weight) },
    forearm: { angle: mix(pose.forearm?.angle ?? 0, elbow + .75, weight) } };
}

export function makeActor(p, preset, pixel = false) {
  const rig = outfit(p);
  const clips = { ...empty, work: workClip(preset) };
  const parts = createPartsAnimator(clips, { blend: 80, exposure: preset.exposure });
  if (!pixel) return {
    set: parts.set,
    draw(ctx, delta, still, reach = 0) { drawCutout(ctx, rig, reachHandle(parts.advance(delta, still), reach)); },
  };
  const atlas = document.createElement('canvas');
  atlas.width = 80 * 13;
  atlas.height = 82 * 5;
  const paint = atlas.getContext('2d');
  const baked = {};
  for (const [row, [state, clip]] of Object.entries(clips).entries()) {
    const frames = [];
    const sample = (column, time, reduced = false) => {
      const frame = [80 * column, 82 * row, 80, 82, 37, 72];
      paint.save();
      paint.translate(frame[0] + 37, frame[1] + 72);
      paint.scale(.48, .48);
      const pose = poseAt(clip, time, reduced);
      const wallTime = time > preset.contact ? time + preset.stop : time;
      const grip = state === 'work' ? (reduced ? 1 : impactAt(preset, wallTime).reach) : 0;
      drawCutout(paint, rig, reachHandle(pose, grip));
      paint.restore();
      return frame;
    };
    for (let ms = 0; ms < clip.duration; ms += 80) {
      frames.push([Math.min(ms + 80, clip.duration), sample(frames.length, ms)]);
    }
    const still = sample(12, 0, true);
    baked[state] = { ...clip, frames, still };
  }
  const sprites = createSpriteAnimator(baked, { exposure: preset.exposure });
  return {
    set: sprites.set,
    draw(ctx, delta, still) { drawSprite(ctx, atlas, sprites.advance(delta, still), { scale: 1 / .48 }); },
  };
}

export function drawPress(ctx, p, style, reach, good, count, sx, sy) {
  const paper = style === 'paper';
  box(ctx, '#221c2b66', 257, 266, 149, 21, 8);
  for (const x of [271, 370]) {
    box(ctx, p.edge, x, 251, 15, 81, 3);
    box(ctx, p.wood, x+3, 253, 8, 68, 2);
  }
  poly(ctx, p.rim, [[248,251],[271,238],[380,238],[404,251]]);
  box(ctx, p.edge, 248, 251, 155, 17, 4);
  box(ctx, p.wood, 252, 251, 145, 10, 3);

  const railX = 369;
  box(ctx, p.edge, 350, 95, 31, 148, 4);
  box(ctx, p.metal, 353, 96, 24, 144, 4);
  box(ctx, p.dark, 361, 103, 3, 126, 1);
  box(ctx, p.edge, 302, 97, 76, 21, 4);
  box(ctx, p.metal, 304, 97, 73, 16, 4);
  box(ctx, p.rim, 309, 99, 60, 3, 1);
  oval(ctx, p.rim, railX, 112, 6, 6);
  oval(ctx, p.dark, railX, 112, 3, 3);
  line(ctx, p.edge, 10, [323,117], [323,167 + reach*24]);
  line(ctx, p.rim, 4, [323,117], [323,167 + reach*24]);

  if (paper) {
    for (let i = 0; i < Math.min(4, count + 1); i++) {
      poly(ctx, i % 2 ? '#f3d0a7' : '#fff0bf',
        [[285,237-i*3],[324,226-i*3],[358,236-i*3],[322,247-i*3]]);
    }
    if (good) stamp(ctx, p, 326, 234 - Math.min(count, 3) * 3, .50);
  } else {
    ctx.save();
    ctx.translate(325, 237); ctx.scale(sx, sy);
    oval(ctx, p.dark, 0, 4, 31, 12);
    oval(ctx, good ? '#da9165' : p.hot, 0, 0, 31, 12);
    if (good) stamp(ctx, { ...p, hot: '#8e4b48', light: '#dfa273' }, 0, -1, .48);
    else oval(ctx, '#ffba8475', -7, -3, 17, 4);
    ctx.restore();
  }

  const headY = 180 + reach * 27;
  box(ctx, p.edge, 295, headY, 61, 19, 4);
  box(ctx, p.metal, 298, headY, 55, 13, 3);
  box(ctx, p.rim, 300, headY + 3, 51, 3, 1);
  line(ctx, p.edge, 12, [355,147],[302,166 + reach * 25],[285,166 + reach * 29]);
  line(ctx, p.rim, 5, [355,146],[300,164 + reach * 25],[285,164 + reach * 29]);
  oval(ctx, p.edge, 285, 165 + reach*29, 12, 9);
  oval(ctx, p.hot, 284, 163 + reach*29, 9, 6);
  if (paper) {
    for (const x of [374, 387]) box(ctx, '#f5d9a5', x, 232, 8, 13, 2);
  }
}

export function makeStage(canvas, style) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const grain = texture(ctx);
  let width, height, unit, raster;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    const density = Math.min(devicePixelRatio, 2);
    raster = style === 'pixel' ? .42 : density;
    canvas.width = Math.max(1, Math.round(width * raster));
    canvas.height = Math.max(1, Math.round(height * raster));
    unit = Math.min(height / 365, width / 313);
    canvas.style.imageRendering = style === 'pixel' ? 'pixelated' : 'auto';
  }
  return {
    ctx,
    resize,
    project(point, camera) {
      return {
        x: width / 2 + camera.dx + (point.x - camera.x) * unit * camera.zoom,
        y: height / 2 + camera.dy + (point.y - camera.y) * unit * camera.zoom,
      };
    },
    begin(camera) {
      ctx.setTransform(raster, 0, 0, raster, 0, 0);
      ctx.fillStyle = palettes[style].wall;
      ctx.fillRect(0, 0, width + 1, height + 1);
      ctx.imageSmoothingEnabled = style !== 'pixel';
      ctx.save();
      ctx.translate(width / 2 + camera.dx, height / 2 + camera.dy);
      ctx.scale(unit * camera.zoom, unit * camera.zoom);
      ctx.translate(-camera.x, -camera.y);
    },
    end() {
      ctx.restore();
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, width, height);
    },
  };
}
