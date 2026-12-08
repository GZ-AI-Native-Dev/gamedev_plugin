import { createYard } from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const ui = Object.fromEntries(['stage', 'yard', 'objects', 'locale', 'sound', 'pause', 'settings', 'desk', 'news',
  'shorter', 'longer', 'run', 'progress', 'shift', 'delay', 'changes', 'end', 'menu', 'resume', 'reset', 'restart']
  .map((id) => [id, $('#' + id)]));
const rules = window.GAME_RULES;
const timing = window.YardTiming;
const kernel = window.GAKernel(rules);
const api = kernel.api;
window.__GA__ = api;
window.__GA_READY__ = false;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const fast = query.has('fast');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const languages = ['en', 'zh-CN'];
const dictionary = Object.fromEntries(await Promise.all(languages.map(async (lang) => {
  const response = await fetch('./i18n/' + lang + '.json');
  if (!response.ok) throw new Error('Locale file failed to load: ' + lang);
  return [lang, await response.json()];
})));
let lang = languages.includes(query.get('lang')) ? query.get('lang') : 'en';
let paused = false;
let muted = true;
let started = false;
let tutorial;
let tutorialIndex = 0;
let animation = null;
let yard;

const t = (key, values = {}) => dictionary[lang][key].replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
function add(parent, tag, className) {
  const el = document.createElement(tag);
  el.className = className;
  parent.append(el);
  return el;
}

api.reset(seed);
try {
  yard = createYard(ui.yard, presentation.art, timing);
} catch (error) {
  ui.news.hidden = false;
  ui.news.textContent = t('unavailable');
  throw error;
}
window.__GA_PERF__ = yard.stats;
const actionButtons = new Map();
function controls(button, id, world = true) {
  button.type = 'button';
  button.classList.add('ga-button');
  button.dataset.gaAction = id;
  if (world) button.dataset.gaWorldObject = id;
  button.addEventListener('click', () => act(id));
  actionButtons.set(id, button);
  return button;
}
for (const button of [ui.shorter, ui.longer, ui.run]) controls(button, button.dataset.gaAction, false);

const gates = timing.junctions.map((_, k) => {
  const link = add(ui.objects, 'span', 'gate-link');
  link.setAttribute('aria-hidden', 'true');
  const pin = add(ui.objects, 'span', 'gate-pin');
  pin.setAttribute('aria-hidden', 'true');
  const panel = add(ui.objects, 'section', 'gate');
  const heading = add(panel, 'div', 'gate-heading');
  const name = add(heading, 'h2', 'gate-name');
  const queue = add(heading, 'span', 'gate-queue');
  const closed = add(panel, 'div', 'gate-closed');
  const board = add(panel, 'div', 'gate-board');
  const bar = add(board, 'div', 'split');
  const bands = ['main', 'cross'].map((kind) => add(bar, 'span', 'split-' + kind));
  const rows = add(board, 'div', 'split-buttons');
  const splits = ['main', 'cross'].map((kind) => {
    const button = controls(add(rows, 'button', 'phase-button ' + kind), kind + '-' + k);
    const label = add(button, 'span', 'route');
    const count = add(button, 'span', 'count');
    return { button, label, count };
  });
  let offsets;
  if (k) {
    const row = add(board, 'div', 'offsets');
    const earlier = controls(add(row, 'button', 'offset-button'), 'early-' + k);
    const amount = add(row, 'span', 'offset-value');
    const later = controls(add(row, 'button', 'offset-button'), 'late-' + k);
    text(earlier, '‹');
    text(later, '›');
    offsets = { earlier, amount, later };
  }
  return { link, pin, panel, name, queue, board, closed, bar, bands, splits, offsets };
});

for (let i = 0; i < timing.periods; i++) add(ui.progress, 'i', 'window-tick');
const declarations = [
  [ui.shift, timing.periods, timing.periods], [ui.delay, 80, timing.delayLimit], [ui.changes, timing.edits, 0],
];
for (const [el, max, threshold] of declarations) {
  el.dataset.gaMin = 0;
  el.dataset.gaMax = max;
  el.dataset.gaThreshold = threshold;
}
ui.shift.dataset.gaDue = timing.periods;
ui.shift.dataset.gaTarget = timing.periods;

function labelFor(k) { return dictionary[lang].junctions[k]; }
function setLocale() {
  document.documentElement.lang = lang;
  document.title = dictionary[lang].title;
  ui.yard.setAttribute('aria-label', t('canvas'));
  ui.objects.setAttribute('aria-label', t('controls'));
  ui.settings.setAttribute('aria-label', t('settings'));
  text($('#mast h1'), t('title'));
  text($('#subtitle'), t('subtitle'));
  text($('.goal'), t('goal', { limit: timing.delayLimit }));
  text(ui.locale, t('lang'));
  text(ui.pause, t('pause'));
  text($('#menu-title'), t('paused'));
  text(ui.resume, t('resume'));
  text(ui.restart, t('restart'));
  text(ui.reset, t('restart'));
  text($('#run-label'), t('run'));
  text($('#cycle-label'), t('cycle'));
  ui.shorter.setAttribute('aria-label', t('shorter'));
  ui.longer.setAttribute('aria-label', t('longer'));
  text(ui.shorter, '−' + timing.cycle.step);
  text(ui.longer, '+' + timing.cycle.step);
}

