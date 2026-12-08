import { mountScene } from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const game = window.GAKernel(window.GAME_RULES);
const G = game.api;
const { config } = game.def;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const fast = query.has('fast');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stage = $('#stage');
const objects = $('#objects');
const news = $('#news');
const scene = mountScene($('canvas'), presentation);
const locales = {};
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let muted = true;
let tutorial;
let pendingTutorial;
let layout;
let dirty = true;
let elapsed = 0;
let time = Date.now() / 1000;
let sinceContact = Infinity;
let lastFrame;
let lastRound;
let currentCue;
let refocus = false;

const recoveryMs = 1250;
const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const t = (key, values = {}) => locales[lang][key].replace(/\{(\w+)\}/g, (_, field) => values[field] ?? '');
const wave = { lantern: 'triangle', camera: 'sine', relay: 'square' }[presentation.device];
const offset = (S) => S.tick - S.cue.lead;
const canMove = () => G.status() === 'playing' && !paused;
const tutorialStrings = () => ({ ...locales[lang], goal: t('goal', game.S) });

window.__GA__ = G;
window.__GA_READY__ = false;
window.__GA_ART_STAGE__ = scene.stage;
window.__GA_LIFE__ = () => ({ actors: [{
  id: 'instrument', action: game.S.last, revision: game.S.round,
  state: sinceContact < recoveryMs ? (game.S.ok ? 'contact' : 'miss') : 'idle',
}] });

function place(tag, value, className, geometries, parent = objects) {
  const el = document.createElement(tag);
  el.className = className;
  el.style.left = geometries.x + 'px';
  el.style.top = geometries.y + 'px';
  text(el, value);
  parent.append(el);
  return el;
}

function interact(id) {
  if (!canMove()) return;
  refocus = document.activeElement?.matches(':focus-visible') && Boolean(document.activeElement.dataset.gaAction);
  if (G.step(id)) elapsed = 0;
  draw();
}

function makeControls() {
  const positions = layout;
  const focus = document.activeElement?.dataset.gaAction;
  objects.replaceChildren();
  if (G.status() !== 'playing') {
    if (focus || refocus) $('#restart').focus({ preventScroll: true });
    refocus = false;
    return;
  }
  for (const move of G.legalActions()) {
    const point = move.idle ? positions.wait : positions.control;
    const button = place('button', t(move.idle ? 'wait' : 'act'), 'ga-button target ' + (move.idle ? 'idle' : 'contact'), point);
    button.type = 'button';
    button.dataset.gaAction = move.id;
    button.dataset.gaWorldObject = move.id;
    if (!move.idle) {
      button.dataset.primary = '';
      button.setAttribute('aria-keyshortcuts', 'Space');
    }
    button.onclick = () => interact(move.id);
    if (move.id === focus || (!move.idle && refocus)) button.focus({ preventScroll: true });
  }
  refocus = false;
}

function formatHud(S, status) {
  const score = t('score', S);
  text($('#mast h1'), t('title'));
  document.title = t('title');
  document.documentElement.lang = lang;
  text($('.subtitle'), t('subtitle'));
  text($('.goal'), t('goal'));
  text($('#score'), score);
  text($('#streak'), t('streak', S));
  text($('#round'), t('round', { round: Math.min(S.round + 1, config.rounds), total: config.rounds }));
  text($('#pace'), status === 'playing' && G.phase() === 'finale' ? t('finale') : '');
  text($('#locale'), t('language'));
  text($('#sound'), t(muted ? 'sound' : 'mute'));
  $('#sound').setAttribute('aria-pressed', String(!muted));
  text($('#pause'), t('pause'));
  text($('#resume'), t('resume'));
  text($('#reset'), t('restart'));
  text($('#restart'), t('restart'));
  text($('#menu h2'), t('paused'));
  const win = status === 'won';
  text($('#end h2'), t(win ? 'win' : 'loss'));
  text($('#end [data-ga-cause]'), t(win ? 'winReason' : 'lossReason', S));
  text($('#end .recap'), score);
  for (const key of ['points', 'best', 'perfects', 'reportMisses']) text($('#end .' + key), t(key, S));
}

