import { createBarks, kitVoice } from './barks.mjs';
import { actions, advance, barkFor } from './press.mjs';

const catalog = await (await fetch(new URL('./lines.json', import.meta.url))).json();
const copy = {
  'zh-CN': {
    title: '印版边沿', goal: '压出一张纸边干净的印样。', language: '语言',
    playback: '试听', mute: '静音', voiceLabel: '对白音量', skip: '跳过台词', reset: '换张纸',
    tonesLabel: '合成测试音（无对白）', bedLabel: '试听背景乐',
    status: '当前混音器提供字幕模式。',
    actions: { hold: '扶住纸', check: '检查定位线', blot: '吸掉纸边的墨', press: '压印' },
    states: {
      ready: '纸角已经对准定位线。', held: '许青摁稳了纸。', near: '墨正在往纸边漫。',
      over: '墨已经盖住定位线。', blotted: '纸边已经吸干，可以压印。',
      verified: '定位线露出来了，纸边干净。', finished: '纸边干净，印样完成。',
      smudged: '压下时墨蹭上了纸边。换张纸再试。',
    },
  },
  en: {
    title: 'At the Press Edge', goal: 'Pull a print with a clean margin.', language: 'Language',
    playback: 'Playback', mute: 'Mute', voiceLabel: 'Voice volume', skip: 'Skip line', reset: 'Fresh sheet',
    tonesLabel: 'Synthetic test tones (no speech)', bedLabel: 'Play test music',
    status: 'This mixer is running in caption mode.',
    actions: { hold: 'Hold the sheet', check: 'Check the guide mark', blot: 'Blot the margin', press: 'Pull the print' },
    states: {
      ready: 'The corner is aligned with the guide mark.', held: 'Qing has the sheet steady.',
      near: 'Ink is spreading toward the margin.', over: 'Ink has crossed the guide mark.',
      blotted: 'The margin is dry. The sheet is ready to print.',
      verified: 'The guide mark is visible and the margin is clean.',
      finished: 'The print has a clean margin.', smudged: 'Ink smeared across the margin. Try a fresh sheet.',
    },
  },
};

const byId = (id) => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-action]')];
const audio = globalThis.GAAudio.create({ persist: false });
const supportsVoice = typeof audio.playVoice === 'function';
const requestedLocale = new URL(location.href).searchParams.get('lang');
let locale = catalog.locales.includes(requestedLocale) ? requestedLocale : catalog.locales[0];
let state = 'ready';
let occurrence = 0;
let lastSceneEventId;
const events = [];
const startTime = performance.now();

function record(event) {
  if (events.length >= 200) events.shift();
  events.push({ ...event, ms: Math.round((event.ms ?? performance.now()) - startTime) });
}
globalThis.readVoiceBarkTimeline = () => events.map((event) => ({ ...event }));

function demoBuffer({ speakerId, locale: language }) {
  if (!byId('tones').checked) return null;
  const context = audio.context();
  const frames = Math.round(context.sampleRate * 0.9);
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const samples = buffer.getChannelData(0);
  const pitch = speakerId === 'liang' ? 290 : 420;
  const lift = language === 'en' ? 1.2 : 1.08;
  for (let i = 0; i < frames; i++) {
    const t = i / context.sampleRate;
    const syllable = t % 0.3;
    const envelope = Math.max(0, Math.min(syllable / 0.025, (0.22 - syllable) / 0.055, 1));
    samples[i] = 0.085 * envelope * Math.sin(2 * Math.PI * (t < 0.3 ? pitch : pitch * lift) * t);
  }
  return buffer;
}

const barks = createBarks({
  catalog, locale, trace: record, playVoice: kitVoice(audio, { demoBuffer }),
  render(item) {
    byId('speaker').textContent = item?.speaker ?? '';
    byId('line').textContent = item?.text ?? '';
    byId('skip').disabled = !item;
  },
});

// Fixture-only entry point to distinguish repeated view events from intentional new cues.
globalThis.replayVoiceBarkCue = ({ fresh = false } = {}) =>
  barks.cue(barkFor(state), fresh ? `audition/${++occurrence}` : lastSceneEventId);

function draw() {
  const text = copy[locale];
  document.documentElement.lang = locale;
  document.title = text.title;
  byId('locale').value = locale;
  for (const id of ['title', 'goal', 'language', 'playback', 'mute', 'voiceLabel', 'skip', 'reset', 'tonesLabel', 'bedLabel']) {
    byId(id).textContent = text[id];
  }
  byId('status').textContent = supportsVoice ? '' : text.status;
  byId('state').textContent = text.states[state];
  const legal = actions(state);
  for (const button of buttons) {
    const id = button.dataset.action;
    button.hidden = !legal.includes(id);
    button.textContent = text.actions[id];
  }
}

function enter(next, action) {
  state = next;
  draw();
  const eventId = String(++occurrence);
  lastSceneEventId = eventId;
  record({ type: 'scene-update', eventId, action, state, locale });
  barks.cue(barkFor(state), eventId);
}

function updateBed() {
  if (audio.context()?.state !== 'running') return;
  if (byId('bed').checked) audio.music.start();
  else audio.music.stop();
}

audio.bindUnlock(document, updateBed);
byId('bed').addEventListener('change', updateBed);
byId('tones').disabled = !supportsVoice;
byId('tones').addEventListener('change', () => {
  if (!byId('tones').checked) barks.silence('test-tone-off');
});
byId('voice').addEventListener('input', (event) => {
  const volume = Number(event.target.value);
  audio.setVolume('voice', volume);
  if (volume === 0) barks.silence('voice-zero');
});
byId('mute').addEventListener('click', (event) => {
  const muted = audio.toggleMute();
  event.currentTarget.setAttribute('aria-pressed', String(muted));
  if (muted) barks.silence();
});
byId('locale').addEventListener('change', (event) => {
  locale = event.target.value;
  draw();
  barks.setLocale(locale);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) barks.cancel('background');
});
byId('skip').addEventListener('click', () => barks.cancel('skip'));
byId('reset').addEventListener('click', () => {
  barks.reset();
  enter('ready', 'reset');
});
for (const button of buttons) {
  button.addEventListener('click', () => {
    const action = button.dataset.action;
    const next = advance(state, action);
    if (next === state) return;
    enter(next, action);
    if (button.hidden) (buttons.find((other) => !other.hidden) ?? byId('reset')).focus();
  });
}

enter('ready', 'open');
