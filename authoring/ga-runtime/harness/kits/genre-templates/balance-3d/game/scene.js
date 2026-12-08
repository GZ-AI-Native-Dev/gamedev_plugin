import * as THREE from './assets/three/three.module.js';
import settings from './art-settings.js';

// One renderer serves every balance theme. art.site picks the dressing (yard or stage);
// the theme ships its own crew sheet in assets/art/cast.webp (rows = people, columns =
// idle, cheer, wince, brace).
const { config } = window.GAME_RULES;
const { art } = settings;
const stage = art.site === 'stage';
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera();
const deck = new THREE.Group();
const block = new THREE.BoxGeometry(1, 1, 1);
const vector = new THREE.Vector3();
const materials = new Map();
const crates = [];
const lamps = [];
const crew = [];
const bits = [];
let renderer, palette, counter, layout, bubble, level, glow, cast;
let painted;
const base = new THREE.Vector3();

function finish(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!materials.has(key)) materials.set(key, new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }));
  return materials.get(key);
}

function mesh(geometry, color, x, y, z, width, height, depth, parent = scene, extra) {
  const model = new THREE.Mesh(geometry, finish(color, extra));
  model.position.set(x, y, z);
  model.scale.set(width, height, depth);
  parent.add(model);
  return model;
}

const box = (...dimensions) => mesh(block, ...dimensions);
const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function blob(x, z, width, depth, opacity = .18) {
  const key = 'blob' + opacity;
  if (!materials.has(key)) materials.set(key, new THREE.MeshBasicMaterial({ color: palette.ink, transparent: true, opacity, depthWrite: false }));
  const decal = new THREE.Mesh(new THREE.CircleGeometry(1, 24), materials.get(key));
  decal.position.set(x, .025, z);
  decal.scale.set(width, depth, 1);
  decal.rotation.x = -Math.PI / 2;
  scene.add(decal);
}

// The set dressing never moves, so it is merged into one mesh per material: a few draw calls
// instead of hundreds keeps software-rendered frames inside the budget.
function bake() {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  const statics = [];
  scene.traverse((node) => {
    if (!node.isMesh || node === deck) return;
    for (let up = node.parent; up; up = up.parent) if (up === deck) return;
    statics.push(node);
  });
  for (const node of statics) {
    const material = node.material;
    const key = material.uuid;
    if (!groups.has(key)) groups.set(key, { material, parts: [] });
    const part = (node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()).applyMatrix4(node.matrixWorld);
    groups.get(key).parts.push(part);
    node.removeFromParent();
  }
  for (const { material, parts } of groups.values()) {
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const total = parts.reduce((sum, part) => sum + part.attributes[name].array.length, 0);
      const array = new Float32Array(total);
      let offset = 0;
      for (const part of parts) { array.set(part.attributes[name].array, offset); offset += part.attributes[name].array.length; }
      merged.setAttribute(name, new THREE.BufferAttribute(array, 3));
    }
    parts.forEach((part) => part.dispose());
    const model = new THREE.Mesh(merged, material);
    model.matrixAutoUpdate = false;
    scene.add(model);
  }
}

function gradient(top, bottom) {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  const fill = g.createLinearGradient(0, 0, 0, 256);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);
  g.fillStyle = fill;
  g.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function tree(x, z, scale, color) {
  const crown = new THREE.IcosahedronGeometry(1, 0);
  blob(x + .4, z + .3, .9 * scale, .5 * scale);
  box(palette.night, x, .67 * scale, z, .23 * scale, 1.26 * scale, .2 * scale);
  mesh(crown, color, x, 1.45 * scale, z, .86 * scale, .98 * scale, .85 * scale);
  mesh(crown, art.crownShade ?? palette.mid, x - .45 * scale, 1.2 * scale, z + .2, .52 * scale, .6 * scale, .55 * scale);
}

function container(x, z, color, rot = 0, y = .65) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rot;
  box(color, 0, 0, 0, 3.2, 1.3, 1.3, group);
  for (let k = -1.4; k <= 1.41; k += .35) box(color, k, 0, .66, .1, 1.2, .05, group);
  box(palette.night, 1.62, 0, 0, .04, 1.2, 1.2, group);
  scene.add(group);
}

