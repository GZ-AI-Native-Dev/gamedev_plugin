// Rule-owned coordinates enter at the feet. Life poses only affect the articulated rig.
export function makeCharacter(THREE, { coat = 0xc55a33, helmet = 0xefc06d, accent = 0x81e1d4 } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const bevel = new THREE.SphereGeometry(1, 9, 6);
  const materials = new Map();
  function part(parent, shape, color, x, y, z, w, h, d) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
    const mesh = new THREE.Mesh(shape, materials.get(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const iron = 0x302b28;
  const canvas = 0x806155;
  const hip = part(body, geometry, iron, 0, 0.57, 0, 0.49, 0.17, 0.32);
  const chest = part(body, geometry, coat, 0, 0.87, 0, 0.54, 0.43, 0.36);
  part(body, geometry, helmet, 0, 0.97, -0.191, 0.40, 0.047, 0.035);
  part(body, geometry, iron, 0, 0.87, 0.26, 0.40, 0.38, 0.22);
  part(body, geometry, accent, 0.10, 0.92, 0.38, 0.10, 0.19, 0.018);
  const head = new THREE.Group();
  head.position.set(0, 1.20, -0.045);
  body.add(head);
  part(head, bevel, helmet, 0, 0.02, 0, 0.25, 0.23, 0.25);
  part(head, geometry, iron, 0, 0.015, -0.204, 0.33, 0.13, 0.14);
  part(head, geometry, accent, 0, 0.021, -0.280, 0.21, 0.037, 0.015);
  const legs = [];
  const arms = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.15, hip.position.y, 0);
    body.add(leg);
    part(leg, geometry, canvas, 0, -0.19, 0, 0.18, 0.39, 0.20);
    part(leg, geometry, iron, 0, -0.46, -0.058, 0.21, 0.20, 0.34);
    legs.push(leg);
    const arm = new THREE.Group();
    arm.position.set(side * 0.34, chest.position.y + 0.14, 0.015);
    body.add(arm);
    part(arm, geometry, coat, 0, -0.131, 0, 0.17, 0.28, 0.21);
    part(arm, geometry, iron, 0, -0.317, -0.01, 0.15, 0.15, 0.18);
    arms.push(arm);
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.47, 18),
    new THREE.MeshBasicMaterial({ color: 0x221b19, transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.024;
  root.add(shadow);

  function draw({ x, y, z, heading }, actor, { time, dt, snap = false, inclination = 0 }) {
    root.position.set(x, y, z);
    const blend = snap ? 1 : 1 - Math.exp(-20 * dt);
    const headingDelta = Math.atan2(Math.sin(-heading - root.rotation.y), Math.cos(-heading - root.rotation.y));
    root.rotation.y += headingDelta * blend;
    shadow.rotation.x = -Math.PI / 2 + inclination;
    const { state, age } = actor;
    const gait = state === 'walk' ? Math.sin(time * 17) : 0;
    const emphasis = snap ? 1 : Math.max(0, 1 - age / 500);
    const lean = { work: 0.22, react: -0.18, fail: 0.55, celebrate: -0.15 }[state] ?? 0;
    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.12 * Math.abs(gait) + lean * emphasis, blend);
    body.position.y = Math.abs(gait) * 0.052 + Math.sin(time * 3) * 0.012;
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, state === 'react' ? 0.27 * emphasis : 0, blend);
    for (const [i, sign] of [-1, 1].entries()) {
      const reach = state === 'work' ? (i ? -1.42 : -0.62) : state === 'celebrate' ? -2.45 : state === 'react' ? -0.4 : 0;
      arms[i].rotation.x = THREE.MathUtils.lerp(arms[i].rotation.x, gait * -sign * 0.47 + reach * emphasis, blend);
      legs[i].rotation.x = THREE.MathUtils.lerp(legs[i].rotation.x, gait * sign * 0.48, blend);
    }
  }
  return { root, height: 1.44, draw };
}
