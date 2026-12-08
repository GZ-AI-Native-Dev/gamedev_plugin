// Breeding scene adapter for the genre template shell. The canvas never advances the rules.
import * as scene from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const ui = Object.fromEntries(['stage', 'objects', 'scenery', 'stats', 'news', 'end', 'menu',
  'pause', 'resume', 'reset', 'restart', 'locale', 'sound', 'tally'].map((id) => [id, $('#' + id)]));
const canvas = $('canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { config } = kernel.def;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const fast = query.has('fast');
const dictionary = {};
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let sound = false;
let dirty = true;
let frameTime = 0;
let pauseStartedAt = 0;
let pausedFor = 0;
let effect = null;
let layout;
let geometry;
let palette;
let guidance;
let guidePending;
let guideFinished = false;
let keyboardAction = null;

window.__GA__ = G;
window.__GA_READY__ = false;

const t = (key, values = {}) => (dictionary[lang]?.[key] ?? key)
  .replace(/\{\s*(\w+)\s*\}/g, (_, name) => values[name] ?? '');
function text(el, value) {
  if (el.textContent !== value) el.textContent = value;
}

function act(id) {
  if (paused || G.status() !== 'playing') return;
  const focus = document.activeElement;
  keyboardAction = focus?.matches(':focus-visible') && focus.dataset.gaAction === id ? id : null;
  if (!G.step(id)) return;
  if (sound) playCue(G.status() === 'won' ? 'won' : kernel.S.events.some((e) => e.kind === 'reject' || e.kind === 'late') ?
    'miss' : 'good', document.documentElement.dataset.pack === 'cozy-pixel' ? 'square' : 'triangle');
  draw(frameTime);
}

const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
function size() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (layout?.w === w && layout?.h === h && layout?.dpr === dpr) return;
  const style = getComputedStyle(document.documentElement);
  palette = Object.fromEntries(roles.map((key) => [key, style.getPropertyValue('--ga-' + key).trim()]));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  layout = { w, h, dpr };
  dirty = true;
}

function tutorialTarget(id) {
  const action = ui.objects.querySelector(`[data-ga-action="${CSS.escape(id)}"]`);
  if (!action?.getClientRects().length) return null;
  const rect = action.getBoundingClientRect();
  if (innerWidth >= 680) return rect;
  // A short band across the cradle places the shared prompt above the specimen
  // rather than across the adjacent parent on narrow playfields.
  const { top, left, right } = rect;
  return { top, left, right, bottom: top + Math.min(rect.height, 46) };
}

function tutorialStrings() {
  return { ...dictionary[lang], goal: t('goal', { orders: kernel.S.plan.length }) };
}

function update() {
  const S = kernel.S;
  const observed = kernel.def.env.observe(S);
  const status = G.status();
  const won = status === 'won';
  document.documentElement.lang = lang;
  document.title = t('title');
  text($('#mast h1'), t('title'));
  text($('.goal'), t('goal', observed));
  text(ui.pause, t('pause'));
  text(ui.locale, t('language'));
  text(ui.sound, t(sound ? 'mute' : 'sound'));
  ui.sound.setAttribute('aria-pressed', String(sound));
  text($('#menu h2'), t('paused'));
  text(ui.resume, t('resume'));
  text(ui.reset, t('restart'));
  text(ui.restart, t('restart'));
  ui.objects.replaceChildren();
  ui.scenery.replaceChildren();
  ui.stats.replaceChildren();
  geometry = scene.view({
    ui, S, observed, t, locale: dictionary[lang], art: presentation.art, palette, config, status,
    legal: new Set(G.legalActions().map(({ id }) => id)), act,
  });
  ui.objects.inert = paused || status !== 'playing';
  ui.scenery.inert = paused || status !== 'playing';
  ui.end.hidden = status === 'playing';
  ui.menu.hidden = !paused;
  ui.stage.dataset.status = status;
  if (status !== 'playing') {
    text($('#end h2'), t(won ? 'win' : 'loss'));
    const cause = $('#end [data-ga-cause]');
    cause.dataset.gaCause = won ? '' : { late: 'deadline', line: 'line', strikes: 'strikes' }[S.lost];
    text(cause, t(won ? 'winReason' : S.lost));
    text($('#end .recap'), t('orderCount', observed));
    scene.drawResult(ui.tally, S, t);
  }

  if (guidePending === 'reset') guidance?.start();
  else if (guidePending) {
    if (guidance?.actionApplied(guidePending) && guidePending === 'cross-1') guideFinished = true;
  }
  guidePending = null;
  if (!guideFinished && (S.oi > 0 || S.turn > 2)) {
    guideFinished = true;
    guidance?.skip();
  }
  document.body.classList.toggle('past-tutorial', guideFinished && S.turn > 2);
  if (keyboardAction) {
    const from = keyboardAction;
    keyboardAction = null;
    const next = from.startsWith('pick-') && observed.selected >= 0 ? ui.objects.querySelector('[data-ga-action^="cross-"]') :
      ui.objects.querySelector('[data-primary], [data-ga-action^="pick-"]');
    (next || (status === 'playing' ? ui.pause : ui.restart)).focus({ preventScroll: true });
  }
}

function draw(now) {
  size();
  if (dirty) {
    dirty = false;
    update();
  }
  const { w, h, dpr } = layout;
  const time = Math.max(0, (paused ? pauseStartedAt : now) - pausedFor);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scene.paint(ctx, { geometry, palette, w, h, dpr, art: presentation.art,
    time: reducedMotion.matches ? 0 : time / 1000,
    age: !effect || fast || reducedMotion.matches ? 1200 : time - effect.at, effect });
}

kernel.on((event, action) => {
  dirty = true;
  if (event === 'reset' || event === 'restore') {
    paused = false;
    pausedFor = 0;
    effect = null;
    if (event === 'reset') {
      guideFinished = false;
      guidePending = 'reset';
    } else {
      guideFinished = kernel.S.turn > 0;
      if (guideFinished) guidance?.skip();
      else guidePending = 'reset';
    }
  } else {
    guidePending = action.id;
    effect = { at: performance.now() - pausedFor, events: kernel.S.events };
  }
});

ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guidance?.setStrings(tutorialStrings());
  dirty = true;
  draw(frameTime);
};
ui.sound.onclick = () => {
  sound = !sound;
  if (sound) playCue('good', 'triangle');
  dirty = true;
};
function pause(next) {
  if (G.status() !== 'playing' || next === paused) return;
  const now = performance.now();
  if (next) pauseStartedAt = now;
  else pausedFor += now - pauseStartedAt;
  paused = next;
  dirty = true;
  draw(frameTime);
  (paused ? ui.resume : ui.pause).focus();
}
function restart() {
  G.reset(seed);
  draw(frameTime);
  ui.objects.querySelector('[data-ga-action="pick-0"]')?.focus();
}
ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.restart.onclick = ui.reset.onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pause(!paused);
});
document.fonts.ready.then(() => { dirty = true; });

function frame(now) {
  frameTime = now;
  draw(now);
  requestAnimationFrame(frame);
}

try {
  await Promise.all(['en', 'zh-CN'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    dictionary[locale] = await response.json();
  }));
  G.reset(seed);
  guidance = createTutorial({ script: presentation.tutorial, strings: tutorialStrings(), targetFor: tutorialTarget, onReplay: restart });
  draw(performance.now());
  performance.mark('ga:first-playable-frame');
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  text(ui.news, error.message);
  throw error;
}
