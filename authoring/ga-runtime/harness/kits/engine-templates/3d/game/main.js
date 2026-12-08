import { CAMERA_PRESETS } from './three/camera.js';

const t = await window.GAI18n;
const { HOLD_TICKS, LIVE_AT, RELAY_AT, TICK_MS, inPulseRange, layout, shieldOpen } = window.RelayArena;

const { query, seed, kernel: K } = window.GARange;
const fast = query.get('fast') === '1';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.querySelector('#arena');
const brief = document.querySelector('#brief');
const armor = document.querySelector('#armor');
const clock = document.querySelector('#clock');
const lock = document.querySelector('#lock');
const cameraButton = document.querySelector('#camera');
let cameraPreset = CAMERA_PRESETS.includes(query.get('camera')) ? query.get('camera') : CAMERA_PRESETS[0];
const buttons = [...document.querySelectorAll('[data-ga-action]')];

let view;

const keys = new Map([
  ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'back'], ['ArrowDown', 'back'],
  ['KeyA', 'strafe-left'], ['KeyD', 'strafe-right'],
  ['ArrowLeft', 'turn-left'], ['ArrowRight', 'turn-right'],
  ['Space', 'fire'], ['KeyE', 'pulse'], ['KeyF', 'hatch'], ['KeyX', 'wait'],
]);
const held = new Map();
let queued = null;
let pointerYaw = 0;
let started = false;
let lastFrame = null;
let elapsed = 0;
let previous;
let current;
let dirty = true;
let lifeChange;
let lastDrawAt = -Infinity;
const PIXELS_PER_TURN = 18;
const IDLE_DRAW_MS = 1000 / 30;

const liveInput = () => !fast && !window.__GA_AGENTS__;
const legal = (id) => K.api.legalActions().some((action) => action.id === id);

function clearInput() {
  held.clear();
  queued = null;
  pointerYaw = 0;
  lastFrame = null;
  elapsed = 0;
}

function arm(source, id, hold = false) {
  if (!legal(id)) return;
  if (!liveInput()) {
    K.api.step(id);
    return;
  }
  if (hold && id !== 'hatch') held.set(source, id);
  queued = id;
  started = true;
}

function tick() {
  const ready = new Set(K.api.legalActions().map(({ id }) => id));
  let command = queued;
  queued = null;
  if (!ready.has(command) && Math.abs(pointerYaw) >= PIXELS_PER_TURN) {
    command = pointerYaw < 0 ? 'turn-left' : 'turn-right';
    pointerYaw -= Math.sign(pointerYaw) * PIXELS_PER_TURN;
  }
  if (!ready.has(command)) command = [...held.values()].findLast((id) => ready.has(id)) ?? 'wait';
  K.api.step(command);
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyC' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
    cycleCamera();
    return;
  }
  const id = keys.get(event.code);
  if (!id || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  if (!event.repeat) arm(event.code, id, true);
});
window.addEventListener('keyup', (event) => held.delete(event.code));
window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', clearInput);

