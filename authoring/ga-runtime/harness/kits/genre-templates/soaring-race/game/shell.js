import { createScene } from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';

const $ = (selector) => document.querySelector(selector);
const R = window.GAME_RULES;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const requestedDay = query.get('day');
const fast = query.get('fast') === '1';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let tier = requestedDay !== null && [0, 1, 2, 3].includes(Number(requestedDay)) ? Number(requestedDay) : R.config.browserTier;
const kernel = window.GAKernel(R, (resetState) => (episodeSeed) => {
  resetState(episodeSeed, (S) => {
    if (tier !== R.config.browserTier) R.env.setup(S, { difficulty: tier, spec: {} });
  });
});
const G = window.__GA__ = kernel.api;
window.__GA_READY__ = false;

const ui = Object.fromEntries(['stage', 'objects', 'mast', 'track', 'stats', 'news', 'cab', 'end', 'menu',
  'pause', 'resume', 'reset', 'restart', 'locale', 'sound', 'course-picker'].map((id) => [id, $('#' + id)]));
const controls = [
  { id: 'slower', glyph: '−', key: 'ArrowDown' },
  { id: 'faster', glyph: '+', key: 'ArrowUp' },
  { id: 'wait', glyph: '·', key: ' ' },
  { id: 'steeper', glyph: '↶', key: 'ArrowLeft' },
  { id: 'shallower', glyph: '↗', key: 'ArrowRight' },
];
const tutorialScript = { version: 1, goal: 'goal', steps: [
  { action: 'faster', prompt: 'tutorial.faster', confirm: 'tutorial.fasterOk' },
  { action: 'steeper', prompt: 'tutorial.steeper', confirm: 'tutorial.steeperOk' },
] };
const languages = ['en', 'zh-CN'];
const table = {};
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let audio = false;
let started = false;
let dirty = true;
let nextTick = Infinity;
let stepTime = -Infinity;
let lastAction = null;
let lastFrame = 0;
let sceneTime = 0;
let prev;
let sample;
let tutorial;
let tutorialCue;
let helpAt = 0;
let newRun = true;
let renderOne = true;
let scene;

function element(parent, tag, attrs = {}) {
  const item = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
  parent.append(item);
  return item;
}
const local = () => table[lang];
const t = (key, fields = {}) => local()[key].replace(/\{(\w+)\}/g, (_, name) => fields[name] ?? '');
const sign = (n) => n > 0 ? '+' + n : String(n).replace('-', '−');
const distance = (n) => (Math.max(0, n) / 1000).toFixed(1) + (lang === 'en' ? ' km' : ' 公里');
const length = (n) => n + (lang === 'en' ? ' m' : ' 米');
const clock = (n) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');

const flightCard = element(ui.objects, 'section', { class: 'grips' });
const buttons = new Map(controls.map(({ id, glyph }) => {
  const button = element(flightCard, 'button', { class: 'ga-button grip', type: 'button',
    'data-ga-action': id, 'data-ga-world-object': id });
  element(button, 'span', { class: 'grip-icon', 'aria-hidden': 'true' }).textContent = glyph;
  const title = element(button, 'span', { class: 'grip-label' });
  button.onclick = () => input(id);
  return [id, { button, title }];
}));

const trackText = element(ui.track, 'div', { class: 'track-head' });
const distanceText = element(trackText, 'span');
const timeText = element(trackText, 'span');
const line = element(ui.track, 'div', { class: 'race-track' });
const meMark = element(line, 'i', { class: 'race-mark you', 'aria-hidden': 'true' });
const rivalMark = element(line, 'i', { class: 'race-mark other', 'aria-hidden': 'true' });
const finishMark = element(line, 'i', { class: 'finish-mark', 'aria-hidden': 'true' });
const rivalText = element(ui.track, 'span', { class: 'rival-meter' });
const hints = element(ui.cab, 'p', { class: 'keyboard' });
const result = {
  title: $('#end h2'), cause: $('#end [data-ga-cause]'), recap: $('#end .recap'), tally: $('#tally'),
};
const picker = element(ui['course-picker'], 'select', { id: 'tier' });
const pickerLabel = element(ui['course-picker'], 'label', { for: 'tier' });
const options = [0, 1, 2, 3].map((day) => element(picker, 'option', { value: String(day) }));
const measures = ['speed', 'lift', 'margin', 'height'].map((key) => {
  const el = element(ui.stats, 'div', { class: 'instrument', 'data-ga-meter': key, 'data-ga-fail': 'below' });
  const label = element(el, 'span', { class: 'instrument-name', 'data-ga-meter-label': '' });
  const value = element(el, 'strong', { class: 'instrument-value' });
  const sub = element(el, 'span', { class: 'instrument-detail' });
  return { key, el, label, value, sub };
});

function input(id) {
  if (paused || G.status() !== 'playing') return false;
  const now = performance.now();
  if (!G.step(id)) return false;
  started = true;
  nextTick = now + R.TICK_MS;
  if (audio && id !== 'wait') playCue('good', id === 'steeper' ? 'sine' : 'triangle');
  return true;
}

