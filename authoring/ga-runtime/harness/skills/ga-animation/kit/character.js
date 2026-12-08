import { keyAt } from './motion.js';

function clipTime(ms, duration, loop) {
  return loop ? Math.max(0, ms) % duration : Math.min(duration, Math.max(0, ms));
}

// An atlas frame is [source x, y, width, height, pivot x, y] in image pixels.
export function spriteAt(clip, ms, reduced = false) {
  if (reduced && clip.still) return clip.still;
  const time = clipTime(ms, clip.duration, clip.loop);
  return (clip.frames.find(([end]) => time < end) ?? clip.frames.at(-1))[1];
}

export function drawSprite(ctx, image, [x, y, w, h, pivotX, pivotY], { scale = 1, flip = false } = {}) {
  ctx.save();
  ctx.scale(flip ? -scale : scale, scale);
  ctx.drawImage(image, x, y, w, h, -pivotX, -pivotY, w, h);
  ctx.restore();
}

// Bone tracks use local radians, and x/y offsets are in the parent bone's coordinates.
export function poseAt(clip, ms, reduced = false) {
  const time = reduced ? (clip.still ?? clip.duration) : clipTime(ms, clip.duration, clip.loop);
  return Object.fromEntries(Object.entries(clip.bones).map(([id, channels]) => [id,
    Object.fromEntries(Object.entries(channels).map(([name, keys]) => [name, keyAt(keys, time)])),
  ]));
}

// Each bone owns a local pivot and optional artwork. Root transform belongs to the host.
export function drawCutout(ctx, bone, pose) {
  const { x = 0, y = 0, angle = 0, sx = 1, sy = 1 } = pose[bone.id] ?? {};
  ctx.save();
  ctx.translate((bone.x ?? 0) + x, (bone.y ?? 0) + y);
  ctx.rotate((bone.angle ?? 0) + angle);
  ctx.scale(sx, sy);
  bone.draw?.(ctx);
  for (const child of bone.children ?? []) drawCutout(ctx, child, pose);
  ctx.restore();
}

// Wrap to the shortest bearing and limit the turn relative to the rest direction.
export function lookAngle(x, y, rest = 0, limit = Math.PI / 3) {
  if (Math.hypot(x, y) < 1e-6) return 0;
  const delta = Math.atan2(y, x) - rest;
  return Math.max(-limit, Math.min(limit, Math.atan2(Math.sin(delta), Math.cos(delta))));
}

// Planar two-bone arm along local +x at rest. Target is relative to the shoulder.
export function twoBone(x, y, upper, lower, bend = 1) {
  const raw = Math.hypot(x, y);
  const distance = Math.min(upper + lower, Math.max(Math.abs(upper - lower), raw));
  const cosine = (distance ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower);
  const elbow = Math.sign(bend || 1) * Math.acos(Math.min(1, Math.max(-1, cosine)));
  const direction = raw < 1e-6 ? 0 : Math.atan2(y, x);
  const shoulder = direction - Math.atan2(lower * Math.sin(elbow), upper + lower * Math.cos(elbow));
  return { shoulder, elbow };
}

// H2 Cast owns state transitions, age and paths. Action clips can specialize a generic pose.
export function castClip(actor, clips) {
  const action = actor.clip?.action;
  if (action != null && clips.actions && Object.hasOwn(clips.actions, action)) return clips.actions[action];
  return clips.states[actor.state] ?? clips.states.idle;
}
