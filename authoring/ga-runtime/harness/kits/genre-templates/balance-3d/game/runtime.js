import * as scene from './scene.js';
import { playCue } from './sound.js';
import presentation from './presentation.js';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const engine = window.GAKernel(window.GAME_RULES);
const game = engine.api;
const { config } = engine.def;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const fast = query.has('fast');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
const tables = {};
window.ga = window.__GA__ = game;
window.__GA_READY__ = false;

let paused = false;
let sound = false;
let dirty = true;
let lastFrame;
let presentationOrigin = 0;
let elapsed = 0;
let visibleElapsed = 0;
let actionAt = -1000;
let result = null;
let pending = null;
let shownSize = null;
const log = [];
let layout;
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const palette = Object.fromEntries(roles.map((key) => [key,
  getComputedStyle(document.documentElement).getPropertyValue('--ga-' + key).trim()]));
const format = (name, values = {}) => tables[lang][name].replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
const text = (selector, value) => { $(selector).textContent = value; };
const show = (selector, yes) => { $(selector).hidden = !yes; };

function place(parent, kind, value, className, [x, y]) {
  const el = document.createElement(kind);
  el.className = className;
  el.textContent = value;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  $(parent).append(el);
  return el;
}

function apply(id) {
  if (paused || game.status() !== 'playing') return;
  if (!fast && config.tickMs && engine.S.round >= 2) {
    pending = id;
    dirty = true;
    return;
  }
  const fromKeyboard = document.activeElement?.matches(':focus-visible');
  if (!game.step(id)) return;
  elapsed = 0;
  draw();
  if (fromKeyboard) ($('#objects [data-primary]') ?? $('#objects [data-ga-action="' + id + '"]') ?? $('#restart')).focus();
}

function resize() {
  const width = innerWidth, height = innerHeight, pixelRatio = Math.min(devicePixelRatio, 2);
  if (layout?.width === width && layout?.height === height && layout?.pixelRatio === pixelRatio) return;
  layout = { width, height, pixelRatio, phone: width < 680 };
  scene.resize(layout);
  dirty = true;
}

function updateHud() {
  dirty = false;
  const state = engine.S;
  const status = game.status();
  const playing = status === 'playing';
  const guide = game.phase() === 'opening' && state.turn < 2 && state.bad === 0;
  const targetId = guide ? presentation.opening[state.turn] : null;
  const geometry = scene.points(layout);
  const labels = tables[lang];
  document.title = labels.title;
  document.documentElement.lang = lang;
  stage.dataset.status = status;
  text('#mast h1', labels.title);
  text('.subtitle', labels.subtitle);
  text('.goal', format('goal', state));
  text('#locale', labels.switchLanguage);
  text('#pause', labels.pause);
  text('#sound', sound ? labels.mute : labels.sound);
  $('#sound').setAttribute('aria-pressed', String(sound));
  text('#stats', format('score', { ...state, shown: Math.min(state.round + 1, config.rounds), total: config.rounds }));
  $('#stats').setAttribute('aria-live', 'off');
  const focusedId = document.activeElement?.dataset.gaAction;
  $('#objects').replaceChildren();
  $('#scenery').replaceChildren();
  if (playing) {
    const legal = game.legalActions();
    for (const move of legal) {
      const position = geometry[move.id];
      const button = place('#objects', 'button', labels.controls[move.id], 'ga-button target fixture ' + move.id, position);
      button.type = 'button';
      button.dataset.gaAction = move.id;
      if (!move.idle) button.dataset.gaWorldObject = move.id;
      if (move.id === targetId) {
        button.dataset.primary = '';
        const anchor = scene.promptPoint ? scene.promptPoint(move.id, position, layout) : [position[0], position[1] + 45];
        const note = place('#objects', 'span', labels.prompts[state.turn], 'annotation prompt', anchor);
        note.dataset.gaPrompt = targetId;
      }
      if (config.tickMs && !move.idle) {
        const active = move.i === state.gate;
        button.setAttribute('aria-pressed', String(active));
        if (!active && (pending === move.id || (state.settle && move.i === state.command))) button.dataset.queued = '';
      }
      button.onclick = () => apply(move.id);
      if (move.id === focusedId) button.focus({ preventScroll: true });
    }
    for (const { key, values, point } of scene.readouts(state, geometry, layout, pending)) {
      place('#scenery', 'span', format(key, values), 'annotation readout', point).dataset.readout = key;
    }
  }
  const openingConfirmed = guide && state.turn === 1;
  const feedback = state.notice ? format(state.notice, state) : '';
  text('#news', feedback);
  show('#news', playing && Boolean(feedback));
  const news = $('#news');
  if (openingConfirmed) news.dataset.gaConfirmed = presentation.opening[0];
  else delete news.dataset.gaConfirmed;
  news.dataset.tone = state.ok ? 'success' : 'danger';
  show('#end', !playing);
  show('#menu', paused);
  $('#objects').inert = paused;
  if (!playing) {
    text('#end h2', labels[status]);
    text('#end .recap', format('finalScore', state));
    text('#end [data-ga-cause]', labels[status === 'won' ? 'wonReason' : 'lostReason']);
    text('#restart', labels.restart);
  }
  text('#menu h2', labels.pause);
  text('#resume', labels.resume);
  text('#reset', labels.restart);
}

