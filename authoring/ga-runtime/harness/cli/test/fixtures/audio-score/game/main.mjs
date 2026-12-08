import { composeScore } from './compose-score.mjs';
import { createScore } from './ga-score.mjs';

const sheet = await fetch('../design/music-cues.json').then((response) => response.json());
const audio = GAAudio.create({ storageKey: 'audio-score-fixture' });
const actionButton = document.querySelector('[data-ga-action]');
const mute = document.querySelector('[data-ga-audio]');
mute.onclick = () => audio.toggleMute();
const fromAction = {
  open: 'menu', cast: 'explore', bite: 'tension', run: 'crisis',
  slacken: 'explore', land: 'win', snap: 'loss',
};
const phaseOf = { explore: 'water', tension: 'strike', crisis: 'run', win: 'run', loss: 'run' };
const actionAt = { title: 'open', menu: 'cast', explore: 'bite', tension: 'run' };
const pressure = { title: 0.7, menu: 0.35, explore: 0.4, tension: 0.65, crisis: 1, win: 0.8, loss: 0.65 };
let seed = Number(new URL(location.href).searchParams.get('seed'));
let state = 'title', enabled = false, score;
let stingers;

audio.bindUnlock(document, async () => {
  const ctx = audio.context();
  stingers = { win: makeStinger(ctx, ['D4', 'A4', 'D5']), loss: makeStinger(ctx, ['A4', 'F4', 'D4']) };
  const cues = await composeScore(Tone, sheet.grid, sheet.states, ctx.sampleRate);
  score = createScore(audio, { grid: sheet.grid, cues });
  show();
});

function makeStinger(ctx, pitches) {
  const noteFrames = Math.round(ctx.sampleRate * 0.08);
  const buffer = ctx.createBuffer(1, noteFrames * pitches.length, ctx.sampleRate);
  const pcm = buffer.getChannelData(0);
  for (const [index, pitch] of pitches.entries()) {
    const hz = Tone.Frequency(pitch).toFrequency();
    for (let frame = 0; frame < noteFrames; frame++) {
      const envelope = Math.sin(Math.PI * frame / noteFrames);
      pcm[index * noteFrames + frame] = 0.24 * envelope * Math.sin(2 * Math.PI * hz * frame / ctx.sampleRate);
    }
  }
  return buffer;
}

function show() {
  const id = !enabled ? 'enable' : state === 'crisis' ? (seed === 42 ? 'land' : 'snap') : actionAt[state];
  actionButton.hidden = !id;
  actionButton.dataset.gaAction = id ?? '';
  actionButton.textContent = id ?? '';
  let slacken = document.querySelector('[data-ga-action="slacken"]');
  if (!slacken) {
    slacken = document.createElement('button');
    slacken.dataset.gaAction = 'slacken';
    slacken.textContent = 'slacken';
    slacken.onclick = () => act('slacken');
    document.body.append(slacken);
  }
  slacken.hidden = state !== 'crisis';
  score?.update(sheet.phases[__GA__.phase()] && !['win', 'loss'].includes(state)
    ? sheet.phases[__GA__.phase()] : sheet.states[state], pressure[state]);
}

function act(id) {
  audio.play('tick');
  if (id === 'enable') enabled = true;
  else state = fromAction[id];
  if (state === 'win') audio.music.ceremony('landed', { cue: 'success', buffer: stingers?.win });
  if (state === 'loss') audio.music.ceremony('line-broke', { cue: 'failure', buffer: stingers?.loss });
  show();
}
window.__GA__ = {
  phase: () => phaseOf[state],
  status: () => state === 'win' ? 'won' : state === 'loss' ? 'lost' : 'playing',
  legalActions: () => [...document.querySelectorAll('[data-ga-action]:not([hidden])')]
    .map((element) => ({ id: element.dataset.gaAction })),
  reset(nextSeed) {
    seed = nextSeed;
    state = 'crisis';
    audio.music.resetCeremonies();
    show();
  },
};
actionButton.onclick = () => act(actionButton.dataset.gaAction);
show();