function draw() {
  const nextLayout = scene.resize();
  if (layout !== nextLayout) {
    layout = nextLayout;
    dirty = true;
  }
  const S = game.S;
  const status = G.status();
  const playing = status === 'playing';
  const delta = offset(S);
  const active = Math.abs(delta) <= S.cue.half;
  if (dirty) {
    dirty = false;
    stage.dataset.status = status;
    $('#end').hidden = playing;
    $('#menu').hidden = !paused;
    $('#pause').disabled = !playing;
    objects.inert = paused || !playing;
    formatHud(S, status);
    makeControls();
    if (!playing) scene.paintReceipt(receiptCanvas, S);
    if (pendingTutorial === 'reset') tutorial?.start();
    else if (pendingTutorial) tutorial?.actionApplied(pendingTutorial);
    pendingTutorial = null;
  }
  const signal = $('#signal');
  signal.style.left = layout.control.x + 'px';
  signal.style.top = layout.signal + 'px';
  signal.dataset.phase = active ? 'ready' : delta < 0 ? 'hold' : 'passed';
  text(signal, t(signal.dataset.phase));
  signal.hidden = !playing || S.round < 2;
  const feedback = currentCue && playing && S.round >= 2 &&
    (sinceContact < recoveryMs || fast || reduced.matches);
  news.hidden = !feedback;
  if (feedback) {
    text(news, t(currentCue.notice));
    news.dataset.tone = currentCue.ok ? 'success' : 'danger';
  }
  scene.paint({ S, config, status, age: sinceContact, recovering: sinceContact < recoveryMs,
    receipt: currentCue, time, reduced: reduced.matches,
    fraction: !fast && !paused && !reduced.matches && S.round >= 2 ? elapsed / config.tickMs : 0,
  });
}

game.on((event, move) => {
  if (event !== 'step') {
    dirty = true;
    elapsed = 0;
    sinceContact = Infinity;
    lastRound = game.S.round;
    currentCue = null;
    pendingTutorial = event === 'reset' ? 'reset' : null;
    return;
  }
  const S = game.S;
  if (S.round === lastRound) return;
  lastRound = S.round;
  dirty = true;
  elapsed = 0;
  sinceContact = 0;
  currentCue = { ...S.history.at(-1), notice: S.notice };
  if (S.round <= 2) {
    pendingTutorial = move.idle ? null : move.id;
    if (move.idle) tutorial?.skip();
  }
  if (!muted) playCue(G.status() === 'won' ? 'won' : S.ok ? 'good' : 'miss', wave);
});

function pause(value) {
  if (G.status() !== 'playing' || value === paused) return;
  paused = value;
  dirty = true;
  draw();
  $(paused ? '#resume' : '#pause').focus({ preventScroll: true });
}

function restart() {
  paused = false;
  G.reset(seed);
  refocus = true;
  draw();
}

function frame(now) {
  const dt = lastFrame === undefined ? 0 : Math.min(100, now - lastFrame);
  lastFrame = now;
  if (!paused && !document.hidden) {
    time = (Date.now() % 256000) / 1000;
    sinceContact += dt;
    if (!fast && G.status() === 'playing' && game.S.round >= 2 && sinceContact >= recoveryMs) {
      elapsed += Math.min(dt, sinceContact - recoveryMs);
      while (elapsed >= config.tickMs && G.status() === 'playing') {
        const round = game.S.round;
        elapsed -= config.tickMs;
        G.step('wait');
        if (game.S.round !== round) break;
      }
    }
  }
  draw();
  requestAnimationFrame(frame);
}

await Promise.all(['en', 'zh-CN'].map(async (locale) => {
  const res = await fetch('./i18n/' + locale + '.json');
  if (!res.ok) throw new Error('Locale could not load: ' + locale);
  locales[locale] = await res.json();
}));

const receiptCanvas = document.createElement('canvas');
receiptCanvas.setAttribute('aria-hidden', 'true');
$('#tally').before(receiptCanvas);
const stats = $('#stats');
for (const id of ['score', 'streak', 'round', 'pace']) {
  const span = document.createElement('span');
  span.id = id;
  span.className = 'measure';
  if (id === 'score') span.dataset.gaMeter = 'good';
  stats.append(span);
}
for (const id of ['points', 'best', 'perfects', 'reportMisses']) {
  const span = document.createElement('span');
  span.className = id;
  $('#tally').append(span);
}
const signal = document.createElement('div');
signal.id = 'signal';
signal.className = 'annotation';
$('#scenery').append(signal);

$('#locale').onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  tutorial.setStrings(tutorialStrings());
  dirty = true;
  draw();
};
$('#sound').onclick = () => {
  muted = !muted;
  if (!muted) playCue('good', wave);
  dirty = true;
  draw();
};
$('#pause').onclick = () => pause(true);
$('#resume').onclick = () => pause(false);
$('#restart').onclick = $('#reset').onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pause(!paused);
  if (event.code !== 'Space' || !canMove() || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('button:not(.contact)')) return;
  event.preventDefault();
  if (!event.repeat) interact(G.legalActions().find(({ idle }) => !idle).id);
});
G.reset(seed);
tutorial = createTutorial({ script: presentation.tutorial, strings: tutorialStrings(), onReplay: restart });
draw();
await document.fonts.ready;
performance.mark('ga:first-playable-frame');
window.__GA_READY__ = true;
requestAnimationFrame(frame);
