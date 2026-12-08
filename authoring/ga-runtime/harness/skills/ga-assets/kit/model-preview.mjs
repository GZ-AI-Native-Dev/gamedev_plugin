import * as THREE from 'three';
import { GLTFLoader } from '/addons/loaders/GLTFLoader.js';

const TILE = 224;
const DIRECTIONS = [
  ['Front', [0, 0, 1]], ['Right', [1, 0, 0]], ['Back', [0, 0, -1]], ['Three-quarter', [1, .65, 1.4]],
];
const MARKER_COLORS = { attachment: '#ffce72', pivot: '#fc9fa3', collider: '#c6df81' };

function sheet(title, columns, rows, footer = '') {
  const canvas = document.createElement('canvas');
  canvas.width = columns * TILE + 32;
  canvas.height = rows * (TILE + 34) + 84;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#171e23';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fbf0de';
  ctx.font = '600 21px system-ui';
  ctx.fillText(title, 20, 32);
  ctx.fillStyle = '#c2cdd0';
  ctx.font = '14px system-ui';
  ctx.fillText(footer, 20, canvas.height - 15);
  return {
    tile(index, label) {
      const x = 16 + (index % columns) * TILE;
      const y = 50 + Math.floor(index / columns) * (TILE + 34);
      ctx.fillStyle = '#fbf0de';
      ctx.font = '14px system-ui';
      ctx.fillText(label, x + 7, y + TILE + 19, TILE - 16);
      return { ctx, x, y };
    },
    png: () => canvas.toDataURL('image/png').split(',')[1],
  };
}

async function render(previewClips) {
  const { scene: model, animations } = await new GLTFLoader().loadAsync('/model.glb');
  const scene = new THREE.Scene();
  scene.add(model, new THREE.HemisphereLight(0xffebd9, 0x8a9cae, 2));
  const key = new THREE.DirectionalLight(0xfff1df, 2.2);
  const rim = new THREE.DirectionalLight(0xa4c9f8, 1.6);
  key.position.set(3, 5, 2);
  rim.position.set(-2, 3, -5);
  scene.add(key, rim);
  scene.background = new THREE.Color('#313b43');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(TILE, TILE);
  try {
    return draw(renderer, scene, model, animations, previewClips);
  } finally {
    renderer.dispose();
  }
}

