// The shared 2D shell's canvas, action, settings and result lifecycle, adapted for two-phase shifts.
import { createRuntime } from './env-runtime.mjs';
import * as scene from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const rules = window.GAME_RULES;
const { config } = rules;
let kernel;
const { manifest, theme } = presentation;
const identity = { id: manifest.id, version: manifest.version };
const runtime = createRuntime(manifest, identity, (definition) => (kernel = window.GAKernel(definition)), rules);
const G = { ...runtime.api, reset: (seed) => { runtime.reset(seed); }, env: runtime };
window.__GA__ = G;
window.__GA_READY__ = false;

const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const canvas = $('#scape');
const trend = $('#trend');
const ctx = canvas.getContext('2d', { alpha: false });
const chart = trend.getContext('2d');
const objects = $('#objects');
const stage = $('#stage');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const style = getComputedStyle(document.documentElement);
const palette = Object.fromEntries(roles.map((key) => [key, style.getPropertyValue('--ga-' + key).trim()]));
function luminance(color) {
  const components = color.slice(1).match(/../g).map((hex) => parseInt(hex, 16) / 255);
  const weights = [0.2126, 0.7152, 0.0722];
  return components.reduce((sum, component, i) => sum + weights[i] *
    (component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4), 0);
}
function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
document.documentElement.toggleAttribute('data-light-page-ink', contrast(palette.surface, palette.sky) > contrast(palette.ink, palette.sky));
const tables = {};
let lang = query.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
let sound = false;
let paused = false;
let dirty = true;
let actionAt = -1000;
let pausedAt = 0;
let pausedFor = 0;
let guidance;
let pending = null;
let actionId = '';
let keyboardFocus = false;
let layout;

const t = (key, values = {}) => tables[lang][key].replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
const number = (value) => Number(value.toFixed(2)).toString();
const signed = (value) => value > 0 ? '+' + number(value) : number(value).replace('-', '−');
const set = (selector, value) => { $(selector).textContent = value; };
const put = (parent, name, value, className) => {
  const element = document.createElement(name);
  element.textContent = value;
  if (className) element.className = className;
  parent.append(element);
  return element;
};
const inBand = (reading, S) => Math.abs(reading - config.dynamics.target) <= S.tolerance + 1e-9;

function act(id) {
  if (paused || G.status() !== 'playing') return;
  keyboardFocus = document.activeElement?.matches(':focus-visible') &&
    Boolean(document.activeElement.closest('#objects'));
  if (!G.step(id)) return;
  if (sound) {
    const failed = G.status() === 'lost' || kernel.S.events.some(({ kind }) => kind === 'broken');
    playCue(G.status() === 'won' ? 'won' : failed ? 'miss' : 'good', theme.texture === 'pixel' ? 'square' : 'triangle');
  }
}

function control(action, primary) {
  const id = action.id;
  const label = tables[lang].controls[id];
  const button = put(objects, 'button', '', 'ga-button target');
  button.type = 'button';
  button.dataset.gaAction = button.dataset.gaWorldObject = id;
  if (primary) button.dataset.primary = '';
  const isOrder = Object.hasOwn(rules.moves, id);
  const symbol = isOrder ? (rules.moves[id] < 0 ? '◀' : rules.moves[id] > 0 ? '▶' : '◆') :
    ({ 'say-tighten': '↑', 'say-steady': '→', 'say-ease': '↓', 'no-comment': '○' })[id];
  put(button, 'span', symbol, 'symbol').setAttribute('aria-hidden', 'true');
  put(button, 'span', label);
  button.addEventListener('click', () => act(id));
}

function gauge(key, label, value, target, limit, danger, kind) {
  const gauge = $(key);
  gauge.replaceChildren();
  gauge.dataset.gaMeter = kind;
  gauge.dataset.gaMeterLabel = label;
  gauge.dataset.gaLevel = danger ? 'danger' : 'ok';
  gauge.dataset.gaThreshold = limit;
  gauge.dataset.gaFail = kind === 'trust' ? 'below' : 'above';
  put(gauge, 'span', label, 'gauge-name');
  put(gauge, 'strong', number(value), 'gauge-value');
  put(gauge, 'span', target, 'gauge-target');
}

