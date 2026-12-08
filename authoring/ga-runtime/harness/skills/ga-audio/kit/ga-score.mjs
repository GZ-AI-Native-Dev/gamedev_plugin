// Play pre-rendered stem banks on one Web Audio clock. Use instead of audio.music.start().
const LAYERS = ['pad', 'bass', 'pulse', 'lead'];
const LOOKAHEAD = 0.08;
const clamp = (value) => Math.max(0, Math.min(1, value));

export function scoreGrid({ bpm, beatsPerBar, fadeBeats }, sampleRate) {
  const barFrames = Math.round(60 * beatsPerBar / bpm * sampleRate);
  if (!(Number.isFinite(bpm) && bpm > 0 && Number.isInteger(beatsPerBar) && beatsPerBar > 0
    && Number.isFinite(fadeBeats) && fadeBeats > 0 && fadeBeats <= beatsPerBar
    && Number.isSafeInteger(barFrames) && barFrames > 0)) {
    throw new Error('Score grid needs positive bpm, integer beatsPerBar and fadeBeats within a bar');
  }
  const bar = barFrames / sampleRate;
  return { barFrames, bar, fade: bar * fadeBeats / beatsPerBar };
}

export function createScore(audio, { grid, cues }) {
  const output = audio.music.input();
  if (!output) throw new Error('Unlock game audio before creating the score player');
  const ctx = output.context;
  const { barFrames, bar, fade } = scoreGrid(grid, ctx.sampleRate);
  const banks = new Map(Object.entries(cues).map(([id, stems]) => {
    const frames = stems.pad?.length;
    if (!frames || frames % barFrames || Object.entries(stems).some(([name, buffer]) =>
      !LAYERS.includes(name) || buffer?.length !== frames || buffer.sampleRate !== ctx.sampleRate)) {
      throw new Error(`Score cue "${id}" needs a pad and sample-aligned stems of whole bars`);
    }
    return [id, { stems, bars: frames / barFrames }];
  }));
  let current, requested, origin, busyUntil = 0, timer, level = 0;
  const live = new Set();

  const layerGain = (name) => name === 'pad' ? 1 : clamp(level * 4 - (LAYERS.indexOf(name) - 1));
  function start(id, at, barIndex, opening) {
    const { stems, bars } = banks.get(id);
    const mix = ctx.createGain();
    mix.gain.value = 0;
    mix.connect(output);
    const layers = Object.entries(stems).map(([name, buffer]) => {
      const gain = ctx.createGain();
      gain.gain.value = layerGain(name);
      gain.connect(mix);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      return { name, gain, source };
    });
    const bank = { id, mix, layers };
    live.add(bank);
    layers[0].source.onended = () => {
      for (const { gain, source } of layers) { source.disconnect(); gain.disconnect(); }
      mix.disconnect();
      live.delete(bank);
    };
    globalThis.__GA_AUDIO_PROBE__?.observeMusicCue?.(id, mix, layers.map(({ source }) => source));
    const attack = opening ? 0.03 : fade;
    mix.gain.setValueAtTime(0, at);
    mix.gain.linearRampToValueAtTime(1, at + attack);
    for (const { source } of layers) source.start(at, (barIndex % bars) * bar);
    return bank;
  }

  function advance() {
    if (ctx.state !== 'running' || requested === current?.id) return;
    const now = ctx.currentTime;
    if (!current) {
      origin = now + LOOKAHEAD;
      current = start(requested, origin, 0, true);
      busyUntil = origin + 0.03;
      return;
    }
    const barIndex = Math.max(1, Math.ceil((Math.max(now + 0.015, busyUntil) - origin) / bar - 1e-8));
    const at = origin + barIndex * bar;
    if (at > now + LOOKAHEAD) return;
    const outgoing = current;
    current = start(requested, at, barIndex, false);
    outgoing.mix.gain.setValueAtTime(1, at);
    outgoing.mix.gain.linearRampToValueAtTime(0, at + fade);
    for (const { source } of outgoing.layers) source.stop(at + fade);
    busyUntil = at + fade;
  }

  return {
    update(id, tension = 0) {
      if (!banks.has(id)) throw new Error(`Unknown score cue "${id}"`);
      requested = id;
      const next = Number.isFinite(tension) ? clamp(tension) : 0;
      if (level !== next) {
        level = next;
        for (const { layers } of live) {
          for (const { name, gain } of layers) gain.gain.setTargetAtTime(layerGain(name), ctx.currentTime, 0.15);
        }
      }
      if (timer === undefined) timer = setInterval(advance, 25);
      advance();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
      current = undefined;
      const now = ctx.currentTime;
      for (const { mix, layers } of live) {
        mix.gain.cancelScheduledValues(now);
        mix.gain.setValueAtTime(mix.gain.value, now);
        mix.gain.linearRampToValueAtTime(0, now + 0.03);
        for (const { source } of layers) source.stop(now + 0.03);
      }
    },
  };
}
