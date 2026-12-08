import { createRuntime } from './env-runtime.mjs';
import { createTutorial } from './tutorial.mjs';
import { playCue } from './sound.js';
import { makeScene } from './scene.js';
import presentation from './presentation.js';

const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries([
  'stage', 'mast', 'room', 'title', 'goal', 'settings', 'locale', 'sound', 'pause', 'machine', 'scenario',
  'act', 'ticker', 'trust-meter', 'trust-label', 'trust-value', 'warning-meter', 'warning-label',
  'warning-value', 'packet', 'wire', 'signal-text', 'sheet', 'evidence', 'speaker', 'claims', 'clock',
  'clock-fill', 'clock-text', 'controls', 'news', 'end', 'result-title', 'result-cause', 'result-trust',
  'result-calls', 'result-record', 'restart', 'change-shift', 'menu', 'pause-title', 'change-label',
  'shift-select', 'tier-label', 'tier-select', 'start-shift', 'resume',
].map((id) => [id, $(id)]));
const mark = document.querySelector('.dispatch-mark');
const callBar = document.querySelector('.call-bar');
const desk = document.querySelector('.desk');
const rules = window.GAME_RULES;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const fast = query.has('fast');
const languages = ['en', 'zh-CN'];
const localeTables = new Map();
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let sound = false;
let paused = false;
let tutorial;
let hasActed = false;
let lastFrame = 0;
let elapsed = 0;
let changedAt = -Infinity;
let lastCallCount = 0;
let currentRun = null;
let viewState;
let visible;
let kernel;
const drawing = makeScene(ui.machine, presentation.art.machine);

