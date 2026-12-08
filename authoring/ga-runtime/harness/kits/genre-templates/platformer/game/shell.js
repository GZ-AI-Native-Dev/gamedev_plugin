import * as scene from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const actions = { run: '››', jump: '↗', wait: '◇' };
const ui = Object.fromEntries(['stage', 'objects', 'scenery', 'stats', 'news', 'end', 'menu', 'pause',
  'resume', 'reset', 'restart', 'locale', 'sound'].map((id) => [id, $('#' + id)]));
const ctx = $('canvas').getContext('2d', { alpha: false });
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const config = kernel.def.config;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const fast = query.has('fast');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const frameMs = config.stride / 32 * 1000;
const keys = { ArrowRight: 'run', KeyD: 'run', Space: 'jump', ArrowUp: 'jump', ArrowDown: 'wait' };
const controls = {};
let layout, palette, guidance, dictionary, before;
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false, sound = false, started = 0, pauseAt = 0, pausedFor = 0;
let effect = null, shown = null, lastState = null, tutorialStage = 0;
let live = false, nextAdvance = Infinity, heldKey = null, pointer = null, holdStarted = Infinity;
let flight, jumpQueued = false, painted;

window.__GA__ = G;
window.__GA_READY__ = false;
window.__GA_ART_STAGE__ = () => painted?.stage;
window.__GA_LIFE__ = () => painted?.life;