function position() {
  const layout = yard.resize(innerWidth, innerHeight, devicePixelRatio);
  const mobile = layout.phone;
  const cardHalf = innerHeight < 700 ? 52 : 72;
  const openingInset = kernel.S.period === 0 ? 62 : 6;
  const first = mobile ? Math.max(layout.rowStart,
    $('#mast').getBoundingClientRect().bottom + Math.max(cardHalf, gates[0].panel.offsetHeight / 2) + openingInset) : 0;
  const last = Math.min(layout.rowStart + 2 * layout.rowGap, ui.desk.getBoundingClientRect().top - cardHalf - 8);
  gates.forEach(({ panel, pin, link }, k) => {
    const { x, y } = yard.projectGate(k);
    const rack = mobile ? { x: innerWidth - (innerWidth < 365 ? 83 : 96),
      y: first + (last - first) / 2 * k } : yard.projectPanel(k);
    panel.style.left = Math.round(rack.x) + 'px';
    panel.style.top = Math.round(rack.y) + 'px';
    pin.style.left = link.style.left = Math.round(x) + 'px';
    pin.style.top = link.style.top = Math.round(y) + 'px';
    const dx = rack.x - x, dy = rack.y - y;
    link.style.width = Math.round(Math.hypot(dx, dy)) + 'px';
    link.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  });
}
function formatQueue(j) {
  const ratio = Math.round(100 * Math.max(...j.peaks.map((n, i) => n / j.storage[i])));
  return ratio ? t('queue', { percent: ratio }) : t('queueEmpty');
}
function renderGate(g, k, j) {
  g.panel.dataset.open = String(j.open);
  g.pin.dataset.open = String(j.open);
  text(g.name, labelFor(k));
  g.board.hidden = !j.open;
  g.queue.hidden = !j.open;
  g.closed.hidden = j.open;
  text(g.closed, t('closed', { round: timing.junctions[k].opens + 1 }));
  text(g.queue, formatQueue(j));
  g.bands[0].style.width = j.share + '%';
  g.bar.setAttribute('aria-label', t('split'));
  g.bands[0].textContent = j.share + '%';
  g.bands[1].textContent = (100 - j.share) + '%';
  g.splits.forEach(({ button, label, count }, phase) => {
    const route = t(phase ? 'cross' : 'main');
    const start = phase * 2;
    const flow = Math.max(...[0, 1].map((i) => Math.max(j.flows[start + i], j.forecast[start + i])));
    text(label, route + ' +');
    text(count, t('flow', { value: flow }));
    button.setAttribute('aria-label', t('shareLabel', { junction: labelFor(k), route, step: timing.split.step }));
    count.title = t('demand');
  });
  if (g.offsets) {
    const { earlier, later, amount } = g.offsets;
    text(amount, t('offset', j));
    earlier.setAttribute('aria-label', t('earlierLabel', { junction: labelFor(k), step: timing.offsetStep }));
    later.setAttribute('aria-label', t('laterLabel', { junction: labelFor(k), step: timing.offsetStep }));
  }
}
function statusLine(s) {
  const spilling = s.spill.length && s.warned;
  const opening = timing.junctions.findIndex((_, i) => s.junctions[i].open && s.period === timing.junctions[i].opens && i > 0);
  if (spilling) return t('spill', { junction: labelFor(Math.floor(s.spill[0] / 4)) });
  if (s.lastAction !== 'run') return '';
  if (opening >= 0) return t('open', { junction: labelFor(opening) });
  if (s.events.includes('green-wave')) {
    const best = s.lastReport.reduce((winner, row) => row.wave > winner.wave ? row : winner);
    return t('wave', { junction: labelFor(best.k) });
  }
  return s.period > 1 ? t('settled') : '';
}
function render() {
  const s = kernel.S;
  const view = rules.env.observe(s);
  const playing = api.status() === 'playing';
  const legal = new Set(api.legalActions().map(({ id }) => id));
  for (const [id, btn] of actionButtons) btn.disabled = !legal.has(id) || paused;
  ui.longer.hidden = s.period < timing.cycle.increaseFrom;
  ui.stage.dataset.status = s.status;
  ui.delay.dataset.gaLevel = s.avgDelay >= timing.delayLimit * .9 ? 'danger' : 'ok';
  text($('#window'), t('shift', { round: Math.min(s.period + 1, timing.periods), periods: timing.periods }));
  const phase = ['opening', 'junctions', 'rush'].indexOf(api.phase());
  ui.shift.title = dictionary[lang].phases[phase];
  text(ui.delay.querySelector('span'), t('delay'));
  text(ui.delay.querySelector('b'), t('seconds', { value: s.avgDelay.toFixed(1) }));
  text(ui.changes.querySelector('span'), t('edits'));
  text(ui.changes.querySelector('b'), s.changes + '/' + timing.edits);
  text($('#cycle'), t('seconds', { value: s.cycle }));
  text(ui.sound, t(muted ? 'sound' : 'muted'));
  ui.sound.setAttribute('aria-pressed', String(!muted));
  [...ui.progress.children].forEach((el, i) => { el.dataset.stage = i < s.period ? 'done' : i === s.period ? 'now' : ''; });
  gates.forEach((g, k) => renderGate(g, k, view.junctions[k]));
  const notice = statusLine(s);
  text(ui.news, notice);
  ui.news.dataset.tone = s.warned ? 'danger' : 'success';
  ui.news.hidden = !notice || paused || !playing;
  ui.objects.hidden = ui.desk.hidden = ui.pause.hidden = !playing;
  ui.objects.inert = ui.desk.inert = ui.settings.inert = paused;
  ui.menu.hidden = !paused;
  ui.end.hidden = playing;
  ui.end.dataset.outcome = s.status;
  if (!playing) {
    const won = s.status === 'won';
    const delayLoss = s.reason === 'los';
    const cause = ui.end.querySelector('[data-ga-cause]');
    text($('#end-title'), t(won ? 'win' : delayLoss ? 'delayLoss' : 'loss'));
    cause.dataset.gaCause = won || delayLoss ? 'avgDelay' : 'strikes';
    text(cause, t(won ? 'whyWin' : delayLoss ? 'whyDelay' : 'whySpill', {
      delay: s.avgDelay.toFixed(1), limit: timing.delayLimit, junction: labelFor(Math.floor((s.spill[0] ?? 0) / 4)),
    }));
    text($('.recap'), t('roundsDone', { period: s.period, periods: timing.periods }));
  }
  ui.stage.dataset.paused = String(paused);
  document.body.classList.toggle('show-modal', paused || !playing);
  document.body.classList.toggle('past-tutorial', s.period > 1);
  if (playing) position();
  yard.sync(s, view, animation);
}

