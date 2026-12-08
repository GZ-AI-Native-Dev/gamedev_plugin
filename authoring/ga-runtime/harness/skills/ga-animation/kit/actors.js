import { poseAt, spriteAt } from './character.js';
import { clamp01, ease, mix } from './motion.js';
import { exposureTime } from './feel.js';

export const actorStates = Object.freeze(['idle', 'walk', 'work', 'react', 'celebrate']);
const blendWeight = (age, duration) => duration > 0 ? ease.inOut(clamp01(age / duration)) : 1;

function playhead(clips, initial) {
  let cue = { state: initial, revision: undefined };
  let time = 0;
  return {
    get state() { return cue.state; },
    get time() { return time; },
    set(state, revision) {
      if (!Object.hasOwn(clips, state)) throw new Error(`Unknown actor clip: ${state}`);
      if (state === cue.state && revision === cue.revision) return false;
      cue = { state, revision };
      time = 0;
      return true;
    },
    advance(delta) { time += Math.max(0, delta); },
  };
}

// Stepped sprites hand off on the next exposure. A blended pair of frames ghosts pixel edges.
export function createSpriteAnimator(clips, { initial = 'idle', exposure = 0 } = {}) {
  const head = playhead(clips, initial);
  let shown = initial;
  let shownTime = 0;
  let pending = false;
  return {
    set(state, revision) { if (head.set(state, revision)) pending = true; },
    advance(delta, reduced = false) {
      const boundary = exposureTime(shownTime, exposure);
      shownTime += delta;
      if (pending && (reduced || !exposure || exposureTime(shownTime, exposure) !== boundary)) {
        shown = head.state;
        shownTime = 0;
        pending = false;
      }
      const clip = clips[shown];
      return spriteAt(clip, reduced ? 0 : exposureTime(shownTime, exposure), reduced);
    },
  };
}

const neutral = { x: 0, y: 0, angle: 0, sx: 1, sy: 1 };

function blendPose(from, to, weight) {
  const pose = {};
  for (const bone of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const a = from[bone] ?? {};
    const b = to[bone] ?? {};
    const channels = new Set([...Object.keys(a), ...Object.keys(b)]);
    pose[bone] = {};
    for (const channel of channels) {
      const start = a[channel] ?? neutral[channel];
      let end = b[channel] ?? neutral[channel];
      if (channel === 'angle') end = start + Math.atan2(Math.sin(end - start), Math.cos(end - start));
      pose[bone][channel] = mix(start, end, weight);
    }
  }
  return pose;
}

// Blend from the last drawn pose, so an interrupt during a blend never goes back to an old pose.
export function createPartsAnimator(clips, { initial = 'idle', blend = 110, exposure = 0 } = {}) {
  const head = playhead(clips, initial);
  let shown = poseAt(clips[initial], 0);
  let from;
  return {
    set(state, revision) {
      if (head.set(state, revision)) from = shown;
    },
    advance(delta, reduced = false) {
      head.advance(delta);
      const ms = exposureTime(head.time, exposure);
      const pose = poseAt(clips[head.state], ms, reduced);
      const weight = reduced ? 1 : blendWeight(ms, blend);
      shown = from && weight < 1 ? blendPose(from, pose, weight) : pose;
      if (weight === 1) from = undefined;
      return shown;
    },
  };
}

export const kayKitClips = Object.freeze({
  idle: Object.freeze({ name: 'Idle', loop: true, still: 0 }),
  walk: Object.freeze({ name: 'Walking_A', loop: true, still: .10 }),
  work: Object.freeze({ name: 'Interact', loop: false, still: .42 }),
  react: Object.freeze({ name: 'Hit_A', loop: false, still: .20 }),
  celebrate: Object.freeze({ name: 'Cheer', loop: false, still: .72 }),
});

// Inject THREE from the project's own pinned build. Clip times are seconds, update deltas are ms.
// Use the same GLB for its skin and animations. Map original names once per family.
export function createThreeAnimator(THREE, { scene, animations }, bindings, { initial = 'idle', blend = 120 } = {}) {
  const head = playhead(bindings, initial);
  const mixer = new THREE.AnimationMixer(scene);
  const byName = new Map(animations.map((clip) => [clip.name, clip]));
  const claimed = new Set();
  const tracks = new Map();
  for (const state of actorStates) {
    const binding = bindings[state];
    let clip = byName.get(binding?.name);
    if (!clip || clip.duration <= 0) throw new Error(`Missing usable clip for ${state}: ${binding?.name}`);
    if (claimed.has(clip)) clip = clip.clone();
    claimed.add(clip);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    tracks.set(state, { binding, clip, action, time: 0, weight: 0, from: 0 });
  }

  let transitionTime = blend;
  let disposed = false;

  function advance(delta, reduced = false) {
    if (disposed) return;
    const dt = Math.max(0, delta);
    transitionTime += dt;
    const weight = reduced ? 1 : blendWeight(transitionTime, blend);
    for (const [state, track] of tracks) {
      const { action, binding, clip } = track;
      const selected = state === head.state;
      track.weight = mix(track.from, Number(selected), weight);
      if (!selected && track.weight === 0) {
        if (action.isScheduled()) action.stop();
        continue;
      }
      action.play();
      action.setEffectiveWeight(track.weight);
      action.paused = true;
      track.time += dt / 1000;
      action.time = reduced ? Math.min(clip.duration, Math.max(0, binding.still ?? 0))
        : binding.loop ? track.time % clip.duration : Math.min(track.time, clip.duration);
    }
    mixer.update(0);
    if (reduced) transitionTime = blend;
  }
  advance(0);

  return {
    set(state, revision) {
      if (disposed || !head.set(state, revision)) return;
      for (const track of tracks.values()) track.from = track.weight;
      const target = tracks.get(state);
      // Preserve the live sample if returning to a still-weighted track mid-crossfade.
      if (target.weight === 0 || target.weight === 1) target.time = 0;
      // Interruption starts at the displayed weights, even when the target was already fading out.
      transitionTime = target.weight === 1 ? blend : 0;
    },
    advance,
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    },
  };
}
