import { moveCommand } from './controller.js';

const binding = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', KeyD: 'right', ArrowLeft: 'lookLeft', ArrowRight: 'lookRight',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump',
};

export function bindTravelerInput({ view, stick, thumb, jump, run }) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const keys = new Set();
  const pending = new Set();
  const held = new Map();
  let stickID;
  let lookID;
  let lastX;
  let lastY;
  let axes = [0, 0];
  let nudge = [0, 0];
  let yaw = 0;
  let pitch = 0;

  function clear() {
    stickID = lookID = undefined;
    axes = nudge = [0, 0];
    yaw = pitch = 0;
    keys.clear();
    pending.clear();
    held.clear();
    thumb.style.transform = '';
  }

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || !binding[event.code]) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (!event.repeat) pending.add(binding[event.code]);
    keys.add(event.code);
  }, options);
  window.addEventListener('keyup', (event) => keys.delete(event.code), options);
  window.addEventListener('blur', clear, options);
  document.addEventListener('visibilitychange', clear, options);

  function drag(element, start, move, end) {
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !start(event)) return;
      element.setPointerCapture(event.pointerId);
      event.preventDefault();
    }, options);
    if (move) element.addEventListener('pointermove', move, options);
    element.addEventListener('lostpointercapture', end, options);
  }

  function stickMove(event) {
    const { width, height, left, top } = stick.getBoundingClientRect();
    const x = (event.clientX - left - width / 2) / (width * 0.34);
    const z = -(event.clientY - top - height / 2) / (height * 0.34);
    const magnitude = Math.hypot(x, z);
    const strength = Math.max(0, Math.min(1, (magnitude - 0.16) / 0.84));
    axes = magnitude ? [x * strength / magnitude, z * strength / magnitude] : [0, 0];
    nudge = axes;
    thumb.style.transform = `translate(${axes[0] * width * 0.30}px, ${-axes[1] * height * 0.30}px)`;
  }

  drag(stick, (event) => {
    if (stickID !== undefined) return false;
    stickID = event.pointerId;
    stickMove(event);
    return true;
  }, (event) => {
    if (event.pointerId === stickID) stickMove(event);
  }, (event) => {
    if (event.pointerId !== stickID) return;
    stickID = undefined;
    axes = [0, 0];
    thumb.style.transform = '';
  });

  drag(view, (event) => {
    if (lookID !== undefined) return false;
    lookID = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    return true;
  }, (event) => {
    if (event.pointerId !== lookID) return;
    yaw += (event.clientX - lastX) * 0.006;
    pitch -= (event.clientY - lastY) * 0.005;
    lastX = event.clientX;
    lastY = event.clientY;
  }, (event) => {
    if (event.pointerId === lookID) lookID = undefined;
  });

  for (const [button, id] of [[jump, 'jump'], [run, 'run']]) {
    drag(button, (event) => {
      held.set(event.pointerId, id);
      pending.add(id);
      return true;
    }, null, (event) => held.delete(event.pointerId));
    button.addEventListener('click', (event) => {
      if (event.detail === 0) pending.add(id);
    }, options);
  }

  return {
    clear,
    dispose: () => { clear(); listeners.abort(); },
    read() {
      const active = new Set([...Array.from(keys, (code) => binding[code]), ...held.values(), ...pending]);
      const [x, z] = stickID === undefined ? nudge : axes;
      const command = moveCommand({
        x: x + Number(active.has('right')) - Number(active.has('left')),
        z: z + Number(active.has('up')) - Number(active.has('down')),
        yaw: yaw + 0.042 * (Number(active.has('lookRight')) - Number(active.has('lookLeft'))),
        pitch, run: active.has('run'), jump: active.has('jump'),
      });
      yaw -= Math.max(-0.24, Math.min(0.24, yaw));
      pitch -= command.pitch;
      pending.clear();
      nudge = [0, 0];
      return command;
    },
  };
}
