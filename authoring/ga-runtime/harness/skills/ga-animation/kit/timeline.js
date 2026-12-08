// Cues and tracks belong to the view. finish restores the gameplay camera and final pose.
export function timeline({ duration, draw, cues = [], finish }) {
  const ordered = [...cues].sort((a, b) => a.at - b.at);
  let ms = 0;
  let next = 0;
  let active = true;

  function close() {
    if (!active) return;
    active = false;
    finish?.();
  }

  return {
    get active() { return active; },
    advance(delta) {
      if (!active) return;
      ms = Math.min(duration, ms + delta);
      while (active && next < ordered.length && ordered[next].at <= ms) {
        ordered[next++].run();
      }
      if (!active) return;
      draw(ms);
      if (ms === duration) close();
    },
    skip: close,
  };
}