function value(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
const t = (key, model = {}) => (dictionary[lang][key] ?? '').replace(/\{(\w+)\}/g, (_, id) => model[id] ?? '');
const create = (tag, parent, className) => {
  const el = document.createElement(tag);
  el.className = className;
  parent.append(el);
  return el;
};

const roomName = create('span', ui.stats, 'room-name');
const roomNumber = create('span', roomName, 'room-number');
const roomText = create('span', roomName, '');
const meters = create('div', ui.stats, 'meters');
const meter = (name) => {
  const row = create('div', meters, 'meter ' + name);
  row.dataset.gaMeter = name;
  const readout = create('span', row, 'meter-readout');
  const track = create('div', row, 'meter-track');
  track.setAttribute('aria-hidden', 'true');
  const fill = create('div', track, 'meter-fill');
  return { row, readout, fill };
};
const speed = meter('momentum'), bell = meter('bell'), score = meter('pickups');
const instruction = create('p', ui.scenery, 'input-hint');
const delivered = create('span', $('#tally'), 'measure');
const falls = create('span', $('#tally'), 'measure');

function size() {
  const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
  if (layout?.w === w && layout.h === h && layout.dpr === dpr) return;
  const style = getComputedStyle(document.documentElement);
  palette = Object.fromEntries(roles.map((key) => [key, style.getPropertyValue('--ga-' + key).trim()]));
  palette.pack = presentation.pack;
  ctx.canvas.width = Math.round(w * dpr);
  ctx.canvas.height = Math.round(h * dpr);
  layout = scene.layoutFor(w, h, dpr);
  for (const [id, el] of Object.entries(controls)) {
    const { x, y } = layout.controls[id];
    el.style.left = x + 'px';
    el.style.top = y + 'px';
  }
  shown = null;
}

function paintHud(S, status) {
  const room = S.rooms[S.round];
  const model = { good: S.good, target: S.target, bad: S.bad, room: S.round + 1 };
  document.documentElement.lang = lang;
  document.title = t('title');
  value($('#mast h1'), t('title'));
  value($('.subtitle'), t('subtitle'));
  value($('.goal'), t('goal'));
  value(ui.locale, t('language'));
  value(ui.pause, t('pause'));
  value(ui.sound, t(sound ? 'mute' : 'sound'));
  ui.sound.setAttribute('aria-pressed', String(sound));
  value($('#menu h2'), t('paused'));
  value(ui.resume, t('resume'));
  value(ui.reset, t('restart'));
  value(ui.restart, t('restart'));
  value(roomNumber, t('roomProgress', model));
  value(roomText, dictionary[lang].rooms[S.round]);
  value(speed.readout, t('speedLabel'));
  speed.fill.style.width = Math.round(S.vx / config.physics.speed * 100) + '%';
  value(bell.readout, t('bell') + ' ' + S.remaining);
  bell.fill.style.width = Math.round(S.remaining / room.budget * 100) + '%';
  bell.row.dataset.low = S.remaining < 8 ? 'true' : 'false';
  value(score.readout, t('replayInfo', model));
  score.fill.style.width = S.good / S.target * 100 + '%';
  value(instruction, t(layout.phone ? 'touchKeys' : 'keys'));
  ui.stage.setAttribute('aria-label', t('stageLabel'));
  ui.objects.inert = paused || status !== 'playing';
  ui.menu.hidden = !paused;
  ui.end.hidden = status === 'playing';
  ui.stage.dataset.status = status;
  ui.stage.dataset.room = String(S.round);
  const tutorialVisible = S.round === 0 && S.turn <= 2 && tutorialStage < 2;
  const notice = tutorialVisible ? '' : t(S.notice);
  value(ui.news, notice);
  ui.news.hidden = !notice || status !== 'playing';
  ui.news.dataset.tone = S.events.includes('fall') ? 'danger' : 'success';
  for (const [id, el] of Object.entries(controls)) {
    const hot = tutorialVisible && id === (tutorialStage === 0 ? 'run' : 'jump');
    el.toggleAttribute('data-primary', hot);
    value(el.lastChild, t(id));
  }
  if (status !== 'playing') {
    const won = status === 'won';
    value($('#end h2'), t(won ? 'win' : 'loss'));
    const cause = $('#end [data-ga-cause]');
    value(cause, t(won ? 'wonReason' : 'expired'));
    cause.dataset.gaCause = won ? '' : 'bell';
    value(delivered, t('replayInfo', model));
    value(falls, t('fallCount', model));
  }
}

function pose(S) {
  return { x: S.x, y: S.y, vx: S.vx, vy: S.vy, round: S.round, ground: S.ground, events: S.events };
}

function drawingFlight(now, motion) {
  if (!flight || !motion) return null;
  const position = Math.max(0, (now - flight.start) / frameMs);
  const index = Math.min(flight.frames.length - 2, Math.floor(position));
  return { previous: flight.frames[index], current: flight.frames[index + 1], age: (position - index) * frameMs };
}

function draw(now) {
  size();
  if (paused) now = pauseAt;
  const motion = !reducedMotion.matches;
  const inFlight = drawingFlight(now, motion);
  const S = inFlight ? { ...flight.opening, ...inFlight.current } : kernel.S;
  const status = inFlight ? 'playing' : G.status();
  if (shown !== S.turn) {
    paintHud(S, status);
    shown = S.turn;
  }
  ui.stage.dataset.flight = flight ? 'true' : 'false';
  ui.stage.dataset.airborne = S.ground ? 'false' : 'true';
  const time = Math.max(0, now - started - pausedFor) / 1000;
  const age = inFlight?.age ?? (effect ? Math.max(0, now - effect.at) : Infinity);
  const visualEffect = inFlight ? { id: 'jump', events: inFlight.current.events } : effect;
  ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
  const { actor, pickup } = scene.paint(ctx, { state: S, before: inFlight?.previous ?? before, config, layout, palette, time: motion ? time : 0,
    effect: visualEffect, age, motion, status, setting: presentation.art.setting, frameMs });
  const subject = { ...actor, id: 'courier', kind: 'actor', layer: ctx.canvas };
  painted = {
    stage: { scene: 'room-' + S.round, subjects: [subject, { id: 'dock', kind: 'target', layer: ctx.canvas, bounds: pickup }] },
    life: { actors: [{ id: subject.id, role: 'player', x: actor.root.x, y: actor.bounds.y, height: actor.height,
      state: actor.state, revision: kernel.S.turn, action: visualEffect?.id }] },
  };
}

function soundFor(signals) {
  if (!sound) return;
  if (G.status() === 'won') playCue('won', 'triangle');
  else if (signals.some((cue) => cue === 'fall' || cue === 'expired')) playCue('miss', 'triangle');
  else if (signals.some((cue) => cue === 'sample' || cue === 'land' || cue === 'takeoff')) playCue('good', 'triangle');
}

function settleJump(opening, now) {
  const frames = [pose(opening), pose(kernel.S)];
  while (G.status() === 'playing' && !kernel.S.ground) {
    G.step('wait');
    const S = kernel.S;
    const point = pose(S);
    if (S.round !== opening.round) {
      // Keep the launch room in view until the actual dock contact that changes rooms.
      const contact = S.samples.at(-1);
      Object.assign(point, { x: contact.x, y: opening.rooms[opening.round].rise, round: opening.round });
    } else if (S.events.includes('fall')) {
      Object.assign(point, { x: frames.at(-1).x, y: -23, ground: 0 });
    }
    frames.push(point);
  }
  flight = { start: now, until: now + frameMs * (frames.length - 1), opening, frames };
  ui.stage.dataset.flight = 'true';
  effect = { at: now, id: 'jump', events: [...kernel.S.events] };
  before = pose(kernel.S);
  shown = null;
}

function stepLive(id, now, gesture) {
  if (paused) return;
  if (flight) {
    if (id === 'jump' && now >= flight.until - config.buffer * 1000 / 32) jumpQueued = true;
    return;
  }
  if (G.status() !== 'playing') return;
  if (gesture) live = !fast;
  const opening = id === 'jump' && live ? G.state() : null;
  if (!G.step(id)) return;
  if (opening && kernel.S.events.includes('takeoff') && !kernel.S.ground) settleJump(opening, now);
  nextAdvance = now + frameMs;
  if (!flight) {
    soundFor(kernel.S.events);
    if (G.status() !== 'playing') {
      draw(now);
      ui.restart.focus({ preventScroll: true });
    }
  } else if (sound) playCue('good', 'triangle');
}

function clearInputs() {
  heldKey = null;
  pointer = null;
  holdStarted = Infinity;
  jumpQueued = false;
}

kernel.on((event, action) => {
  const S = kernel.S, now = performance.now();
  shown = null;
  if (event !== 'step') {
    lastState = { x: S.x, y: S.y, round: S.round, ground: S.ground };
    before = lastState;
    live = false;
    clearInputs();
    nextAdvance = Infinity;
    effect = null;
    flight = null;
    started = now;
    pausedFor = 0;
    tutorialStage = S.turn === 0 ? 0 : 2;
    if (S.turn === 0) guidance?.start();
    else guidance?.skip();
    document.body.classList.toggle('past-tutorial', S.turn >= 5 || S.round > 0);
    return;
  }
  before = lastState;
  lastState = { x: S.x, y: S.y, round: S.round, ground: S.ground };
  effect = { at: now, id: action.id, events: [...S.events], lastState: before };
  if (S.turn === 1 && action.id === 'run') {
    tutorialStage = 1;
    guidance?.actionApplied('run');
  } else if (tutorialStage === 1 && action.id === 'jump' && S.events.includes('takeoff')) {
    tutorialStage = 2;
    guidance?.actionApplied('jump');
  } else if (S.turn >= 3 && tutorialStage < 2) {
    tutorialStage = 2;
    guidance?.skip();
  }
  document.body.classList.toggle('past-tutorial', S.turn >= 5 || S.round > 0);
});

for (const [id, symbol] of Object.entries(actions)) {
  const el = create('button', ui.objects, 'ga-button target stride-control ' + id);
  el.type = 'button';
  el.dataset.gaAction = el.dataset.gaWorldObject = id;
  const icon = create('span', el, 'symbol');
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = symbol;
  create('span', el, 'verb');
  el.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || paused || G.status() !== 'playing') return;
    const now = performance.now();
    if (id === 'run' && !fast && pointer === null) {
      pointer = event.pointerId;
      holdStarted = now + frameMs;
      el.setPointerCapture(pointer);
    }
    stepLive(id, now, true);
  });
  el.addEventListener('click', (event) => {
    // Keyboard activation and assistive technology send a click without a pointer press.
    if (!event.detail) stepLive(id, performance.now(), true);
  });
  controls[id] = el;
}

