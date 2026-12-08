import { cues } from './recipes.mjs';

export const sampleRate = 48000;
const layers = ['contact', 'body', 'tail'];
const distanceCurve = [[0, 0], [1, 0], [4, -6], [8, -12], [16, -20]];
const wallGain = [[0, 0], [0.5, -3], [1, -9]];
const wallCutoff = [[0, 11000], [0.5, 2500], [1, 850]];
const tau = Math.PI * 2;
const clamp = (value, lo, hi, fallback) => Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback;
const mix = (a, b, f) => a + (b - a) * f;
const amplitude = db => 10 ** (db / 20);

function curve(points, x) {
  for (let i = 1; i < points.length; i++) {
    const [right, end] = points[i];
    if (x <= right) {
      const [left, start] = points[i - 1];
      return mix(start, end, (x - left) / (right - left));
    }
  }
  return points.at(-1)[1];
}

function cueFor(id) {
  if (!Object.hasOwn(cues, id)) throw new RangeError(`Unknown physical cue ${id}`);
  return cues[id];
}

// Values are derived from the camera and public scene geometry at the impact.
export function spatialAt({ pan, distance, occlusion, mono, reduced } = {}) {
  const metres = clamp(distance, 0, 16, 1);
  const cover = clamp(occlusion, 0, 1, 0);
  return {
    gainDb: curve(distanceCurve, metres) + curve(wallGain, cover),
    cutoffHz: Math.min(reduced ? 2400 : 11000, curve(wallCutoff, cover) / (1 + metres / 32)),
    pan: mono ? 0 : clamp(pan, -1, 1, 0) * 0.9 * (1 - 0.45 * metres / 16),
  };
}

export function captionFor(id, { locale = 'en', direction, speed } = {}) {
  const cue = cueFor(id);
  const zh = locale === 'zh-CN';
  const text = cue.caption[zh ? 'zh-CN' : 'en'];
  const key = text ? `audio.physical.${id}` : null;
  if (!text || !cue.moving) return { key, text };

  const detail = [];
  if (direction === 'left') detail.push(zh ? '向左' : 'leftward');
  if (direction === 'right') detail.push(zh ? '向右' : 'rightward');
  const pace = clamp(speed, 0, 1, 0.5);
  if (pace <= 0.35) detail.push(zh ? '慢速' : 'slow');
  if (pace >= 0.65) detail.push(zh ? '快速' : 'fast');
  return { key, text: [text, ...detail].join(zh ? ' · ' : ', ') };
}

function renderLayer(target, layer, settings) {
  const { seed, pitch, gain, colour, pulse } = settings;
  const start = Math.round(layer.offset * sampleRate / 1000);
  const count = Math.round(layer.duration * sampleRate / 1000);
  const attack = Math.round(layer.attack * sampleRate / 1000);
  const band = layer.band * pitch;
  const bandHigh = 1 - Math.exp(-tau * band / sampleRate);
  const bandLow = 1 - Math.exp(-tau * band * 0.35 / sampleRate);
  let state = seed;
  let high = 0;
  let low = 0;
  for (let i = 0; i < count; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const white = (state >>> 0) / 2147483648 - 1;
    high += bandHigh * (white - high);
    low += bandLow * (white - low);
    const noise = 4 * (high - low);
    const sec = i / sampleRate;
    const phase = tau * layer.tone * pitch * sec;
    const tone = 0.75 * Math.sin(phase) + 0.20 * Math.sin(phase * 1.71);
    const envelope = i < attack ? i / attack : (1 - (i - attack) / (count - attack - 1)) ** 2;
    const flutter = pulse ? 0.68 + 0.32 * Math.cos(tau * sec * pulse) : 1;
    target[start + i] += gain * envelope * flutter * mix(tone, noise, colour);
  }
}

