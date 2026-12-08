import * as THREE from './assets/three/three.module.js';
import { Cast } from './life/cast.js';
import { Dialogue, lifeWitness, makeBubble } from './life/stage.js';
import { lightDiorama, threeStage } from './life/three.js';
import { makeCameraRig } from './three/camera.js';
import { makeCharacter } from './three/character.js';
import { makeWorkshop } from './three/workshop.js';

const { ANGLES, BOUNDS, COVER, HOLD_TICKS, PULSE_RANGE, RELAY, RELAY_AT, SHIELD, YAW_STEP, layout, shieldOpen } = window.RelayArena;

const style = getComputedStyle(document.documentElement);
const packed = Boolean(style.getPropertyValue('--ga-pack').trim());
const tone = (role, fallback) => packed
  ? Number.parseInt(style.getPropertyValue(`--ga-${role}`).trim().slice(1), 16)
  : fallback;

const palette = {
  trench: tone('night', 0x233330), foot: tone('ink', 0x344d4a), floor: tone('ground', 0x645e50), track: tone('mid', 0x897863),
  concrete: tone('surface', 0xa0896c), rib: tone('mid', 0x64877d), trim: tone('accent', 0xc78a57), alloy: tone('success', 0x53968b),
  shell: tone('accent', 0xe8b46e), chalk: tone('surface', 0xe9d3ac), light: tone('on-accent', 0x95ffdb),
};
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 12);
const prismGeometry = new THREE.CylinderGeometry(1, 1, 1, 3);
const octaGeometry = new THREE.OctahedronGeometry(1);
const materials = new Map();

function material(color, flat = false) {
  const key = color * 2 + Number(flat);
  if (!materials.has(key)) {
    const Material = flat ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial;
    materials.set(key, new Material({ color }));
  }
  return materials.get(key);
}

function mesh(parent, geometry, color, x, y, z, sx, sy, sz, flat) {
  const part = new THREE.Mesh(geometry, material(color, flat));
  part.position.set(x, y, z);
  part.scale.set(sx, sy, sz);
  parent.add(part);
  return part;
}

const box = (parent, color, x, y, z, w, h, d, flat = false) =>
  mesh(parent, boxGeometry, color, x, y, z, w, h, d, flat);
const cylinder = (parent, color, x, y, z, radius, height) =>
  mesh(parent, cylinderGeometry, color, x, y, z, radius, height, radius);
const group = (parent) => {
  const part = new THREE.Group();
  parent.add(part);
  return part;
};

function ring(parent, x, y, z, inner, outer, color, segments = 64, arc = 2 * Math.PI) {
  const part = new THREE.Mesh(new THREE.RingGeometry(inner, outer, segments, 1, 0, arc), material(color, true));
  part.position.set(x, y, z);
  part.rotation.x = -Math.PI / 2;
  parent.add(part);
  return part;
}

function batchArenaBoxes(scene) {
  const groups = new Map();
  for (const part of scene.children) {
    if (part.geometry !== boxGeometry) continue;
    if (!groups.has(part.material)) groups.set(part.material, []);
    groups.get(part.material).push(part);
  }
  for (const [surface, parts] of groups) {
    const batch = new THREE.InstancedMesh(boxGeometry, surface, parts.length);
    for (const [i, part] of parts.entries()) {
      part.updateMatrix();
      batch.setMatrixAt(i, part.matrix);
    }
    batch.instanceMatrix.needsUpdate = true;
    scene.remove(...parts);
    scene.add(batch);
  }
}

