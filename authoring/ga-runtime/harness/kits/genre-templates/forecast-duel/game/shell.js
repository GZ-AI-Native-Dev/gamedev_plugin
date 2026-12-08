// Shared across the forecast themes. Uses the Game-Anything shell's kernel, menu and tutorial contracts.
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import { paintScene, paintTrace } from './scene.js';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const at = (id) => document.getElementById(id);
const stage = at('stage');
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { config, env, meta } = kernel.def;
const params = new URLSearchParams(location.search);
const seed = (Number(params.get('seed')) >>> 0) || 1;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const fast = params.has('fast');
const dictionaries = {};
const langCode = () => params.get('lang') === 'en' ? 'en' : 'zh-CN';
let lang = langCode();
let paused = false;
let sound = false;
let tutorial;
let shownReveal;
let lastPaint = 0;
let impactAt = -10000;
let pennantAt = -10000;
let paintData;
let palette;
let announcementAt = 0;

window.__GA__ = G;
window.__GA_READY__ = false;
const direction = { warmer: 'up', cooler: 'down', same: 'steady' };
const arrows = { warmer: '↗', cooler: '↘', same: '→' };
const t = (key, values = {}) => dictionaries[lang][key]
  .replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
const content = (id, value) => { if (at(id).textContent !== value) at(id).textContent = value; };
const signed = (n) => n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0';
const tutorialStrings = () => ({ ...dictionaries[lang], goal: t('goal', kernel.S) });

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function labelActions(legal, o, copy) {
  const temp = o.stage === 'temp';
  at('objects').dataset.stage = o.stage;
  const buttons = legal.map(({ id, idle }) => {
    const trend = idle ? 'same' : id.slice(5);
    const pick = idle ? meta.CATS.indexOf(o.todayOutcome) : meta.CATS.indexOf(id.slice(4));
    const label = temp ? t(direction[trend]) : idle ? t('sameAsToday') : copy.outcomes[pick];
    const icon = node('span', temp ? arrows[trend] : presentation.art.symbols[pick], 'action-symbol');
    icon.setAttribute('aria-hidden', 'true');
    const button = node('button', '', 'ga-button forecast-action');
    button.type = 'button';
    button.dataset.gaAction = id;
    if (!idle) button.dataset.gaWorldObject = id;
    if (idle && !temp) button.classList.add('persistence');
    button.append(icon, node('span', label));
    button.onclick = () => {
      if (paused) return;
      const byKeyboard = button.matches(':focus-visible');
      if (!G.step(id)) return;
      if (byKeyboard) (stage.querySelector('#objects button') || at('restart')).focus({ preventScroll: true });
    };
    return button;
  });
  at('objects').replaceChildren(...buttons);
}

function showReadings(o, copy) {
  content('readings', t('readings'));
  const commission = at('commission');
  const status = o.bigDay ? t('doubled') : t('nextJob');
  commission.textContent = status + ' · ' + copy.events[o.tomorrowEvent];
  commission.dataset.stakes = o.bigDay ? 'double' : 'normal';
  content('trend-label', copy.measure + ' · ' + arrows[o.trend] + ' ' + t(direction[o.trend]));
  const readings = o.signals.map((code, i) => {
    const item = node('div', '', 'signal');
    const choice = config.channels[i].codes.indexOf(code);
    const symbol = node('span', presentation.art.symbols[choice] ?? '—', 'signal-symbol');
    symbol.setAttribute('aria-hidden', 'true');
    const label = node('span', copy.channels[i]);
    const reading = node('strong', copy.clues[i][code] ?? t('offline'));
    item.dataset.availability = code === -1 ? 'offline' : 'online';
    item.append(symbol, label, reading);
    return item;
  });
  at('signals').replaceChildren(...readings);
  paintTrace(at('trend-canvas'), o.trace, palette);
}