export function renderCue(id, take = 0, scene = {}) {
  const cue = cueFor(id);
  const [seed, pitch, length, trimDb] = cue.takes[take] ?? [];
  if (seed === undefined) throw new RangeError(`Unknown take ${take} for ${id}`);
  const { reduced = false } = scene;
  const speed = cue.moving ? clamp(scene.speed, 0, 1, 0.5) : 0.5;
  const plan = (reduced ? layers.slice(0, 2) : layers).map((name, index) => {
    const [offset, duration, attack, band, tone, gainDb] = cue[name];
    const stretch = name === 'contact' ? 1 : length * mix(1.17, 0.85, speed);
    return {
      offset, band, tone, attack: reduced ? Math.max(4, attack) : attack,
      duration: duration * stretch * (reduced ? 0.76 : 1),
      settings: {
        seed: seed + index * 1777,
        pitch: pitch * mix(0.83, 1.17, speed),
        gain: amplitude(gainDb + trimDb + cue.gainDb + (reduced ? -3 : 0)),
        colour: name === 'tail' ? cue.noiseMix * 0.78 : cue.noiseMix,
        pulse: name === 'body' && !reduced ? cue.bodyPulseHz : 0,
      },
    };
  });
  // A short fade drains the spatial filter after the last layer.
  const frames = Math.ceil(Math.max(...plan.map(layer => layer.offset + layer.duration)) * sampleRate / 1000);
  const fade = Math.round(sampleRate * 0.005);
  const dry = new Float32Array(frames + fade);
  for (const layer of plan) renderLayer(dry, layer, layer.settings);

  const start = spatialAt(scene);
  const end = cue.moving ? spatialAt({ ...scene,
    pan: scene.endPan ?? scene.pan, distance: scene.endDistance ?? scene.distance,
    occlusion: scene.endOcclusion ?? scene.occlusion,
  }) : start;
  const left = new Float32Array(dry.length);
  const right = new Float32Array(dry.length);
  const startGain = amplitude(start.gainDb);
  const endGain = amplitude(end.gainDb);
  const startPole = 1 - Math.exp(-tau * start.cutoffHz / sampleRate);
  const endPole = 1 - Math.exp(-tau * end.cutoffHz / sampleRate);
  let filtered = 0;
  for (let i = 0; i < dry.length - 1; i++) {
    const f = Math.min(i / frames, 1);
    filtered += mix(startPole, endPole, f) * (dry[i] - filtered);
    const fadeOut = Math.min((dry.length - 1 - i) / fade, 1);
    const value = filtered * mix(startGain, endGain, f) * fadeOut;
    // The contact stays anchored, then the body carries the sound to the far side.
    const travel = clamp((f - 0.24) / 0.34, 0, 1, 0);
    const angle = (1 + mix(start.pan, end.pan, travel)) * Math.PI / 4;
    left[i] = value * Math.cos(angle);
    right[i] = value * Math.sin(angle);
  }
  return [left, right];
}

// Call at the visible impact, through the same GAAudio instance used by the scene.
export function createPhysicalSfx(audio) {
  const cursors = new Map();
  const starts = new Map();
  return {
    play(id, scene = {}) {
      const cue = cueFor(id);
      const ctx = audio?.context();
      if (!ctx || ctx.state !== 'running' || audio.muted() || (cue.bus === 'amb' && audio.reduced())) return;
      const at = ctx.currentTime;
      if (at - (starts.get(id) ?? -Infinity) < 0.07) return;
      const take = cursors.get(id) ?? 0;
      const channels = renderCue(id, take, { ...scene, reduced: audio.reduced() });
      const buffer = ctx.createBuffer(2, channels[0].length, sampleRate);
      for (let i = 0; i < channels.length; i++) buffer.getChannelData(i).set(channels[i]);
      audio.play(`physical:${id}`, { at, buffer, bus: cue.bus, caption: '', vary: false });
      starts.set(id, at);
      cursors.set(id, (take + 1) % cue.takes.length);
    },
  };
}
