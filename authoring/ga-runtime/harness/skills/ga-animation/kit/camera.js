import { clamp01, ease, mix } from './motion.js';
import { exposureTime } from './feel.js';

// Aim between the actor and the object they use. Weight is the share of focus on the object.
export function frameBetween(actor, object, weight = .5) {
  return { x: mix(actor.x, object.x, weight), y: mix(actor.y, object.y, weight) };
}

// x/y are the camera centre in world space. dx/dy are separate screen-space offsets.
export function createFeelCamera(initial, { followMs = 150, maxShake = 6, exposure = 0 } = {}) {
  let center = { ...initial };
  let shot;
  let trauma = 0;
  let clock = 0;

  return {
    cutaway({ focus, zoom = 1.06, enter = 180, hold = 180, exit = 250 }) {
      shot = { focus: { ...focus }, zoom, enter, hold, exit, age: 0 };
    },
    bump(pixels) {
      if (maxShake > 0) trauma = clamp01(trauma + Math.sqrt(clamp01(pixels / maxShake)));
    },
    reset(target = initial) {
      center = { ...target };
      shot = undefined;
      trauma = 0;
      clock = 0;
    },
    update(deltaMs, target, reduced = false) {
      const blend = reduced || followMs <= 0 ? 1 : -Math.expm1(-deltaMs / followMs);
      center = frameBetween(center, target, blend);
      if (reduced) {
        shot = undefined;
        trauma = 0;
      }
      let aim = center;
      let zoom = 1;
      if (shot) {
        const { focus, enter, hold, exit } = shot;
        shot.age += deltaMs;
        const age = exposureTime(shot.age, exposure);
        if (shot.age >= enter + hold + exit) shot = undefined;
        else {
          const weight = age < enter ? ease.inOut(age / enter)
            : age < enter + hold ? 1 : 1 - ease.inOut((age - enter - hold) / exit);
          aim = frameBetween(center, focus, weight);
          zoom = mix(1, shot.zoom, weight);
        }
      }
      clock += deltaMs;
      const time = exposureTime(clock, exposure) / 1000;
      const strength = trauma * trauma * maxShake;
      const dx = strength > 0 ? strength * (.68 * Math.sin(time * 37) + .32 * Math.sin(time * 57)) : 0;
      const dy = strength > 0 ? strength * .65 * Math.cos(time * 31) : 0;
      trauma = Math.max(0, trauma - deltaMs / 195);
      return { ...aim, zoom, dx, dy };
    },
  };
}
