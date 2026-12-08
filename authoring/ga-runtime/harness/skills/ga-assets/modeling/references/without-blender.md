# Modeling with pack assets and 3D renderer

Choose a model from the approved family if its license permits redistribution and its silhouette, material slots and logical pivot meet the brief. For a shipped GLB run `ga assets import <dir> <source> --kind model` with the author, source URL and license for that specific model. Inspect the preview and stage the packaged GLB at the game camera.

For procedural shapes, hand the runtime a named group using its bundled 3D renderer. Work in meters with X width, Y up, Z depth. Put the root on the ground plane and build around it. The following original bench uses the style pack's ink, mid and surface swatches. Call `shopBench` with the selected pack's values and add the group to the game scene.

```js
export function shopBench(THREE, palette) {
  const bench = new THREE.Group();
  bench.name = 'workshop-bench';
  const paint = Object.fromEntries(['ink', 'mid', 'surface'].map((key) =>
    [key, new THREE.MeshStandardMaterial({ color: palette[key], roughness: 0.78 })]));
  function part(name, size, position, role) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), paint[role]);
    mesh.name = name;
    mesh.position.set(...position);
    bench.add(mesh);
  }
  for (const side of [-1, 1]) {
    part(side < 0 ? 'support-left' : 'support-right',
      [0.20, 0.456, 0.36], [side * 0.486, 0.228, 0], 'mid');
  }
  for (const i of [-1, 0, 1]) {
    part(`seat-${i + 2}`, [1.43, 0.144, 0.1372], [0, 0.528, i * 0.1764], 'surface');
  }
  part('crossbar', [1.087, 0.078, 0.113], [0, 0.18, 0], 'ink');
  return bench;
}
```

Record the runtime bounds from `new THREE.Box3().setFromObject(bench)` with its transform at the origin. This example should read approximately 1.43 × 0.60 × 0.49 m in XYZ, with the lowest point at Y = 0. Sum `index.count / 3` over indexed triangle meshes and `attributes.position.count / 3` over non-indexed ones. The six boxes total 72 triangles. Procedural geometry ships as code with source attribution for any reused components.

For orbit evidence use the same orthographic camera at 45°, 135°, 225° and 315° around the group center, with fixed elevation, scale, lights and background. Capture the materials used in the build, then set `scene.overrideMaterial` to one neutral `MeshStandardMaterial` and capture the same angles. Restore `null` and dispose of the temporary material. Name the outputs `material-045.png` through `material-315.png` and the corresponding `clay-*.png` so [the contact-sheet script](../scripts/contact-sheet.mjs) can assemble them. Also save an in-game crop showing ground contact and the player's projected action area.
