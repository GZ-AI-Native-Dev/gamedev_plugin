// The view and headless runner both advance this module at exactly 60 Hz.
export const TICK = 1 / 60;
export const MOTION = Object.freeze({
  radius: 0.24, height: 1.64, step: 0.24, maxGrade: 0.70,
  walk: 1.65, run: 4.25, acceleration: 15, braking: 21, airAcceleration: 5,
  gravity: 17, fallGravity: 23, jumpSpeed: 5.7, coyoteTicks: 6, bufferTicks: 7,
});
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const finite = (n) => Number.isFinite(n) ? n : 0;

export function moveCommand({ x, z, yaw, pitch, run, jump } = {}) {
  x = clamp(finite(x), -1, 1);
  z = clamp(finite(z), -1, 1);
  const length = Math.max(1, Math.hypot(x, z));
  return { x: x / length, z: z / length, yaw: clamp(finite(yaw), -0.24, 0.24),
    pitch: clamp(finite(pitch), -0.18, 0.18), run: run === true, jump: jump === true };
}

export function surfaceHeight(surface, z) {
  return surface.y + (z - surface.z) * (surface.grade ?? 0);
}

// Surfaces describe solid ground underneath their top plane. Missing support is a void.
// Grade is dy/dz. Take the highest surface deterministically at coincident edges.
export function groundAt(world, x, z) {
  let hit = null;
  for (const surface of world.surfaces) {
    if (Math.abs(x - surface.x) > surface.w / 2 + 1e-8 || Math.abs(z - surface.z) > surface.d / 2 + 1e-8) continue;
    const y = surfaceHeight(surface, z);
    if (!hit || y > hit.y) hit = { id: surface.id, y, grade: surface.grade ?? 0 };
  }
  return hit;
}

export function startBody(world) {
  const { x, z, yaw = 0 } = world.spawn;
  const floor = groundAt(world, x, z);
  if (!floor) throw new RangeError('Spawn needs ground');
  return { x, y: floor.y, z, yaw, pitch: 0.30, facing: yaw, vx: 0, vz: 0, vy: 0,
    speed: 0, gaitPhase: 0, grounded: true, surface: floor.id, tick: 0, airTicks: 0,
    coyote: MOTION.coyoteTicks, buffer: 0, jumpHeld: false, jumpCut: false,
    landTicks: 0, event: null };
}

function overlaps(x, z, box) {
  const dx = Math.max(0, Math.abs(x - box.x) - box.w / 2);
  const dz = Math.max(0, Math.abs(z - box.z) - box.d / 2);
  return dx * dx + dz * dz < MOTION.radius ** 2;
}

function wallAt(world, x, y, z) {
  return world.walls.some((box) => y < (box.y ?? 0) + box.h && y + MOTION.height > (box.y ?? 0)
    && overlaps(x, z, box));
}

function approach(x, z, targetX, targetZ, delta) {
  const distance = Math.hypot(targetX - x, targetZ - z);
  const fraction = distance > delta ? delta / distance : 1;
  return [x + (targetX - x) * fraction, z + (targetZ - z) * fraction];
}