function pause(value) {
  if (G.status() !== 'playing' || paused === value) return;
  paused = value;
  if (!paused && started) nextTick = performance.now() + R.TICK_MS;
  dirty = renderOne = true;
  show();
  (paused ? ui.resume : ui.pause).focus({ preventScroll: true });
}

function restart(focus = false) {
  G.reset(seed);
  show();
  if (focus) buttons.get('faster').button.focus({ preventScroll: true });
}

ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.restart.onclick = () => restart(true);
ui.reset.onclick = () => {
  tier = Number(picker.value);
  query.set('day', tier);
  history.replaceState(null, '', '?' + query);
  restart(true);
};
ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  tutorial.setStrings(local());
  dirty = true;
  show();
};
ui.sound.onclick = () => {
  audio = !audio;
  if (audio) playCue('good', 'sine');
  dirty = true;
  show();
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    pause(!paused);
    return;
  }
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (event.target.closest?.('select, input') || (event.key === ' ' && event.target.closest?.('button'))) return;
  const control = controls.find(({ key }) => key === event.key);
  if (control && !paused && G.status() === 'playing') {
    event.preventDefault();
    input(control.id);
  }
});

const flight = (S) => {
  const copy = ({ x, h, z, th, v, bank, mode }) => ({ x, h, z, th, v, bank, mode });
  return { ...copy(S), rival: copy(S.rival) };
};
kernel.on((event, action) => {
  dirty = renderOne = true;
  const S = kernel.S;
  if (event === 'step') {
    prev = sample;
    sample = flight(S);
    const now = performance.now();
    stepTime = now;
    lastAction = action.id;
    if (lastAction === 'faster' || lastAction === 'steeper') tutorialCue = lastAction;
    if (audio) {
      const cue = S.events.find(({ k }) => ['home', 'stall', 'landout', 'sunset', 'lift', 'final-glide'].includes(k));
      if (cue) playCue(cue.k === 'home' ? 'won' : ['lift', 'final-glide'].includes(cue.k) ? 'good' : 'miss', 'sine');
    }
  } else {
    prev = sample = flight(S);
    lastAction = null;
    stepTime = -Infinity;
    nextTick = Infinity;
    started = paused = false;
    sceneTime = 0;
    tutorialCue = null;
    newRun = event === 'reset' || S.turn === 0;
  }
});

function flightNote(o, S) {
  if (o.recovering) return t('stalled');
  if (!S.turn) return t('brief');
  if (o.bank) return t(o.vario > 0.3 ? 'climb' : 'weak');
  if (o.netto > 1.15) return t('liftHere');
  if (o.arrival >= 0) return t('clear');
  if (o.clouds.some(({ dx }) => dx > 0 && dx < 1050)) return t('liftAhead');
  return t(o.netto < -0.5 ? 'sink' : 'cruise');
}