function truck(x, z, color) {
  blob(x - 1.2, z + .3, 3, .9);
  box(color, x, .75, z, 1.3, 1.1, 1.3);
  box(palette.surface, x + .25, 1.0, z + .66, .7, .38, .03);
  box(art.rail, x - 2.4, .95, z, 3.4, 1.5, 1.35);
  for (const dx of [.2, -1.4, -3.3]) {
    mesh(new THREE.CylinderGeometry(.28, .28, .2, 10), palette.night, x + dx, .28, z + .7, 1, 1, 1).rotation.x = Math.PI / 2;
  }
}

function yard() {
  box(art.ground ?? palette.ground, 0, -.05, 0, 160, .1, 160);
  box(art.apron ?? '#cbbf9c', .6, .005, .2, 18, .02, 9);
  for (let x = -8; x <= 9; x += 1.2) box(palette.surface, x, .02, 4.45, .6, .01, .1);
  // Warehouse with roll-up doors behind the beam.
  blob(-.4, -4.9, 6.6, .9);
  box(art.wall ?? '#e9d7b0', -1, 1.9, -6.6, 12, 3.8, 3);
  box(art.roof, -1, 4.0, -6.6, 12.6, .35, 3.5);
  for (const x of [-5.2, -2.4, .4, 3.2]) {
    box(palette.night, x, 1.25, -5.08, 2.1, 2.5, .05);
    for (let y = .3; y < 2.4; y += .28) box(art.rail, x, y, -5.04, 2, .06, .03);
  }
  box(palette.night, -1, 3.3, -5.05, 4, .5, .05);
  // Container stacks and a gantry crane frame.
  container(-9.6, -3.8, art.load);
  container(-9.6, -3.8, art.counter, 0, 1.95);
  container(-9.4, -1.6, art.roof);
  container(9.8, -4.6, art.counter, .1);
  container(10.2, -2.6, art.load, -.05);
  container(10.2, -2.6, '#d9ae6d', .02, 1.95);
  for (const x of [6.2, 13]) for (const z of [-7.2, -3.6]) box(art.crane ?? '#e2b33c', x, 3, z, .28, 6, .28);
  box(art.crane ?? '#e2b33c', 9.6, 6, -5.4, 7.4, .4, .4);
  box(art.crane ?? '#e2b33c', 9.6, 6, -5.4, .4, .4, 4);
  box(palette.night, 8, 5.4, -5.4, .9, .6, .9);
  truck(-9.8, 7.4, art.counter);
  // Hills, trees, fence and lamp posts all the way to the edge of the frame.
  for (let i = 0; i < 9; i++) {
    const hill = mesh(new THREE.IcosahedronGeometry(1, 0), art.hill ?? '#9db47a', -26 + i * 7, -.5, -26 - hash(i) * 6,
      6 + hash(i + 3) * 4, 3 + hash(i + 5) * 3, 3);
  }
  const trees = [[-12.5, -7], [-13, -2], [-12.6, 3.5], [-11, 7.5], [13.5, 1.5], [12.6, 5.8], [14.3, -7.6], [-6.6, -9.8],
    [4.5, -9.6], [1, -10.4], [-14.5, 8], [7.5, 9.6], [-3, 10.5], [16, 6], [-16, -5]];
  trees.forEach(([x, z], i) => tree(x, z, .9 + hash(i) * .5, i % 3 ? art.crown : art.crownShade ?? palette.mid));
  for (let x = -14; x <= 14; x += 1.4) box(palette.night, x, .5, -11.5, .08, 1, .08);
  box(palette.night, 0, .85, -11.5, 28, .05, .05);
  for (const [x, z] of [[-11.5, 1.2], [12.2, -.6]]) {
    box(palette.night, x, 2.2, z, .12, 4.4, .12);
    box(palette.surface, x + .3, 4.35, z, .7, .14, .3, scene, { emissive: '#ffd27a', emissiveIntensity: .6 });
  }
  for (const [x, z] of [[-9.4, .4], [-9, 1.4], [10.6, 1.2]]) {
    mesh(new THREE.CylinderGeometry(.35, .35, .9, 10), art.roof, x, .45, z, 1, 1, 1);
  }
  box(art.rail, 6.6, .12, 3.3, 1.6, .24, 1.2);
  box(art.load, 6.6, .55, 3.3, .9, .62, .8);
}

