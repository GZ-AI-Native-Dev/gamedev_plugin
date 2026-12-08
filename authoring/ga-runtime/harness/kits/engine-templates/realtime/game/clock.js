// Use the same monotonic time base for render frames and input events.
window.SwitchyardClock = function createClock(tickMs, step) {
  const held = new Map();
  let tap = null;
  let start = null;
  let tick = 0;
  let latest = 0;

  function advance(now) {
    start ??= now;
    latest = Math.max(latest, now - start);
    // A boundary tick sees the input held immediately before that boundary.
    while ((tick + 1) * tickMs <= latest) {
      tick += 1;
      const action = tap ?? [...held.values()].at(-1) ?? 'wait';
      tap = null;
      if (!step(action, start + tick * tickMs)) return 1;
    }
    return (latest - tick * tickMs) / tickMs;
  }

  return {
    advance,
    press(now, source, action) {
      advance(now);
      if (source !== null) held.set(source, action);
      tap = action;
    },
    release(now, source) {
      advance(now);
      held.delete(source);
    },
    clearInput() {
      held.clear();
      tap = null;
    },
    reset() {
      this.clearInput();
      start = null;
      tick = 0;
      latest = 0;
    },
  };
};
