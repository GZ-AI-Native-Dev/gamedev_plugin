export const CAMERA_PRESETS = ['follow', 'diorama', 'isometric'];

const views = {
  diorama: { focus: [0, 0.3, -0.35], offset: [9, 17, 19], span: 17.8 },
  isometric: { focus: [0, 0.35, -0.5], offset: [16, 16, 16], span: 18.6 },
};
const near = 0.06;
const far = 90;

// Entry along a segment, using all three axes so an elevated camera can clear a low wall.
export function boxEntry(from, to, box, padding = 0) {
  let entry = 0;
  let exit = 1;
  const axes = [
    [from.x, to.x, box.x - box.w / 2, box.x + box.w / 2],
    [from.y, to.y, box.y ?? 0, (box.y ?? 0) + box.h],
    [from.z, to.z, box.z - box.d / 2, box.z + box.d / 2],
  ];
  for (const [origin, end, min, max] of axes) {
    const span = end - origin;
    if (Math.abs(span) < 1e-8) {
      if (origin < min - padding || origin > max + padding) return Infinity;
      continue;
    }
    const a = (min - padding - origin) / span;
    const b = (max + padding - origin) / span;
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (entry > exit) return Infinity;
  }
  return entry;
}

export function makeCameraRig(THREE, initial = 'follow', { orbit = false } = {}) {
  const { Vector3, MathUtils } = THREE;
  const camera = new THREE.PerspectiveCamera(54, 1, near, far);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);
  const eye = new Vector3();
  const focus = new Vector3();
  const desiredEye = new Vector3();
  const desiredFocus = new Vector3();
  const desiredOffset = new Vector3();
  const boomPivot = new Vector3();
  const raisedEye = new Vector3();
  const closeFocus = new Vector3();
  const sightStart = new Vector3();
  const sightPoint = new Vector3();
  const ndc = new Vector3();
  let preset = CAMERA_PRESETS.includes(initial) ? initial : 'follow';
  let mix = preset === 'follow' ? 0 : 1;
  let span = views[preset]?.span ?? views.diorama.span;
  let ready = false;
  let blocker = null;
  let clipped = false;
  let boomArm = 1;

  return {
    camera,
    get preset() { return preset; },
    get settled() { return ready && mix === Number(preset !== 'follow')
      && eye.distanceToSquared(desiredEye) + focus.distanceToSquared(desiredFocus) < 0.0001
      && (preset === 'follow' || span === views[preset].span); },
    get blocker() { return blocker; },
    get blend() { return mix; },
    select(next) {
      if (!CAMERA_PRESETS.includes(next)) throw new RangeError(`Unknown camera: ${next}`);
      preset = next;
    },
    update({ x, y, z, yaw, aspect, dt, obstacles, snap = false, lift = 0, pitch = 0.30, terrainHit }) {
      const pull = snap || !ready ? 1 : 1 - Math.exp(-11 * dt);
      const follow = preset === 'follow';
      const targetMix = Number(!follow);
      mix = MathUtils.lerp(mix, targetMix, pull);
      if (Math.abs(mix - targetMix) < 0.001) mix = targetMix;
      if (follow) {
        const dx = Math.sin(yaw);
        const dz = -Math.cos(yaw);
        if (orbit) {
          const boom = Math.cos(pitch) * (aspect < 0.85 ? 4.2 : 4.55);
          const shoulder = aspect < 0.85 ? 0.53 : 0.95;
          desiredEye.set(x - dx * boom - dz * shoulder, y + 1.38 + 4.1 * Math.sin(pitch),
            z - dz * boom + dx * shoulder);
          desiredFocus.set(x + dx * 2.1, y + 1.16, z + dz * 2.1);
        } else {
          const boom = 4.2 - lift * 0.6;
          desiredEye.set(x - dx * boom, y + 3.05 + lift * 0.33, z - dz * boom);
          desiredFocus.set(x + dx * 4.6, y + 0.72, z + dz * 4.6);
        }
      } else {
        const pose = views[preset];
        desiredFocus.set(...pose.focus);
        desiredOffset.set(...pose.offset);
        desiredEye.copy(desiredFocus).add(desiredOffset);
        span = MathUtils.lerp(span, pose.span, pull);
        if (Math.abs(span - pose.span) < 0.01) span = pose.span;
      }
      eye.lerp(desiredEye, pull);
      focus.lerp(desiredFocus, pull);
      ready = true;

      boomPivot.set(x, y + 1.48, z);
      let limit = 1;
      blocker = null;
      // At overview range the wall fades instead of pulling the camera across the map.
      if (mix < 0.5) {
        for (const box of obstacles) {
          const hit = boxEntry(boomPivot, eye, box, 0.18);
          if (hit < limit) {
            limit = hit;
            blocker = box.id;
          }
        }
        const groundHit = terrainHit?.(boomPivot, eye, 0.18);
        if (groundHit && groundHit.entry < limit) {
          limit = groundHit.entry;
          blocker = groundHit.id;
        }
      }
      // Retract before drawing, then extend gradually when the wall clears.
      if (snap) boomArm = limit;
      else if (limit < boomArm) boomArm = limit;
      else boomArm = MathUtils.lerp(boomArm, limit, pull);
      clipped = boomArm < 0.999;
      camera.position.copy(eye);
      if (clipped) {
        camera.position.lerp(boomPivot, 1 - boomArm);
        // Lift the close shoulder shot if the shorter boom would fill it with the helmet.
        const squeeze = MathUtils.smoothstep(1 - boomArm, 0.3, 0.86);
        raisedEye.copy(camera.position);
        raisedEye.y += 1.05 * squeeze;
        if (obstacles.every((box) => boxEntry(boomPivot, raisedEye, box, 0.15) === Infinity)
          && !terrainHit?.(boomPivot, raisedEye, 0.15)) {
          camera.position.copy(raisedEye);
        }
        closeFocus.set(x + Math.sin(yaw) * 0.6, y + 0.84, z - Math.cos(yaw) * 0.6)
          .lerp(focus, 1 - squeeze);
        camera.lookAt(closeFocus);
      } else {
        camera.lookAt(focus);
      }
      camera.updateMatrixWorld(true);

      camera.aspect = aspect;
      const visibleHeight = span * Math.max(1, 1.04 / aspect);
      const halfWidth = visibleHeight * aspect / 2;
      camera.fov = aspect < 0.85 ? 66 : 54;
      camera.updateProjectionMatrix();
      if (mix > 0) {
        ortho.left = -halfWidth;
        ortho.right = halfWidth;
        ortho.top = visibleHeight / 2;
        ortho.bottom = -visibleHeight / 2;
        ortho.updateProjectionMatrix();
        // Normalize clip w at the focus before mixing so both endpoints share a useful scale.
        const depth = Math.max(near, camera.position.distanceTo(clipped ? closeFocus : focus));
        const projection = camera.projectionMatrix.elements;
        const parallel = ortho.projectionMatrix.elements;
        for (let i = 0; i < projection.length; i++) {
          projection[i] = MathUtils.lerp(projection[i] / depth, parallel[i], mix);
        }
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      camera.isOrthographicCamera = mix === 1;
    },
    occludes(box, x, y, z) {
      sightPoint.set(x, y, z);
      ndc.copy(sightPoint).project(camera);
      // Unproject in clip space so this also works during the projection blend.
      sightStart.set(ndc.x, ndc.y, -1).unproject(camera);
      return boxEntry(sightStart, sightPoint, box) < 0.999;
    },
  };
}

// Intersect the boom with the rectangular half-space below each authored top plane.
export function terrainEntry(from, to, surfaces, padding) {
  let closest = null;
  for (const surface of surfaces) {
    let entry = 0;
    let exit = closest?.entry ?? 1;
    const grade = surface.grade ?? 0;
    for (const [start, end, min, max] of [
      [from.x, to.x, surface.x - surface.w / 2 - padding, surface.x + surface.w / 2 + padding],
      [from.z, to.z, surface.z - surface.d / 2 - padding, surface.z + surface.d / 2 + padding],
      [from.y - (from.z - surface.z) * grade, to.y - (to.z - surface.z) * grade, -Infinity, surface.y + padding],
    ]) {
      const delta = end - start;
      if (Math.abs(delta) < 1e-8) {
        if (start < min || start > max) exit = -1;
        continue;
      }
      const a = (min - start) / delta;
      const b = (max - start) / delta;
      entry = Math.max(entry, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
    }
    if (entry <= exit) closest = { id: surface.id, entry };
  }
  return closest;
}