function tutorialStrings() {
  return { ...dictionary[lang], goal: t('goal', { limit: timing.delayLimit }),
    confirm: t('confirm', { route: t('main'), share: kernel.S.junctions[0].share }) };
}
function act(id) {
  if (paused) return;
  api.step(id);
}
function restart() {
  paused = false;
  api.reset(seed);
  actionButtons.get('main-0').focus({ preventScroll: true });
}
function pause(on) {
  if (api.status() !== 'playing') return;
  paused = on;
  render();
  (on ? ui.resume : ui.pause).focus({ preventScroll: true });
}
ui.pause.addEventListener('click', () => pause(true));
ui.resume.addEventListener('click', () => pause(false));
for (const button of [ui.restart, ui.reset]) button.addEventListener('click', restart);
ui.locale.addEventListener('click', () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  setLocale();
  render();
  tutorial.setStrings(tutorialStrings());
});
ui.sound.addEventListener('click', () => {
  muted = !muted;
  if (!muted) playCue('good', 'sine');
  render();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.repeat) pause(!paused);
  if (event.code === 'Space' && !event.repeat && !event.target.closest('button') && !paused && api.status() === 'playing') {
    event.preventDefault();
    act('run');
  }
});
window.addEventListener('resize', () => {
  position();
  yard.frame(performance.now(), false);
});

kernel.on((event, action) => {
  const s = kernel.S;
  if (event === 'step') {
    animation = { id: action.id, time: performance.now() };
  } else {
    animation = null;
    paused = false;
  }
  render();
  if (event === 'reset') {
    tutorialIndex = 0;
    tutorial.setStrings(tutorialStrings());
    tutorial.start();
  } else if (event === 'restore') {
    tutorial.skip();
  } else if (event === 'step') {
    const expected = presentation.tutorial.steps[tutorialIndex];
    if (action.id === expected?.action) {
      tutorial.setStrings(tutorialStrings());
      if (tutorial.actionApplied(action.id)) tutorialIndex++;
    } else if (s.period > 0 && tutorialIndex === 0) tutorial.skip();
    if (!muted && started) playCue(s.status === 'won' ? 'won' : s.warned || s.status === 'lost' ? 'miss' : 'good',
      action.id === 'run' ? 'triangle' : 'sine');
  }
  yard.frame(performance.now(), !fast && !reducedMotion.matches && !paused);
});
setLocale();
render();
tutorial = createTutorial({
  script: presentation.tutorial,
  strings: tutorialStrings(),
  onReplay: restart,
  targetFor(id) {
    const button = actionButtons.get(id);
    if (!button || button.disabled || !button.getClientRects().length) return null;
    return (id === 'main-0' ? button.closest('.gate') : button).getBoundingClientRect();
  },
});
function frame(now) {
  if (!paused && !document.hidden && !fast && !reducedMotion.matches) yard.frame(now, true);
  requestAnimationFrame(frame);
}
yard.frame(performance.now(), !fast && !reducedMotion.matches);
started = true;
window.__GA_READY__ = true;
requestAnimationFrame(frame);
