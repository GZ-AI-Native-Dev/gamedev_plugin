import * as THREE from '../../../../kits/engine-templates/3d/game/assets/three/three.module.js';
import { MODES, PALETTES, STATIONS, WORLD, steamOffset } from './recipe.mjs';

const palette = PALETTES['low-3d'];

export function createKilnStage() {
  const { width, height } = WORLD;
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 700);
  camera.position.set(0, 112, 232);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  const direction = camera.getWorldDirection(new THREE.Vector3());
  const atScreen = (x, y, depth) => new THREE.Vector3(2 * x / width - 1, 1 - 2 * y / height, depth).unproject(camera);
  const atGround = (x, y) => {
    const point = atScreen(x, y, 0);
    point.addScaledVector(direction, -point.y / direction.y);
    point.y = 0;
    return point;
  };
  const project = (position) => {
    const ndc = position.clone().project(camera);
    return { x: (ndc.x + 1) * width / 2, y: (1 - ndc.y) * height / 2 };
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.sky);
  const geometry = new THREE.BoxGeometry();
  const materials = Object.fromEntries(Object.entries(palette).map(([role, color]) =>
    [role, new THREE.MeshBasicMaterial({ color, toneMapped: false })]));
  const shades = (front, top, shadow) => [shadow, front, top, shadow, front, shadow];
  function box(parent, x, y, z, w, h, d, roles) {
    const material = typeof roles === 'string' ? materials[roles] : roles.map((role) => materials[role]);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  function groupAt(x, y) {
    const group = new THREE.Group();
    group.position.copy(atGround(x, y));
    scene.add(group);
    return group;
  }
  function terrace(from, to, color) {
    const far = atGround(80, from).z;
    const near = atGround(80, to).z;
    box(scene, 0, -0.62, (near + far) / 2, 162, 1, near - far, color);
  }

  for (let x = 0; x < 160; x += 8) {
    const hill = groupAt(x + 4, 61);
    box(hill, 0, 0, -15, 8, 34 + Math.abs((x + 17) % 36 - 18), 6, shades('ridge', 'haze', 'dim'));
  }
  terrace(58, 63, 'ground');
  terrace(63, 70, 'earth');
  terrace(70, 72, 'rim');
  terrace(72, 91, 'ground');

  const kiln = groupAt(87, 59);
  box(kiln, 0, 7, -7, 49, 14, 10, shades('earth', 'rim', 'ink'));
  box(kiln, 0, 18, -7, 37, 8, 9, shades('face', 'rim', 'dim'));
  box(kiln, 0, 25, -7, 25, 6, 8, shades('face', 'rim', 'dim'));
  box(kiln, 0, 29, -7, 16, 2, 7, shades('face', 'rim', 'dim'));
  box(kiln, 0, 8, -1.7, 12, 12, 1, 'ink');
  box(kiln, 0, 14, -1.7, 8, 3, 1, 'ink');
  const fire = box(kiln, 0, 4, -0.9, 8, 2, 1, 'dim');
  const shed = groupAt(22, 59);
  box(shed, 0, 6, -3, 22, 12, 8, shades('dim', 'rim', 'ink'));
  box(shed, 0, 13, -3, 27, 2, 10, shades('ridge', 'earth', 'face'));

  const puffs = Array.from({ length: 4 }, (_, i) => {
    const group = groupAt(20 + i * 40, 61 + i % 2 * 4);
    return box(group, 0, 0, 0, 6, 2, 3, shades('dim', 'haze', 'ridge'));
  });
  const actor = groupAt(0, WORLD.ground);
  box(actor, 0, 0.01, 1, 15, 0.1, 4, 'ink');
  box(actor, -3, 1.5, 0, 4, 3, 4, 'ink');
  box(actor, 4, 1.5, 0, 4, 3, 4, 'ink');
  box(actor, -1, 6.5, 0, 10, 7, 5, shades('work', 'thread', 'ink'));
  const hood = new THREE.Group();
  actor.add(hood);
  box(hood, 0.5, 13.5, 0, 9, 7, 5, shades('cloth', 'rim', 'work'));
  box(hood, 1, 18, 0, 5, 2, 4, 'rim');
  box(hood, 5, 13, 1, 4, 3, 4, 'lamp');
  box(hood, 2, 14, 2.9, 2, 1, 1, 'ink');

  const stationViews = STATIONS.map(({ id, x, top }) => {
    const root = groupAt(x, WORLD.ground);
    box(root, 0, 0.2, 0, 18, 0.4, 4, 'ink');
    const marker = new THREE.Group();
    marker.position.copy(atScreen(x, top + 3, -0.85));
    marker.quaternion.copy(camera.quaternion);
    scene.add(marker);
    const corners = [];
    for (const side of [-1, 1]) {
      corners.push(box(marker, side * 8, 0, 0, 5, 1, 0.5, 'lamp'));
      corners.push(box(marker, side * 10, -1.5, 0, 1, 3, 0.5, 'lamp'));
    }
    const sparks = box(marker, 0, 5, 0, 4, 1, 0.5, 'signal');
    if (id === 'vent') {
      box(root, 0, 6, 0, 10, 12, 4, 'ink');
      const bridge = box(root, 0, 13, 0, 13, 3, 4, 'rim');
      box(root, -5, 17, 0, 3, 7, 4, 'rim');
      box(root, 5, 17, 0, 3, 7, 4, 'rim');
      return { root, marker, corners, sparks, change: (done) => { bridge.material = materials[done ? 'cloth' : 'rim']; } };
    }
    if (id === 'latch') {
      box(root, -7, 10, 0, 3, 20, 4, 'ink');
      box(root, 7, 10, 0, 3, 20, 4, 'ink');
      const bar = box(root, 0, 10, 1, 17, 4, 4, shades('rim', 'lamp', 'face'));
      return { root, marker, corners, sparks, change: (done) => { bar.position.y = done ? 18 : 10; } };
    }
    box(root, 0, 3, 0, 4, 6, 4, 'ink');
    box(root, 0, 7, 0, 8, 3, 5, shades('rim', 'lamp', 'face'));
    box(root, 0, 11, 0, 12, 5, 7, shades('face', 'rim', 'dim'));
    box(root, 0, 15, 0, 16, 3, 9, shades('rim', 'ink', 'face'));
    const flame = box(root, 0, 20, 0, 4, 8, 3, shades('signal', 'lamp', 'ember'));
    return { root, marker, corners, sparks, change: (done) => { flame.visible = done; } };
  });

  const swatch = groupAt(143, 82);
  box(swatch, -3, 0.3, 0, 6, 0.6, 11, 'ink');
  box(swatch, 3, 0.3, 0, 6, 0.6, 11, 'lamp');

  function pose(frame) {
    actor.position.copy(atGround(frame.foot.x, frame.foot.y));
    hood.position.y = frame.impact === 0 ? -1 : 0;
    fire.material = materials[frame.state.step ? 'lamp' : 'dim'];
    for (const [i, puff] of puffs.entries()) puff.position.y = 30 + steamOffset(frame.beat, i);
    for (const [index, view] of stationViews.entries()) {
      const { step, target, feedback } = frame.state;
      const selected = target === STATIONS[index].id;
      const blocked = selected && feedback === 'blocked';
      view.change(step > index);
      view.marker.visible = step === index || blocked || (selected && frame.impact !== null);
      for (const corner of view.corners) {
        corner.visible = step === index || blocked;
        corner.material = materials[blocked ? 'signal' : 'lamp'];
      }
      view.sparks.visible = selected && frame.impact !== null;
      if (view.sparks.visible) view.sparks.position.y = 5 + frame.impact * 2;
    }
  }

  return { scene, camera, pose, project, actor, stations: stationViews.map(({ root }) => root) };
}

export function createLow3D(canvas, reportLoss) {
  const { width, height } = MODES['low-3d'];
  const context = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, alpha: false });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  const target = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    samples: 0,
    depthBuffer: true,
    generateMipmaps: false,
  });
  const { scene, camera, pose } = createKilnStage();
  const blit = new THREE.Scene();
  const blitCamera = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
    map: target.texture, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  quad.frustumCulled = false;
  blit.add(quad);
  canvas.addEventListener('webglcontextlost', reportLoss, { once: true });

  return {
    draw(frame) {
      pose(frame);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      // The screen material encodes the linear target to sRGB here, once.
      renderer.render(blit, blitCamera);
    },
  };
}