for (const button of buttons) {
  const id = button.dataset.gaAction;
  button.addEventListener('pointerdown', (event) => {
    if (!liveInput() || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    arm(event.pointerId, id, true);
  });
  button.addEventListener('lostpointercapture', (event) => held.delete(event.pointerId));
  // Pointer presses already fed the live input buffer. Keyboard/assistive activation emits click.
  button.addEventListener('click', (event) => {
    if (!liveInput() || event.detail === 0) arm(null, id);
  });
}

async function captureMouse() {
  if (fast) return;
  if (!canvas.requestPointerLock) {
    lock.textContent = t('mouse.unavailable');
    return;
  }
  try {
    await canvas.requestPointerLock();
  } catch {
    lock.textContent = t('mouse.unavailable');
  }
}

lock.addEventListener('click', () => {
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  else captureMouse();
});
canvas.addEventListener('click', () => {
  if (document.pointerLockElement !== canvas) captureMouse();
});
document.addEventListener('pointerlockchange', () => {
  lock.textContent = t(document.pointerLockElement === canvas ? 'mouse.release' : 'mouse.capture');
  clearInput();
});
document.addEventListener('pointerlockerror', () => { lock.textContent = t('mouse.unavailable'); });
document.addEventListener('mousemove', (event) => {
  if (!liveInput() || document.pointerLockElement !== canvas || K.S.turn < LIVE_AT) return;
  const cap = 3 * PIXELS_PER_TURN;
  pointerYaw = Math.max(-cap, Math.min(cap, pointerYaw + event.movementX));
});
canvas.addEventListener('mousedown', (event) => {
  if (event.button === 0 && document.pointerLockElement === canvas) arm('mouse', 'fire', true);
});
window.addEventListener('mouseup', () => held.delete('mouse'));

// Only pose samples live in the view. Agent lookahead can restore and step many times in one task.
function syncPose(event, action) {
  lifeChange = { action: action?.id, snap: event !== 'step' || Boolean(lifeChange?.snap) };
  if (event !== 'step') {
    clearInput();
    started = false;
  }
  const s = K.S;
  const pose = { x: s.x, z: s.z, yaw: s.yaw, scoutX: s.scout.x, scoutZ: s.scout.z,
    tech: s.tech ?? layout.patrol(s.turn) };
  previous = event === 'step' ? current : pose;
  current = pose;
  dirty = true;
}
K.on(syncPose);
syncPose('restore');

function updateCameraButton() {
  cameraButton.setAttribute('aria-label', t('camera.select', { mode: t(`camera.${cameraPreset}`) }));
  cameraButton.title = t(`camera.${cameraPreset}`);
}

function cycleCamera() {
  cameraPreset = CAMERA_PRESETS[(CAMERA_PRESETS.indexOf(cameraPreset) + 1) % CAMERA_PRESETS.length];
  view?.selectCamera(cameraPreset);
  updateCameraButton();
  dirty = true;
}
cameraButton.addEventListener('click', cycleCamera);
updateCameraButton();

document.querySelector('#restart').addEventListener('click', () => {
  K.api.reset(seed);
  canvas.focus();
});

function directive(s) {
  if (s.status !== 'playing') return t(s.reason);
  if (s.scout.hp) return t('directive.scout');
  if (s.turn < LIVE_AT) return t('directive.advance');
  if (s.keeper) {
    if (!s.charge) return t('directive.grounded');
    if (!inPulseRange(s)) return t('directive.range');
    return t(shieldOpen(s.turn) ? 'directive.open' : 'directive.closed');
  }
  if (s.turn < RELAY_AT) return t('directive.arming');
  return s.hold ? t('directive.hold', { held: s.hold, target: HOLD_TICKS }) : t('directive.inner');
}

function draw(now, alpha) {
  const { S: s } = K;
  if (dirty) {
    const ready = new Set(K.api.legalActions().map(({ id }) => id));
    const message = directive(s);
    if (brief.textContent !== message) brief.textContent = message;
    armor.textContent = t('hud.armor', { current: s.armor, max: s.maxArmor });
    armor.dataset.low = s.armor <= 2;
    const seconds = Math.ceil((s.endAt - s.turn) * TICK_MS / 1000);
    clock.textContent = t('hud.seconds', { count: seconds });
    clock.dataset.low = seconds <= 3;
    for (const button of buttons) {
      button.disabled = !ready.has(button.dataset.gaAction);
      if (button.dataset.gaAction === 'hatch') button.hidden = button.disabled;
    }
  }
  view.draw(s, previous, current, alpha, now, !fast && !reducedMotion.matches, lifeChange);
  lifeChange = null;
  dirty = false;
}

function frame(now) {
  const running = liveInput() && started && !document.hidden && K.api.status() === 'playing';
  if (running) {
    if (lastFrame !== null) elapsed += Math.min(Math.max(0, now - lastFrame), 3 * TICK_MS);
    lastFrame = now;
    while (elapsed >= TICK_MS && K.api.status() === 'playing') {
      elapsed -= TICK_MS;
      tick();
    }
  } else if (lastFrame !== null) {
    clearInput();
  }

  const animate = !fast && !reducedMotion.matches;
  if (dirty || view.resized || (!fast && ((animate && running) || now - lastDrawAt >= IDLE_DRAW_MS))) {
    const animateMotion = running && animate && K.api.status() === 'playing';
    draw(now, animateMotion ? elapsed / TICK_MS : 1);
    lastDrawAt = now;
  }
}

// Load the engine after binding input so DOM readiness does not wait on the 3D modules.
try {
  const { makeView } = await import('./scene.js');
  view = makeView(canvas, {
    t, dialogue: !fast, cameraPreset,
    low: query.get('quality') === 'low', inspect: query.get('inspect') === '1',
  });
  // Draw the opening pose before depending on animation-frame delivery.
  frame(performance.now());
  document.querySelector('.pad').inert = false;
  view.start(frame);
} catch (error) {
  brief.textContent = t('error.webgl');
  for (const button of document.querySelectorAll('button')) button.disabled = true;
  throw error;
}