function releasePointer(event) {
  if (event.pointerId !== pointer) return;
  pointer = null;
  holdStarted = Infinity;
}
document.addEventListener('pointerup', releasePointer);
document.addEventListener('pointercancel', releasePointer);
controls.run.addEventListener('lostpointercapture', releasePointer);
window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', clearInputs);

function pause(next) {
  if ((G.status() !== 'playing' && !flight) || paused === next) return;
  const now = performance.now();
  paused = next;
  if (next) {
    pauseAt = now;
    clearInputs();
  } else {
    pausedFor += now - pauseAt;
    if (effect) effect.at += now - pauseAt;
    if (flight) {
      flight.start += now - pauseAt;
      flight.until += now - pauseAt;
    }
    nextAdvance = now + frameMs;
  }
  shown = null;
  draw(now);
  (paused ? ui.resume : ui.pause).focus({ preventScroll: true });
}
function restart() {
  paused = false;
  G.reset(seed);
  draw(performance.now());
  controls.run.focus({ preventScroll: true });
}
ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.restart.onclick = ui.reset.onclick = restart;
ui.sound.onclick = () => {
  sound = !sound;
  if (sound) playCue('good', 'triangle');
  shown = null;
};
ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guidance.setStrings(dictionary[lang]);
  shown = null;
  draw(performance.now());
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { pause(!paused); return; }
  const id = keys[event.code];
  if (!id || event.altKey || event.ctrlKey || event.metaKey || paused || (G.status() !== 'playing' && !flight) ||
      event.code === 'Space' && event.target.closest?.('button:not([data-ga-action])')) return;
  event.preventDefault();
  if (event.repeat) return;
  if (id === 'run') heldKey = event.code;
  stepLive(id, performance.now(), true);
});
document.addEventListener('keyup', (event) => {
  if (event.code === heldKey) heldKey = null;
});

function frame(now) {
  if (!paused && !document.hidden && !fast) {
    if (flight && now >= flight.until) {
      flight = null;
      shown = null;
      if (!reducedMotion.matches) effect.at = now;
      soundFor(kernel.S.events);
      if (G.status() !== 'playing') {
        draw(now);
        ui.restart.focus({ preventScroll: true });
      } else if (jumpQueued) stepLive('jump', now, false);
      jumpQueued = false;
    }
    if (!flight && G.status() === 'playing') {
      const holding = pointer !== null && now >= holdStarted;
      if (holding && now >= nextAdvance) stepLive('run', now, true);
      else if (live && now >= nextAdvance) {
        if (heldKey) stepLive('run', now, false);
        else if (!kernel.S.ground) stepLive('wait', now, false);
      }
    }
  }
  draw(now);
  requestAnimationFrame(frame);
}

try {
  dictionary = Object.fromEntries(await Promise.all(['en', 'zh-CN'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    return [locale, await response.json()];
  })));
  G.reset(seed);
  size();
  guidance = createTutorial({ script: presentation.tutorial, strings: dictionary[lang], onReplay: restart });
  draw(performance.now());
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  ui.news.textContent = error.message;
  throw error;
}
