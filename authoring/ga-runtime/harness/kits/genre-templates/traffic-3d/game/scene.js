import * as THREE from './assets/three/three.module.js';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const modulo = (n, m) => ((n % m) + m) % m;
const mix = (a, b, t) => a + (b - a) * t;
const roadWidth = 4.6;
const roadEdge = 17.8;
const feederEdge = 7.5;
const cube = new THREE.BoxGeometry();
const drum = new THREE.CylinderGeometry(.5, .5, 1, 12);
const dome = new THREE.CylinderGeometry(.2, .5, 1, 12);
const lampShape = new THREE.IcosahedronGeometry(.5, 0);
const roof = new THREE.CylinderGeometry(1, 1, 1, 3, 1, false, Math.PI / 2);
roof.rotateZ(Math.PI / 2);
const stripe = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function shadowMap() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) / size * 2 - 1;
    const y = (Math.floor(i / size) + .5) / size * 2 - 1;
    pixels[4 * i + 3] = Math.round(170 * Math.max(0, 1 - x * x - y * y) ** 2);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createYard(canvas, art, timing) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(art.sky);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-20, 20, 12, -12, .1, 180);
  const sun = new THREE.DirectionalLight(art.sun, 2.05);
  sun.position.set(-11, 24, 9);
  scene.add(sun, new THREE.HemisphereLight(art.fill, art.edge, 2.0));
  const ramp = art.finish === 'cel' ? new THREE.DataTexture(new Uint8Array([70, 150, 238]), 3, 1, THREE.RedFormat) : null;
  if (ramp) ramp.needsUpdate = true;
  const materials = new Map();
  function material(color, unlit = false) {
    const key = color + (unlit ? '-lit' : '');
    if (!materials.has(key)) {
      const opts = { color };
      materials.set(key, unlit ? new THREE.MeshBasicMaterial(opts) :
        ramp ? new THREE.MeshToonMaterial({ ...opts, gradientMap: ramp }) :
          new THREE.MeshLambertMaterial({ ...opts, flatShading: true }));
    }
    return materials.get(key);
  }
  const shadow = shadowMap();
  const shadows = new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, opacity: .7 });
  const parent = new THREE.Group();
  scene.add(parent);
  const batch = new Map();
  const transform = new THREE.Object3D();
  const v = new THREE.Vector3();
  function pose(x, y, z, sx, sy, sz, ry = 0) {
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.y = ry;
    transform.updateMatrix();
    return transform.matrix;
  }
  function instance(shape, mat, x, y, z, sx, sy, sz, ry = 0) {
    const key = shape.id + '/' + mat.id;
    if (!batch.has(key)) batch.set(key, { shape, mat, matrices: [] });
    batch.get(key).matrices.push(pose(x, y, z, sx, sy, sz, ry).clone());
  }
  const box = (color, x, y, z, w, h, d, ry = 0) => instance(cube, material(color), x, y, z, w, h, d, ry);
  const cylinder = (color, x, y, z, w, h, d = w, shape = drum) => instance(shape, material(color), x, y, z, w, h, d);
  const mark = (color, x, z, w, d) => instance(stripe, material(color, true), x, .049, z, w, 1, d);
  const shade = (x, y, z, w, d) => instance(stripe, shadows, x, y, z, w, 1, d);

  const linkTotal = timing.junctions.reduce((total, j) => total + j.link, 0);
  const middle = clamp(21 * timing.junctions[1].link / linkTotal, 7.5, 13.5);
  const xs = [-10.5, -10.5 + middle, 10.5];
  const signalOn = [art.main, art.cross];
  const signalOff = new THREE.Color(art.lamp).multiplyScalar(.8);
  const light = new THREE.Color();
  const trackWarnings = new THREE.Color(art.lamp);
  const layout = { width: 0, height: 0, dpr: 0, phone: false };
  const stores = timing.junctions.map((j, k) => j.blocks.map((_, i) => timing.storage(k, i)));
  shade(1.1, -2.45, 1.3, 47, 27);
  box(art.edge, 0, -1.86, .1, 36.6, .95, 16.9);
  box(art.deck, 0, -1.27, 0, 37.4, .32, 17.7);
  box(art.ground, 0, -.62, 0, 37.1, 1.22, 17.4);
  box(art.edge, 0, -.74, 8.76, 37, .12, .18);
  box(art.trim, 0, -.38, 8.76, 37, .10, .12);
  box(art.road, 0, .016, 0, roadEdge * 2, .06, roadWidth);
  mark(art.deck, 0, -roadWidth / 2, roadEdge * 2, .10);
  mark(art.deck, 0, roadWidth / 2, roadEdge * 2, .10);
  for (let x = -16.9; x < 17; x += 1.42) {
    if (xs.every((center) => Math.abs(x - center) > 2.2)) mark(art.deck, x, 0, .58, .062);
  }
  for (const [k, x] of xs.entries()) {
    box(art.road, x, .015, 0, 3.9, .057, feederEdge * 2);
    for (const side of [-1, 1]) {
      for (const edge of [-1, 1]) mark(art.deck, x + edge * 1.96, side * 4.92, .08, 5.23);
      for (let z = 3.3; z < 7.4; z += 1.06) mark(art.deck, x, side * z, .062, .51);
      mark(art.deck, x - side * 1.02, side * 2.63, 1.65, .16);
      mark(art.deck, x + side * 2.38, side * .91, .16, 1.36);
    }
    // Each light has a visible post, block base and housing.
    box(art.edge, x + 2.50, .18, 2.8, .76, .38, .76);
    box(art.trim, x + 2.50, .84, 2.8, .15, 1.49, .15);
    box(art.edge, x + 2.50, 1.61, 2.8, .76, .63, .32);
    box(art.deck, x + 2.50, 1.94, 2.8, .88, .10, .43);
    shade(x + 2.68, .051, 2.96, 1.48, 1.30);
    mark(art.trim, x + 2.60, feederEdge + .33, 1.2, .32);
    if (k < 2) {
      const mid = (x + xs[k + 1]) / 2;
      box(art.deck, mid, .16, -5.72, Math.min(6.3, xs[k + 1] - x - 3.3), .34, 5);
      shade(mid + .2, .35, -5.65, 7, 5.8);
    }
  }

  function kiln(x, z, size) {
    cylinder(art.edge, x, .3, z, size * 1.65, .44);
    cylinder(art.building, x, 1.07, z, size * 1.55, 1.35);
    cylinder(art.cargo, x, 1.95, z, size * 1.58, .55, undefined, dome);
    cylinder(art.building, x, 2.74, z, size * .52, 1.35);
    cylinder(art.deck, x, 3.35, z, size * .66, .15);
    cylinder(art.road, x, 3.46, z, size * .42, .09);
    box(art.edge, x, .70, z + size * .77, size * .59, .70, .13);
    box(art.trim, x, 1.08, z + size * .78, size * .73, .10, .18);
    box(art.lamp, x, .7, z + size * .84, size * .35, .29, .07);
  }
  function greenhouse(x, z, size) {
    box(art.edge, x, .25, z, size * 1.6, .23, 3.23);
    box(art.building, x, .88, z, size * 1.55, 1.15, 3.16);
    box(art.trim, x, .32, z + 1.61, size * 1.59, .16, .10);
    box(art.awning, x, .82, z + 1.62, size * .40, .96, .10);
    instance(roof, material(art.building), x, 1.68, z, size * 1.56, .59, 1.91);
    for (const i of [-.68, -.34, 0, .34, .68]) {
      box(art.deck, x + size * i, .92, z + 1.61, .055, 1.16, .06);
      instance(roof, material(art.deck), x + size * i, 1.70, z, .055, .61, 1.96);
    }
  }
  function pavilion(x, z, size) {
    box(art.edge, x, .29, z, size * 1.6, .25, 3.45);
    for (const dx of [-.64, .64]) for (const dz of [-1.35, 1.35]) {
      box(art.awning, x + dx * size, 1.13, z + dz, .13, 1.68, .13);
    }
    box(art.building, x, 1.95, z, size * 1.62, .31, 3.1);
    instance(roof, material(art.awning), x, 2.32, z, size * 1.68, .79, 1.93);
    for (const dx of [-.55, 0, .55]) {
      box(art.trim, x + dx * size, 1.87, z + 1.58, .23, .38, .17);
      cylinder(art.cargo, x + dx * size, 1.53, z + 1.58, .32, .33, .32, lampShape);
    }
  }
  const landmark = { kilns: kiln, glasshouses: greenhouse, pavilions: pavilion }[art.landmark];
  for (let k = 0; k < 2; k++) {
    const x = (xs[k] + xs[k + 1]) / 2;
    const width = xs[k + 1] - xs[k];
    landmark(x - Math.min(1.5, width * .12), -5.64, Math.min(2.4, width * .25));
    box(art.awning, x + Math.min(2.4, width * .23), .37, -3.18, 1.26, .74, .91);
    box(art.deck, x + Math.min(2.4, width * .23), .79, -3.18, 1.32, .12, .98);
  }
  landmark(-15.3, -5.58, 1.56);
  landmark(15.31, -5.53, 1.48);

  for (const [k, x] of xs.entries()) {
    const bx = x + (k === 2 ? -3.8 : 4.0);
    box(art.edge, bx, .26, 6.3, 1.66, .55, 1.42);
    box(art.awning, bx, .60, 6.3, 1.52, .21, 1.30);
    box(art.trim, bx, .77, 6.3, 1.30, .14, 1.08);
    for (let i = 0; i < 3; i++) box(art.edge, bx - .5 + i * .5, .62, 7.01, .13, .23, .04);
    const bollards = k === 2 ? 4 : 3;
    for (let i = 0; i < bollards; i++) {
      cylinder(art.edge, bx - 1.4 + i * .58, .26, 8.03, .13, .52);
      cylinder(art.trim, bx - 1.4 + i * .58, .54, 8.03, .17, .09);
    }
  }

  let staticInstances = 0;
  for (const { shape, mat, matrices } of batch.values()) {
    const mesh = new THREE.InstancedMesh(shape, mat, matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    parent.add(mesh);
    staticInstances += matrices.length;
  }
  function pool(shape, mat, size) {
    const mesh = new THREE.InstancedMesh(shape, mat, size);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  const plain = material(0xffffff);
  const glow = material(0xffffff, true);
  const bodies = pool(cube, plain, 160);
  const crates = pool(art.vehicle === 'float' ? lampShape : cube, plain, 160);
  const ribbons = pool(stripe, glow, 12);
  const signals = pool(lampShape, glow, 6);
  const punches = pool(stripe, glow, 12);
  const wheels = pool(cube, material(art.road), 160);
  const cargoTint = new THREE.Color(art.cargo);
  const crewTint = new THREE.Color(art.deck);
  const liveColors = signalOn.map((value) => new THREE.Color(value));
  const idleTint = new THREE.Color(art.edge);
  let latest, view, action;
  let clockStart = performance.now();
  let drawCalls = 0;

  function project(x, y, z) {
    v.set(x, y, z).project(camera);
    return { x: (v.x + 1) * .5 * layout.width, y: (1 - v.y) * .5 * layout.height };
  }

  function resize(width, height, devicePixelRatio) {
    const phone = width < 680;
    const aspect = width / height;
    const dpr = Math.min(phone ? 1.35 : 1.6, devicePixelRatio || 1);
    const rowStart = height * .33;
    const rowGap = Math.min(154, height * .19);
    if (width === layout.width && height === layout.height && dpr === layout.dpr) return layout;
    Object.assign(layout, { width, height, dpr, phone, rowStart, rowGap });
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    const span = phone ? Math.max(17, 12.4 / aspect) : Math.max(12.4, 22.5 / aspect);
    camera.left = -span * aspect;
    camera.right = span * aspect;
    camera.bottom = -span;
    camera.top = span;
    const [cx, cy, cz] = phone ? [28, 38, 13] : [10, 31, 35];
    camera.position.set(cx, cy, cz);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const anchor = project(0, 0, 0);
    const right = v.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const dx = (width * (phone ? .40 : .50) - anchor.x) * 2 * span / height;
    const dy = (height * (phone ? .51 : .48) - anchor.y) * 2 * span / height;
    camera.position.addScaledVector(right, -dx).addScaledVector(up, dy);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return layout;
  }

  function sync(s, observation, effect) {
    if (latest && s.turn < latest.turn) clockStart = performance.now();
    latest = s;
    view = observation;
    action = effect;
  }

  function paletteFor(i, phase, count) {
    if (i % 3 === 0) return crewTint;
    return i % 2 === 0 && count > 3 ? cargoTint : liveColors[phase];
  }

  function paintCar(x, z, along, palette, ordinal) {
    const yaw = along ? 0 : Math.PI / 2;
    const index = bodies.count++;
    const wagon = art.vehicle === 'float';
    const tug = art.vehicle === 'tug';
    bodies.setMatrixAt(index, pose(x, .185, z, wagon ? .82 : .66, .27, .38, yaw));
    bodies.setColorAt(index, palette);
    wheels.setMatrixAt(index, pose(x, .078, z, .66, .13, .43, yaw));
    crates.setMatrixAt(index, pose(x, wagon ? .42 : .38, z,
      wagon ? .44 : tug ? .44 : .36, wagon ? .43 : .21, .30, yaw));
    crates.setColorAt(index, ordinal % 2 ? crewTint : cargoTint);
  }

  function frame(now, moving) {
    if (!latest) return;
    bodies.count = crates.count = signals.count = ribbons.count = punches.count = wheels.count = 0;
    const age = action && moving ? now - action.time : 1000;
    const pulse = age >= 0 && age < 580 ? Math.sin(Math.PI * Math.sqrt(age / 580)) : 0;
    const active = latest.status === 'playing';
    const convoy = action?.id === 'run' && latest.events.includes('green-wave') && age >= 0 && age < 950;
    const tick = moving && active ? (now - clockStart) / 3800 * 60 / latest.cycle : .29;
    for (const [k, j] of view.junctions.entries()) {
      const x = xs[k];
      const phaseAt = modulo(tick - j.offset / latest.cycle, 1);
      const mainGreen = (latest.cycle - timing.lost) * j.share / 100;
      const seconds = phaseAt * latest.cycle;
      const green = seconds < mainGreen ? 0 :
        seconds >= mainGreen + timing.lost / 2 && seconds < latest.cycle - timing.lost / 2 ? 1 : -1;
      const flashes = action?.id.endsWith('-' + k) && action.id !== 'run' && pulse > 0;
      for (let i = 0; i < 2; i++) {
        const index = signals.count++;
        light.copy(j.open ? i === green ? liveColors[i] : signalOff : idleTint);
        const swell = flashes ? 1 + pulse * .64 : 1;
        signals.setMatrixAt(index, pose(x + 2.31 + i * .38, 1.65, 3, .29 * swell, .35 * swell, .23 * swell));
        signals.setColorAt(index, light);
      }
      if (!j.open) continue;
      const lanes = [
        Math.min(x - (xs[k - 1] ?? -roadEdge) - 2.6, 6.4),
        Math.min((xs[k + 1] ?? roadEdge) - x - 2.6, 6.4),
        feederEdge - 2.55, feederEdge - 2.55,
      ];
      for (let i = 0; i < 4; i++) {
        const along = i < 2;
        const from = i % 2 === 0 ? -1 : 1;
        const phase = along ? 0 : 1;
        const fill = j.peaks[i] / stores[k][i];
        const reach = Math.max(1.05, lanes[i]);
        const band = clamp(fill * reach, .04, reach);
        const ribbonIndex = ribbons.count++;
        const hasPulse = flashes && (action.id.startsWith(phase ? 'cross' : 'main') || action.id.startsWith('early') || action.id.startsWith('late'));
        const alpha = hasPulse ? pulse * .30 : 0;
        light.copy(fill > 1 ? trackWarnings : liveColors[phase]);
        if (fill < .08) light.lerp(idleTint, .46 - alpha);
        ribbons.setMatrixAt(ribbonIndex, along ? pose(x + from * (2.48 + band / 2), .065, from * 2.06, band, 1, .16 + alpha)
          : pose(x - from * 1.7, .065, from * (2.65 + band / 2), .16 + alpha, 1, band));
        ribbons.setColorAt(ribbonIndex, light);
        if (fill > .8) {
          const caution = punches.count++;
          punches.setMatrixAt(caution, along ? pose(x + from * (2.50 + reach), .067, from * 1.12, .18, 1, 1.78)
            : pose(x - from * .88, .067, from * (2.65 + reach), 1.72, 1, .18));
          punches.setColorAt(caution, fill > 1 ? trackWarnings : liveColors[phase]);
        }
        const volume = Math.max(j.flows[i], j.forecast[i]);
        const count = Math.min(9, Math.ceil(volume / (along ? 330 : 210) + fill * 4));
        const pass = moving && (green === phase || convoy && along && i === 0);
        const released = convoy && i === 0 ? Math.max(0, age - k * 105) / 175 : 0;
        const jitter = moving ? Math.sin(tick * 6.283 + k + i) * .12 : 0;
        const continuous = pass ? modulo(tick + i * .16 + k * .09, 1) * .55 : 0;
        for (let n = 0; n < count; n++) {
          const laneIndex = n % (timing.lanes[i] > 1 ? 2 : 1);
          const strip = Math.min(3, Math.floor(n / (timing.lanes[i] > 1 ? 2 : 1)));
          const distance = Math.max(2.84, 2.97 + strip * Math.min(.96, reach / 4)) - (released || continuous);
          const spread = timing.lanes[i] > 1 ? .68 + laneIndex * .67 : 1.05;
          const carX = along ? x + from * distance : x - from * spread;
          const carZ = along ? from * spread : from * (distance + jitter);
          paintCar(carX, carZ, along, paletteFor(n, phase, count), n);
        }
      }
    }
    crates.count = wheels.count = bodies.count;
    for (const mesh of [signals, bodies, crates, wheels, ribbons, punches]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    renderer.render(scene, camera);
    drawCalls = renderer.info.render.calls;
  }
  return {
    resize, sync, frame,
    projectGate: (k) => project(xs[k] + 2.5, 2, 2.80),
    projectPanel: (k) => project(xs[k] + .94, 0, 7.64),
    stats: () => ({ drawCalls,
      instances: staticInstances + signals.count + bodies.count + crates.count + wheels.count + ribbons.count + punches.count,
      textureBytes: 64 * 64 * 4 + (ramp ? 3 : 0) }),
  };
}
