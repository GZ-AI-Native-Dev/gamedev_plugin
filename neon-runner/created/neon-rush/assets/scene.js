/* Original Neon Rush environment and character, rendered as shaded WebGL meshes.
   Depth comes from three cheap layers: lit near geometry, a slow far skyline,
   and exponential fog that fades everything into the dusk. */
window.createNeonScene = function createNeonScene(canvas) {
  const T = window.THREE;
  const scene = new T.Scene();
  const sky = 0x241d47;
  scene.background = new T.Color(sky);
  scene.fog = new T.FogExp2(sky, 0.0105);
  const camera = new T.PerspectiveCamera(57, 1, 0.15, 190);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor(sky);

  // Cool fill from the sky, a warm key from the street lamps, and a cold rim
  // from the far end of the track so every silhouette gets a lit edge.
  scene.add(new T.HemisphereLight(0xcfdcff, 0x4a3560, 1.7));
  const key = new T.DirectionalLight(0xffc48a, 2.6);
  key.position.set(-6, 12, 9);
  scene.add(key);
  const rim = new T.DirectionalLight(0x7cf7f5, 1.55);
  rim.position.set(7, 8, -7);
  scene.add(rim);

  const cube = new T.BoxGeometry();
  const lit = new T.MeshLambertMaterial();
  const glow = new T.MeshBasicMaterial();
  const boxes = new T.InstancedMesh(cube, lit, 2800);
  const lights = new T.InstancedMesh(cube, glow, 1500);
  const rings = new T.InstancedMesh(new T.TorusGeometry(.19, .045, 6, 14), lit, 200);
  for (const batch of [boxes, lights, rings]) {
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled = false;
    scene.add(batch);
  }
  const transform = new T.Object3D();
  const color = new T.Color();
  function instance(batch, x, y, z, w, h, d, paint, ry = 0, rz = 0) {
    if (batch.count >= batch.instanceMatrix.count) return;
    transform.position.set(x, y, -z);
    transform.rotation.set(0, ry, rz);
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    batch.setMatrixAt(batch.count, transform.matrix);
    batch.setColorAt(batch.count++, color.set(paint));
  }
  function box(x, y, z, w, h, d, c) { instance(boxes, x, y, z, w, h, d, c); }
  function light(x, y, z, w, h, d, c) { instance(lights, x, y, z, w, h, d, c); }

  // Geometry is reused for every frame. Arms and legs pivot from their joints.
  const avatar = new T.Group();
  const torso = new T.Group();
  avatar.add(torso);
  avatar.scale.setScalar(1.06);
  scene.add(avatar);
  const shades = new Map();
  function part(parent, x, y, z, w, h, d, paint, geo = cube, emissive = 0) {
    const id = paint + ':' + emissive;
    if (!shades.has(id)) {
      shades.set(id, emissive
        ? new T.MeshLambertMaterial({ color: paint, emissive: paint, emissiveIntensity: emissive })
        : new T.MeshLambertMaterial({ color: paint }));
    }
    const item = new T.Mesh(geo, shades.get(id));
    item.position.set(x, y, z);
    item.scale.set(w, h, d);
    parent.add(item);
    return item;
  }
  const neons = new Map();
  function neon(parent, x, y, z, w, h, d, paint) {
    if (!neons.has(paint)) neons.set(paint, new T.MeshBasicMaterial({ color: paint }));
    const item = new T.Mesh(cube, neons.get(paint));
    item.position.set(x, y, z);
    item.scale.set(w, h, d);
    parent.add(item);
    return item;
  }
  const rounded = new T.SphereGeometry(.5, 16, 12);
  // Jacket, pack and helmet: the back is what the camera sees, so it carries
  // the bright accents that keep the runner readable against the track.
  part(torso, 0, 1.1, 0, .66, .68, .36, 0xf0783a);
  part(torso, 0, 1.12, .19, .5, .5, .26, 0x344161);
  part(torso, 0, 1.13, .27, .52, .58, .22, 0x26324c);
  neon(torso, 0, 1.13, .385, .11, .44, .02, 0x7cf7f5);
  part(torso, 0, .81, 0, .69, .11, .39, 0x1f2a40);
  for (const side of [-1, 1]) part(torso, side * .37, 1.43, 0, .27, .2, .35, 0xffac52, cube, .18);
  part(torso, 0, 1.68, .015, .6, .58, .6, 0xffac52, rounded);
  part(torso, 0, 1.74, .26, .47, .12, .08, 0x26344d);
  neon(torso, 0, 1.74, .305, .3, .05, .03, 0xd8fff9);
  neon(torso, 0, 1.9, .2, .13, .12, .04, 0xffd166);
  const arms = [], legs = [];
  for (const side of [-1, 1]) {
    const arm = new T.Group();
    arm.position.set(.41 * side, 1.32, 0);
    torso.add(arm); arms.push(arm);
    part(arm, 0, -.18, 0, .21, .38, .24, 0x475b7a);
    part(arm, 0, -.4, 0, .2, .2, .22, 0xffac52, rounded);
    const leg = new T.Group();
    leg.position.set(.19 * side, .8, 0);
    torso.add(leg); legs.push(leg);
    part(leg, 0, -.28, 0, .23, .56, .26, 0x344161);
    part(leg, 0, -.62, -.08, .3, .18, .42, 0x61d5cd);
    neon(leg, 0, -.72, -.08, .31, .03, .43, 0xc9fdff);
  }
  const shadow = new T.Mesh(new T.CircleGeometry(.58, 20),
    new T.MeshBasicMaterial({ color: 0x1b1228, transparent: true, opacity: .42, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  const lanes = [-2.4, 0, 2.4];
  const laneBed = [0x4a4166, 0x5b4f78, 0x4a4166];
  const laneTie = [0x65567a, 0x7a698d, 0x65567a];
  const metals = [0xf2b15e, 0xc0daf8, 0x83e3e8, 0xe993ba];
  const skyline = [0x84628f, 0x616b9c, 0xab7298, 0x66688c, 0xa47397];
  function city(distance) {
    box(0, -.23, 65, 60, .45, 190, 0x3b3558);
    box(0, -.06, 65, 8.4, .16, 180, 0x5a4a68);
    for (const side of [-1, 1]) {
      box(side * 4.5, .02, 65, .9, .25, 175, 0x716684);
      light(side * 4.06, .16, 65, .07, .03, 175, 0x64b9d6);
    }
    // Each lane gets its own bed tint, bright steel rails and a neon edge, so
    // the three lanes stay countable at a glance even at full speed.
    for (let li = 0; li < 3; li++) {
      const x = lanes[li];
      box(x, 0, 62, 2.2, .1, 165, laneBed[li]);
      for (const d of [-.66, .66]) {
        box(x + d, .12, 62, .09, .15, 165, 0xe9e0f2);
        light(x + d, .215, 62, .035, .03, 165, 0x9ff4ff);
      }
      for (let i = 0; i < 67; i++) {
        const z = -10 + i * 2.3 - distance % 2.3;
        box(x, .05, z, 1.7, .13, .34, i % 3 ? laneTie[li] : 0x8f6f8e);
      }
    }
    // Dashed dividers between the lanes double as a speed cue.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 34; i++) {
        const z = -8 + i * 4.6 - distance % 4.6;
        light(side * 1.2, .135, z, .1, .02, 1.5, 0xffd166);
      }
    }
    const segment = Math.floor(distance / 12);
    for (let i = -1; i < 13; i++) {
      const z = i * 12 - (distance % 12);
      for (const side of [-1, 1]) {
        const seed = ((segment + i) * 17 + (side + 1) * 11 + 100000) % 43;
        const height = 6 + (seed % 8) * 1.4;
        const x = side * (7.8 + (seed % 3) * .24);
        box(x, height / 2 - .09, z, 5, height, 11.2, skyline[seed % skyline.length]);
        box(x, height + .03, z, 5.18, .18, 11.36, 0x3f3657);
        box(side * 5.44, 1.05, z, .13, 2.05, 10.9, 0x41364d);
        const win = metals[seed % metals.length];
        for (let floor = 1; floor < Math.min(8, Math.floor(height / 1.55)); floor++) {
          for (let j = -2; j <= 2; j++) {
            if ((seed + floor + j) % 5 === 0) continue;
            light(side * (Math.abs(x) - 2.51), floor * 1.51, z + j * 1.9, .028, .73, .89, win);
          }
        }
        if (i % 2 === 0) {
          box(side * 4.64, 1.85, z + .9, .11, 3.65, .12, 0x494365);
          box(side * 4.33, 3.63, z + .9, .72, .12, .12, 0x6e6280);
          light(side * 4.01, 3.56, z + .9, .29, .11, .24, 0xffedb0);
          light(side * 5.24, 2.86, z - 2.5, .075, .47, 2.8, seed % 2 ? 0xec8bcd : 0x7cf7f5);
        }
      }
      if (i % 3 === 0) {
        box(-4.25, 2.6, z, .16, 5.2, .22, 0x4a4065);
        box(4.25, 2.6, z, .16, 5.2, .22, 0x4a4065);
        box(0, 5.11, z, 8.6, .22, .24, 0x4a4065);
      }
    }
    // A far ring of towers that drifts slowly, so the city has a horizon.
    for (let i = 0; i < 10; i++) {
      const zz = (((i * 17 - distance * .12) % 170) + 170) % 170 + 20;
      const side = i % 2 ? 1 : -1;
      const seed = (i * 29 + 7) % 31;
      const h = 15 + (seed % 7) * 3.4;
      box(side * (16 + (seed % 5) * 2.4), h / 2, zz, 9.5, h, 12, 0x2f2852);
      box(side * (16 + (seed % 5) * 2.4), h + .2, zz, 9.7, .4, 12.2, 0x3a3160);
    }
  }
  function obstacle(o) {
    const x = lanes[o.lane], z = o.z;
    // A dark slab on the bed anchors the obstacle to the ground.
    box(x, .14, z + (o.kind === 'tall' ? 2 : 0), 2.24, .02, o.kind === 'tall' ? 6.6 : 1.3, 0x241a34);
    if (o.kind === 'tall') {
      box(x, 1.37, z + 2, 1.9, 2.48, 6.05, 0x4f86d6);
      box(x, 2.63, z + 2, 1.76, .16, 6.12, 0xa9c8f2);
      box(x, .37, z + 2, 2.02, .23, 6.18, 0x27364f);
      box(x, 1.97, z - 1.05, 1.43, .76, .08, 0x2a3a55);
      light(x, 1.99, z - 1.101, 1.22, .55, .03, 0xffd166);
      light(x, .53, z - 1.12, 1.72, .11, .04, 0xff5a6e);
      light(x, 2.76, z - .6, .46, .1, .46, 0xff5a6e);
      for (const side of [-1, 1]) {
        light(x + side * .64, .68, z - 1.13, .24, .23, .05, 0xfffbe0);
        for (let n = 0; n < 4; n++) light(x + side * .97, 1.89, z + n * 1.25, .045, .56, .81, 0xffa94d);
      }
    } else if (o.kind === 'low') {
      box(x, .6, z, 1.95, .76, .3, 0xa63a5c);
      box(x, .17, z, 2.1, .16, .6, 0x3e344c);
      for (let n = -3; n <= 3; n++) {
        instance(lights, x + n * .25, .64, z - .17, .13, .5, .025, n % 2 ? 0xffd297 : 0x2a1c2e, 0, -.48);
      }
      light(x, 1.02, z, 1.7, .07, .1, 0xff8fb1);
    } else {
      for (const side of [-1, 1]) box(x + side * .8, 1.1, z, .16, 2.2, .26, 0x474274);
      box(x, 1.74, z, 1.96, .42, .3, 0x754890);
      light(x, 1.74, z - .17, 1.66, .15, .04, 0x75fff0);
      light(x, 1.5, z, 1.72, .05, .07, 0xffd166);
    }
  }
  return {
    resize(w, h) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w < h ? 62 : 56;
      camera.updateProjectionMatrix();
    },
    draw(player, objects, coins, distance, elapsed) {
      boxes.count = lights.count = rings.count = 0;
      city(distance);
      for (const o of objects) if (!o.hit && o.z > -4 && o.z < 130) obstacle(o);
      for (const c of coins) if (c.z > -3 && c.z < 130) {
        instance(rings, c.x, c.y || .78, c.z, 1, 1, 1, 0xffc661, elapsed * 4 + c.z * .3);
      }
      // A glowing bracket on the lane the runner is heading into.
      const tx = lanes[player.lane];
      light(tx - 1.02, .16, .1, .07, .02, 2.5, 0x4cf5ff);
      light(tx + 1.02, .16, .1, .07, .02, 2.5, 0x4cf5ff);
      avatar.position.set(player.x, player.y, 0);
      torso.position.y = player.sliding > 0 ? .14 : 0;
      torso.scale.y = player.sliding > 0 ? .58 : 1;
      torso.rotation.x = player.sliding > 0 ? -.37 : .09;
      torso.rotation.z = -player.tilt * .26;
      const swing = player.y > .08 ? .32 : Math.sin(player.runPhase) * .73;
      arms[0].rotation.x = swing; arms[1].rotation.x = -swing;
      legs[0].rotation.x = -swing; legs[1].rotation.x = swing;
      shadow.position.set(player.x, .137, 0);
      shadow.scale.setScalar(1 - Math.min(player.y * .25, .55));
      camera.position.set(player.x * .24, 4.25 + player.y * .18, camera.aspect < 1 ? 7.9 : 7.3);
      camera.lookAt(player.x * .13, 1.57, -10);
      for (const batch of [boxes, lights, rings]) {
        batch.instanceMatrix.needsUpdate = true;
        if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
      }
      renderer.render(scene, camera);
      canvas.dataset.dshRenderer = 'webgl';
    },
  };
};
