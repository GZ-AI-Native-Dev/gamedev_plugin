// Adapted from the shared template shell. The match board replaces the quota HUD.
import { geometry, paint, controls, annotate } from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import { tutorial } from './presentation.js';
import art from './art-settings.js';

const $ = (s) => document.querySelector(s);
const ui = Object.fromEntries(['stage', 'objects', 'scenery', 'settings', 'stats', 'news', 'end', 'menu',
  'pause', 'resume', 'reset', 'restart', 'locale', 'sound', 'you', 'rival', 'end-number', 'hammer',
  'energy', 'rocks'].map((id) => [id, $('#' + id)]));
const canvas = $('canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { config } = kernel.def;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fast = query.has('fast');
const dictionaries = {};
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let sound = false;
let dirty = true;
let layout, guidance, palette;
let effect = null;
let previousStones = [];
let guidePending, guideStep = 0;
let focusAction = false;
let pauseStarted = 0, pausedTotal = 0;

document.documentElement.dataset.pack = art.pack;
window.__GA__ = G;
window.__GA_READY__ = false;

const t = (key, values = {}) => (dictionaries[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
const strings = () => dictionaries[lang];
const node = (tag, className, text, parent) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  parent.append(el);
  return el;
};
function position(el, { x, y, w }) {
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  if (w) el.style.width = w + 'px';
}

function size() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (layout?.w === w && layout?.h === h && layout?.dpr === dpr) return;
  const css = getComputedStyle(document.documentElement);
  const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
  palette = Object.fromEntries(roles.map((role) => [role, css.getPropertyValue('--ga-' + role).trim()]));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  layout = geometry(w, h, dpr);
  dirty = true;
}

function act(id, fromKeyboard) {
  if (paused || G.status() !== 'playing') return;
  focusAction = fromKeyboard;
  if (!G.step(id)) return;
  if (sound) playCue(G.status() === 'won' ? 'won' : kernel.S.ok ? 'good' : 'miss', 'triangle');
  draw(performance.now());
}

function button(action, placement) {
  const { id } = action;
  const el = node('button', 'ga-button target ' + placement.style, null, ui.objects);
  el.type = 'button';
  el.dataset.gaAction = id;
  if (placement.object) el.dataset.gaWorldObject = id;
  const expected = tutorial.steps[guideStep]?.action;
  if (guideStep < 2 && expected === id && (kernel.S.turn === 0 || kernel.S.selected?.id === 'draw-center')) {
    el.dataset.primary = '';
  }
  const symbol = node('span', 'action-mark ' + placement.mark, null, el);
  symbol.setAttribute('aria-hidden', 'true');
  node('span', '', t(placement.label ?? id), el);
  position(el, placement);
  el.onclick = (event) => act(id, event.detail === 0);
}

function paintMeter(el, value, max, key) {
  const bars = el.querySelector('.pips');
  if (bars.children.length !== max) {
    bars.replaceChildren();
    for (let i = 0; i < max; i++) node('i', 'pip', null, bars);
  }
  for (const [i, pip] of Array.from(bars.children).entries()) pip.classList.toggle('filled', i < value);
  el.role = 'meter';
  el.setAttribute('aria-label', t(key));
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', String(max));
  el.setAttribute('aria-valuenow', String(value));
  el.dataset.gaMin = '0';
  el.dataset.gaMax = String(max);
  el.dataset.gaLevel = value === 0 ? 'danger' : 'ok';
  el.dataset.gaMeterLabel = t(key);
}

function draw(now) {
  size();
  const S = kernel.S;
  const status = G.status();
  const live = status === 'playing';
  const time = (paused ? pauseStarted : now) - pausedTotal;
  const age = !effect || fast || reduced.matches ? Infinity : Math.max(0, time - effect.at);
  if (dirty) {
    dirty = false;
    document.documentElement.lang = lang;
    document.title = t('title');
    for (const el of document.querySelectorAll('[data-ga-copy]')) el.textContent = t(el.dataset.gaCopy);
    $('.goal').textContent = t('goal');
    for (const key of ['pause', 'resume', 'locale', 'sound', 'restart', 'reset']) {
      const labels = { locale: 'language', reset: 'restart', sound: sound ? 'mute' : 'sound' };
      ui[key].textContent = t(labels[key] ?? key);
    }
    ui.sound.setAttribute('aria-pressed', String(sound));
    $('#menu h2').textContent = t('paused');
    ui.you.textContent = S.good;
    ui.rival.textContent = S.bad;
    ui['end-number'].textContent = S.round >= config.ends
      ? t('extraEnd', { extra: S.round - config.ends + 1 }) : t('endNumber', { current: S.round + 1 });
    ui.hammer.textContent = t(S.hammer === 0 ? 'hammerYou' : 'hammerRival');
    paintMeter(ui.energy, S.energy, config.stamina, 'sweepMeter');
    paintMeter(ui.rocks, config.stones - S.throws, config.stones, 'rockMeter');
    ui.objects.replaceChildren();
    ui.scenery.replaceChildren();
    ui.objects.setAttribute('aria-label', t('releaseAria'));
    for (const action of G.legalActions()) button(action, controls(S, action, layout));
    annotate(S, layout, (key, className, at) => position(node('span', className, t(key), ui.scenery), at));
    ui.objects.inert = paused || !live;
    ui.stage.dataset.status = status;
    ui.stage.dataset.mode = S.mode;
    const tally = S.ends.at(-1);
    const firstGuide = S.turn === 1 && S.selected?.id === 'draw-center' && guideStep < 2;
    ui.news.textContent = S.notice ? t(S.notice, { points: Math.max(tally?.player ?? 0, tally?.rival ?? 0) }) : '';
    ui.news.hidden = !live || !S.notice || firstGuide;
    ui.news.dataset.tone = S.ok ? 'success' : 'danger';
    const outcome = status === 'won' ? 'win' : status === 'draw' ? 'draw' : 'loss';
    $('#end h2').textContent = t(outcome);
    $('#end [data-ga-cause]').textContent = t(outcome + 'Reason');
    $('#end .recap').textContent = t('recap', S);
    ui.menu.hidden = !paused;
    if (guidePending === 'reset') guidance?.start();
    else if (guidePending && guidance?.actionApplied(guidePending)) guideStep++;
    guidePending = null;
    if (S.turn > 2 && guideStep < 2) guidance?.skip();
    document.body.classList.toggle('past-tutorial', S.turn > 2);
    if (focusAction) {
      const target = ui.objects.querySelector('[data-primary]') ?? ui.objects.querySelector('button');
      target?.focus({ preventScroll: true });
      focusAction = false;
    }
  }
  const resultReady = !live && age >= 720;
  if (ui.end.hidden === resultReady) ui.end.hidden = !resultReady;
  ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
  paint(ctx, { S, layout, palette, time: reduced.matches ? 0 : time / 1000, age, effect, status });
}

kernel.on((event, action) => {
  dirty = true;
  if (event === 'reset' || event === 'restore') {
    effect = null;
    if (event === 'reset') {
      guideStep = 0;
      guidePending = 'reset';
    }
  } else {
    if (tutorial.steps[guideStep]?.action === action.id) guidePending = action.id;
    effect = { at: performance.now() - pausedTotal, id: action.id, before: previousStones };
  }
  previousStones = kernel.S.stones;
});

ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guidance?.setStrings(strings());
  dirty = true;
  draw(performance.now());
};
ui.sound.onclick = () => {
  sound = !sound;
  if (sound) playCue('good', 'triangle');
  dirty = true;
};
function setPause(next) {
  if (G.status() !== 'playing' || paused === next) return;
  const now = performance.now();
  if (next) pauseStarted = now;
  else pausedTotal += now - pauseStarted;
  paused = next;
  dirty = true;
  draw(now);
  (paused ? ui.resume : ui.pause).focus();
}
function restart() {
  paused = false;
  pausedTotal = 0;
  G.reset(seed);
  draw(performance.now());
  ui.objects.querySelector('[data-primary]')?.focus();
}
ui.pause.onclick = () => setPause(true);
ui.resume.onclick = () => setPause(false);
ui.restart.onclick = ui.reset.onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setPause(!paused);
});
function frame(now) { draw(now); requestAnimationFrame(frame); }

try {
  await Promise.all(['en', 'zh-CN'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    dictionaries[locale] = await response.json();
  }));
  G.reset(seed);
  guidance = createTutorial({ script: tutorial, strings: strings(), onReplay: restart });
  draw(performance.now());
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  ui.news.hidden = false;
  ui.news.textContent = error.message;
  throw error;
}
