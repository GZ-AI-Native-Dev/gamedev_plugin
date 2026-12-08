// Shared template shell structure, with chapter, handoff and licence feedback
// in place of the order quota and wall-clock delivery loop.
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
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const dictionary = {};
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const style = getComputedStyle(document.documentElement);
const palette = Object.fromEntries(roles.map((role) => [role, style.getPropertyValue('--ga-' + role).trim()]));

let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let sound = false;
let paused = false;
let startedAt = 0;
let stoppedAt = 0;
let actionAt = -10000;
let layout;
let dpr;
let tutorial;
let actors = [];
let bubble;
let spoken = '';
let portrait;
window.__GA__ = G;
window.__GA_READY__ = false;
window.__GA_LIFE__ = () => {
  if (!layout) return null;
  const x = layout.w * .5, y = layout.foot, unit = layout.size * .17;
  return { actors, depth: { mode: 'layered', origin: { x, y }, across: { x: x + unit, y },
    away: { x: x + unit * .24, y: y - unit * .65 }, raised: { x, y: y - unit } } };
};

window.__GA_ART_STAGE__ = () => ({
  scene: presentation.art.room,
  subjects: actors.map((a) => ({ id: a.id, kind: 'actor', layer: canvas,
    bounds: a.bounds, face: a.face, root: a.root, height: layout.size,
    contact: { point: a.root, surface: { x: a.root.x, y: layout.foot } } })),
});

const local = () => dictionary[lang];
const t = (key, values = {}) => (local()[key] ?? key).replace(/\{(\w+)\}/g, (_, id) => values[id] ?? '');
const text = (el, value) => { el.textContent = value; };
function item(parent, tag, label, attrs = {}) {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}
function position(el, x, y) {
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}
function button(id, label, index, main) {
  const idle = id === 'wait';
  const el = item(ui.objects, 'button', '', {
    type: 'button', class: 'ga-button target ' + (idle ? 'idle' : 'docket'),
    'data-ga-action': id,
  });
  if (main) el.dataset.primary = '';
  if (!idle) {
    el.dataset.gaWorldObject = id;
    item(el, 'span', index ? '▤' : '◆', { 'aria-hidden': 'true', class: 'symbol' });
  }
  item(el, 'span', label);
  position(el, idle ? layout.w / 2 : layout.docket[index],
    idle ? layout.h * .918 : layout.actionY);
  el.onclick = () => {
    const focus = el.matches(':focus-visible');
    if (!paused && G.step(id) && focus) {
      (ui.objects.querySelector('[data-primary]') ?? ui.objects.querySelector('button') ?? ui.restart)
        .focus({ preventScroll: true });
    }
  };
}
function measure(label, meter) {
  const props = { class: 'measure' };
  if (meter) Object.assign(props, {
    'data-ga-meter': meter.id, 'data-ga-meter-label': label,
    'data-ga-min': 0, 'data-ga-max': meter.max, 'data-ga-threshold': meter.threshold,
    'data-ga-fail': 'below', 'data-ga-level': meter.warning ? 'danger' : 'ok',
  });
  return item(ui.stats, 'span', label, props);
}

function size() {
  const ratio = devicePixelRatio || 1;
  if (layout?.w === innerWidth && layout?.h === innerHeight && dpr === ratio) return false;
  dpr = ratio;
  layout = scene.composition(innerWidth, innerHeight);
  canvas.width = Math.round(layout.w * dpr);
  canvas.height = Math.round(layout.h * dpr);
  return true;
}

