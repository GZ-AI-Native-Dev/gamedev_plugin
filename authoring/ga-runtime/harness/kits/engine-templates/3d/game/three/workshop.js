const colors = {
  beam: 0x284744, steel: 0x47625c, tile: 0x72655a, lip: 0x9e7863,
  copper: 0xc67b52, panel: 0x244642, light: 0x91ffdd, black: 0x242722,
};

export function makeWorkshop(THREE, scene, layout) {
  const { door, ramp, walls } = layout;
  const block = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map();
  const shell = new THREE.Group();
  scene.add(shell);
  function box(parent, color, x, y, z, w, h, d, unique = false) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
    const shared = materials.get(color);
    const mesh = new THREE.Mesh(block, unique ? shared.clone() : shared);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const occluders = new Map();
  for (const wall of walls) {
    const group = new THREE.Group();
    group.position.set(wall.x, 0, wall.z);
    scene.add(group);
    box(group, colors.beam, 0, wall.h / 2, 0, wall.w, wall.h, wall.d, true);
    box(group, colors.copper, 0, wall.h - 0.15, 0, wall.w + 0.04, 0.1, wall.d + 0.042, true);
    box(group, colors.steel, 0, 0.23, 0, wall.w + 0.05, 0.46, wall.d + 0.055, true);
    if (wall.w > 1) {
      for (const sign of [-1, 1]) {
        box(group, colors.steel, sign * (wall.w / 2 - 0.16), wall.h / 2, 0,
          0.18, wall.h, wall.d + 0.08, true);
      }
    }
    occluders.set(wall.id, group.children.map((mesh) => mesh.material));
  }

  box(scene, colors.copper, door.x, door.h + 0.11, door.z, door.w + 0.25, 0.22, 0.44);
  const leaf = new THREE.Group();
  leaf.position.set(door.x, 0, door.z);
  scene.add(leaf);
  box(leaf, colors.beam, 0, door.h / 2, 0, door.w, door.h, door.d, true);
  box(leaf, colors.steel, 0, door.h / 2, 0, door.w * 0.77, 1.98, door.d + 0.036, true);
  for (const direction of [-1, 1]) {
    box(leaf, colors.copper, -0.52, 1.15, direction * 0.196, 0.17, 0.35, 0.11, true);
    box(leaf, colors.copper, 0, 0.34, direction * 0.182, door.w * 0.72, 0.078, 0.035, true);
  }
  occluders.set(door.id, leaf.children.map((mesh) => mesh.material));
  const latch = box(scene, colors.light, door.x + door.w / 2 + 0.2, 1.08, door.z + 0.23, 0.14, 0.31, 0.12);
  latch.material = new THREE.MeshBasicMaterial({ color: colors.copper });

  // The rendered wedge is generated from the exact slope used by floor().
  const left = ramp.x - ramp.w / 2;
  const right = ramp.x + ramp.w / 2;
  const slope = new THREE.BufferGeometry();
  slope.setAttribute('position', new THREE.Float32BufferAttribute([
    left, 0, ramp.near, right, 0, ramp.near, left, ramp.rise, ramp.top, right, ramp.rise, ramp.top,
    left, 0, ramp.top, right, 0, ramp.top,
  ], 3));
  slope.setIndex([0, 1, 2, 1, 3, 2, 0, 2, 4, 1, 5, 3]);
  slope.computeVertexNormals();
  scene.add(new THREE.Mesh(slope, new THREE.MeshLambertMaterial({ color: colors.lip, side: THREE.DoubleSide })));
  box(scene, colors.beam, ramp.x, ramp.rise / 2, (ramp.top + ramp.far) / 2,
    ramp.w, ramp.rise, ramp.top - ramp.far);
  for (let i = 1; i < 8; i++) {
    const z = THREE.MathUtils.lerp(ramp.near, ramp.top, i / 8);
    box(scene, i % 4 ? colors.tile : colors.copper, ramp.x, layout.floor(ramp.x, z) + 0.018, z,
      ramp.w * 0.86, 0.035, 0.048);
  }
  for (const x of [left + 0.05, right - 0.05]) {
    for (const z of [ramp.top, ramp.far + 0.08]) {
      box(scene, colors.copper, x, ramp.rise + 0.38, z, 0.085, 0.76, 0.085);
    }
    box(scene, colors.copper, x, ramp.rise + 0.74, (ramp.top + ramp.far) / 2,
      0.088, 0.078, ramp.top - ramp.far);
  }

  // Windows, pipework and workbench give the walkable shell a working scale.
  for (const x of [-7.55, 7.55]) {
    box(shell, colors.panel, x, 1.65, -1.85, 0.28, 3.3, 11.9);
    box(shell, colors.copper, x, 3.32, -1.85, 0.36, 0.12, 11.9);
    for (const z of [-6.8, -3.2, 0.4, 3.9]) {
      box(shell, colors.copper, x, 1.64, z, 0.41, 3.28, 0.15);
    }
  }
  for (const x of [-6.5, -4.2, 4.2, 6.5]) {
    box(shell, colors.light, x, 2.4, -9.16, 1.3, 1.03, 0.09);
    box(shell, colors.black, x, 2.4, -9.09, 0.045, 1.04, 0.05);
    box(shell, colors.copper, x, 1.87, -9.10, 1.45, 0.1, 0.14);
  }
  const shellBounds = [
    { id: 'shell-left', x: -7.55, z: -1.85, w: 0.28, d: 11.90, h: 3.38 },
    { id: 'shell-right', x: 7.55, z: -1.85, w: 0.28, d: 11.90, h: 3.38 },
    { id: 'shell-back', x: 0, z: -9.3, w: 16, d: 0.35, h: 4.9 },
  ];

  return {
    shellBounds,
    setCutaway(amount) { shell.visible = amount < 0.62; },
    draw(open, faded, dt, snap) {
      const weight = snap ? 1 : 1 - Math.exp(-12 * dt);
      leaf.position.y = THREE.MathUtils.lerp(leaf.position.y, open ? door.h : 0, weight);
      latch.material.color.setHex(open ? colors.light : colors.copper);
      for (const [id, materials] of occluders) {
        const target = faded.has(id) ? 0.16 : 1;
        for (const material of materials) {
          material.opacity = THREE.MathUtils.lerp(material.opacity, target, weight);
          if (Math.abs(material.opacity - target) < 0.012) material.opacity = target;
          const transparent = material.opacity < 1;
          if (material.transparent !== transparent) {
            material.transparent = transparent;
            material.depthWrite = !transparent;
            material.needsUpdate = true;
          }
        }
      }
    },
    opacity(id) { return occluders.get(id)?.[0].opacity ?? 1; },
  };
}
