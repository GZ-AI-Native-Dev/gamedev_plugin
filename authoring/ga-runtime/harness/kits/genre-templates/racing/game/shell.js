import * as scene from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const ui = Object.fromEntries(['stage', 'objects', 'scenery', 'settings', 'stats', 'news', 'end', 'menu',
  'pause', 'resume', 'reset', 'restart', 'locale', 'sound'].map((id) => [id, $('#' + id)]));
const canvas = $('canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { config } = kernel.def;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const dictionary = {};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let sound = false;
let dirty = true;
let lastTime = 0;
let sceneStartedAt = 0;
let pauseStartedAt = 0;
let pausedFor = 0;
let actionTime = -10000;
let effect = null;
let layout;
let palette;
let lastFocus;
let guidance;
let guideStep = 0;
let guidePending = null;

window.__GA__ = G;
window.__GA_READY__ = false;
const t = (key, values = {}) => (dictionary[lang]?.[key] ?? key).replace(/\{\s*(\w+)\s*\}/g, (_, name) => values[name] ?? '');
const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const set = (el, attrs) => {
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
};
const position = (el, { x, y, w }) => {
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  if (w) el.style.width = w + 'px';
  return el;
};
function item(parent, tag, value, attrs, where) {
  const el = set(document.createElement(tag), attrs);
  if (value) el.textContent = value;
  if (where) position(el, where);
  parent.append(el);
  return el;
}

function act(id) {
  if (paused || G.status() !== 'playing') return;
  const focus = document.activeElement;
  lastFocus = focus?.matches(':focus-visible') && focus.dataset.gaAction === id;
  if (!G.step(id)) return;
  if (sound) {
    const status = G.status();
    playCue(status === 'won' ? 'won' : status === 'lost' || !kernel.S.ok ? 'miss' : 'good', palette.wave);
  }
  draw(Math.max(lastTime, actionTime));
}
function button(id, label, where, opts = {}) {
  const mark = { 'data-ga-action': id, class: 'ga-button target ' + (opts.style || ''), type: 'button' };
  if (opts.object !== false) mark['data-ga-world-object'] = id;
  if (opts.hot) mark['data-primary'] = '';
  if (opts.label) mark['aria-label'] = opts.label;
  if (opts.key) mark['aria-keyshortcuts'] = opts.key;
  const el = item(ui.objects, 'button', '', mark, where);
  if (opts.symbol) item(el, 'span', opts.symbol, { 'aria-hidden': 'true', class: 'symbol' });
  item(el, 'span', label, {});
  el.onclick = () => act(id);
  return el;
}
function label(value, where, opts = {}) {
  return item(ui.scenery, 'div', value, { class: 'annotation ' + (opts.style || ''), ...opts.attrs }, where);
}
function stat(value, opts = {}) {
  return item(ui.stats, 'span', value, { class: 'measure ' + (opts.style || '') });
}
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
function size() {
  const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
  if (layout?.w === w && layout?.h === h && layout?.dpr === dpr) return;
  const style = getComputedStyle(document.documentElement);
  palette = Object.fromEntries(roles.map((key) => [key, style.getPropertyValue('--ga-' + key).trim()]));
  palette.pack = style.getPropertyValue('--ga-pack').trim();
  palette.wave = style.getPropertyValue('--cue-wave').trim() || 'triangle';
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  layout = { w, h, dpr, phone: w < 680 };
  dirty = true;
}

function draw(now) {
  size();
  if (dirty) {
    dirty = false;
    document.documentElement.lang = lang;
    document.title = t('title');
    const S = kernel.S;
    const locale = dictionary[lang];
    const status = G.status();
    text($('#mast .site'), t('subtitle'));
    text($('#mast h1'), t('title'));
    text($('.goal'), t('goal', S));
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
    const tutorial = S.turn < 2 && guideStep < 2;
    scene.view({ S, config, layout, status, t, locale, tutorial, button, label, stat,
      legal: new Set(G.legalActions().map(({ id }) => id)) });
    ui.objects.inert = paused || status !== 'playing';
    ui.end.hidden = status === 'playing';
    ui.menu.hidden = !paused;
    ui.stage.dataset.status = status;
    const notice = S.notice ? t(S.notice, {
      time: ((S.notice === 'slid' ? S.lastPenalty : S.lastCost) / 1000).toFixed(2),
    }) : '';
    text(ui.news, notice);
    ui.news.hidden = !notice || status !== 'playing';
    ui.news.dataset.tone = S.notice && !S.ok ? 'danger' : 'success';
    const won = status === 'won';
    text($('#end h2'), t(won ? 'win' : 'loss'));
    const cause = $('#end [data-ga-cause]');
    cause.dataset.gaCause = won ? '' : 'clock';
    text(cause, t(won ? 'winReason' : 'lossReason', S));
    text($('#end .recap'), t('recap', S));
    if (status !== 'playing') {
      const tally = $('#tally');
      tally.replaceChildren();
      item(tally, 'span', t('cleanCount', S), { class: 'measure' });
      item(tally, 'span', t('slideCount', S), { class: 'measure' });
    }
    if (guidePending === 'reset') guidance?.start();
    else if (guidePending === 'skip') guidance?.skip();
    else if (guidePending) {
      if (guidance?.actionApplied(guidePending)) guideStep++;
    }
    guidePending = null;
    document.body.classList.toggle('past-tutorial', S.turn > 2);
    if (lastFocus) {
      const target = ui.objects.querySelector('[data-primary]') || ui.objects.querySelector('button');
      (target || ui.restart).focus({ preventScroll: true });
      lastFocus = false;
    }
  }
  const { dpr } = layout;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scene.paint(ctx, {
    S: kernel.S, config, p: palette, layout, locale: dictionary[lang],
    time: reducedMotion.matches ? 0 : Math.max(0, (paused ? pauseStartedAt : now) - sceneStartedAt - pausedFor) / 1000,
    motion: !reducedMotion.matches, status: G.status(), effect,
    age: reducedMotion.matches ? 1200 : Math.max(0, now - actionTime),
  });

}

kernel.on((event, action) => {
  dirty = true;
  if (event === 'reset' || event === 'restore') {
    if (event === 'reset') {
      guideStep = 0;
      guidePending = 'reset';
    }
    sceneStartedAt = performance.now();
    pausedFor = 0;
    effect = null;
    actionTime = -10000;
  } else {
    const S = kernel.S;
    const step = presentation.tutorial.steps[guideStep];
    if (step && S.ok && step.action === action.id) guidePending = action.id;
    else if (step) {
      guideStep = presentation.tutorial.steps.length;
      guidePending = 'skip';
    }
    effect = { id: action.id, good: S.ok };
    actionTime = performance.now();
  }
});

ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guidance?.setStrings(tutorialStrings());
  dirty = true;
  draw(lastTime);
};
ui.sound.onclick = () => {
  sound = !sound;
  if (sound) playCue('good', palette.wave);
  dirty = true;
};
function pause(next) {
  if (G.status() !== 'playing') return;
  const now = performance.now();
  if (next) pauseStartedAt = now;
  else pausedFor += now - pauseStartedAt;
  paused = next;
  dirty = true;
  draw(lastTime);
  (paused ? ui.resume : ui.pause).focus();
}
function restart() {
  paused = false;
  G.reset(seed);
  draw(lastTime);
  ui.objects.querySelector('[data-primary]')?.focus();
}
ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.restart.onclick = ui.reset.onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pause(!paused);
  const move = presentation.keys[event.key];
  if (!event.repeat && move && G.legalActions().some(({ id }) => id === move)) {
    event.preventDefault();
    act(move);
  }
});

function frame(now) {
  lastTime = now;
  draw(now);
  requestAnimationFrame(frame);
}

function tutorialStrings() {
  return { ...dictionary[lang], goal: t('goal', kernel.S) };
}

try {
  for (const locale of ['en', 'zh-CN']) {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    dictionary[locale] = await response.json();
  }
  await document.fonts.ready;
  G.reset(seed);
  guidance = createTutorial({ script: presentation.tutorial, strings: tutorialStrings(), onReplay: restart });
  const help = $('.ga-tutorial');
  // The on-screen coach copy also serves as the status announcement.
  help.querySelector('.ga-tutorial__live').remove();
  for (const message of help.querySelectorAll('.ga-tutorial__prompt, .ga-tutorial__confirmed')) {
    message.setAttribute('role', 'status');
  }
  draw(0);
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  ui.news.textContent = error.message;
  throw error;
}
