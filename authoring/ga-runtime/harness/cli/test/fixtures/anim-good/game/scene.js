import { Cast } from './life/cast.js';
import { diorama, actorFrame, depthBasis, lifeWitness } from './life/stage.js';
import { keyAt, motionPreference } from './animation/motion.js';
import { castClip, drawCutout, lookAngle, poseAt, twoBone } from './animation/character.js';
import { bursts, Particles } from './animation/particles.js';
import { timeline } from './animation/timeline.js';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const controls = [...document.querySelectorAll('[data-ga-action]')];
const variant = document.documentElement.dataset.variant;
const turnLimit = ['good', 'uncovered'].includes(variant) ? 2 : 1;
const cast = new Cast([{ id: 'lockkeeper', role: 'npc', at: [1, 0] }]);
const floor = diorama({ tile: [48, 23] });
const witness = lifeWitness();
const preference = motionPreference();
const motes = new Particles(32);
const reduced = () => preference.reduced() && variant !== 'ignore-reduced';
const clips = { states: {
  idle: { duration: 1000, loop: true, still: 0, bones: {
    body: { y: [[0, 0], [500, -1.5, 'inOut'], [1000, 0, 'inOut']] },
  } },
  work: { duration: 448, still: 192, bones: {
    body: { angle: [[0, 0], [86, .18, 'out'], [190, -.15, 'inOut'], [448, 0, 'inOut']] },
    cap: { angle: [[0, 0], [110, .12, 'out'], [448, 0, 'inOut']] },
  } },
} };
function oval(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  g.fill();
}
const rig = { id: 'body', draw(g) {
  g.fillStyle = '#152e34';
  g.fillRect(-12, -14, 9, 14);
  g.fillRect(4, -14, 9, 14);
  g.fillStyle = '#bf633c';
  g.fillRect(-15, -47, 30, 34);
}, children: [
  { id: 'cap', y: -55, draw(g) {
    oval(g, 0, 1, 11, 12, '#ce9b77');
    oval(g, 1, -9, 15, 5, '#f6cb83');
  } },
  { id: 'shoulder', x: -9, y: -36, draw(g) {
    g.fillStyle = '#de8c56';
    g.fillRect(0, -4, 23, 8);
  }, children: [{ id: 'elbow', x: 23, draw(g) {
    g.fillStyle = '#ce9b77';
    g.fillRect(0, -3, 19, 6);
  } }] },
] };

