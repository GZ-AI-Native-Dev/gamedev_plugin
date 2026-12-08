import { layers, outcomes } from './compose.mjs';

const fallback = { select: 'tick', confirm: 'confirm', blocked: 'deny', contact: 'thud' };
// Offsets are authored per sample after metering in the kit, before the player volume.
export const effectsGain = {
  cozy: [-7.5, -4.5, 5, 5],
  tense: [-9, -15.5, -12, -15.5],
  playful: [2, -15.5, -9.5, 5],
  eerie: [3, 8, -4, -17],
  heroic: [-4.5, 5.5, -6.5, 5],
  'calm-focus': [-7.5, -6, 5, 5],
  'retro-arcade': [-20, -17.5, -15.5, -12],
  noir: [-7, -7.5, 5, 5],
};
export const scoreGain = {
  cozy: 7.5,
  tense: 6.5,
  playful: 11.5,
  eerie: 10.5,
  heroic: 3.5,
  'calm-focus': 8.5,
  'retro-arcade': 2,
  noir: 8.5,
};
export const stingerGain = {
  cozy: [-9, -9.5, -10],
  tense: [-12, -12, -13.5],
  playful: [-5.5, -7, -8],
  eerie: [-9.5, -9.5, -10],
  heroic: [-12.5, -12.5, -13.5],
  'calm-focus': [-10, -10.5, -11.5],
  'retro-arcade': [-13.5, -13, -14.5],
  noir: [-9, -9, -11],
};

export async function loadEffects(audio, pack, base = new URL('./', import.meta.url)) {
  const entries = Object.entries(pack.effects);
  const results = await Promise.allSettled(entries.map(([, { path }]) => audio.load(new URL(path, base))));
  return {
    buffers: Object.fromEntries(entries.flatMap(([id], i) =>
      results[i].status === 'fulfilled' ? [[id, results[i].value]] : [])),
    missing: entries.flatMap(([id], i) => results[i].status === 'rejected' ? [id] : []),
  };
}

export function playEffect(audio, mood, buffers, id, options = {}) {
  const index = Object.keys(fallback).indexOf(id);
  if (index < 0) throw new Error(`Unknown effect "${id}"`);
  const buffer = buffers[id];
  const bus = id === 'contact' ? 'sfx' : 'ui';
  audio.play(buffer ? `pack-${id}` : fallback[id], {
    buffer, bus, gainDb: buffer ? effectsGain[mood][index] : 0,
    optional: id === 'select', caption: '', ...options,
  });
}

/** Start the intro once, then loop on one clock. A terminal result cuts to the written outro at the next bar. */
export function createMoodPlayer(audio, mood, score, { gainDb = scoreGain[mood] ?? 0 } = {}) {
  const output = audio.music.input();
  if (!output) throw new Error('Unlock game audio before creating a mood player');
  const ctx = output.context;
  const level = ctx.createGain();
  level.gain.value = 10 ** (gainDb / 20);
  level.connect(output);
  const live = new Set();
  let origin, closing = false, pressure = 0;
  const gains = () => [1, Math.min(1, .22 + pressure * 1.12),
    Math.max(0, (pressure - .23) / .77), Math.max(0, (pressure - .46) / .54)];

  function startBank(at, outro) {
    const mix = ctx.createGain();
    mix.gain.setValueAtTime(outro ? 0 : 1, at);
    if (outro) mix.gain.linearRampToValueAtTime(1, at + .04);
    mix.connect(level);
    const targets = gains();
    const tracks = layers.map((name, i) => {
      const gain = ctx.createGain();
      gain.gain.value = outro ? [1, .32, 0, 0][i] : targets[i];
      gain.connect(mix);
      const source = ctx.createBufferSource();
      source.buffer = score.stems[name];
      source.loop = !outro;
      source.loopStart = score.loopStart;
      source.loopEnd = score.loopEnd;
      source.connect(gain);
      source.start(at, outro ? score.loopEnd : 0);
      return { gain, source };
    });
    const bank = { mix, tracks, startAt: at, attack: outro ? .04 : 0 };
    live.add(bank);
    tracks[0].source.onended = () => {
      for (const { gain, source } of tracks) { source.disconnect(); gain.disconnect(); }
      mix.disconnect();
      live.delete(bank);
    };
    return bank;
  }

  function fade(bank, at, seconds) {
    const param = bank.mix.gain;
    const attackLevel = at < bank.startAt ? 0
      : bank.attack ? Math.min(1, (at - bank.startAt) / bank.attack) : 1;
    const prior = bank.fade;
    const from = prior && prior.at < at ? prior.from * Math.max(0, 1 - (at - prior.at) / prior.seconds) : attackLevel;
    param.cancelScheduledValues(at);
    const wasRamping = (prior?.at < at && at < prior.at + prior.seconds)
      || (bank.startAt < at && at < bank.startAt + bank.attack);
    if (wasRamping) param.linearRampToValueAtTime(from, at);
    else param.setValueAtTime(from, at);
    param.linearRampToValueAtTime(0, at + seconds);
    bank.fade = { at, from, seconds };
    for (const { source } of bank.tracks) source.stop(at + seconds);
  }

  function stinger(outcome, id, at, options = {}) {
    const index = outcomes.indexOf(outcome);
    if (index < 0) throw new Error(`Unknown outcome "${outcome}"`);
    return audio.music.ceremony(id, {
      cue: `pack-${outcome}`, buffer: score.stingers[outcome], caption: '',
      gainDb: stingerGain[mood]?.[index] ?? 0, ...options, at,
    });
  }

  return {
    start(at = ctx.currentTime + .04) {
      if (origin !== undefined) return;
      origin = at;
      closing = false;
      startBank(origin, false);
    },
    intensity(value, at = ctx.currentTime) {
      pressure = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
      if (closing) return;
      const targets = gains();
      for (const { tracks } of live) tracks.forEach(({ gain }, i) =>
        gain.gain.setTargetAtTime(targets[i], at, .27));
    },
    stinger,
    finish(outcome, id, at = ctx.currentTime, options = {}) {
      if (outcome !== 'win' && outcome !== 'lose') throw new Error('An outro requires win or lose');
      if (closing) return null;
      closing = true;
      stinger(outcome, id, at, { ...options, replaceStinger: true });
      if (origin === undefined) return null;
      const barIndex = Math.max(1, Math.ceil((at + .04 - origin) / score.bar));
      const nextBar = origin + barIndex * score.bar;
      for (const bank of live) fade(bank, nextBar, .04);
      startBank(nextBar, true);
      return nextBar;
    },
    stop(at = ctx.currentTime) {
      for (const bank of live) fade(bank, at, .03);
      origin = undefined;
      closing = false;
    },
  };
}