function draw(renderer, scene, model, animations, previewClips) {
  const joints = new Set();
  const markers = [];
  const materials = new Map();
  model.traverse((node) => {
    if (node.isSkinnedMesh) for (const bone of node.skeleton.bones) joints.add(bone);
    if (Object.hasOwn(MARKER_COLORS, node.userData.gaAsset?.type)) markers.push(node);
    if (node.isMesh || node.isLine || node.isPoints) materials.set(node, node.material);
  });
  const mixer = new THREE.AnimationMixer(model);
  const chosen = previewClips ? previewClips.map((name) => animations.find((clip) => clip.name === name)) :
    animations.filter((clip) => clip.duration > 0).slice(0, 4);
  if (chosen.some((clip) => !clip)) throw new Error('preview clip did not survive GLB decoding');
  const poses = chosen.length ? chosen.flatMap((clip) => [0, .5, 1].map((fraction) => ({ clip, fraction }))) : [{}];
  function pose({ clip, fraction }) {
    mixer.stopAllAction();
    if (clip) {
      mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce, 1).play().clampWhenFinished = true;
      mixer.setTime(clip.duration * fraction);
    }
    scene.updateMatrixWorld(true);
  }
  pose({});
  const box = new THREE.Box3().setFromObject(model, true);
  for (const instant of poses) {
    pose(instant);
    box.expandByObject(model, true);
    for (const marker of markers) box.expandByPoint(marker.getWorldPosition(new THREE.Vector3()));
  }
  pose({});
  if (box.isEmpty() || !box.min.toArray().concat(box.max.toArray()).every(Number.isFinite)) throw new Error('model has no previewable bounds');
  const { center, radius } = box.getBoundingSphere(new THREE.Sphere());
  const span = Math.max(radius * 1.13, 0.001);
  const camera = new THREE.OrthographicCamera(-span, span, span, -span, span / 100, span * 8);
  const clay = new THREE.MeshStandardMaterial({ color: '#cfad91', roughness: .87, side: THREE.DoubleSide });
  const ghost = new THREE.MeshStandardMaterial({ color: '#a89989', roughness: 1, side: THREE.DoubleSide });
  const line = new THREE.LineBasicMaterial({ color: '#cfad91' });
  const points = new THREE.PointsMaterial({ color: '#cfad91', size: 3, sizeAttenuation: false });
  const wire = new THREE.LineBasicMaterial({ color: MARKER_COLORS.collider, transparent: true, opacity: .85,
    depthTest: false, depthWrite: false });
  const proxies = [];
  for (const marker of markers) {
    const { type, shape, size } = marker.userData.gaAsset;
    if (type !== 'collider' || !Array.isArray(size)) continue;
    const geometries = { box: () => new THREE.BoxGeometry(...size), sphere: () => new THREE.SphereGeometry(size[0], 10, 6),
      capsule: () => new THREE.CapsuleGeometry(...size, 3, 8) };
    if (!Object.hasOwn(geometries, shape)) continue;
    const geometry = geometries[shape]();
    const proxy = new THREE.LineSegments(new THREE.WireframeGeometry(geometry), wire);
    geometry.dispose();
    proxy.visible = false;
    proxy.renderOrder = 1;
    marker.add(proxy);
    proxies.push(proxy);
  }
  const setClay = (material) => {
    for (const [node, original] of materials) node.material = material ? node.isLine ? line : node.isPoints ? points : material : original;
  };
  function picture(target, index, label, direction, skeleton = false) {
    const { ctx, x, y } = target.tile(index, label);
    camera.position.copy(center).add(new THREE.Vector3(...direction).normalize().multiplyScalar(span * 3));
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, x + 3, y, TILE - 6, TILE);
    if (!skeleton) return;
    const point = (node) => {
      const p = node.getWorldPosition(new THREE.Vector3()).project(camera);
      return [x + 3 + (p.x + 1) * (TILE - 6) / 2, y + (1 - p.y) * TILE / 2];
    };
    ctx.strokeStyle = '#82def5';
    ctx.lineWidth = 2.25;
    for (const joint of joints) {
      if (!joints.has(joint.parent)) continue;
      ctx.beginPath();
      ctx.moveTo(...point(joint.parent));
      ctx.lineTo(...point(joint));
      ctx.stroke();
    }
    for (const [nodes, colorOf, size] of [[joints, () => '#b5f0ff', 2.8],
      [markers, (marker) => MARKER_COLORS[marker.userData.gaAsset.type], 4]]) {
      for (const node of nodes) {
        ctx.fillStyle = colorOf(node);
        ctx.beginPath();
        ctx.arc(...point(node), size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const shaded = sheet('Textured views', 4, 1, 'Original materials · matched camera and framing');
  for (const [i, [label, direction]] of DIRECTIONS.entries()) picture(shaded, i, label, direction);
  setClay(clay);
  const neutral = sheet('Clay views', 4, 1, 'Neutral surface · the same four views');
  for (const [i, [label, direction]] of DIRECTIONS.entries()) picture(neutral, i, label, direction);
  setClay(ghost);
  for (const proxy of proxies) proxy.visible = true;
  const skeleton = sheet('Skeleton and authored markers', 3, Math.max(chosen.length, 1),
    `${joints.size} joints · Cyan joints · Gold attachments · Pink pivots · Green colliders`);
  for (const [i, frame] of poses.entries()) {
    pose(frame);
    const label = frame.clip ? `${frame.clip.name || '(unnamed)'} · ${(frame.clip.duration * frame.fraction).toFixed(2)} s` : 'Rest pose';
    picture(skeleton, i, label, DIRECTIONS[3][1], true);
  }
  for (const proxy of proxies) proxy.geometry.dispose();
  wire.dispose();
  return { 'textured.png': shaded.png(), 'clay.png': neutral.png(), 'skeleton.png': skeleton.png() };
}

window.renderModel = render;