function makeArena(scene) {
  // Geometry used for collisions comes from rules. Outside the rail is set dressing.
  const roomBase = group(scene);
  box(roomBase, palette.foot, 0, -0.48, 0, 16.65, 0.96, 19.7);
  box(roomBase, palette.floor, 0, -0.14, 0, 16.28, 0.28, 19.15);
  box(roomBase, palette.trim, 0, -0.46, 9.86, 16.4, 0.14, 0.08);
  for (const x of [-7.1, -5.5, -3.2, 3.2, 5.5, 7.1]) {
    for (const z of [-8.6, -4.8, -0.8, 3.2, 7.2]) {
      box(scene, palette.trench, x, 0.007, z, 0.85, 0.012, 0.035, true);
    }
  }
  box(scene, palette.track, 0, 0.006, 0.4, 5.3, 0.012, 17.6);
  for (const side of [-1, 1]) {
    box(scene, palette.trench, side * 6.55, 0.01, 0, 1.1, 0.02, 18.5);
    box(scene, 0x4a4a4a, side * 5.85, 0.018, 0.4, 0.27, 0.012, 17.6, true);
    box(scene, 0xc5c5c5, side * 5.69, 0.019, 0.4, 0.047, 0.012, 17.6, true);
    box(scene, palette.shell, side * 2.66, 0.018, 0.4, 0.08, 0.01, 17.6, true);
    box(scene, palette.foot, side * (BOUNDS.x + 0.63), 0.28, 0.3, 0.55, 0.56, 19.5);
    box(scene, palette.trim, side * (BOUNDS.x + 0.63), 0.58, 0.3, 0.45, 0.06, 19.5);
    box(scene, palette.concrete, side * 10.4, 1.2, 0, 1.8, 2.4, 23);
    box(scene, palette.foot, side * 10.4, 2.5, 0, 1.9, 0.2, 23);
    for (const z of [-8, -4, 0, 4, 8]) {
      box(scene, palette.rib, side * 9.55, 1.85, z, 0.8, 3.7, 0.65);
      box(scene, palette.chalk, side * 9.06, 2.55, z, 0.05, 0.38, 0.5, true);
      box(scene, palette.concrete, side * 1.95, 0.023, z, 0.26, 0.01, 0.1, true);
    }
    for (const x of [0, 1, 2]) {
      const stripe = box(scene, palette.chalk, side * (0.75 + x * 0.29), 0.022, 5.9, 0.15, 0.012, 1.07, true);
      stripe.rotation.y = side * 0.54;
    }
  }
  for (const z of [BOUNDS.far - 0.7, BOUNDS.near + 0.7]) {
    box(scene, palette.foot, 0, 0.24, z, 16, 0.48, 0.48);
    box(scene, palette.trim, 0, 0.5, z, 16, 0.05, 0.46);
  }
  const cover = [];
  for (const [i, { x, z, w, d }] of COVER.entries()) {
    const h = i < 2 ? 1.15 : 1.75;
    box(scene, palette.foot, x, h / 2, z, w, h, d);
    cover.push({ id: `cover-${i}`, x, z, w, h, d });
    box(scene, palette.rib, x, h + 0.03, z, w, 0.06, d);
    box(scene, palette.concrete, x, h - 0.28, z + d / 2 + 0.008, w * 0.83, 0.18, 0.016);
  }

  const bulkhead = group(scene);
  box(bulkhead, palette.rib, 0, 2.4, -9.48, 16, 4.8, 0.48);
  box(bulkhead, palette.trench, 0, 1.95, -9.20, 6.2, 3.9, 0.075);
  box(bulkhead, palette.foot, 0, 1.82, -9.14, 4.5, 3.4, 0.075);
  box(bulkhead, palette.chalk, 0, 3.65, -9.10, 4.56, 0.08, 0.06, true);
  for (const x of [-2.9, 2.9]) {
    box(bulkhead, palette.trim, x, 1.6, -9.09, 0.17, 2.3, 0.08);
  }
  batchArenaBoxes(scene);

  const relay = group(scene);
  relay.position.set(RELAY.x, 0, RELAY.z);
  ring(relay, 0, 0.027, 0, RELAY.radius - 0.17, RELAY.radius, palette.foot);
  ring(relay, 0, 0.029, 0, RELAY.radius - 0.07, RELAY.radius, palette.chalk);
  ring(relay, 0, 0.028, 0, 0.29, 0.35, palette.alloy);
  const bars = [];
  for (let i = 0; i < HOLD_TICKS; i++) {
    const slot = ring(relay, 0, 0.028, 0, 1.29, 1.53, palette.concrete, 9, 2 * Math.PI / HOLD_TICKS - 0.13);
    slot.rotation.z = 2 * Math.PI * i / HOLD_TICKS + 0.06;
    bars.push(slot);
  }
  const mast = group(relay);
  mast.position.z = 0.21 - RELAY.radius;
  cylinder(mast, palette.foot, 0, 0.46, 0, 0.24, 0.92);
  cylinder(mast, palette.alloy, 0, 0.85, 0, 0.38, 0.2);
  mesh(mast, octaGeometry, palette.light, 0, 1.22, 0, 0.39, 0.49, 0.39, true);
  const relayWave = ring(relay, 0, 0.034, 0, 1.71, 1.76, palette.light);
  return { bars, mast, relayWave, cover, bulkhead };
}