function theatre() {
  box(art.floor ?? '#8d5a3b', 0, -.05, 0, 160, .1, 160);
  for (let x = -16; x <= 16; x += .8) box(art.floorLine ?? '#6f432c', x, .003, 0, .03, .01, 40);
  box(art.wall ?? '#2e2440', 0, 6, -9, 60, 12, .5);
  // Proscenium curtains: rows of soft folds.
  const fold = new THREE.CylinderGeometry(.32, .38, 1, 7);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      const x = side * (9.4 + k * .55);
      mesh(fold, art.roof, x, 4.5, -3.6 + (k % 2) * .2, 1, 9, 1);
    }
  }
  box(art.roof, 0, 7.7, -3.4, 30, 2, .5);
  for (let k = 0; k < 10; k++) mesh(fold, art.roof, -13.5 + k * 3, 7.4, -3.1, 1.2, 2.4, .6);
  box(art.rail, 0, 8.9, -3.2, 34, .5, .6);
  // Fly bars with hanging lanterns and a painted backdrop flat.
  box(art.crown, -1, 3.2, -8.5, 16, 5.6, .2);
  for (let k = 0; k < 6; k++) {
    const hill = mesh(new THREE.IcosahedronGeometry(1, 0), art.counter, -8 + k * 3.2, 1.2, -8.3, 2.4, 1.4 + hash(k) * .8, .3);
  }
  mesh(new THREE.SphereGeometry(1, 12, 8), '#ffe6a8', 4.5, 4.8, -8.3, .9, .9, .2, scene, { emissive: '#ffd27a', emissiveIntensity: .7 });
  for (const x of [-6.1, 6.9]) {
    box(palette.night, x, 3.4, -3.8, .21, 6.8, .21);
    box(art.roof, x, .54, -3.68, 1.12, 1.05, .82);
  }
  box(palette.night, .4, 6.6, -3.8, 13.5, .20, .22);
  for (const x of [-4.7, -1.8, 1.1, 4, 6]) {
    mesh(new THREE.CylinderGeometry(.23, .32, .55, 8), art.rail, x, 6.2, -3.70, 1, 1, 1);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 6, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#fff1c4', transparent: true, opacity: .1, depthWrite: false }));
    cone.position.set(x, 3.1, -2.2);
    cone.rotation.x = -.35;
    scene.add(cone);
  }
  // Sandbags, a rope rail and the front row of seats.
  for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(.4, 8, 6), '#c9a26b', -9.2 + (k % 3) * .55, .3 + Math.floor(k / 3) * .4, 2 + (k % 2) * .2, 1, .7, 1);
  for (let x = -12; x <= 12; x += 1.5) {
    box(art.roof, x, .55, 8.6, 1.2, 1.1, .5);
    box(art.roof, x, 1.25, 8.95, 1.2, .9, .15);
  }
}

function cargo(color, z) {
  const group = new THREE.Group();
  group.position.z = z;
  box(color, 0, 0, 0, 1.3, .87, 1.14, group);
  for (const x of [-.49, .49]) box(palette.ink, x, 0, .004, .105, .89, 1.16, group);
  box(palette.surface, 0, 0, .58, .40, .27, .025, group);
  deck.add(group);
  return group;
}

function crewMember(row, x, z, side, phone) {
  const texture = cast.clone();
  texture.needsUpdate = true;
  texture.repeat.set(1 / 4, 1 / 3);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: .4 }));
  sprite.center.set(.5, 0);
  sprite.position.set(x, 0, z);
  const aspect = (cast.image.width / 4) / (cast.image.height / 3);
  const height = 2.9;
  sprite.scale.set(height * aspect, height, 1);
  scene.add(sprite);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: palette.ink, transparent: true, opacity: .2, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(x, .03, z);
  shadow.scale.set(.75, .32, 1);
  scene.add(shadow);
  crew.push({ sprite, shadow, texture, row, x, z, side, height, aspect, desk: [x, z], phone: phone ?? [x, z] });
}

