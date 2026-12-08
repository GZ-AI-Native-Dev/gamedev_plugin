import { createTutorial } from './tutorial.mjs';
import { playCue } from './sound.js';
import presentation from './presentation.js';
import { createChart, flightView } from './scene.js';

const $ = (selector) => document.querySelector(selector);
const ui = Object.fromEntries([
  'stage', 'mast', 'settings', 'flight', 'chart', 'legend', 'console', 'stats', 'dispatch', 'delivery', 'steps', 'receiver',
  'payload', 'fuel', 'coach', 'news', 'objects', 'end', 'result-title', 'tally', 'menu', 'pause-title', 'pause',
  'resume', 'reset', 'restart', 'locale', 'sound',
].map((id) => [id, $('#' + id)]));
const rules = window.GAME_RULES;
const kernel = window.GAKernel(rules);
const G = kernel.api;
const query = new URLSearchParams(location.search);
const seedParam = query.get('seed');
const seed = seedParam === null || !/^\d+$/.test(seedParam) ? 1 : Number(seedParam) >>> 0 || 1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fast = query.has('fast');
const strings = {};
const paletteNames = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const style = getComputedStyle(document.documentElement);
const palette = Object.fromEntries(paletteNames.map((name) => [name, style.getPropertyValue('--ga-' + name).trim()]));
const chart = createChart(ui.chart.querySelector('canvas'), palette, presentation.art, rules);
const tone = { basin: 'triangle', greenhouse: 'square', archive: 'sine' }[presentation.art.terrain];
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let muted = true;
let paused = false;
let dirty = true;
let guide;
let guideStep = 0;
let guideEvent = null;
let guideHidden = false;
let effect = null;
let previous = null;
let focusAction = null;
let hovered = null;
let currentView;
let changedAt = 0;
let paintAt = -Infinity;
let needsFocus = false;

window.__GA__ = G;
window.__GA_READY__ = false;
document.documentElement.dataset.terrain = presentation.art.terrain;

const t = (key, values = {}) => (strings[lang]?.[key] ?? key).replaceAll(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
const show = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const goal = () => t('goal', { total: kernel.S.legs.length });
const guideStrings = () => ({ ...strings[lang], goal: goal() });
function button(id, glyph, group, withPreview) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'ga-button lever';
  el.dataset.gaAction = id;
  el.dataset.gaWorldObject = id;
  const icon = document.createElement('span');
  icon.className = 'lever-icon';
  icon.textContent = glyph;
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'lever-label';
  el.append(icon, label);
  let preview;
  if (withPreview) {
    preview = document.createElement('span');
    preview.dataset.gaPreview = '';
    preview.dataset.gaDelta = 'fuel';
    preview.className = 'lever-preview';
    el.append(preview);
  }
  el.addEventListener('click', () => apply(id));
  const hover = () => { if (!el.disabled) { hovered = id; paintAt = -Infinity; } };
  const clear = () => { if (hovered === id) { hovered = null; paintAt = -Infinity; } };
  el.addEventListener('pointerenter', hover);
  el.addEventListener('pointerleave', clear);
  el.addEventListener('focus', hover);
  el.addEventListener('blur', clear);
  group.append(el);
  return { el, label, preview };
}
function row(className, heading) {
  const el = document.createElement('div');
  el.className = className;
  if (heading) {
    const label = document.createElement('span');
    label.className = 'lever-heading';
    label.dataset.direction = heading;
    el.append(label);
  }
  ui.objects.append(el);
  return el;
}
const actions = new Map();
for (const [dir, glyph] of [['pro', '⤴'], ['retro', '⤵']]) {
  const group = row('burn-row', dir);
  for (const size of rules.consts.BURNS) {
    const id = `burn-${dir}-${size}`;
    actions.set(id, { ...button(id, glyph, group, true), dir, size });
  }
}
const timing = row('timing-row');
for (const [id, icon] of [['coast', '▸'], ['warp', '▸▸'], ['dock', '⌑']]) {
  actions.set(id, button(id, icon, timing, id === 'dock'));
}

function apply(id) {
  if (paused || G.status() !== 'playing') return;
  focusAction = document.activeElement?.matches(':focus-visible') ? id : null;
  if (!G.step(id)) return;
  if (!muted) playCue(G.status() === 'won' ? 'won' : G.status() === 'lost' ? 'miss' : 'good', tone);
  render();
}

function minutes(seconds) {
  return t('minutes', { n: Math.round(seconds / 60) });
}