function showLast(reveal, copy) {
  content('reveal-title', reveal ? t('revealHeading', reveal) : t('paperRun'));
  if (!reveal) {
    content('reveal-copy', t('opening'));
    content('change', '');
    at('reveal').dataset.tone = 'neutral';
    return;
  }
  const actual = meta.CATS.indexOf(reveal.act);
  content('reveal-copy', presentation.art.symbols[actual] + ' ' + t('reveal',
    { outcome: copy.outcomes[actual], trend: t(direction[reveal.tact]) }));
  content('change', t('change', { points: signed(reveal.delta) }) + (reveal.halved ? ' · ' + t('halved') : ''));
  at('reveal').dataset.tone = reveal.delta >= 0 ? 'success' : 'danger';
}

function showEnd(status, o, state) {
  const end = at('end');
  end.hidden = status === 'playing';
  if (end.hidden) return;
  content('result-title', t(status === 'won' ? 'win' : 'loss'));
  $('[data-ga-cause]').dataset.gaCause = status === 'won' ? '' : 'trust';
  $('[data-ga-cause]').textContent = t(status === 'won' ? 'wonWhy' : o.trust ? 'lostWhy' : 'bustWhy', o);
  content('result-count', t('played', { done: state.history.length, days: o.days }) +
    ' · ' + t('you') + ' ' + o.playerHits + ' / ' + dictionaries[lang].rivalName + ' ' + o.rivalHits);
  const marks = state.history.map(({ fc, act }) => {
    const mark = node('span', fc === act ? '●' : '×', fc === act ? 'did-hit' : 'did-miss');
    mark.setAttribute('aria-label', t(fc === act ? 'hit' : 'miss'));
    return mark;
  });
  at('record').replaceChildren(...marks);
}

function draw() {
  const S = kernel.S;
  const o = env.observe(S);
  const copy = dictionaries[lang];
  const status = G.status();
  const reveal = S.history.at(-1);
  const displayedOutcome = status === 'playing' ? o.todayOutcome : reveal?.act ?? o.todayOutcome;
  const outcome = meta.CATS.indexOf(displayedOutcome);
  paintData = { outcome, pennant: o.pennant, settled: Boolean(reveal) };
  document.documentElement.lang = lang;
  document.title = copy.title;
  content('subtitle', copy.subtitle);
  $('#mast h1').textContent = copy.title;
  $('.goal').textContent = t('goal', o);
  for (const id of ['locale', 'sound', 'pause', 'pause-title', 'resume', 'restart', 'reset']) {
    const keys = { locale: 'language', sound: sound ? 'mute' : 'sound', 'pause-title': 'paused', reset: 'restart' };
    content(id, t(keys[id] ?? id));
  }
  at('sound').setAttribute('aria-pressed', String(sound));
  content('day', t('day', { ...o, day: Math.min(o.days, o.day) }));
  content('trust-label', t('quota', o));
  const meter = at('meter');
  meter.style.setProperty('--trust', (o.trust * 100 / config.trustCap) + '%');
  meter.style.setProperty('--target', (o.target * 100 / config.trustCap) + '%');
  const danger = o.trust < Math.min(7, o.target);
  Object.assign(meter.dataset, { gaMin: 0, gaMax: config.trustCap, gaThreshold: 0,
    gaFail: 'below', gaLevel: danger ? 'danger' : 'ok', gaMeterLabel: t('trust') });
  for (const [key, value] of Object.entries({ label: t('trust'), valuemin: 0, valuemax: config.trustCap, valuenow: o.trust })) {
    meter.setAttribute('aria-' + key, String(value));
  }
  content('hits-label', t('hits'));
  content('player-hits', t('you') + ' ' + o.playerHits);
  content('rival-hits', copy.rivalName + ' ' + o.rivalHits);
  content('place', copy.place);
  content('today', t('today') + ' · ' + copy.outcomes[outcome]);
  content('bark', S.turn < 2 ? copy.bark : copy.rivalName + ' · ' + copy.outcomes[meta.CATS.indexOf(reveal?.grandpa ?? displayedOutcome)]);
  showReadings(o, copy);
  showLast(reveal, copy);
  content('call', t(o.stage === 'temp' ? 'tempTitle' : 'skyTitle'));
  content('locked', o.stage === 'sky' ? t('locked', { move: t(direction[o.pennant]) }) : '');
  labelActions(G.legalActions(), o, copy);
  at('objects').inert = paused || status !== 'playing';
  stage.dataset.status = status;
  stage.dataset.stage = o.stage;
  at('menu').hidden = !paused;
  showEnd(status, o, S);
  paint(performance.now());
}