function pose(member, column, lift, sway, squash) {
  const flip = member.side === 'right' ? column !== 3 : column === 3;
  member.texture.repeat.x = flip ? -1 / 4 : 1 / 4;
  member.texture.offset.set((column + (flip ? 1 : 0)) / 4, (2 - member.row) / 3);
  member.sprite.position.set(member.x + sway, lift, member.z);
  member.sprite.scale.set(member.height * member.aspect * (2 - squash), member.height * squash, 1);
}

export async function mount(canvas, colors) {
  palette = colors;
  // No MSAA: on software GL it doubles the frame cost; flat low-poly faces and phone DPR keep edges clean enough.
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.background = gradient(art.skyTop ?? palette.sky, art.skyLow ?? palette.surface);
  scene.add(new THREE.HemisphereLight(art.skyTop ?? palette.surface, palette.night, stage ? 1.1 : 1.9));
  const sun = new THREE.DirectionalLight(stage ? 0xffe2b0 : 0xffdfb9, stage ? 2.6 : 2.6);
  sun.position.set(-7, 14, 9);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbddbe9, .5);
  fill.position.set(8, 4, -6);
  scene.add(fill);
  if (stage) theatre();
  else yard();

  blob(.6, .5, 7.4, 1.5, .22);
  box(palette.ink, 0, .30, 0, 1.9, .57, 1.95);
  mesh(new THREE.CylinderGeometry(.7, 1.02, .82, 6), palette.accent, 0, .86, 0, 1, 1, 1);
  deck.position.y = 1.28;
  scene.add(deck);
  box(palette.night, .12, -.22, 0, 13.8, .32, 1.5, deck);
  box(art.rail, .12, -.02, 0, 14, .12, 1.50, deck);
  for (let x = -6.5; x <= 6.6; x += 1) box(palette.night, x, .05, .76, .05, .03, .02, deck);
  for (const x of config.arms) {
    box(palette.ink, x, .064, 0, 1.43, .055, 1.32, deck);
    box(palette.surface, x, .106, 0, 1.13, .045, .96, deck);
    lamps.push(box(palette.mid, x, .12, .58, 1.14, .09, .13, deck));
  }
  // Spirit level on the beam: the bubble settles centred when the moments match.
  level = box('#d8f0ea', 0, .32, .55, 1.8, .26, .26, deck, { transparent: true, opacity: .75 });
  box(palette.ink, -.93, .32, .55, .06, .3, .3, deck);
  box(palette.ink, .93, .32, .55, .06, .3, .3, deck);
  box(palette.ink, -.16, .32, .69, .02, .26, .01, deck);
  box(palette.ink, .16, .32, .69, .02, .26, .01, deck);
  bubble = mesh(new THREE.SphereGeometry(.1, 10, 8), '#f6f3d2', 0, .32, .6, 1.3, 1, 1, deck, { emissive: '#ffffff', emissiveIntensity: .15 });
  // A glow plate under the level flashes on a balanced landing (an emissive face, no extra light to shade).
  glow = box(palette.success, 0, .2, .78, 2.4, .05, .02, deck, { emissive: palette.success, emissiveIntensity: 0 });
  glow.material = glow.material.clone();
  bake();
  for (const z of [-.41, .40]) crates.push(cargo(art.load, z));
  counter = cargo(art.counter, 0);
  const bitGeometry = new THREE.BoxGeometry(.14, .14, .04);
  for (let i = 0; i < 36; i++) {
    const bit = new THREE.Mesh(bitGeometry, new THREE.MeshBasicMaterial({ color: [palette.success, art.rail, art.counter, palette.surface][i % 4] }));
    bit.visible = false;
    scene.add(bit);
    bits.push(bit);
  }
  cast = await new THREE.TextureLoader().loadAsync('./assets/art/cast.webp').catch(() => null);
  if (cast) {
    cast.colorSpace = THREE.SRGBColorSpace;
    // On a tall phone frame the edges crop, so the two floor crew step forward into the empty foreground.
    crewMember(0, -7.4, 2.6, 'left', [-4.3, 11.8]);
    crewMember(1, 4.4, -2.2, 'right');
    crewMember(2, 7.7, 3.1, 'right', [4.3, 12.2]);
  }
  // Warm every program and texture now, including the hidden landing particles and the
  // lamp and bubble states, so the first landing does not stall on a shader compile.
  for (const color of [palette.success, palette.danger, palette.mid]) finish(color);
  for (const color of ['#c9f2c7', '#f6b8a8', '#f6f3d2']) finish(color, { emissive: '#ffffff', emissiveIntensity: .15 });
  bits.forEach((bit) => { bit.visible = true; });
  renderer.compile(scene, camera);
  for (const member of crew) renderer.initTexture(member.texture);
  bits.forEach((bit) => { bit.visible = false; });
}

