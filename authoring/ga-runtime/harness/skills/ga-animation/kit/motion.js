export const clamp01 = (value) => Math.min(1, Math.max(0, value));
export const mix = (from, to, weight) => from + (to - from) * weight;
export const ease = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => t * t * (3 - 2 * t),
  hold: (t) => Number(t === 1),
};

// Keys are ordered [milliseconds, value, optional easing into this key].
export function keyAt(keys, ms) {
  if (ms <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [end, target, curve = 'linear'] = keys[i];
    if (ms > end) continue;
    const [start, source] = keys[i - 1];
    return mix(source, target, ease[curve]((ms - start) / (end - start)));
  }
  return keys.at(-1)[1];
}

export function motionPreference(media = matchMedia('(prefers-reduced-motion: reduce)')) {
  return {
    reduced(inGame = false) { return inGame || media.matches; },
    subscribe(onChange) {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
  };
}