function drawQueue(S) {
  const maxDelay = config.dynamics.lag.at(-1).turns;
  const slots = $('#orders');
  slots.replaceChildren();
  for (let i = maxDelay; i >= 0; i--) {
    const order = S.orders.find(({ period }) => period === S.period - i);
    const chip = put(slots, 'span', order ? signed(order.move) : t('emptySlot'), 'queue-chip');
    if (order) {
      chip.dataset.timing = config.dynamics.lag.some(({ turns }) => turns === i) ? 'arriving' : i === 0 ? 'new' : 'waiting';
      chip.title = t('period', { period: order.period, periods: S.periods });
    }
  }
  set('#queue-title', t('pipeline'));
  $('#queue-title').title = t('pipelineHelp');
  const lastSignal = S.promise ?? (S.stage === 'press' ? S.lastGuidance : null);
  set('#promise', lastSignal ? t('promise', { direction: t(lastSignal) }) : t('noPromise'));
}

function render() {
  const S = kernel.S;
  if (!S) return;
  const { target, reviewTurns } = config.dynamics;
  const status = G.status();
  const live = status === 'playing';
  const language = tables[lang];
  document.documentElement.lang = lang;
  document.title = language.title;
  set('#mast h1', language.title);
  set('.goal', t('goal'));
  set('#locale', t('language'));
  set('#sound', t(sound ? 'mute' : 'sound'));
  $('#sound').setAttribute('aria-pressed', String(sound));
  set('#pause', t('pause'));
  set('#pause-title', t('paused'));
  set('#resume', t('resume'));
  set('#reset', t('restart'));
  set('#site-name', t('site'));
  set('#period', t('period', S));
  set('#notice', t('notice'));
  set('#incident', language.news[S.news]);

  const strain = rules.strain(S.activity);
  gauge('#heat', t('reading'), S.reading, t('target', { low: number(target - S.tolerance),
    high: number(target + S.tolerance) }), target + S.tolerance, !inBand(S.reading, S), 'reading');
  gauge('#load', t('strain'), strain, t('strainCap', { strainCap: number(S.strainCap) }), S.strainCap, strain > S.strainCap, 'strain');
  gauge('#trust', t('trust'), S.credibility, t('trustFloor', S), S.trustFloor, S.credibility < S.trustFloor, 'trust');
  const forecast = S.review ?? rules.forecast(S);
  set('#forecast-title', t('forecast', { turns: reviewTurns }));
  set('#forecast-values', number(forecast.reading) + ' / ' + number(forecast.strain));
  $('#forecast-values').title = t('reading') + ' / ' + t('strain');
  $('#forecast-values').dataset.tone = !inBand(forecast.reading, S) || forecast.strain > S.strainCap ? 'danger' : 'safe';
  set('#forecast-hint', t('forecastHint'));

  set('#instruction', t(S.stage));
  set('#instrument-name', t('instrument'));
  set('#instrument-value', number(S.instrument));
  const trustEvent = S.events.find(({ kind }) => ['kept', 'broken', 'surprise'].includes(kind));
  const feedback = trustEvent ? t(trustEvent.kind, { points: Math.abs(config.guidance.promiseTrust[trustEvent.kind]) }) :
    S.turn === 0 ? ' ' : t(S.stage === 'press' ? 'order' : 'settled', { instrument: number(S.instrument), reading: number(S.reading) });
  set('#feedback', feedback);
  $('#feedback').dataset.tone = trustEvent?.kind === 'broken' ? 'danger' : '';
  drawQueue(S);

  objects.replaceChildren();
  const hinted = S.turn === 0 ? presentation.tutorial.steps[0].action : S.turn === 1 ? presentation.tutorial.steps[1].action : null;
  for (const action of G.legalActions()) control(action, action.id === hinted);
  stage.dataset.status = status;
  $('#station').inert = paused || !live;
  $('#pause').disabled = !live;
  $('#end').hidden = live;
  $('#menu').hidden = !paused;
  if (!live) {
    const result = rules.env.verify(S);
    set('#result-title', t(status === 'won' ? 'success' : 'failure'));
    set('#end [data-ga-cause]', t(S.cause === 'trust' ? 'trustLoss' : S.cause));
    $('#end [data-ga-cause]').dataset.gaCause = ['strain', 'shutdown'].includes(S.cause) ? 'strain' :
      ['trust', 'doubt'].includes(S.cause) ? 'trust' : 'reading';
    set('#end .recap', t('final') + ' · ' + number(S.reading) + (S.review ? ' → ' + number(S.review.reading) : ''));
    set('#restart', t('restart'));
    set('#tally', t('score', { score: number(result.score) }));
  }

  if (pending === 'reset') guidance?.start();
  else if (pending === 'restore') guidance?.skip();
  else if (pending && !guidance?.actionApplied(pending)) guidance?.skip();
  pending = null;
  document.body.classList.toggle('past-tutorial', S.turn >= 3);
  if (keyboardFocus) {
    const focus = objects.querySelector('[data-primary]') ?? objects.querySelector('button') ?? $('#restart');
    focus.focus({ preventScroll: true });
    keyboardFocus = false;
  }
  drawTrend(S, forecast);
}