function scoutRig(scene) {
  const rig = group(scene);
  ring(rig, 0, 0.035, 0, 0, 0.6, palette.foot);
  const drone = group(rig);
  drone.position.y = 0.95;
  mesh(drone, octaGeometry, palette.trench, 0, 0, 0, 0.54, 0.66, 0.54);
  for (const side of [-1, 1]) {
    const wing = mesh(drone, prismGeometry, palette.shell, side * 0.54, 0.06, 0.1, 0.54, 0.17, 0.34);
    wing.rotateZ(side * 0.34);
  }
  mesh(drone, octaGeometry, palette.light, 0, -0.08, 0.46, 0.19, 0.17, 0.11, true);
  return { rig, drone };
}

function keeperRig(scene) {
  const rig = group(scene);
  rig.position.set(SHIELD.x, 0, SHIELD.z);
  cylinder(rig, palette.foot, 0, 0.19, 0, SHIELD.radius, 0.38);
  box(rig, palette.trench, 0, 0.71, -0.17, 1.27, 0.91, 0.97);
  box(rig, palette.trim, 0, 1.24, -0.15, 1.29, 0.14, 0.9);
  mesh(rig, octaGeometry, palette.light, 0, 0.87, 0.44, 0.37, 0.41, 0.23, true);
  const plates = [-1, 1].map((side) => {
    const hinge = group(rig);
    hinge.position.set(side * 0.7, 0.83, 0.48);
    box(hinge, palette.alloy, side * -0.34, 0, 0, 0.69, 0.95, 0.14);
    box(hinge, palette.foot, side * -0.34, 0, 0.09, 0.46, 0.08, 0.04);
    return { hinge, side };
  });
  const dash = new THREE.RingGeometry(PULSE_RANGE - 0.055, PULSE_RANGE, 3, 1, 0, 0.11);
  const border = new THREE.InstancedMesh(dash, material(palette.trim, true), 28);
  const placement = new THREE.Object3D();
  placement.rotation.x = -Math.PI / 2;
  for (let i = 0; i < border.count; i++) {
    placement.rotation.z = i * 2 * Math.PI / border.count;
    placement.updateMatrix();
    border.setMatrixAt(i, placement.matrix);
  }
  border.instanceMatrix.needsUpdate = true;
  border.position.set(SHIELD.x, 0.025, SHIELD.z);
  scene.add(border);
  return { rig, plates, border };
}

function makeEffects(scene) {
  const marker = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.033, 6, 28), material(palette.light, true));
  scene.add(marker);
  const burst = ring(scene, 0, 0.045, 0, 0.66, 0.73, palette.chalk, 12);
  const tracer = box(scene, palette.light, 0, 0, 0, 0.035, 0.035, 1, true);
  return { marker, burst, tracer };
}