function draw() {
  resize();
  if (dirty) updateHud();
  scene.paint({
    state: engine.S, status: game.status(), layout, time: reducedMotion.matches ? 0 : visibleElapsed / 1000,
    age: reducedMotion.matches ? 1000 : visibleElapsed - actionAt, result, history: log, pending,
    motion: !reducedMotion.matches,
    fraction: reducedMotion.matches ? 0 : elapsed / (config.tickMs || 1),
  });
}

engine.on((event, move) => {
  dirty = true;
  if (event !== 'step') {
    elapsed = 0;
    visibleElapsed = 0;
    presentationOrigin = performance.now();
    lastFrame = undefined;
    actionAt = -1000;
    result = null;
    pending = null;
    log.length = 0;
    shownSize = engine.S.size ?? null;
    return;
  }
  if (engine.S.notice) {
    actionAt = visibleElapsed;
    result = { id: move.id, ok: engine.S.ok, delta: engine.S.delta, routed: engine.S.routed, size: shownSize };
    log.push({ ...result, seed: log.length });
  }
  shownSize = engine.S.size ?? null;
  if (sound && engine.S.notice) playCue(game.status() === 'won' ? 'won' : engine.S.ok ? 'good' : 'miss');
});

function setPaused(value) {
  if (game.status() !== 'playing' || value === paused) return;
  paused = value;
  dirty = true;
  draw();
  $(value ? '#resume' : '#pause').focus();
}

function restart() {
  paused = false;
  game.reset(seed);
  draw();
  $('#objects [data-primary]')?.focus();
}

function frame(now) {
  const wallDelta = lastFrame === undefined ? 0 : now - lastFrame;
  const dt = Math.min(100, wallDelta);
  lastFrame = now;
  if (!paused && !document.hidden) {
    visibleElapsed = Math.max(0, now - presentationOrigin);
    if (!fast && config.tickMs && game.status() === 'playing' && engine.S.round >= 2) {
      elapsed += dt;
      while (elapsed >= config.tickMs && game.status() === 'playing') {
        const remainder = elapsed - config.tickMs;
        game.step(pending ?? 'wait');
        pending = null;
        elapsed = remainder;
      }
    }
  } else presentationOrigin += wallDelta;
  draw();
  requestAnimationFrame(frame);
}

await Promise.all(['zh-CN', 'en'].map(async (locale) => {
  const response = await fetch('./i18n/' + locale + '.json');
  if (!response.ok) throw new Error('Missing locale ' + locale);
  tables[locale] = await response.json();
}));
await scene.mount($('canvas'), palette);
$('#locale').onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  dirty = true;
  draw();
};
$('#sound').onclick = () => {
  sound = !sound;
  if (sound) playCue('good');
  dirty = true;
};
$('#pause').onclick = () => setPaused(true);
$('#resume').onclick = () => setPaused(false);
$('#reset').onclick = $('#restart').onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setPaused(!paused);
  if (!event.repeat && Object.hasOwn(presentation.keys, event.key)) {
    event.preventDefault();
    apply(presentation.keys[event.key]);
  }
});
game.reset(seed);
draw();
window.__GA_READY__ = true;
requestAnimationFrame(frame);