function renderDOM() {
  size();
  const S = kernel.S, C = local(), result = G.status();
  const step = kernel.def.decision(S);
  const chapter = Math.min(2, Math.floor(S.index / 7));
  const current = C.beats[step];
  document.title = C.title;
  document.documentElement.lang = lang;
  ui.stage.dataset.status = result;
  ui.stage.dataset.chapter = String(chapter);
  text($('#mast h1'), C.title);
  text($('#subtitle'), C.subtitle);
  text($('.goal'), C.goal);
  text(ui.pause, C.pause);
  text(ui.locale, C.language);
  text(ui.sound, C[sound ? 'mute' : 'sound']);
  ui.sound.setAttribute('aria-pressed', String(sound));
  text($('#menu h2'), C.paused);
  text(ui.resume, C.resume);
  text(ui.reset, C.restart);
  text(ui.restart, C.restart);

  ui.stats.replaceChildren();
  measure(C.chapter[chapter] + ' · ' + t('part', { n: Math.min(21, S.index + 1), total: 21 }));
  measure(t('clock', S), { id: 'time', max: kernel.def.config.tiers[S.tier].minutes, threshold: 0, warning: S.time <= 2 });
  measure(t('score', S), { id: 'reach', max: 32, threshold: S.target, warning: S.index >= 18 && S.reach < S.target });
  if (S.index > 1) measure(t('trust', S));
  ui.objects.replaceChildren();
  ui.scenery.replaceChildren();
  bubble = item(ui.scenery, 'div', '', { class: 'annotation speech', 'aria-hidden': 'true' });
  const portraitPixels = Math.ceil(23 * dpr);
  portrait = item(bubble, 'canvas', '', { width: portraitPixels, height: portraitPixels });
  item(bubble, 'span', '', { 'data-ga-life-line': '' });
  spoken = '';

  if (result === 'playing') {
    const legal = G.legalActions();
    const has = (id) => legal.some((action) => action.id === id);
    for (const { id } of legal) {
      const slot = Number(id === 'right');
      const label = step === 'sign' && S.material !== 'feature' ? C.signFallback : current[slot ? 'right' : 'left'];
      button(id, id === 'wait' ? C.wait : label, slot, ['open', 'read'].includes(id));
    }
    let cue = current.cue;
    if (step === 'side-room') cue = has('left') ? C.creatorReturns : C.creatorHelps;
    if (step === 'front-desk') cue = C.creatorGone;
    if (step === 'copy' && !has('right')) cue = C.mainOnly;
    if (step === 'mount' && !has('right')) cue = C.mountCurrent;
    const heading = item(ui.scenery, 'p', cue, { class: 'annotation scene-line' });
    position(heading, layout.w / 2, Math.max(layout.h * .242, layout.h * (layout.short ? .30 : .285)));
    if (S.index === 1 || (S.index >= 4 && S.index <= 13)) {
      const card = item(ui.scenery, 'p', C.licence, { class: 'annotation rights-slip' });
      position(card, layout.w / 2, layout.h * .842);
    } else if (S.rush >= 0) {
      const slip = item(ui.scenery, 'p', t('condition', S), { class: 'annotation travel-slip' });
      position(slip, layout.w / 2, layout.h * .842);
    }
  }

  ui.objects.inert = paused || result !== 'playing';
  ui.end.hidden = result === 'playing';
  ui.menu.hidden = !paused;
  ui.news.hidden = result !== 'playing' || S.index < 3;
  const promise = { creator: 'promiseKept', editor: 'promiseEditor', none: 'promiseNone' }[S.promise];
  const copies = { feature: 'featureCopy', alternate: 'alternateCopy', house: 'houseCopy' };
  const copy = copies[S.material] ? t('material', { copy: C[copies[S.material]] }) : C.noMaterial;
  text(ui.news, [C[promise], copy, S.material !== 'house' && S.index > 7 ? C[S.credit ? 'creditOk' : 'creditMissing'] : '']
    .filter(Boolean).join(' · '));
  if (result !== 'playing') {
    text($('#end h2'), C[S.ending]);
    const causes = { feature: 'reasonFeature', alternate: 'reasonAlternate', house: 'reasonHouse',
      rights: 'reasonRights', attribution: 'reasonAttribution', late: 'reasonLate', quiet: 'reasonQuiet', hold: 'reasonHold' };
    const cause = $('#end [data-ga-cause]');
    cause.dataset.gaCause = S.ending === 'late' ? 'time' : S.ending === 'quiet' ? 'reach' : 'permission';
    text(cause, t(causes[S.ending], S));
    text($('#end .recap'), C[promise]);
    $('#tally').replaceChildren();
  }
  document.body.classList.toggle('past-tutorial', S.index >= 2);
}