function updateActions(S, legal) {
  for (const [id, { el, label, preview, dir, size }] of actions) {
    const allowed = legal.has(id);
    el.disabled = !allowed;
    const number = dir === 'pro' ? '+' + size : '−' + size;
    const text = dir ? number : id === 'warp'
      ? t('warp', { time: minutes(rules.consts.TICK * rules.consts.WARP) }) : t(id);
    show(label, text);
    if (id === 'coast') el.setAttribute('aria-label', t('coast') + ' · ' + minutes(rules.consts.TICK));
    if (preview) {
      const cost = dir ? rules.mech.fuelFor(S, size / 1000) : rules.mech.dockInfo(S).cost;
      const rounded = Math.round(cost);
      preview.hidden = !allowed;
      preview.dataset.gaValue = String(-rounded);
      show(preview, t('fuelCost', { fuel: rounded }));
      el.setAttribute('aria-label', dir ? t('thrust', { direction: t(dir), speed: size, fuel: rounded }) :
        allowed ? text + ' · ' + preview.textContent : text);
    }
    const primary = allowed && ((id === 'dock') ||
      (guideStep < 2 && !guideHidden && presentation.tutorial.steps[guideStep]?.action === id));
    el.toggleAttribute('data-primary', primary);
  }
  for (const label of ui.objects.querySelectorAll('[data-direction]')) show(label, t(label.dataset.direction));
}

function updateStats(S, V) {
  const total = S.legs.length;
  show(ui.delivery, t('job', { index: Math.min(total, S.leg + 1), total }));
  if (ui.steps.childElementCount !== total) {
    ui.steps.replaceChildren(...S.legs.map(() => document.createElement('i')));
  }
  [...ui.steps.children].forEach((el, i) => {
    el.classList.toggle('done', i < S.done);
    el.classList.toggle('active', i === S.done);
  });
  show(ui.receiver, strings[lang].stations[V.target.id]);
  show(ui.payload, t('kg', { n: S.cargo }) + ' ' + t('load') + (S.dl ? ' · ' + t('due', {
    n: Math.ceil(Math.max(0, S.dl - S.t) / 60),
  }) : ''));
  const label = ui.fuel.querySelector('[data-ga-meter-label]');
  const meter = ui.fuel.querySelector('meter');
  show(label, t('fuel'));
  meter.setAttribute('aria-label', t('fuel'));
  meter.max = Math.max(1, S.fuel0);
  meter.value = S.fuel;
  ui.fuel.dataset.gaMax = String(meter.max);
  ui.fuel.dataset.gaMeterLabel = t('fuel');
  show(ui.fuel.querySelector('output'), t('kg', { n: Math.round(S.fuel) }));
}

function render() {
  if (!dirty) return;
  dirty = false;
  paintAt = -Infinity;
  const S = kernel.S;
  const status = G.status();
  const legal = new Set(G.legalActions().map(({ id }) => id));
  currentView = flightView(S, rules, legal);
  const cue = currentView.cue;
  const docked = S.ev.find(({ kind }) => kind === 'dock');
  const hasGuide = S.mode === 'campaign' && !guideHidden && S.turn < 3;
  const lastNotice = docked ? t('docked', { station: strings[lang].stations[docked.at] }) + ' ' : '';
  const notice = lastNotice + t(cue.key, cue.values);
  show(ui.news, notice);
  ui.news.hidden = hasGuide && (legal.has(presentation.tutorial.steps[guideStep]?.action) ||
    (S.turn === 2 && guideStep === 2));
  ui.news.dataset.tone = cue.key === 'unsafe' ? 'danger' : cue.key === 'dockable' ? 'success' : '';
  ui.stage.dataset.status = status;
  document.documentElement.lang = lang;
  document.title = t('title');
  show(ui.mast.querySelector('h1'), t('title'));
  show(ui.mast.querySelector('[data-ga-goal]'), goal());
  for (const key of ['locale', 'pause', 'resume', 'reset', 'restart', 'sound', 'pause-title']) {
    show(ui[key], t({ locale: 'language', reset: 'restart', sound: muted ? 'sound' : 'mute', 'pause-title': 'paused' }[key] || key));
  }
  ui.sound.setAttribute('aria-pressed', String(!muted));
  ui.chart.setAttribute('aria-label', t('chart'));
  ui.objects.setAttribute('aria-label', t('controls'));
  ['track', 'receiver', 'boundary'].forEach((key, i) => show(ui.legend.children[i], t(key)));
  ui.end.hidden = status === 'playing';
  ui.menu.hidden = !paused;
  ui.flight.inert = paused || status !== 'playing';
  ui.mast.inert = paused || status !== 'playing';
  updateStats(S, currentView);
  updateActions(S, legal);
  if (status !== 'playing') {
    const cause = ui.end.querySelector('[data-ga-cause]');
    cause.dataset.gaCause = S.cause || '';
    show(ui['result-title'], t(status === 'won' ? 'win' : 'loss'));
    const delivered = t('delivered', { done: S.done, total: S.legs.length });
    show(cause, status === 'won' ? delivered : t(S.cause));
    show(ui.tally, status === 'won' ? t('fuelSaved', { fuel: Math.round(S.saved) }) : delivered);
    if (needsFocus) ui.restart.focus({ preventScroll: true });
    needsFocus = false;
  }
  if (guideEvent === 'reset') guide?.start();
  else if (guideEvent) guide?.actionApplied(guideEvent);
  guideEvent = null;
  if ((S.mode !== 'campaign' || S.turn >= 3) && guideStep < 2 && !guideHidden) {
    guideHidden = true;
    guide?.skip();
  }
  document.body.classList.toggle('past-tutorial', S.turn > 2);
  if (focusAction && status === 'playing' && document.activeElement === document.body) {
    const next = ui.objects.querySelector('[data-primary]') || ui.objects.querySelector(':enabled');
    next?.focus({ preventScroll: true });
  }
  focusAction = null;
}

