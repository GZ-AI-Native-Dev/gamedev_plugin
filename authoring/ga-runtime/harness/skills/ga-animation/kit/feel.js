import { clamp01, ease, keyAt } from './motion.js';

// Times are milliseconds. Camera and number distances are CSS pixels at the authored view size.
export const feelPresets = Object.freeze({
  smooth: Object.freeze({ exposure: 0, windup: 104, contact: 150, stop: 44, settle: 480, squash: .12, shake: 4, rise: 24 }),
  pixel: Object.freeze({ exposure: 50, windup: 100, contact: 150, stop: 50, settle: 450, squash: .06, shake: 2, rise: 16 }),
  clay: Object.freeze({ exposure: 40, windup: 120, contact: 160, stop: 80, settle: 560, squash: .22, shake: 4, rise: 27 }),
  paper: Object.freeze({ exposure: 42, windup: 84, contact: 126, stop: 42, settle: 420, squash: .025, shake: 1.5, rise: 20 }),
});

export function exposureTime(ms, interval) {
  const time = Math.max(0, ms);
  return interval > 0 ? Math.floor(time / interval) * interval : time;
}

// Call with elapsed presentation time. Stop applies to the actor/prop tracks only.
export function impactAt(preset, elapsed, reduced = false) {
  const { exposure, windup, contact, stop, settle, squash } = preset;
  if (elapsed < 0 || reduced || elapsed >= settle) {
    return { phase: reduced && elapsed >= 0 ? 'settled' : elapsed < 0 ? 'ready' : 'settled',
      contacted: elapsed >= 0 && (reduced || elapsed >= contact), held: false,
      poseMs: elapsed < 0 ? 0 : settle - stop, reach: 0, sx: 1, sy: 1 };
  }
  const ms = exposureTime(elapsed, exposure);
  const poseMs = ms - Math.min(stop, Math.max(0, ms - contact));
  const bounce = keyAt([[0, 0], [windup, -.25, 'in'], [contact, 1, 'out'],
    [contact + 70, -.28, 'out'], [settle - stop, 0, 'inOut']], poseMs);
  const squeeze = Math.max(0, bounce);
  return {
    phase: elapsed < contact ? 'anticipation' : elapsed < contact + stop ? 'impact' : 'settle',
    contacted: elapsed >= contact,
    held: elapsed >= contact && elapsed < contact + stop,
    poseMs, reach: bounce, sx: 1 + squash * squeeze, sy: 1 - squash * squeeze,
  };
}

// A persistent label can take over once this short-lived pop is done.
export function numberPopAt(preset, elapsed, reduced = false) {
  if (elapsed < 0) return { y: 0, scale: 1, opacity: 0 };
  if (reduced) return { y: 0, scale: 1, opacity: 1 };
  if (elapsed >= 540) return { y: 0, scale: 1, opacity: 0 };
  const ms = exposureTime(elapsed, preset.exposure);
  return {
    y: -preset.rise * ease.out(clamp01(ms / 540)),
    scale: keyAt([[0, .92], [100, 1.22, 'out'], [230, 1, 'inOut']], ms),
    opacity: 1 - ease.in(clamp01((ms - 260) / 280)),
  };
}