function showLife(S, elapsed, age) {
  const opening = S.index === 0;
  const dialog = opening ? (reduced.matches ? 0 : Math.floor(elapsed / 1.8)) : -1;
  const bark = !opening && age >= 0 && age < 1200 && !reduced.matches;
  const actor = dialog >= 0 && dialog < 2 ? actors[dialog] : bark ? actors.at(-1) : null;
  bubble.hidden = !actor || G.status() !== 'playing';
  if (bubble.hidden) return;
  const message = local().life[opening ? dialog : 2];
  if (spoken !== message) {
    text(bubble.lastElementChild, message);
    const c = portrait.getContext('2d');
    c.setTransform(portrait.width / 28, 0, 0, portrait.height / 28, 0, 0);
    c.fillStyle = actor.id === 'creator' ? palette.accent : palette.success;
    c.fillRect(0, 0, 28, 28);
    c.fillStyle = palette.surface;
    c.beginPath();
    c.ellipse(14, 14, 8, 9, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = palette.ink;
    c.fillRect(11, 13, 2, 2);
    c.fillRect(17, 13, 2, 2);
    c.fillRect(12, 18, 5, 1);
    Object.assign(bubble.dataset, {
      gaLifeSpeech: opening ? 'arrival-' + dialog : 'reply-' + S.index,
      speaker: actor.id, recipient: opening ? actors[1 - dialog]?.id ?? '' : '',
      kind: opening ? 'exchange' : 'bark', exchange: 'packet',
    });
    spoken = message;
  }
  const half = bubble.offsetWidth / 2;
  const x = Math.max(half + 4, Math.min(layout.w - half - 4, actor.x));
  bubble.style.setProperty('--tail', Math.round(actor.x - x) + 'px');
  position(bubble, x, actor.y);
}
function draw(now) {
  if (size()) renderDOM();
  const frameTime = paused ? stoppedAt : now;
  const age = frameTime - actionAt;
  const elapsed = Math.max(0, (frameTime - startedAt) / 1000);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  actors = scene.paint(ctx, layout, palette, presentation.art.room, kernel.S, {
    motion: !reduced.matches, idle: reduced.matches ? 0 : elapsed, age, status: G.status(),
  });
  showLife(kernel.S, elapsed, age);
  requestAnimationFrame(draw);
}

kernel.on((event, action) => {
  if (event === 'reset' || event === 'restore') {
    startedAt = performance.now();
    actionAt = -10000;
  } else actionAt = performance.now();
  renderDOM();
  if (event === 'reset' || event === 'restore') {
    tutorial?.start();
    if (kernel.S.index === 1 && kernel.S.history[0]?.id === 'open') tutorial?.actionApplied('open');
    else if (kernel.S.index > 0) tutorial?.skip();
  }
  if (event === 'step') {
    if (!tutorial?.actionApplied(action.id) && kernel.S.index <= 2) tutorial?.skip();
    if (sound) playCue(G.status() === 'won' ? 'won' : kernel.S.ok ? 'good' : 'miss',
      presentation.art.room === 'cinema' ? 'square' : 'triangle');
  }
});

function togglePause(next) {
  if (G.status() !== 'playing') return;
  const now = performance.now();
  if (next) stoppedAt = now;
  else {
    startedAt += now - stoppedAt;
    actionAt += now - stoppedAt;
  }
  paused = next;
  renderDOM();
  (paused ? ui.resume : ui.pause).focus();
}
function restart() {
  paused = false;
  G.reset(seed);
  ui.objects.querySelector('[data-primary]')?.focus();
}
ui.pause.onclick = () => togglePause(true);
ui.resume.onclick = () => togglePause(false);
ui.restart.onclick = ui.reset.onclick = restart;
ui.sound.onclick = () => {
  sound = !sound;
  if (sound) playCue('good', 'triangle');
  renderDOM();
};
ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  renderDOM();
  tutorial?.setStrings(local());
};
document.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && !event.repeat) togglePause(!paused);
});

try {
  await Promise.all(['zh-CN', 'en'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale unavailable: ' + locale);
    dictionary[locale] = await response.json();
  }));
  G.reset(seed);
  tutorial = createTutorial({ script: presentation.tutorial, strings: local(), onReplay: restart });
  requestAnimationFrame(draw);
  window.__GA_READY__ = true;
} catch (error) {
  text(ui.news, error.message);
  throw error;
}