function show() {
  if (!dirty) return;
  dirty = false;
  const S = kernel.S;
  const o = R.env.observe(S);
  const L = local();
  const status = G.status();
  const end = status !== 'playing';
  ui.stage.dataset.status = status;
  document.documentElement.lang = lang;
  document.title = L.title;
  $('#mast h1').textContent = L.title;
  $('.goal').textContent = L.goal;
  ui.locale.textContent = L.language;
  ui.pause.textContent = L.pause;
  ui.sound.textContent = audio ? L.mute : L.sound;
  ui.sound.setAttribute('aria-pressed', String(audio));
  ui.resume.textContent = L.resume;
  ui.restart.textContent = ui.reset.textContent = L.restart;
  $('#menu h2').textContent = L.paused;
  flightCard.setAttribute('aria-label', L.controlLabel);
  pickerLabel.textContent = L.preset;
  for (const [i, opt] of options.entries()) opt.textContent = L.tierNames[i];
  if (!paused) picker.value = String(S.day);
  ui.menu.hidden = !paused;
  ui.end.hidden = !end;
  ui.mast.inert = paused || end;
  ui.objects.inert = paused || end;
  ui.objects.hidden = end;
  hints.textContent = L.keyHint;

  const legal = new Set(G.legalActions().map(({ id }) => id));
  for (const [id, { button, title }] of buttons) {
    title.textContent = L.labels[id];
    button.disabled = !legal.has(id);
    const hot = !S.turn ? id === 'faster' : o.netto > 1.15 && !o.bank && o.arrival < 0 ? id === 'steeper' :
      o.bank && (o.vario < 0.32 || o.arrival > 70) && id === 'shallower';
    button.toggleAttribute('data-primary', Boolean(hot && legal.has(id)));
    button.toggleAttribute('data-engaged', lastAction === id);
  }

  distanceText.textContent = L.distance + '  ' + distance(o.distance);
  timeText.textContent = clock(o.timeLeft);
  timeText.setAttribute('aria-label', L.clock + ' ' + timeText.textContent);
  line.setAttribute('aria-label', L.progressLabel);
  meMark.style.left = Math.max(1, Math.min(99, S.x / S.goal * 100)) + '%';
  rivalMark.style.left = Math.max(1, Math.min(99, S.rival.x / S.goal * 100)) + '%';
  rivalMark.hidden = S.rival.mode === 'out';
  finishMark.title = L.gate;
  rivalText.textContent = L.rival + ' · ' + t(o.rival.dx > 0 ? 'rivalAhead' : 'rivalBehind', { value: Math.abs(o.rival.dx) });
  rivalText.hidden = S.rival.mode === 'out';

  const readings = {
    speed: { now: o.airspeed, min: R.V_MIN, max: R.V_MAX, threshold: Math.ceil(R.stallSpeed(o.bank)),
      value: o.airspeed === o.target ? o.airspeed : o.airspeed + ' → ' + o.target, sub: L.units.speed },
    lift: { now: o.netto, min: -8, max: 12, threshold: 0, value: sign(o.netto.toFixed(1)), sub: L.units.lift },
    margin: { now: o.arrival, min: -3000, max: 2000, threshold: 0, value: sign(o.arrival), sub: L.units.height },
    height: { now: o.agl, min: 0, max: R.DAYS[S.day].base, threshold: 0, value: o.agl,
      sub: L.units.height },
  };
  for (const { key, el, label, value, sub } of measures) {
    const reading = readings[key];
    label.textContent = L[key];
    value.textContent = reading.value;
    sub.textContent = reading.sub;
    el.dataset.gaMeterLabel = L[key];
    el.dataset.gaMin = Math.min(reading.min, reading.now);
    el.dataset.gaMax = Math.max(reading.max, reading.now);
    el.dataset.gaThreshold = reading.threshold;
    el.dataset.gaNow = reading.now;
    el.dataset.gaLevel = reading.now < reading.threshold ? 'danger' : 'ok';
  }

  ui.news.hidden = end || paused;
  const note = flightNote(o, S);
  if (ui.news.textContent !== note) ui.news.textContent = note;
  ui.news.dataset.tone = o.recovering ? 'danger' : o.netto > 1.15 ? 'success' : '';
  if (end) {
    const verified = R.env.verify(S);
    const won = status === 'won';
    result.title.textContent = L[S.ending];
    result.cause.dataset.gaCause = won ? '' : S.ending === 'sunset' ? 'clock' : 'height';
    result.cause.textContent = won ? L[verified.metrics.beatRival ? 'homeAhead' : 'homeBehind'] :
      L[S.ending === 'sunset' ? 'sunsetCause' : 'landoutCause'];
    result.recap.textContent = won ? L.finishRecorded : L.best + ' · ' + distance(S.best);
    result.tally.replaceChildren();
    for (const [name, value] of [[L.score, verified.score], [L.stalls, S.stalls]]) {
      element(result.tally, 'span', { class: 'measure' }).textContent = name + ' ' + value;
    }
  }
  if (newRun) {
    tutorial?.start();
    helpAt = 0;
    newRun = false;
  }
  if (tutorialCue && tutorial?.actionApplied(tutorialCue)) helpAt = S.turn;
  tutorialCue = null;
  document.body.classList.toggle('past-tutorial', S.turn > helpAt + 24);
}

function frame(now) {
  const dt = lastFrame ? Math.min(80, now - lastFrame) : 0;
  lastFrame = now;
  if (!paused && !document.hidden) {
    sceneTime += dt;
    if (!fast && started && now >= nextTick && G.status() === 'playing') {
      G.step('wait');
      nextTick = now + R.TICK_MS;
    }
  }
  show();
  if (renderOne || !paused && !reduced.matches && !document.hidden) {
    scene.draw({ S: kernel.S, prev, age: now - stepTime, motion: !reduced.matches, elapsed: sceneTime, action: lastAction });
    renderOne = false;
  }
  requestAnimationFrame(frame);
}

try {
  await Promise.all(languages.map(async (lang) => {
    const reply = await fetch('./i18n/' + lang + '.json');
    if (!reply.ok) throw new Error('Could not load ' + lang);
    table[lang] = await reply.json();
  }));
  scene = createScene($('#flight'), R);
  window.__GA_PERF__ = scene.stats;
  G.reset(seed);
  tutorial = createTutorial({ script: tutorialScript, strings: local(), onReplay: () => restart(true) });
  show();
  scene.draw({ S: kernel.S, prev, age: Infinity, motion: false, elapsed: 0, action: null });
  window.__GA_READY__ = true;
  addEventListener('resize', () => { renderOne = true; });
  reduced.addEventListener('change', () => { renderOne = true; });
  requestAnimationFrame(frame);
} catch (error) {
  ui.news.hidden = false;
  ui.news.textContent = lang === 'en' ? 'The flight deck could not load.' : '飞行界面未能加载。';
  throw error;
}