kernel.on((event, action) => {
  dirty = true;
  changedAt = performance.now();
  if (event === 'reset') {
    guideStep = 0;
    guideHidden = false;
    guideEvent = 'reset';
  }
  if (event === 'step' && !guideHidden && presentation.tutorial.steps[guideStep]?.action === action.id) {
    guideStep++;
    guideEvent = action.id;
  }
  const next = kernel.S;
  effect = event === 'step' ? { action: action.id, from: previous, stamp: changedAt } : null;
  previous = { tug: next.tug, t: next.t, leg: next.leg, status: G.status() };
  if (event === 'step' && previous.status !== 'playing') needsFocus = true;
});

function restart() {
  paused = false;
  hovered = null;
  G.reset(seed);
  render();
  actions.get('burn-pro-200').el.focus({ preventScroll: true });
}
function pause(next) {
  if (G.status() !== 'playing') return;
  paused = next;
  dirty = true;
  render();
  (paused ? ui.resume : ui.pause).focus({ preventScroll: true });
}
ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guide.setStrings(guideStrings());
  dirty = true;
  render();
};
ui.sound.onclick = () => {
  muted = !muted;
  if (!muted) playCue('good', tone);
  dirty = true;
  render();
};
ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.reset.onclick = ui.restart.onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pause(!paused);
});
window.addEventListener('resize', () => { dirty = true; paintAt = -Infinity; });
reduced.addEventListener('change', () => { paintAt = -Infinity; });

function frame(time) {
  render();
  const motion = !reduced.matches && !fast && !paused;
  if ((motion && time - paintAt >= 28) || paintAt < changedAt) {
    chart.draw({ S: kernel.S, view: currentView, t, locale: strings[lang], time, motion,
      effect, hovered: actions.get(hovered)?.el.disabled ? null : hovered });
    paintAt = time;
  }
  requestAnimationFrame(frame);
}

try {
  await Promise.all(['en', 'zh-CN'].map(async (code) => {
    const response = await fetch('./i18n/' + code + '.json');
    if (!response.ok) throw new Error('Could not load ' + code);
    strings[code] = await response.json();
  }));
  G.reset(seed);
  render();
  guide = createTutorial({ mount: ui.stage, script: presentation.tutorial, strings: guideStrings(), onReplay: restart });
  const toggle = ui.stage.querySelector('[data-tutorial-control]');
  ui.settings.prepend(toggle.parentElement);
  const guideLayer = ui.stage.querySelector('.ga-tutorial');
  ui.coach.prepend(guideLayer.querySelector('.ga-tutorial__confirmed'), guideLayer.querySelector('.ga-tutorial__prompt'));
  toggle.addEventListener('click', () => {
    if (toggle.dataset.tutorialControl === 'replay' && guideStep < 2) {
      guideHidden = true;
      dirty = true;
    }
  });
  requestAnimationFrame((time) => {
    frame(time);
    window.__GA_READY__ = true;
  });
} catch (error) {
  console.error(error);
  throw error;
}