let sequence, turn = 0, gate = 0, ring = null, camera = 0;
function project(u, v, z = 0) {
  const p = floor.point(u, v, z);
  return { x: 343 + p.x, y: 235 + p.y };
}
let seed = 7, random = seed;
function rng() {
  random = (Math.imul(1664525, random) + 1013904223) >>> 0;
  return random / 2 ** 32;
}
function apply(action) {
  const id = typeof action === 'string' ? action : action?.id;
  if (turn >= turnLimit || id !== (turn === 0 ? 'lower' : 'raise')) return;
  const from = turn;
  turn++;
  updateControls();
  sequence?.skip();
  if (reduced() || variant === 'static') {
    gate = turn === 1 ? 1 : 0;
    return;
  }
  if (variant === 'slow') {
    // Use a real elapsed-time stall so faster machines still cross the frame budget.
    // User Timing marks retain their native clock during virtual animation playback.
    const buffer = new Uint8Array(65536);
    const started = performance.mark('fixture-hitch-start').startTime;
    for (let batch = 0; batch < 256; batch++) {
      for (let i = 0; i < 512; i++) crypto.getRandomValues(buffer);
      if (performance.mark('fixture-hitch-sample').startTime - started >= 140) break;
    }
    performance.clearMarks('fixture-hitch-start');
    performance.clearMarks('fixture-hitch-sample');
  }
  cast.cue('lockkeeper', 'work', { action: id, look: [0, 0], duration: 448 });
  const to = turn === 1 ? 1 : 0;
  const start = from === 0 ? 0 : 1;
  sequence = timeline({
    duration: 520,
    draw(ms) {
      gate = keyAt([[0, start], [40, start], [218, to, 'inOut']], ms);
      camera = keyAt([[0, 0], [160, 5, 'out'], [520, 0, 'inOut']], ms);
      ring = ms < 112 || ms > 410 ? null : { radius: keyAt([[112, 6], [410, 53, 'out']], ms), alpha: (410 - ms) / 298 };
    },
    cues: [{ at: 112, run() {
      motes.emit(320, 245, { ...bursts.water, rng });
      canvas.dispatchEvent(new Event('sluice-contact')); // The host audio bus consumes this cue.
    } }],
    finish() { gate = to; ring = null; camera = 0; motes.clear(); },
  });
  sequence.advance(0);
}
function updateControls() {
  controls[0].hidden = turn !== 0;
  controls[1].hidden = turn !== 1 || turnLimit === 1;
}
function restore(snapshot) {
  sequence?.skip();
  ({ seed, turn } = snapshot);
  random = seed;
  gate = turn === 1 ? 1 : 0;
  cast.reset();
  updateControls();
}
window.__GA__ = {
  version: 1,
  reset(seed) { restore({ seed, turn: 0 }); },
  restore,
  snapshot: () => ({ seed, turn }),
  state: () => ({ seed, turn }),
  status: () => turn < turnLimit ? 'playing' : 'won',
  phase: () => ['lower', 'raise', 'open'][turn],
  legalActions: () => turn < turnLimit ? [{ id: ['lower', 'raise'][turn] }, { id: 'wait', idle: true }] : [],
  step: apply,
};
controls.forEach((button) => button.addEventListener('click', () => apply(button.dataset.gaAction)));
preference.subscribe(() => { if (reduced()) sequence?.skip(); });
function paint(now) {
  const still = reduced();
  const idleStill = still || variant === 'no-idle';
  // Idle water repeats on a shared absolute clock and provides a no-input negative control.
  ctx.fillStyle = '#25464b';
  ctx.fillRect(0, 0, 640, 380);
  ctx.save();
  ctx.translate(0, -camera);
  for (let i = 0; i < 8; i++) {
    const drift = idleStill ? 0 : 9 * Math.sin(now / 160 + i);
    oval(ctx, 64 + i * 76 + drift, 90 + i % 3 * 92, 37, 2, '#3c6569');
  }
  ctx.fillStyle = '#75604f';
  ctx.fillRect(84, 249, 472, 46);
  ctx.fillStyle = '#ba9770';
  ctx.fillRect(86, 243, 468, 13);
  ctx.fillStyle = '#282b2c';
  ctx.fillRect(282, 128, 76, 118);
  const suppressCue = variant === 'no-reduced-cue' && still;
  const displayedGate = suppressCue ? 0 : gate;
  ctx.fillStyle = '#a38160';
  ctx.fillRect(288, 135 + displayedGate * 63, 64, 55);
  ctx.fillStyle = '#e1ad67';
  ctx.fillRect(308, 143 + displayedGate * 63, 24, 7);
  ctx.fillStyle = !suppressCue && turn % 2 ? '#e5ba76' : '#9ed1af';
  ctx.fillRect(300, 254, 40, 8);
  if (!suppressCue && turn === 2) ctx.fillRect(315, 269, 10, 10);
  const actor = cast.get('lockkeeper');
  const anchor = project(...actor.at);
  const pose = poseAt(castClip(actor, clips), actor.age, still || (idleStill && actor.state === 'idle'));
  const arm = twoBone(-25, -10, 23, 19, -1);
  pose.shoulder = { angle: arm.shoulder };
  pose.elbow = { angle: arm.elbow };
  pose.cap = { angle: (pose.cap?.angle ?? 0) + lookAngle(-1, -.2, Math.PI, .2) };
  ctx.save();
  ctx.translate(anchor.x, anchor.y);
  drawCutout(ctx, rig, pose);
  ctx.restore();
  if (ring) {
    ctx.save();
    ctx.globalAlpha = ring.alpha;
    ctx.strokeStyle = '#b0ddd5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(320, 245, ring.radius, ring.radius / 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (!still) motes.draw(ctx);
  ctx.restore();
  const scaleX = canvas.clientWidth / canvas.width;
  const scaleY = canvas.clientHeight / canvas.height;
  const screen = (u, v, z) => {
    const p = project(u, v, z);
    return { x: p.x * scaleX, y: (p.y - camera) * scaleY };
  };
  witness.publish([actorFrame(actor, screen(...actor.at, 65), 65 * scaleY)],
    depthBasis('isometric', screen, [...actor.at, 0]));
}
let last = null;
function frame(now) {
  const delta = last === null ? 0 : Math.min(50, now - last);
  last = now;
  cast.advance(delta);
  sequence?.advance(delta);
  motes.advance(delta / 1000);
  paint(now);
  requestAnimationFrame(frame);
}
window.__GA__.reset(7);
window.__GA_LIFE__ = witness.read;
requestAnimationFrame(frame);
