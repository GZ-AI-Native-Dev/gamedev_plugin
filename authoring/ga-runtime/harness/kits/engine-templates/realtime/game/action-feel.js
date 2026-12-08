// A renderer owns this clock. Pass ordered contact times from the fixed-step loop.
// Each actor loses only the time spent in its own stop intervals.
window.createActionFeel = function createActionFeel() {
  const holds = new Map();
  let camera;

  return {
    contact({ owners, hitStopMs }, now) {
      if (hitStopMs <= 0) return;
      for (const id of owners) {
        const last = holds.get(id);
        if (last && now <= last.end) {
          last.end = Math.max(last.end, now + hitStopMs);
        } else {
          holds.set(id, {
            start: now,
            end: now + hitStopMs,
            paused: last ? last.paused + last.end - last.start : 0,
          });
        }
      }
    },
    actor(id, now, reduced = false) {
      const hold = holds.get(id);
      if (!hold || reduced) return { time: now, held: false };
      return {
        time: now - hold.paused - Math.max(0, Math.min(now, hold.end) - hold.start),
        held: hold.start <= now && now < hold.end,
      };
    },
    focus({ pixels, zoom = 1, duration }, now) {
      camera = { pixels, zoom, duration, start: now };
    },
    camera(now, reduced = false) {
      if (!camera || reduced || now < camera.start || now >= camera.start + camera.duration) {
        return { x: 0, zoom: 1 };
      }
      const age = now - camera.start;
      const weight = 1 - age / camera.duration;
      return {
        x: camera.pixels * Math.cos(age / 22) * weight,
        zoom: 1 + (camera.zoom - 1) * weight,
      };
    },
    releaseCamera() { camera = undefined; },
    reset() {
      holds.clear();
      this.releaseCamera();
    },
  };
};