function paint(now) {
  if (!paintData) return;
  paintScene(at('world'), palette, presentation.art.scene, {
    ...paintData, time: motion.matches || fast ? 0 : now / 1000,
    age: motion.matches || fast ? 1000 : now - impactAt,
    pennantAge: motion.matches || fast ? 1000 : now - pennantAt,
    tone: at('reveal').dataset.tone,
  });
}

function animate(now) {
  if (!document.hidden && !paused && !motion.matches && !fast && now - lastPaint > 29) {
    lastPaint = now;
    paint(now);
  }
  requestAnimationFrame(animate);
}

kernel.on((kind, action) => {
  if (kind !== 'step') {
    shownReveal = null;
    impactAt = -10000;
    pennantAt = -10000;
    announcementAt = 0;
    draw();
    if (kind === 'reset') tutorial?.start();
    else tutorial?.skip();
    document.body.classList.toggle('past-tutorial', kernel.S.turn > 1);
    return;
  }
  const { S } = kernel;
  const last = S.history.at(-1);
  if (S.events[0]?.kind === 'pennant') pennantAt = performance.now();
  if (last && last !== shownReveal) {
    impactAt = performance.now();
    shownReveal = last;
  }
  draw();
  if (S.turn === 1 && action.id === 'temp-warmer') tutorial?.actionApplied(action.id);
  else if (S.turn === 2) {
    if (!tutorial?.actionApplied(action.id)) tutorial?.skip();
    announcementAt = performance.now();
    const stamp = announcementAt;
    setTimeout(() => {
      if (announcementAt === stamp) document.body.classList.add('past-tutorial');
    }, fast ? 0 : 1250);
  } else if (S.turn === 1) tutorial?.skip();
  if (S.turn > 2) document.body.classList.add('past-tutorial');
  if (sound) playCue(G.status() === 'won' ? 'won' : S.events[0]?.delta < 0 ? 'miss' : 'good',
    presentation.art.scene === 'print-room' ? 'square' : 'triangle');
});

function pause(next) {
  if (G.status() !== 'playing') return;
  paused = next;
  draw();
  at(paused ? 'resume' : 'pause').focus();
}

function restart() {
  paused = false;
  G.reset(seed);
  stage.querySelector('#objects button')?.focus({ preventScroll: true });
}

at('locale').onclick = () => {
  params.set('lang', lang === 'en' ? 'zh-CN' : 'en');
  lang = langCode();
  history.replaceState(null, '', '?' + params);
  draw();
  tutorial?.setStrings(tutorialStrings());
};
at('sound').onclick = () => {
  sound = !sound;
  if (sound) playCue('good', 'triangle');
  draw();
};
at('pause').onclick = () => pause(true);
at('resume').onclick = () => pause(false);
at('restart').onclick = at('reset').onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pause(!paused);
});
window.addEventListener('resize', () => {
  if (!palette) return;
  paintTrace(at('trend-canvas'), env.observe(kernel.S).trace, palette);
  paint(performance.now());
});

try {
  await Promise.all(['en', 'zh-CN'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    dictionaries[locale] = await response.json();
  }));
  const tokens = getComputedStyle(document.documentElement);
  palette = Object.fromEntries(['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground']
    .map((role) => [role, tokens.getPropertyValue('--ga-' + role).trim()]));
  stage.dataset.scene = presentation.art.scene;
  G.reset(seed);
  tutorial = createTutorial({ script: presentation.tutorial, strings: tutorialStrings(), onReplay: restart });
  window.__GA_READY__ = true;
  requestAnimationFrame(animate);
} catch (error) {
  at('reveal-copy').textContent = error.message;
  throw error;
}