export function resize(view) {
  layout = view;
  painted = null;
  const aspect = view.width / view.height;
  const width = Math.max(view.phone ? 14.5 : 18.0, aspect * 10.1);
  const height = width / aspect;
  camera.left = -width / 2;
  camera.right = width / 2;
  camera.top = height / 2;
  camera.bottom = -height / 2;
  camera.near = .1;
  camera.far = 150;
  camera.position.set(-1.5, 12, 18);
  const center = view.phone ? .51 : .16;
  camera.lookAt(center, view.phone ? 3.0 : 2.2, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  base.copy(camera.position);
  for (const member of crew) {
    [member.x, member.z] = view.phone ? member.phone : member.desk;
    member.sprite.position.set(member.x, member.sprite.position.y, member.z);
    member.shadow.position.set(member.x, .03, member.z);
  }
  renderer.setPixelRatio(Math.min(view.pixelRatio, view.phone ? 1.4 : 1.25));
  renderer.setSize(view.width, view.height, false);
}

function project(x, y, z) {
  const p = vector.set(x, y, z).project(camera);
  return [(p.x * .5 + .5) * layout.width, (.5 - p.y * .5) * layout.height];
}

export function points(view) {
  const controls = Object.fromEntries(config.arms.map((x, i) => {
    const p = project(x, .64, 1.55);
    return ['socket-' + (i + 1), p];
  }));
  controls.wait = [view.width - (view.phone ? 55 : 82), view.height - 54];
  return controls;
}

export function readouts(state) {
  const kinds = state.load.map(({ mass, arm }, i) => {
    const point = project(-arm - .37, 2.75 + i * .53, .30);
    if (layout.phone) {
      point[0] = Math.max(76, point[0]);
      point[1] -= i * 39;
    }
    return { key: 'load', values: { mass, arm }, point };
  });
  return [
    ...kinds,
    { key: 'counter', values: state, point: project(layout.phone ? -3.8 : -4.8, .6, 2.35) },
    { key: 'margin', values: state,
      point: layout.phone ? [layout.width / 2, layout.height * .715] : project(0, .06, 4.15) },
  ];
}

export function paint({ state, status, time, age, result, motion }) {
  // Idle poses only need a lightweight preview cadence. A rule transition or
  // a restored state still paints immediately, including with reduced motion.
  const snap = painted?.state !== state;
  const dt = painted ? time - painted.time : 1 / 30;
  if (!snap && painted.turn === state.turn && dt >= 0 && dt < 1 / 30) return;
  painted = { state, turn: state.turn, time };
  const shown = result && age < 1600;
  const shove = Math.sign(result?.delta || 0);
  const ok = Boolean(result?.ok);
  const slot = config.arms[Number(result?.id.at(-1)) - 1];
  // The weight hangs at the top of its arc for a beat, then drops; the beam answers with a damped swing.
  const hold = 90, drop = 420;
  const travel = THREE.MathUtils.clamp(Math.min(Math.max(0, age - 0) / 218, (720 - age) / 180), 0, 1);
  const landed = !motion || age > drop;
  const since = Math.max(0, age - drop);
  const swing = shown && landed ? (motion ? Math.exp(-since / 260) * Math.cos(since / 85) : 0) : 0;
  const tilt = shown && slot != null && !ok ? shove * .12 * (motion ? 1 - Math.exp(-since / 120) : 1) : 0;
  deck.rotation.z = (status === 'playing' ? tilt : 0) + swing * (ok ? .03 : .06) * (shove || 1) + (motion ? Math.sin(time * 2) * .006 : 0);
  for (const [i, crate] of crates.entries()) {
    const info = state.load[i];
    crate.visible = Boolean(info);
    if (!info) continue;
    const scale = Math.min(1.53, .73 + Math.sqrt(info.mass) * .16);
    crate.position.set(-info.arm, scale * .45 + .10, state.load.length > 1 ? (i ? .41 : -.41) : 0);
    crate.scale.setScalar(scale);
  }
  const arc = slot == null ? 0 : motion ? (age < hold ? 0 : Math.min(1, (age - hold) / (drop - hold))) : 1;
  const shift = slot == null ? 0 : motion ? travel * travel * (3 - 2 * travel) : 1;
  const parked = status === 'playing' ? -4.65 : 3;
  const along = slot == null ? parked : parked + (slot - parked) * Math.min(1, shift * 1.4);
  const height = slot == null ? .55 : .55 + (1 - arc * arc) * 1.6;
  const squash = motion && slot != null && age > drop && age < drop + 140 ? 1 - .22 * Math.sin((age - drop) / 140 * Math.PI) : 1;
  counter.position.set(along, height * squash + (1 - squash) * .2, status === 'playing' ? 1.1 * (1 - shift) : 0);
  const size = Math.min(1.34, .79 + Math.sqrt(state.counter) * .14);
  counter.scale.set(size * (2 - squash), size * squash, size);
  for (const [i, lamp] of lamps.entries()) {
    const marked = config.arms[i] === slot && (!motion || age < 1200);
    lamp.material = finish(marked ? (ok ? palette.success : palette.danger) : palette.mid);
  }
  const lean = shown && slot != null ? THREE.MathUtils.clamp((result.delta || 0) / 12, -1, 1) : 0;
  bubble.position.x = landed ? -lean * .7 : 0;
  bubble.material = finish(shown && landed ? (ok ? '#c9f2c7' : '#f6b8a8') : '#f6f3d2', { emissive: '#ffffff', emissiveIntensity: .15 });
  glow.material.emissiveIntensity = shown && landed && ok ? 1.4 * Math.max(0, 1 - since / 900) : 0;
  // Particles: a fountain of confetti for a level beam, dust for a slam.
  const burst = shown && slot != null && landed && since < 1000;
  bits.forEach((bit, i) => {
    bit.visible = burst && (ok || i % 2 === 0);
    if (!bit.visible) return;
    const u = motion ? since / 1000 : .3;
    const a = hash(i) * Math.PI * 2;
    const speed = ok ? 2 + hash(i + 7) * 3 : 1 + hash(i + 7);
    bit.position.set((ok ? 0 : slot) + Math.cos(a) * speed * u * 1.4, 1.6 + (ok ? 4 : 1.2) * u - 6 * u * u, Math.sin(a) * speed * u);
    bit.rotation.set(u * 9 + i, u * 7, 0);
    bit.material.color.set(ok ? [palette.success, art.rail, art.counter, palette.surface][i % 4] : '#d9cdb8');
    bit.scale.setScalar(ok ? 1 : 2.2 * (1 - u));
  });
  // Camera nudge on the landing.
  const kick = motion && shown && landed && since < 360 ? Math.exp(-since / 110) * Math.sin(since / 22) * (ok ? .05 : .16) : 0;
  camera.position.set(base.x + kick, base.y + kick * .6, base.z);
  for (const [k, member] of crew.entries()) {
    let column = 0;
    if (status === 'won') column = 1;
    else if (status === 'lost') column = 2;
    else if (shown && slot != null && (landed || !motion)) column = ok ? 1 : k === 1 ? 3 : 2;
    else if (shown && slot == null) column = 2;
    const t = motion ? time : 0;
    const hop = column === 1 && motion ? Math.abs(Math.sin((age > 0 ? age : time * 1000) / 160 + k)) * .35 : 0;
    const shake = column === 2 && motion ? Math.sin(age / 25 + k) * .04 : 0;
    const breath = column === 0 && motion ? 1 + Math.sin(t * 2.4 + k * 1.7) * .012 : 1;
    pose(member, column, hop, shake, breath);
  }
  renderer.render(scene, camera);
}