window.__GA_READY__ = false;
const copy = () => localeTables.get(lang);
const t = (key, params = {}) => (copy()?.[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match);
const valueLabel = (value) => copy().values[value] ?? String(value);
const numeral = (n) => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(n);
const set = (id, text) => { ui[id].textContent = text; };
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function expectedLabel({ test, expected, tolerance }) {
  if (test === 'within' && tolerance) return t('rangeWithin', { value: expected, tolerance });
  if (test === 'minimum') return t('rangeMin', { value: expected });
  if (test === 'maximum') return t('rangeMax', { value: expected });
  return valueLabel(expected);
}

function caption(claim) {
  const label = copy().fields[claim.id];
  return t('evidence', { field: label, expected: expectedLabel(claim), claim: valueLabel(claim.claim) });
}

function recordRow(list, label, content, blank = false) {
  const row = element('div', '');
  row.className = 'record';
  row.toggleAttribute('data-blank', blank);
  row.append(element('dt', label), element('dd', content));
  list.append(row);
}

function button({ id, type, idle }, phase) {
  const hearing = id === 'pass' && phase === 'ask';
  const objection = type === 'objection';
  const pickup = id === 'wait' && phase === 'ask' && viewState.tier !== 2 && !visible.claims.length;
  const primary = pickup || (id === 'pass' && (!hearing || visible.claims.length > 0));
  const label = objection ? copy().grounds[id] :
    t(pickup ? 'pickUp' : hearing ? (visible.claims.length ? 'hearRest' : 'hear') : id);
  const btn = element('button', '');
  btn.type = 'button';
  btn.className = 'ga-button ' + (objection ? 'objection' : id === 'pass' ? 'primary' : 'utility');
  btn.dataset.gaAction = id;
  btn.dataset.gaWorldObject = id;
  if (primary || (idle && phase === 'ask' && visible.claims.length === 0)) btn.dataset.primary = '';
  if (pickup || (hearing && primary)) btn.classList.add('listen');
  const index = rules.actionIds.indexOf(id) - 3;
  if (index >= 0) {
    const symbol = element('span', presentation.art.symbols[index]);
    symbol.setAttribute('aria-hidden', 'true');
    btn.append(symbol);
    btn.setAttribute('aria-keyshortcuts', String(index + 1));
  } else btn.setAttribute('aria-keyshortcuts', { pass: 'Enter', wait: 'Space', arm: 'A' }[id]);
  btn.append(element('span', label));
  btn.onclick = () => act(id);
  return btn;
}

function animateClock() {
  const possibleTime = visible.phase === 'armedWait' ? rules.armSeconds : rules.windowSeconds[viewState.tier];
  const liveTime = timerActive() ? elapsed / 1000 : 0;
  const remainder = Math.max(0, visible.secondsLeft - liveTime);
  const tenth = Math.ceil(remainder * 10) / 10;
  const text = visible.phase === 'ask' ? (visible.claims.length ? t('onAir') : t('ready')) : t('elapsed', { time: numeral(tenth) });
  if (ui['clock-text'].textContent !== text) set('clock-text', text);
  ui.clock.toggleAttribute('data-low', remainder <= 1 && visible.phase !== 'ask');
  ui['clock-fill'].style.transform = 'scaleX(' + remainder / possibleTime + ')';
  ui.clock.setAttribute('aria-valuemax', possibleTime);
  ui.clock.setAttribute('aria-valuenow', tenth);
}

function render() {
  viewState = kernel.S;
  visible = rules.observe(viewState);
  const S = viewState;
  const { phase, checks, claims } = visible;
  const scenario = rules.config.scenarios.find(({ id }) => id === S.taskId);
  const total = S.orders.reduce((sum, act) => sum + act.length, 0);
  const result = G.status();
  const finished = result !== 'playing';
  const lastCall = S.calls.at(-1);
  document.documentElement.lang = lang;
  document.title = t('title');
  ui.stage.dataset.status = result;
  callBar.dataset.live = String(phase !== 'ask' || claims.length > 0);
  for (const id of ['room', 'title', 'locale', 'pause', 'wire', 'sheet', 'speaker', 'restart', 'resume']) {
    set(id, t(id === 'locale' ? 'language' : id));
  }
  set('goal', t('goal', { target: scenario.thresholds.acquit }));
  set('sound', t(sound ? 'mute' : 'sound'));
  ui.sound.setAttribute('aria-pressed', sound);
  ui.locale.setAttribute('aria-label', t('languageHint'));
  set('scenario', copy().scenarios[S.taskId]);
  set('act', finished ? t('lastCall') : copy().acts[visible.act]);
  set('signal-text', t(phase === 'armedWait' ? 'armed' : claims.length ? 'onAir' : 'ready'));
  set('packet', t('packet', { current: Math.min(S.calls.length + 1, total), total }));
  set('trust-label', t('trust'));
  set('trust-value', S.jury + ' / ' + scenario.thresholds.acquit);
  ui['trust-meter'].dataset.gaMin = 0;
  ui['trust-meter'].dataset.gaThreshold = scenario.thresholds.acquit;
  ui['trust-meter'].dataset.gaMax = Math.max(S.jury, scenario.thresholds.acquit + total * 5);
  ui['trust-meter'].dataset.gaFail = 'below';
  ui['trust-meter'].dataset.gaLevel = S.jury < scenario.thresholds.hung && S.a >= 2 ? 'danger' : 'ok';
  set('warning-label', t('patience'));
  set('warning-value', S.patience + ' / 5');
  ui['warning-meter'].dataset.gaMin = 0;
  ui['warning-meter'].dataset.gaThreshold = 1;
  ui['warning-meter'].dataset.gaMax = 5;
  ui['warning-meter'].dataset.gaFail = 'below';
  ui['warning-meter'].dataset.gaLevel = S.patience <= 1 ? 'danger' : 'ok';
  ui.clock.setAttribute('aria-label', t('clock'));

  const focus = document.activeElement;
  const restoreFocus = focus?.matches(':focus-visible') && Boolean(focus?.dataset.gaAction);
  ui.evidence.replaceChildren();
  ui.claims.replaceChildren();
  const seen = new Map(claims.map(({ id, value }) => [id, value]));
  for (const check of checks) {
    const label = copy().fields[check.id];
    recordRow(ui.evidence, label, expectedLabel(check));
    recordRow(ui.claims, label, seen.has(check.id) ? valueLabel(seen.get(check.id)) : t('receive'), !seen.has(check.id));
  }
  ui.controls.replaceChildren(...G.legalActions().map((action) => button(action, phase)));
  ui.controls.inert = paused || finished;
  const slots = S.orders.flat();
  ui.ticker.replaceChildren(...slots.map((_slot, index) => {
    const cell = element('i', '');
    const ruling = S.calls[index];
    if (ruling) cell.dataset.call = ruling.delta > 0 ? 'ok' : 'error';
    return cell;
  }));
  const hold = lastCall?.kind === 'sustained';
  const bad = lastCall?.delta < 0;
  ui.machine.parentElement.dataset.tone = bad ? 'danger' : 'success';
  mark.textContent = hold ? t('hold') : bad ? t(lastCall.kind) : '';
  ui.news.replaceChildren();
  if (lastCall) {
    const amount = (lastCall.delta > 0 ? '+' : '−') + Math.abs(lastCall.delta);
    ui.news.append(element('span', t(lastCall.perfect ? 'perfect' : lastCall.kind) + ' · ' + amount));
    if (lastCall.evidence) ui.news.append(element('small', caption(lastCall.evidence)));
  } else {
    set('news', t(phase === 'armedWait' ? 'holdHelp' : phase === 'ask' ? 'openHelp' : 'called'));
  }
  ui.news.dataset.tone = lastCall ? (bad ? 'danger' : 'success') : '';
  animateClock();

  ui.menu.hidden = !paused;
  ui.end.hidden = !finished || paused;
  desk.inert = paused;
  const verdict = { acquit: ['sent', 'achieved'], hung: ['stalled', 'hung'],
    guilty: ['lost', 'failed'], contempt: ['stopped', 'contempt'] }[S.verdict];
  if (verdict) {
    set('result-title', t(verdict[0]));
    set('result-cause', t(verdict[1]));
    set('result-trust', t('resultTrust', { jury: S.jury, target: scenario.thresholds.acquit }));
    set('result-calls', t('resultCalls', S));
    set('result-record', t(S.record));
  }
  set('change-shift', t('changeShift'));
  set('pause-title', t('paused'));
  set('change-label', t('changeShift'));
  set('tier-label', t('difficulty'));
  set('start-shift', t('beginShift'));
  ui.resume.hidden = finished;
  if (restoreFocus) (ui.controls.querySelector('[data-primary]') || ui.controls.querySelector('button') || ui.restart).focus({ preventScroll: true });
  drawing.invalidate();
}

function onState(event) {
  elapsed = 0;
  if (event === 'reset' || event === 'restore') {
    changedAt = -Infinity;
    lastCallCount = kernel.S.calls.length;
    hasActed = false;
    mark.classList.remove('stamp');
    if (event === 'reset') tutorial?.start();
  }
  const changed = kernel.S.calls.length > lastCallCount;
  if (changed) {
    changedAt = performance.now();
    lastCallCount = kernel.S.calls.length;
  }
  render();
  if (changed && mark.textContent) {
    mark.classList.remove('stamp');
    void mark.offsetWidth;
    mark.classList.add('stamp');
  }
}

const runtime = createRuntime(presentation.manifest, presentation.identity, (definition) => {
  kernel = window.GAKernel(definition);
  kernel.on(onState);
  return kernel;
}, rules);
const G = runtime.api;
G.env = runtime;
window.__GA__ = G;

function act(id) {
  if (paused || G.status() !== 'playing') return;
  const phase = viewState.phase;
  const calls = viewState.calls.length;
  if (!G.step(id)) return;
  hasActed = true;
  if (viewState.tier !== 2 && calls === 0 && phase === 'ask') {
    if (id === 'wait' && visible.claims.length === 1) tutorial?.actionApplied('wait');
    if (id === 'pass' && !tutorial?.actionApplied('pass')) tutorial?.skip();
  } else if (viewState.calls.length >= 2) tutorial?.skip();
  if (sound && viewState.calls.length > calls) playCue(G.status() === 'won' ? 'won' : viewState.reward > 0 ? 'good' : 'miss');
  if (G.status() !== 'playing') ui.restart.focus({ preventScroll: true });
}

function menu(open) {
  paused = open;
  if (open) {
    const options = (entries) => entries.map(([value, label]) => {
      const option = element('option', label);
      option.value = value;
      return option;
    });
    ui['shift-select'].replaceChildren(...options(Object.entries(copy().scenarios)));
    ui['tier-select'].replaceChildren(...options([0, 1, 2].map((tier) => [tier, t('tier' + tier)])));
    ui['shift-select'].value = viewState.taskId;
    ui['tier-select'].value = viewState.tier;
  }
  render();
  (open ? ui['shift-select'] : G.status() === 'playing' ? ui.pause : ui.restart).focus({ preventScroll: true });
}

function restart() {
  paused = false;
  if (currentRun) runtime.reset(currentRun);
  else G.reset(seed);
  if (viewState.tier === 2) tutorial?.skip();
  ui.controls.querySelector('[data-primary]')?.focus({ preventScroll: true });
}

function timerActive() {
  if (fast || document.hidden || paused || G.status() !== 'playing') return false;
  if (viewState.tier === 2 && viewState.phase === 'ask') return true;
  return hasActed && viewState.phase !== 'ask' && (viewState.calls.length > 0 || viewState.tier === 2);
}

function frame(now) {
  if (timerActive()) {
    elapsed += Math.max(0, Math.min(100, now - lastFrame));
    const wait = viewState.phase === 'ask' ? 880 : 1000 * Math.min(visible.secondsLeft, rules.waitSeconds);
    if (elapsed >= wait) act('wait');
    else if (viewState.phase !== 'ask') animateClock();
  }
  lastFrame = now;
  const last = viewState.calls.at(-1);
  drawing.paint(now, { live: visible.phase !== 'ask', age: now - changedAt,
    ok: last?.delta > 0, stopped: last?.kind === 'sustained', paused });
  requestAnimationFrame(frame);
}

ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  tutorial.setStrings(copy());
  render();
};
ui.sound.onclick = () => { sound = !sound; if (sound) playCue('good'); render(); };
ui.pause.onclick = ui['change-shift'].onclick = () => menu(true);
ui.resume.onclick = () => menu(false);
ui.restart.onclick = restart;
ui['start-shift'].onclick = () => {
  const split = Object.entries(presentation.manifest.env.tasks.splits)
    .find(([, { from, to }]) => seed >= from && seed <= to);
  const [name, { from }] = split ?? ['showcase', presentation.manifest.env.tasks.splits.showcase];
  currentRun = { seed: split ? seed : from + seed % 10000, split: name,
    difficulty: Number(ui['tier-select'].value), scenario: ui['shift-select'].value };
  restart();
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (paused || G.status() === 'playing') menu(!paused);
    return;
  }
  if (event.repeat || paused || event.target.matches('button,select,input') && ['Enter', ' '].includes(event.key)) return;
  const key = event.key.toLowerCase();
  const id = { enter: 'pass', ' ': 'wait', a: 'arm' }[key] ?? presentation.keys[key];
  if (id && G.legalActions().some((action) => action.id === id)) {
    event.preventDefault();
    act(id);
  }
});

await Promise.all(languages.map(async (locale) => {
  const response = await fetch('./i18n/' + locale + '.json');
  if (!response.ok) throw new Error('Locale unavailable: ' + locale);
  localeTables.set(locale, await response.json());
}));
G.reset(seed);
tutorial = createTutorial({ script: presentation.tutorial, strings: copy(), onReplay: restart });
window.__GA_READY__ = true;
requestAnimationFrame(frame);
