// Browser shell adapted from the shared genre template shell for a three-wire bench.
import { geometry, paintBench, paintSignals, paintTester, plugIcon } from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const ui = Object.fromEntries(['stage', 'objects', 'settings', 'stats', 'news', 'end', 'menu', 'pause', 'resume',
  'reset', 'restart', 'locale', 'sound', 'hint', 'workbar', 'operation', 'hint-note', 'new-layout', 'board-description']
  .map((id) => [id, $('#' + id)]));
const canvas = $('#signals');
const ctx = canvas.getContext('2d');
const backdrop = $('#bench');
const bg = backdrop.getContext('2d', { alpha: false });
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { view } = kernel.def;
const query = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const copy = {};
const palette = Object.fromEntries(['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground']
  .map((name) => [name, getComputedStyle(document.documentElement).getPropertyValue('--ga-' + name).trim()]));
const facade = document.documentElement.dataset.facade;
const wave = facade === 'ridge' ? 'square' : 'triangle';
window.__GA_ART_STAGE__ = () => ({ scene: 'wire-bench', subjects: tester ? [
  { ...tester, layer: canvas },
  ...Array.from(ui.objects.querySelectorAll('[data-ga-world-object]'), (layer) => ({
    id: layer.dataset.gaWorldObject, kind: 'target', bounds: layer.getBoundingClientRect().toJSON(), layer,
  })),
] : [] });
window.__GA_LIFE__ = () => ({ version: 1, actors: tester ? [{
  id: tester.id, role: 'npc', x: tester.root.x, y: tester.face.top + 8, height: tester.height,
  pose: tester.pose, state: effect && tester.pose !== 'idle' ? 'reacting' : 'idle',
  revision: poseRevision, action: effect?.id ?? null,
}] : [] });

const wires = 'ABC';
const plugs = ['straight', 'cross-top', 'cross-bottom'];

let seed = (Number(query.get('seed')) >>> 0) || 1;
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let muted = query.get('sound') !== 'on';
let paused = false;
let guide;
let guideStep = 0;
let hint = 0;
let layout;
let start = 0;
let pauseTime = 0;
let effect = null;
let resultFocus = false;
let tester;
let poseRevision = 0;

