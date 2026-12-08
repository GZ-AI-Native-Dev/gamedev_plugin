import * as THREE from 'three';
import { groundAt, surfaceHeight } from '../three/controller.js';

const box = new THREE.BoxGeometry(1, 1, 1);
const stone = new THREE.DodecahedronGeometry(1, 0);
const needles = new THREE.ConeGeometry(1, 1, 7);
const bowl = new THREE.CylinderGeometry(1, 0.65, 1, 12);
const glass = new THREE.OctahedronGeometry(1);
const ring = new THREE.TorusGeometry(1, 0.029, 6, 40);

export function makeScenery(scene, layout, route) {
  const indoor = route === 'room';
  const sky = indoor ? 0x496b68 : 0xe7bb87;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, indoor ? 15 : 20, indoor ? 35 : 76);
  scene.add(new THREE.HemisphereLight(indoor ? 0xffdab0 : 0xffe1b6, indoor ? 0x586a5e : 0x685357, 2.15));
  const sun = new THREE.DirectionalLight(indoor ? 0xffd4a0 : 0xffd194, 2.4);
  sun.position.set(-7, 10, -6);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xa0c4cb, 0.7);
  fill.position.set(5, 3, 9);
  scene.add(fill);

  const p = indoor
    ? { wall: 0x3d5850, dark: 0x243e38, turf: 0x617a68, floor: 0x6c7663, trim: 0xb87d48, brass: 0xdaad63 }
    : { wall: 0x885747, dark: 0x513c3a, turf: 0x839364, floor: 0xab8f63, trim: 0x9a5d3f, brass: 0xf0bd70 };
  const batch = new Map();
  const dummy = new THREE.Object3D();
  function prop(geometry, color, x, y, z, w, h, d, ry = 0, upright = true) {
    const key = `${geometry.id}/${color}`;
    if (!batch.has(key)) batch.set(key, { geometry, color, matrices: [] });
    dummy.position.set(x, y, z);
    dummy.rotation.set(upright ? 0 : -Math.PI / 2, ry, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    batch.get(key).matrices.push(dummy.matrix.clone());
  }
  const block = (...args) => prop(box, ...args);
  const skirt = indoor ? -0.24 : -4.2;
  for (const surface of layout.surfaces) {
    const { x, z, w, d } = surface;
    const a = surfaceHeight(surface, z + d / 2);
    const b = surfaceHeight(surface, z - d / 2);
    const vertices = [
      x - w / 2, a, z + d / 2, x + w / 2, a, z + d / 2,
      x - w / 2, b, z - d / 2, x + w / 2, b, z - d / 2,
      x - w / 2, skirt, z + d / 2, x + w / 2, skirt, z + d / 2,
      x - w / 2, skirt, z - d / 2, x + w / 2, skirt, z - d / 2,
    ];
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    mesh.setIndex([0, 1, 2, 1, 3, 2, 0, 4, 1, 1, 4, 5, 2, 3, 6, 3, 7, 6,
      0, 2, 4, 4, 2, 6, 1, 5, 3, 3, 5, 7]);
    mesh.addGroup(0, 6, 0);
    mesh.addGroup(6, 24, 1);
    mesh.computeVertexNormals();
    const model = new THREE.Mesh(mesh, [
      new THREE.MeshStandardMaterial({ color: surface.id === 'meadow' ? p.turf : p.floor, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: p.wall, flatShading: true }),
    ]);
    scene.add(model);
    if (indoor && a > 0) {
      block(p.brass, x, a + 0.012, z + d / 2 - 0.048, w, 0.026, 0.08);
    }
  }
  for (const wall of layout.walls) {
    const { x, z, w, d, h, y = 0 } = wall;
    block(p.wall, x, y + h / 2, z, w, h, d);
    if (wall.id === 'screen') {
      block(p.dark, x, 0.27, z, w + 0.10, 0.54, d + 0.08);
      block(p.brass, x, h - 0.13, z, w + 0.04, 0.075, d + 0.04);
      for (const dx of [-0.32, 0, 0.32]) block(p.trim, x + dx, 1.62, z, 0.047, 1.73, d + 0.02);
    }
  }

  if (indoor) {
    // A tiled central aisle between timber cabinets, rising to a tall, amber window.
    for (let z = -2.15, row = 0; z < 10.7; z += 0.58, row++) {
      for (let col = -3; col <= 3; col++) {
        const color = Math.abs(col) === 3 ? p.dark : (row + col) % 2 ? 0x77735b : 0x8a8269;
        block(color, col * 0.48, 0.009, z, 0.466, 0.018, 0.562);
      }
      for (const x of [-1.48, 1.48]) block(p.brass, x, 0.022, z, 0.033, 0.016, 0.42);
    }
    for (const side of [-1, 1]) {
      for (const z of [-7.9, -4.8, -1.6, 1.6, 4.8, 8]) {
        block(p.dark, side * 6.76, 2.65, z, 0.48, 5.3, 0.42);
        block(p.trim, side * 6.71, 3.06, z, 0.55, 0.095, 0.49);
        block(p.trim, side * 6.71, 0.47, z, 0.65, 0.11, 0.54);
        block(p.dark, 0, 5.15, z, 14.1, 0.28, 0.33);
      }
      for (const z of [-0.65, 2.5, 5.7]) {
        block(0x513f31, side * 5.32, 0.86, z, 1.10, 1.70, 1.8);
        block(p.trim, side * 5.32, 1.76, z, 1.24, 0.12, 1.91);
        for (const dy of [0.45, 0.84, 1.26]) {
          block(p.brass, side * 4.75, dy, z, 0.09, 0.07, 0.47);
          block(0x745539, side * 4.76, dy - 0.12, z, 0.065, 0.052, 1.63);
        }
      }
      for (let i = 0; i < 4; i++) {
        const z = -2.53 - i * 0.84;
        block(p.trim, side * 1.93, i * 0.20 + 0.43, z, 0.10, 0.87, 0.105);
        block(p.brass, side * 1.93, i * 0.20 + 0.87, z - 0.37, 0.13, 0.076, 0.79);
      }
    }
    block(p.dark, 0, 4.25, -9.74, 5.65, 3.25, 0.16);
    for (const x of [-2, -1, 0, 1, 2]) {
      const height = 2.31 - Math.abs(x) * 0.41;
      block(0xe6aa57, x, 3.82 + height / 2, -9.63, 0.84, height, 0.06);
      block(0x895c3d, x, 4.45, -9.59, 0.88, 0.12, 0.07);
      block(p.brass, x, 3.73, -9.55, 0.90, 0.12, 0.15);
    }
  } else {
    // The ravine silhouette follows the exact playable gap. The slopes behind it are distant scenery.
    block(0x426d6d, 0, -3.05, -7.4, 58, 0.09, 70);
    for (let i = 0; i < 24; i++) {
      const x = (i * 7.31 % 32) - 16;
      block(i % 2 ? 0x698d80 : 0x587e77, x, -2.99, -4 + i * 0.58, 2.5, 0.012, 0.055);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const z = 10 - i * 2.49;
        const floor = groundAt(layout, side * 3.15, z);
        if (!floor) continue;
        const x = side * (2.7 + (i % 3) * 0.32);
        const h = 1.3 + (i * 0.73 % 1.9);
        block(0x5c4539, x, floor.y + h * 0.31, z, 0.13, h * 0.63, 0.13);
        for (let j = 0; j < 3; j++) {
          const scale = 1 - j * 0.24;
          prop(needles, [0x355a4c, 0x4c745b, 0x668160][j], x, floor.y + h * (0.46 + j * 0.22),
            z, h * 0.31 * scale, h * 0.48, h * 0.31 * scale, i);
        }
      }
      for (let i = 0; i < 17; i++) {
        const z = 10 - i * 1.29;
        const x = side * (1.48 + i * 0.33 % 1.38);
        const floor = groundAt(layout, x, z);
        if (floor) prop(stone, i % 2 ? 0x9f9e70 : 0xb3a171, x, floor.y + 0.03, z,
          0.15 + i % 3 * 0.05, 0.12, 0.17, i * 0.32);
      }
      for (let i = 0; i < 10; i++) {
        const x = side * (6.3 + i * 2.43);
        const z = -13 - i * 3.82;
        const h = 7.6 + i * 3.69 % 11;
        prop(stone, i % 2 ? 0x74685e : 0x887968, x, -4 + h * 0.26, z, 7.5, h, 7.8, i);
        if (i > 3) prop(stone, 0xd4bb9e, x, h * 0.93 - 4, z, 3.7, h * 0.32, 4.3, i);
      }
    }
    for (let i = 0; i < 36; i++) {
      const z = 9.8 - i * 0.57;
      const x = (i % 2 ? -1 : 1) * (0.94 + i * 0.17 % 0.7);
      const floor = groundAt(layout, x, z);
      if (floor) prop(stone, i % 4 ? 0x807650 : 0xe3b16d, x, floor.y + 0.014, z, 0.12, 0.024, 0.077, i);
    }
    const { x, z, h, w, d } = layout.walls[0];
    prop(stone, 0x956c53, x, h * 0.81, z, w * 0.69, h * 0.25, d * 0.68, 0.45);
    for (const sign of [-1, 1]) {
      block(p.trim, sign * 1.06, 2.22, -5.43, 0.14, 0.61, 0.14);
      prop(glass, p.brass, sign * 1.06, 2.58, -5.43, 0.14, 0.14, 0.14);
    }
  }

  const { x, y, z } = layout.goal;
  prop(bowl, p.dark, x, y + 0.09, z, 0.53, 0.18, 0.53);
  prop(bowl, p.trim, x, y + 0.45, z, 0.18, 0.72, 0.18);
  prop(bowl, p.brass, x, y + 0.83, z, 0.37, 0.12, 0.37);
  for (const dx of [-0.21, 0.21]) {
    for (const dz of [-0.21, 0.21]) block(p.brass, x + dx, y + 1.1, z + dz, 0.048, 0.47, 0.048);
  }
  prop(bowl, p.brass, x, y + 1.40, z, 0.33, 0.10, 0.33);
  for (const { geometry, color, matrices } of batch.values()) {
    const meshes = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, flatShading: true }), matrices.length);
    matrices.forEach((matrix, i) => meshes.setMatrixAt(i, matrix));
    scene.add(meshes);
  }

  const flame = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ color: 0xffc886 }));
  flame.position.set(x, y + 1.08, z);
  scene.add(flame);
  const halo = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({
    color: 0xffdc8c, transparent: true, opacity: 0.82, depthWrite: false,
  }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(x, y + 0.028, z);
  scene.add(halo);
  const glow = new THREE.PointLight(0xffa751, 11, 6, 2);
  glow.position.copy(flame.position);
  scene.add(glow);
  return {
    draw(time, won, reduced) {
      const t = reduced ? 0 : time;
      flame.scale.set(0.17, 0.34 + 0.055 * Math.sin(t * 5), 0.17).multiplyScalar(won ? 1.55 : 1);
      flame.rotation.y = t * 0.7;
      halo.scale.setScalar(won ? 1.8 + Math.min(1, t) * 0.15 : 0.87);
      flame.material.color.setHex(won ? 0xfff0aa : 0xe3a161);
      glow.intensity = won ? 34 : 8;
    },
  };
}