export function advanceBody(world, previous, command) {
  const input = moveCommand(command);
  const body = { ...previous, tick: previous.tick + 1, event: null,
    yaw: Math.atan2(Math.sin(previous.yaw + input.yaw), Math.cos(previous.yaw + input.yaw)),
    pitch: clamp(previous.pitch + input.pitch, 0.04, 0.83),
    jumpHeld: input.jump, landTicks: Math.max(0, previous.landTicks - 1) };
  body.buffer = input.jump && !previous.jumpHeld ? MOTION.bufferTicks : Math.max(0, body.buffer - 1);
  body.coyote = body.grounded ? MOTION.coyoteTicks : Math.max(0, body.coyote - 1);

  const speed = input.run ? MOTION.run : MOTION.walk;
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  const targetX = speed * (input.x * cos + input.z * sin);
  const targetZ = speed * (input.x * sin - input.z * cos);
  const pushing = Math.hypot(targetX, targetZ) > 0;
  const acceleration = body.grounded ? (pushing ? MOTION.acceleration : MOTION.braking) : MOTION.airAcceleration;
  [body.vx, body.vz] = approach(body.vx, body.vz, targetX, targetZ, acceleration * TICK);

  if (body.buffer && body.coyote) {
    body.grounded = false;
    body.coyote = body.buffer = body.landTicks = 0;
    body.vy = MOTION.jumpSpeed;
    body.jumpCut = false;
    body.event = 'jump';
  }
  if (!body.grounded) {
    body.airTicks++;
    if (!body.jumpHeld && !body.jumpCut && body.airTicks >= 5 && body.vy > 0) {
      body.vy *= 0.55;
      body.jumpCut = true;
    }
    const oldY = body.y;
    body.vy -= (body.vy > 0 ? MOTION.gravity : MOTION.fallGravity) * TICK;
    const nextY = oldY + body.vy * TICK;
    if (body.vy > 0 && wallAt(world, body.x, nextY, body.z)) body.vy = 0;
    else body.y = nextY;
  }

  // One tick travels at most 7.1 cm. Resolve axes separately so walls permit sliding.
  function slide(x, z) {
    const floor = groundAt(world, x, z);
    if (floor && body.grounded && floor.y > body.y + MOTION.step) return false;
    if (floor && !body.grounded && floor.y > Math.max(body.y, previous.y) + 1e-8) return false;
    if (floor && Math.abs(floor.grade) > MOTION.maxGrade && floor.y > previous.y) return false;
    const steppedY = body.grounded && floor && floor.y >= body.y - MOTION.step ? floor.y : body.y;
    if (wallAt(world, x, steppedY, z)) return false;
    body.x = x;
    body.z = z;
    body.y = steppedY;
    return true;
  }
  if (!slide(body.x + body.vx * TICK, body.z)) body.vx = 0;
  if (!slide(body.x, body.z + body.vz * TICK)) body.vz = 0;

  const floor = groundAt(world, body.x, body.z);
  const slopeOK = floor && Math.abs(floor.grade) <= MOTION.maxGrade;
  if (body.grounded && (!slopeOK || body.y - floor.y > MOTION.step)) {
    body.grounded = false;
    body.airTicks = 1;
  }
  if (!body.grounded && slopeOK && body.vy <= 0 && body.y <= floor.y && previous.y >= floor.y - 1e-8) {
    body.y = floor.y;
    body.grounded = true;
    body.event = 'land';
    body.landTicks = 9;
    body.vy = 0;
    body.airTicks = 0;
  }
  body.surface = body.grounded ? floor.id : null;
  const dx = body.x - previous.x;
  const dz = body.z - previous.z;
  body.speed = Math.hypot(dx, dz) / TICK;
  if (body.grounded && body.speed > 0.06) {
    const blend = clamp((body.speed - MOTION.walk) / (MOTION.run - MOTION.walk), 0, 1);
    body.gaitPhase += Math.hypot(dx, dz) / (0.72 + 0.86 * blend);
  }
  if (body.speed > 0.06) {
    const direction = Math.atan2(dx, -dz);
    const delta = Math.atan2(Math.sin(direction - body.facing), Math.cos(direction - body.facing));
    body.facing += clamp(delta, -0.22, 0.22);
  }
  return body;
}

// These weights work with any in-place clip set. The rig controls clip cadence.
export function gaitWeights({ speed, grounded, airTicks, landTicks }) {
  const stride = clamp(speed / MOTION.walk, 0, 1);
  const run = clamp((speed - MOTION.walk) / (MOTION.run - MOTION.walk), 0, 1);
  const land = grounded ? 0.85 * (landTicks / 9) ** 2 : 0;
  if (!grounded) {
    const takeoff = clamp(1 - (airTicks - 2) / 8, 0, 1);
    return { idle: 0, walk: 0, run: 0, takeoff, air: 1 - takeoff, land: 0 };
  }
  return { idle: (1 - stride) * (1 - land), walk: stride * (1 - run) * (1 - land),
    run: stride * run * (1 - land), takeoff: 0, air: 0, land };
}