function fit(canvas, context, pixelRatio) {
  const { clientWidth: w, clientHeight: h } = canvas;
  const width = Math.max(1, Math.round(w * pixelRatio));
  const height = Math.max(1, Math.round(h * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  return { w, h };
}

function drawTrend(S, forecast) {
  const { w, h } = fit(trend, chart, Math.min(2, devicePixelRatio || 1));
  scene.trend(chart, { history: S.history, forecast, target: config.dynamics.target,
    tolerance: S.tolerance, total: S.periods, reviewTurns: config.dynamics.reviewTurns, p: palette, w, h });
}

function frame(now) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  if (layout?.w !== w || layout?.h !== h || layout?.ratio !== ratio) {
    layout = { ...fit(canvas, ctx, ratio), ratio };
    dirty = true;
  }
  if (dirty) { dirty = false; render(); }
  const time = paused ? pausedAt : now;
  const age = motion.matches ? Infinity : time - actionAt;
  scene.paint(ctx, { S: kernel.S, config, theme, p: palette, ...layout,
    time: motion.matches ? 0 : (time - pausedFor) / 1000, age, actionId, reducedMotion: motion.matches });
  requestAnimationFrame(frame);
}

kernel.on((event, action) => {
  dirty = true;
  if (event === 'reset' || event === 'restore') {
    pending = event;
    actionId = '';
    actionAt = -1000;
    if (event === 'reset') paused = false;
  } else {
    actionId = action.id === '@env-step' ? kernel.S.lastAction : action.id;
    pending = actionId;
    actionAt = performance.now();
  }
});

function pause(next) {
  if (G.status() !== 'playing') return;
  const now = performance.now();
  if (next) pausedAt = now;
  else {
    pausedFor += now - pausedAt;
    actionAt += now - pausedAt;
  }
  paused = next;
  render();
  (paused ? $('#resume') : $('#pause')).focus();
}
function restart() {
  paused = false;
  pausedFor = 0;
  G.reset(seed);
  render();
  objects.querySelector('[data-primary]')?.focus({ preventScroll: true });
}
$('#pause').onclick = () => pause(true);
$('#resume').onclick = () => pause(false);
$('#restart').onclick = $('#reset').onclick = restart;
$('#locale').onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  render();
  guidance?.setStrings(tables[lang]);
};
$('#sound').onclick = () => {
  sound = !sound;
  if (sound) playCue('good', theme.texture === 'pixel' ? 'square' : 'triangle');
  render();
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.repeat) pause(!paused);
});

try {
  await Promise.all(['en', 'zh-CN'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    tables[locale] = await response.json();
  }));
  G.reset(seed);
  render();
  guidance = createTutorial({ script: presentation.tutorial, strings: tables[lang], onReplay: restart });
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  $('#incident').textContent = error.message;
  throw error;
}