window.__GA__ = G;
window.__GA_READY__ = false;
const t = (key, values = {}) => (copy[lang]?.[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
const fill = (el, value) => { el.textContent = value; };

function draw() {
  const now = paused ? pauseTime : performance.now();
  const age = reduced.matches || !effect ? 2000 : now - effect.at;
  const time = reduced.matches ? 0 : Math.max(0, (now - start) / 1000);
  ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
  ctx.clearRect(0, 0, layout.w, layout.y + layout.bh);
  paintSignals(ctx, layout, palette, facade, time, age, effect, reduced.matches);
  tester = paintTester(ctx, layout, facade, time, age, effect, reduced.matches, G.status());
}

function button(id, parent, { icon, x, width } = {}) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'ga-button';
  el.dataset.gaAction = id;
  el.title = id === 'undo' || id === 'wait' ? t('turnCost') : t(id);
  if (icon !== undefined) {
    el.dataset.gaWorldObject = id;
    el.setAttribute('aria-describedby', 'board-description');
    el.classList.add('plug');
    el.style.left = x + 'px';
    el.style.width = width + 'px';
    if (icon >= 0) el.append(plugIcon(icon));
  }
  const label = document.createElement('span');
  label.textContent = t(id);
  el.append(label);
  el.onclick = () => act(id);
  parent.append(el);
  return el;
}

function focusAction(id) {
  const target = ui.stage.querySelector(`[data-ga-action="${id}"]`) ??
    ui.objects.querySelector('button') ?? ui.hint;
  target?.focus({ preventScroll: true });
}

function act(id) {
  if (paused || G.status() !== 'playing') return;
  const keyboard = document.activeElement?.matches(':focus-visible');
  resultFocus = keyboard;
  if (G.step(id)) {
    if (!muted) playCue(G.status() === 'won' ? 'won' : kernel.S.ok ? 'good' : 'miss', wave);
    if (keyboard && G.status() === 'playing') focusAction(id);
  }
  resultFocus = false;
}

function showHints(board, pieces) {
  const details = hint ? view.advice(board, pieces) : null;
  const witness = details?.witness;
  ui.hint.setAttribute('aria-expanded', String(hint > 0));
  fill(ui.hint, t(hint === 3 ? 'hintClose' : hint ? 'hintMore' : 'hint'));
  ui['hint-note'].hidden = !hint || G.status() !== 'playing';
  if (hint === 1) fill(ui['hint-note'], witness ? t('where', witness) : t('whereDone'));
  if (hint === 2) fill(ui['hint-note'], witness ? t('why', { ...witness, lane: witness.lane + 1, wire: wires[witness.want] }) : t('howTest'));
  if (hint === 3) fill(ui['hint-note'], details.move === 'undo' ? t('howUndo') :
    details.move === 'test' ? t('howTest') : t('how', { move: t(details.move) }));
  return witness;
}

function lossReason(S) {
  for (const [index, receipt] of S.receipts.entries()) {
    const board = S.boards[index];
    if (receipt.length < board.slots.length) return t('openLoss', { board: index + 1 });
    const fault = view.inspect(board, receipt).find(({ ok }) => !ok);
    if (fault) return t('wireLoss', { board: index + 1, bay: fault.socket,
      want: wires[fault.want], actual: wires[fault.actual] });
  }
  return t('lossReason');
}

function redraw() {
  const S = kernel.S;
  const board = S.boards[S.round];
  const playing = G.status() === 'playing';
  const won = G.status() === 'won';
  const witness = showHints(board, S.pieces);
  const { width, height } = ui.stage.getBoundingClientRect();
  const dpr = devicePixelRatio || 1;
  for (const layer of [canvas, backdrop]) {
    if (layer.width !== Math.round(width * dpr) || layer.height !== Math.round(height * dpr)) {
      layer.width = Math.round(width * dpr);
      layer.height = Math.round(height * dpr);
    }
  }
  layout = geometry(width, height, board.slots.length, S.pieces.length);
  layout.dpr = dpr;
  const orders = view.trace(board, S.pieces);
  const probes = view.inspect(board, S.pieces);

  document.documentElement.lang = lang;
  document.title = t('title');
  const labels = { '#mast h1': 'title', '.subtitle': 'subtitle', '.goal': 'goal', '#pause': 'pause', '#locale': 'language',
    '#sound': muted ? 'sound' : 'mute', '#menu h2': 'paused', '#resume': 'resume', '#reset': 'restart',
    '#restart': 'repeat', '#new-layout': 'nextSeed', '#end h2': won ? 'win' : 'loss' };
  for (const [selector, key] of Object.entries(labels)) fill($(selector), t(key));
  ui.sound.setAttribute('aria-pressed', String(!muted));
  ui.pause.disabled = !playing;
  ui.objects.inert = paused || !playing;
  ui.workbar.inert = paused || !playing;
  ui.settings.inert = paused;
  ui.stage.dataset.status = G.status();
  ui.workbar.hidden = !playing;
  ui.end.hidden = playing;
  ui.menu.hidden = !paused;
  ui.news.hidden = !S.notice || !playing || !!hint;
  ui.news.dataset.tone = S.notice && !S.ok ? 'danger' : 'success';
  fill(ui.news, S.notice ? t(S.notice) : '');
  fill($('#end [data-ga-cause]'), won ? t('winReason') : lossReason(S));
  fill($('#tally'), t('finishedCount', S));

  ui.stats.replaceChildren();
  const boardNumber = document.createElement('span');
  boardNumber.className = 'measure';
  boardNumber.textContent = t('bench', { round: S.round + 1, total: S.target });
  ui.stats.append(boardNumber);
  const remaining = document.createElement('span');
  remaining.className = 'measure remaining';
  remaining.textContent = t('left', { left: board.limit - S.spent });

  ui.objects.replaceChildren();
  ui.operation.replaceChildren();
  if (playing) {
    const legal = G.legalActions();
    const plugs = legal.filter(({ type }) => type === 'wire' || type === 'check');
    const { gap, buttonWidth, controlX } = layout;
    for (const [index, action] of plugs.entries()) {
      const x = controlX + (index - (plugs.length - 1) / 2) * (buttonWidth + gap);
      button(action.id, ui.objects, { icon: action.piece ?? -1, x, width: buttonWidth });
    }
    for (const { id, type } of legal) {
      if (type === 'undo' || type === 'wait') button(id, ui.operation);
    }
    ui.operation.prepend(remaining);
  }

  const reads = board.checks.map(([bay, lane, want]) => {
    const probe = probes.find((item) => item.socket === bay && item.lane === lane);
    return t('boardRead', { bay, lane: lane + 1, wire: wires[want] }) + ' ' +
      t(probe ? probe.ok ? 'checkOk' : 'checkBad' : 'checkPending');
  });
  const hardware = board.slots.map((mask, i) => t('bayChoices', { bay: i + 1,
    choices: plugs.filter((_, piece) => mask & (1 << piece)).map((id) => t(id)).join(lang === 'en' ? ', ' : '、'),
  }));
  fill(ui['board-description'], [t('wireDiagram'), ...hardware, ...reads].join(' '));
  for (const [key, val] of Object.entries({
    '--tray-top': layout.controlsY + 'px', '--status-top': layout.controlsY + 71 + 'px',
    '--bench-top': layout.y + 'px', '--board-margin': layout.x + 'px',
  })) {
    ui.stage.style.setProperty(key, val);
  }
  bg.setTransform(dpr, 0, 0, dpr, 0, 0);
  paintBench(bg, layout, palette, facade, { board, orders, probes, hint: witness, state: S,
    status: G.status(), labels: { bays: t('baysTitle'), source: t('inputs') }, lang });
  draw();
  if (resultFocus && !playing) ui.restart.focus({ preventScroll: true });
}

function restart(newSeed = seed) {
  seed = newSeed;
  paused = false;
  G.reset(seed);
}

kernel.on((event, action) => {
  hint = 0;
  if (event === 'step') {
    poseRevision++;
    effect = { at: performance.now(), ok: kernel.S.ok, id: action.id, slot: kernel.S.pieces.length };
  } else {
    effect = null;
    start = performance.now();
    if (event === 'reset') {
      paused = false;
      guideStep = 0;
    }
  }
  redraw();
  if (event === 'reset') guide?.start();
  else if (event === 'step') {
    if (guide?.actionApplied(action.id)) guideStep++;
    if (kernel.S.turn > 2 && guideStep < presentation.tutorial.steps.length) guide?.skip();
  }
  document.body.classList.toggle('past-tutorial', kernel.S.turn > 2);
});

function pause(next) {
  if (G.status() !== 'playing') return;
  const now = performance.now();
  if (next) pauseTime = now;
  else {
    const duration = now - pauseTime;
    start += duration;
    if (effect) effect.at += duration;
  }
  paused = next;
  redraw();
  (paused ? ui.resume : ui.pause).focus();
}

ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  const id = document.activeElement?.dataset.gaAction;
  redraw();
  guide?.setStrings(copy[lang]);
  if (id) focusAction(id);
};
ui.sound.onclick = () => {
  muted = !muted;
  if (!muted) playCue('good', wave);
  redraw();
};
ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.restart.onclick = ui.reset.onclick = () => {
  restart();
  focusAction(presentation.tutorial.steps[0].action);
};
ui['new-layout'].onclick = () => {
  const next = ((seed + 1) >>> 0) || 1;
  query.set('seed', String(next));
  history.replaceState(null, '', '?' + query);
  restart(next);
  focusAction(presentation.tutorial.steps[0].action);
};
ui.hint.onclick = () => { hint = (hint + 1) % 4; redraw(); };
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') pause(!paused); });
window.addEventListener('resize', redraw);
reduced.addEventListener('change', draw);

function frame() {
  if (!paused && !document.hidden && !reduced.matches) draw();
  requestAnimationFrame(frame);
}

for (const locale of ['en', 'zh-CN']) {
  const response = await fetch('./i18n/' + locale + '.json');
  if (!response.ok) throw new Error('Could not load locale: ' + locale);
  copy[locale] = await response.json();
}
restart();
guide = createTutorial({ script: presentation.tutorial, strings: copy[lang], onReplay: () => restart() });
window.__GA_READY__ = true;
performance.mark('ga:first-playable-frame');
requestAnimationFrame(frame);