function drawEffects({ marker, burst, tracer }, s, camera, age) {
  const e = s.event;
  const recent = e && age < 360;
  marker.visible = recent && ['scout-hit', 'scout-down', 'shield-hit', 'grounded', 'keeper-down', 'damage', 'hatch-open', 'hatch-closed'].includes(e.kind);
  burst.visible = recent && ['scout-down', 'keeper-down', 'grounded'].includes(e.kind);
  tracer.visible = recent && age < 190 && ['bolt', 'scout-hit', 'scout-down', 'shield-hit'].includes(e.kind);
  if (marker.visible) {
    marker.position.set(e.x, e.kind === 'damage' ? 1.2 : 0.93, e.z);
    marker.quaternion.copy(camera.quaternion);
    marker.scale.setScalar(0.72 + age / 290);
  }
  if (burst.visible) {
    burst.position.set(e.x, 0.045, e.z);
    burst.scale.setScalar(0.44 + age / 140);
  }
  if (tracer.visible) {
    tracer.position.set((s.x + e.x) / 2, layout.floor(s.x, s.z) + 0.79, (s.z + e.z) / 2);
    tracer.rotation.y = Math.atan2(e.x - s.x, e.z - s.z);
    tracer.scale.z = Math.hypot(e.x - s.x, e.z - s.z);
  }
}

