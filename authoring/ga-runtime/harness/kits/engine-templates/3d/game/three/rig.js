import { gaitWeights, groundAt, MOTION } from './controller.js';

export const KAYKIT = {
  scale: 0.68, height: 1.68, sole: 0.145,
  hips: 'hips', legs: [['upperlegl', 'lowerlegl', 'footl'], ['upperlegr', 'lowerlegr', 'footr']],
  clips: { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', takeoff: 'Jump_Start',
    air: 'Jump_Idle', land: 'Jump_Land', win: 'Cheer' },
};

export function makeSkinnedTraveler(THREE, gltf, world, binding = KAYKIT) {
  const root = new THREE.Group();
  const model = gltf.scene;
  root.add(model);
  model.scale.setScalar(binding.scale);
  model.updateWorldMatrix(true, true);
  const { Vector3, Quaternion, MathUtils } = THREE;
  const vector = () => new Vector3();
  const up = new Vector3(0, 1, 0);
  const soleHeight = binding.sole * binding.scale;
  const requireNode = (name) => {
    const node = model.getObjectByName(name);
    if (!node?.isBone) throw new Error(`Missing traveler bone: ${name}`);
    return node;
  };
  const hips = requireNode(binding.hips);
  const legs = binding.legs.map((names) => {
    const [thigh, shin, foot] = names.map(requireNode);
    const flat = foot.getWorldQuaternion(new Quaternion());
    return { thigh, shin, foot, flat, soleOffset: up.clone().multiplyScalar(-soleHeight).applyQuaternion(flat.clone().invert()),
      hip: vector(), knee: vector(), ankle: vector(), goal: vector(), normal: vector(), lock: null };
  });

  // The mixer caches unchanged properties. Give it its last unmodified pose before evaluating again.
  const jointSources = legs.flatMap(({ thigh, shin, foot }) => [thigh, shin, foot])
    .map((bone) => ({ bone, rotation: bone.quaternion.clone() }));
  const hipsSource = hips.position.clone();
  const mixer = new THREE.AnimationMixer(model);
  const actions = Object.fromEntries(Object.entries(binding.clips).map(([id, name]) => {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name);
    if (!clip) throw new Error(`Missing traveler clip: ${name}`);
    return [id, mixer.clipAction(clip).play()];
  }));

  const from = vector();
  const direction = vector();
  const bend = vector();
  const desired = vector();
  const axis = vector();
  const pelvis = vector();
  const targetKnee = vector();
  const bodyTurn = new Quaternion();
  const q = new Quaternion();
  const parentRotation = new Quaternion();
  const footOrientation = new Quaternion();
  let lastTick = -1;

  function aim(bone, source, last, next) {
    from.subVectors(last, source).normalize();
    direction.subVectors(next, source).normalize();
    q.setFromUnitVectors(from, direction);
    bone.getWorldQuaternion(footOrientation);
    bone.parent.getWorldQuaternion(parentRotation).invert();
    bone.quaternion.copy(footOrientation.premultiply(q).premultiply(parentRotation));
    bone.updateWorldMatrix(false, true);
  }

  function aimAtGround(leg, { x, y, z, grade }) {
    leg.normal.set(0, 1, -grade).normalize();
    leg.goal.set(x, y, z).addScaledVector(leg.normal, soleHeight);
  }

  function solve(leg) {
    const { thigh, shin, foot, hip, knee, ankle, goal, normal } = leg;
    thigh.getWorldPosition(hip);
    shin.getWorldPosition(knee);
    foot.getWorldPosition(ankle);
    const upper = hip.distanceTo(knee);
    const lower = knee.distanceTo(ankle);
    axis.subVectors(goal, hip);
    const distance = MathUtils.clamp(axis.length(), Math.abs(upper - lower) + 0.0001, upper + lower - 0.0001);
    axis.normalize();
    bend.subVectors(knee, hip).addScaledVector(axis, -axis.dot(bend));
    if (bend.lengthSq() < 0.0001) {
      bend.set(0, 0, 1).applyQuaternion(bodyTurn);
      bend.addScaledVector(axis, -axis.dot(bend));
    }
    bend.normalize();
    const along = (upper ** 2 - lower ** 2 + distance ** 2) / (2 * distance);
    targetKnee.copy(hip).addScaledVector(axis, along)
      .addScaledVector(bend, Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
    desired.copy(hip).addScaledVector(axis, distance);
    aim(thigh, hip, knee, targetKnee);
    shin.getWorldPosition(knee);
    foot.getWorldPosition(ankle);
    aim(shin, knee, ankle, desired);
    footOrientation.copy(leg.flat).premultiply(bodyTurn);
    q.setFromUnitVectors(up, normal);
    shin.getWorldQuaternion(parentRotation).invert();
    foot.quaternion.copy(footOrientation.premultiply(q).premultiply(parentRotation));
    foot.updateWorldMatrix(false, true);
  }

  function draw(body, { time, snap = false, won = false }) {
    if (snap || body.tick < lastTick) for (const leg of legs) leg.lock = null;
    lastTick = body.tick;
    root.position.set(body.x, body.y, body.z);
    root.rotation.y = Math.PI - body.facing;
    bodyTurn.setFromAxisAngle(up, root.rotation.y);
    const weights = gaitWeights(body);
    const phase = body.gaitPhase % 1;
    const times = { idle: time % actions.idle.getClip().duration, walk: phase, run: phase,
      takeoff: 0.42 + 0.50 * Math.min(1, body.airTicks / 10),
      air: body.airTicks * 0.025 % 1, land: 1 - body.landTicks * 0.61 / 9 };
    const clips = {};
    for (const [id, action] of Object.entries(actions)) {
      const weight = won ? Number(id === 'win') : weights[id] ?? 0;
      action.time = id === 'idle' ? times.idle
        : Math.min(0.9999, id === 'win' ? time / 1.67 : times[id]) * action.getClip().duration;
      action.setEffectiveWeight(weight);
      clips[id] = weight;
    }
    hips.position.copy(hipsSource);
    for (const { bone, rotation } of jointSources) bone.quaternion.copy(rotation);
    mixer.update(0);
    hipsSource.copy(hips.position);
    for (const { bone, rotation } of jointSources) rotation.copy(bone.quaternion);
    root.updateMatrixWorld(true);

    let drop = 0;
    for (const leg of legs) {
      leg.foot.getWorldPosition(leg.ankle);
      const raised = leg.ankle.y - body.y - soleHeight;
      if (!body.grounded) {
        leg.lock = null;
        continue;
      }
      const run = MathUtils.clamp((body.speed - MOTION.walk) / (MOTION.run - MOTION.walk), 0, 1);
      const threshold = 0.038 + 0.031 * run + (leg.lock ? 0.016 : 0);
      const sample = groundAt(world, leg.ankle.x, leg.ankle.z);
      // Catch the higher tread while the foot is swinging into it. Keep the trailing
      // contact until the next stride can carry it onto that tread.
      const climbing = sample && sample.y > body.y + 0.06 && sample.y - body.y <= MOTION.step
        && leg.ankle.y - soleHeight < sample.y + 0.055;
      const onDifferentTread = leg.lock && Math.abs(leg.lock.y - body.y) > 0.08;
      const release = raised > threshold && !climbing && !onDifferentTread;
      if (release || (leg.lock && Math.hypot(
        leg.ankle.x - leg.lock.x, leg.ankle.z - leg.lock.z) > 0.13 + 0.09 * run)) leg.lock = null;
      if (!leg.lock && (raised <= threshold || climbing) && sample && Math.abs(sample.y - body.y) <= MOTION.step + 0.02) {
        leg.lock = { ...sample, x: leg.ankle.x, z: leg.ankle.z };
      }
      if (!leg.lock) continue;
      aimAtGround(leg, leg.lock);
      leg.thigh.getWorldPosition(leg.hip);
      leg.shin.getWorldPosition(leg.knee);
      const length = leg.hip.distanceTo(leg.knee) + leg.knee.distanceTo(leg.ankle) - 0.002;
      const horizontalSq = (leg.goal.x - leg.hip.x) ** 2 + (leg.goal.z - leg.hip.z) ** 2;
      drop = Math.max(drop, leg.hip.y - leg.goal.y - Math.sqrt(Math.max(0, length ** 2 - horizontalSq)));
    }
    if (drop > 0) {
      hips.getWorldPosition(pelvis);
      pelvis.y -= Math.min(drop, 0.22);
      hips.position.copy(hips.parent.worldToLocal(pelvis));
      hips.updateWorldMatrix(false, true);
    }
    const contacts = legs.map((leg) => {
      leg.foot.getWorldPosition(leg.ankle);
      if (leg.lock) {
        leg.thigh.getWorldPosition(leg.hip);
        leg.shin.getWorldPosition(leg.knee);
        const upper = leg.hip.distanceTo(leg.knee);
        const lower = leg.knee.distanceTo(leg.ankle);
        const reach = leg.goal.distanceTo(leg.hip);
        if (reach > upper + lower + 0.015 || reach < Math.abs(upper - lower) - 0.015) leg.lock = null;
      }
      if (leg.lock) solve(leg);
      else if (body.grounded) {
        const sample = groundAt(world, leg.ankle.x, leg.ankle.z);
        if (sample && leg.ankle.y - soleHeight < sample.y && sample.y <= body.y + MOTION.step) {
          aimAtGround(leg, { ...sample, x: leg.ankle.x, z: leg.ankle.z });
          solve(leg);
        }
      }
      leg.foot.getWorldPosition(leg.ankle);
      leg.foot.getWorldQuaternion(footOrientation);
      const sole = desired.copy(leg.soleOffset).applyQuaternion(footOrientation).add(leg.ankle);
      const hit = groundAt(world, sole.x, sole.z);
      return { planted: Boolean(leg.lock), surface: hit?.id ?? null, sole: sole.toArray(),
        error: hit ? sole.y - hit.y : null, normal: from.copy(leg.soleOffset).normalize()
          .applyQuaternion(footOrientation).negate().toArray() };
    });
    return { clips, contacts };
  }

  return { root, height: binding.height, draw };
}