function portrait(canvas, speaker) {
  const g = canvas.getContext('2d');
  g.fillStyle = '#' + palette.foot.toString(16).padStart(6, '0');
  g.fillRect(0, 0, 48, 44);
  g.fillStyle = '#' + palette.chalk.toString(16).padStart(6, '0');
  if (speaker === 'scout') {
    g.beginPath();
    g.moveTo(4, 25); g.lineTo(13, 10); g.lineTo(24, 15); g.lineTo(35, 10); g.lineTo(44, 25);
    g.lineTo(29, 28); g.lineTo(24, 35); g.lineTo(19, 28); g.closePath(); g.fill();
    g.fillStyle = '#' + palette.trench.toString(16).padStart(6, '0');
    g.fillRect(20, 22, 8, 5);
  } else if (speaker === 'keeper') {
    g.fillRect(7, 9, 34, 27);
    g.fillStyle = '#' + palette.trench.toString(16).padStart(6, '0');
    g.fillRect(22, 10, 4, 25);
    g.fillRect(11, 16, 4, 11);
    g.fillRect(33, 16, 4, 11);
  } else {
    g.fillStyle = speaker === 'tech' ? '#6ab4a4' : '#c66e4c';
    g.fillRect(8, 28, 32, 18);
    g.fillStyle = '#' + palette.chalk.toString(16).padStart(6, '0');
    g.beginPath(); g.ellipse(24, 21, 14, 13, 0, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#' + palette.trench.toString(16).padStart(6, '0');
    g.fillRect(12, 18, 24, 8);
    g.fillStyle = '#' + palette.light.toString(16).padStart(6, '0');
    g.fillRect(17, 20, 14, 2);
  }
}

function cueArena(cast, dialogue, s, change) {
  if (change.snap) {
    cast.reset();
    dialogue.clear();
    if (s.turn === 0) dialogue.say([
      { speaker: 'keeper', to: 'scout', key: 'life.sweep' },
      { speaker: 'scout', to: 'keeper', key: 'life.contact' },
    ]);
    return;
  }
  const { action } = change;
  cast.cue('tech', 'walk', { duration: 260 });
  const hit = s.event?.turn === s.turn;
  const movement = ['forward', 'back', 'strafe-left', 'strafe-right'].includes(action);
  const state = s.status === 'won' ? 'celebrate' : s.status === 'lost' || (hit && s.event.kind === 'damage')
    ? 'fail' : movement ? 'walk' : ['fire', 'pulse', 'hatch'].includes(action) ? 'work' : 'react';
  cast.cue('runner', state, { action, duration: 400 });
  if (s.scout.hp) cast.cue('scout', 'react', { action, look: 'runner', duration: 360 });
  if (s.keeper && hit) cast.cue('keeper', 'work', { action, look: 'runner' });
  if (s.status !== 'playing') {
    dialogue.say([{ speaker: 'runner', key: s.status === 'won' ? 'life.clear' : 'life.loss' }], { replace: true });
  } else if (hit && s.event.kind === 'scout-down' && s.keeper) {
    dialogue.say([
      { speaker: 'keeper', to: 'runner', key: 'life.stand' },
      { speaker: 'runner', to: 'keeper', key: 'life.challenge' },
    ], { replace: true });
  } else if (action === 'hatch') {
    dialogue.say([{ speaker: 'tech', to: 'runner', key: s.doorOpen ? 'life.hatchOpen' : 'life.hatchClosed' }],
      { replace: true });
  } else if (hit && s.event.kind === 'keeper-down') {
    dialogue.say([{ speaker: 'runner', key: 'life.open' }], { replace: true });
  } else if (action !== 'wait' || s.turn % 8 === 1) {
    dialogue.say([{ speaker: 'runner',
      key: hit && s.event.kind === 'damage' ? 'life.hit' : 'life.press' }]);
  }
}

export function makeView(canvas, { t, dialogue: showDialogue, cameraPreset, low, inspect }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low });
  const scene = new THREE.Scene();
  const dusk = new THREE.Color(tone('sky', 0x282722));
  const bench = new THREE.Color(tone('ground', 0x332e28));
  scene.background = dusk.clone();
  scene.fog = new THREE.Fog(tone('sky', 0x46473b), 18, 60);
  const rig = makeCameraRig(THREE, cameraPreset);
  const { camera } = rig;
  lightDiorama(THREE, scene, { sky: 0xffe1bd, ground: 0x496157, fill: 1.86, strength: 2.15 });

  const relay = makeArena(scene);
  const workshop = makeWorkshop(THREE, scene, layout);
  const player = makeCharacter(THREE);
  const technician = makeCharacter(THREE, { coat: 0x4b8c81, helmet: 0xc4c6a6, accent: 0xffcc88 });
  scene.add(player.root, technician.root);
  const scout = scoutRig(scene);
  const keeper = keeperRig(scene);
  const effects = makeEffects(scene);
  const cast = new Cast([
    { id: 'runner', role: 'player', at: [0, 0] },
    { id: 'tech', at: [-2.2, 1.1] },
    { id: 'scout', at: [0, 0] },
    { id: 'keeper', at: [SHIELD.x, SHIELD.z] },
  ]);
  const dialogue = new Dialogue();
  const speech = document.querySelector('#speech');
  const bubble = makeBubble(speech, { t, portrait });
  bubble.bind(dialogue);
  const projection = threeStage(THREE, camera, canvas);
  const witness = lifeWitness();
  window.__GA_LIFE__ = witness.read;
  const hotspotIds = ['fire', 'pulse', 'hatch'];
  const hotspots = hotspotIds.map((id) => document.querySelector(`[data-ga-action="${id}"]`));
  const point = new THREE.Vector3();
  let drawnAt = null;
  let resizePending = true;
  let event = null;
  let eventStart = 0;
  let lastFrame = null;
  let aspect = 1;

  const invalidate = () => { resizePending = true; };
  window.addEventListener('resize', invalidate);
  canvas.addEventListener('webglcontextrestored', invalidate);

  function resize() {
    const width = canvas.clientWidth;
    const height = Math.max(1, canvas.clientHeight);
    aspect = width / height;
    renderer.setPixelRatio(low ? 0.75 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    resizePending = false;
  }

  function placeHotspots(anchors, blocked) {
    const placed = [];
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const padTop = document.querySelector('.pad').offsetTop;
    const speechBox = speech.hidden ? null : speech.getBoundingClientRect();
    for (const [i, button] of hotspots.entries()) {
      const [x, y, z, active] = anchors[i];
      point.set(x, y, z).project(camera);
      const left = (1 + point.x) * width / 2;
      const top = (1 - point.y) * height / 2;
      const canPlace = active && !button.disabled && point.z > -1 && point.z < 1
        && left >= 24 && left <= width - 24 && top >= 72 && top <= padTop - 25
        && !blocked(x, y, z) && !placed.some(([px, py]) => Math.hypot(px - left, py - top) < 50);
      if (canPlace) {
        button.style.setProperty('--anchor-x', `${left}px`);
        button.style.setProperty('--anchor-y', `${top}px`);
      }
      button.toggleAttribute('data-ga-world-object', canPlace);
      if (!canPlace) continue;
      if (speechBox) {
        const box = button.getBoundingClientRect();
        if (box.left < speechBox.right && box.right > speechBox.left &&
            box.top < speechBox.bottom && box.bottom > speechBox.top) {
          // Keep the action in the control pad while dialogue occupies its world position.
          button.removeAttribute('data-ga-world-object');
          continue;
        }
      }
      placed.push([left, top]);
    }
  }

  if (inspect) window.__GA_THREE__ = () => lastFrame;
  return {
    start: (frame) => renderer.setAnimationLoop(frame),
    get resized() { return resizePending; },
    selectCamera: (preset) => rig.select(preset),
    draw(s, previous, current, alpha, now, animate, change) {
      const begin = inspect ? performance.now() : 0;
      if (resizePending) resize();
      const delta = drawnAt === null ? 0 : Math.max(0, now - drawnAt);
      drawnAt = now;
      const snap = !animate || Boolean(change?.snap);
      const dt = Math.min(delta, 100) / 1000;
      cast.advance(delta);
      const beforeLine = dialogue.active;
      dialogue.advance(delta);
      if (change) cueArena(cast, dialogue, s, change);
      if (!showDialogue) dialogue.clear();
      if (s.event !== event) {
        event = s.event;
        eventStart = now;
      }
      const age = animate ? now - eventStart : event?.turn === s.turn ? 80 : Infinity;
      const time = animate ? now / 1000 : s.turn * 0.125;
      const x = THREE.MathUtils.lerp(previous.x, current.x, alpha);
      const z = THREE.MathUtils.lerp(previous.z, current.z, alpha);
      const y = layout.floor(x, z);
      const halfTurn = ANGLES / 2;
      const yawDelta = (current.yaw - previous.yaw + ANGLES + halfTurn) % ANGLES - halfTurn;
      const yaw = (previous.yaw + yawDelta * alpha) * YAW_STEP;
      const dx = Math.sin(yaw);
      const dz = -Math.cos(yaw);
      cast.place('runner', [x, z]);
      const captured = s.status === 'won';
      const lift = captured && animate ? THREE.MathUtils.smoothstep(age, 0, 550) : Number(captured);
      const solids = layout.obstacles(s.doorOpen);
      const shell = rig.blend < 0.62 ? workshop.shellBounds : [];
      rig.update({ x, y, z, yaw, aspect, dt,
        obstacles: [...solids, ...relay.cover, ...shell], snap, lift });
      const cutaway = rig.blend;
      workshop.setCutaway(cutaway);
      relay.bulkhead.visible = cutaway < 0.62;
      scene.background.copy(dusk).lerp(bench, cutaway);

      scout.rig.visible = s.scout.hp > 0;
      scout.rig.position.set(THREE.MathUtils.lerp(previous.scoutX, current.scoutX, alpha), 0,
        THREE.MathUtils.lerp(previous.scoutZ, current.scoutZ, alpha));
      scout.drone.position.y = 0.96 + Math.sin(time * 5.5) * 0.16;
      cast.place('scout', [scout.rig.position.x, scout.rig.position.z]);
      const techX = THREE.MathUtils.lerp(previous.tech.x, current.tech.x, alpha);
      const techZ = THREE.MathUtils.lerp(previous.tech.z, current.tech.z, alpha);
      cast.place('tech', [techX, techZ]);
      const line = dialogue.active;
      if (line && line.kind === 'exchange' && line !== beforeLine) {
        cast.cue(line.speaker, 'work', { look: line.to, duration: 720,
          action: cast.get(line.speaker).clip?.action });
        cast.lookAt(line.to, line.speaker);
      }
      const runner = cast.get('runner');
      const worker = cast.get('tech');
      const incline = Math.atan2(layout.floor(x, z - 0.04) - layout.floor(x, z + 0.04), 0.08);
      player.draw({ x, y, z, heading: yaw }, runner, { time, dt, snap, inclination: -incline * Math.cos(yaw) });
      technician.draw({ x: techX, y: layout.floor(techX, techZ), z: techZ, heading: current.tech.heading },
        worker, { time, dt, snap });
      const envelope = (actor, duration) => animate ? Math.max(0, 1 - actor.age / duration) : 1;
      const flyer = cast.get('scout');
      const keeperActor = cast.get('keeper');
      const [fx, fz] = flyer.facing;
      scout.drone.rotation.y = Math.atan2(fx, fz);
      scout.drone.rotation.z = Math.sin(time * 3.3) * .23
        + (flyer.state === 'react' ? .38 : flyer.state === 'work' ? -.38 : 0) * envelope(flyer, 360);
      keeper.rig.rotation.x = keeperActor.state === 'work' ? -.14 * envelope(keeperActor, 500) : 0;
      keeper.rig.visible = s.keeper;
      keeper.border.visible = s.keeper && s.charge;
      const open = shieldOpen(s.turn);
      for (const { hinge, side } of keeper.plates) {
        hinge.rotation.y = side * (open ? 1.44 : 0.02);
      }

      const faded = new Set(solids.filter((box) =>
        rig.occludes(box, x, y + 1.1, z) || rig.occludes(box, techX, 1.05, techZ)).map((box) => box.id));
      workshop.draw(s.doorOpen, faded, dt, snap);
      const sightBlockers = [...relay.cover, ...(cutaway < 0.62 ? workshop.shellBounds : []),
        ...solids.filter((box) => workshop.opacity(box.id) > 0.5)];
      const blocked = (x, y, z) => sightBlockers.some((box) => rig.occludes(box, x, y, z));

      relay.bars.forEach((bar, i) => {
        const color = s.hold > i ? palette.light : s.turn >= RELAY_AT ? palette.alloy : palette.foot;
        bar.material = material(color, true);
      });
      relay.mast.visible = captured;
      relay.mast.scale.y = 0.04 + 0.96 * lift;
      relay.relayWave.visible = captured && (!animate || age < 1250);
      relay.relayWave.scale.setScalar(1 + 1.8 * lift);
      drawEffects(effects, s, camera, age);
      renderer.render(scene, camera);
      const characters = [[runner, player.root, player.height], [worker, technician.root, technician.height],
        [flyer, scout.rig, 1.30], [keeperActor, keeper.rig, 1.33]];
      const actors = characters.flatMap(([actor, node, height]) => {
        const at = node.position;
        if (blocked(at.x, at.y + height * 0.75, at.z)) return [];
        return [projection.actor(actor, node, height)];
      });
      const speaker = actors.find((actor) => actor?.id === line?.speaker);
      bubble.draw(line, speaker, { width: canvas.clientWidth, height: canvas.clientHeight, top: 103, bottom: 112 });
      witness.publish(actors, projection.depth([x + dx * 5, z + dz * 5]));
      const hatchFace = Math.sign(z - layout.door.z) || 1;
      placeHotspots([
        [scout.rig.position.x, 0.96, scout.rig.position.z + 0.35, !!s.scout.hp],
        [SHIELD.x, 0.91, SHIELD.z + 0.57, s.keeper],
        [layout.door.x - 0.52, 1.18, layout.door.z + hatchFace * 0.24, true],
      ], blocked);
      if (inspect) lastFrame = {
        now, drawMs: performance.now() - begin, preset: rig.preset, blend: cutaway,
        blocker: rig.blocker, camera: camera.position.toArray(), baffleOpacity: workshop.opacity('baffle'),
        actor: player.root.position.toArray(), doorOpen: s.doorOpen, calls: renderer.info.render.calls,
        buffer: [canvas.width, canvas.height],
      };
    },
  };
}
