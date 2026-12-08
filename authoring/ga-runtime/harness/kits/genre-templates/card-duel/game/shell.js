// Game-Anything shell lifecycle with Card Duel's two-seat controller and bench layout.
import presentation from './presentation.js';
import { createDuel } from './duel.mjs';
import { createTutorial } from './tutorial.mjs';
import { playCue } from './sound.js';
import { createBenchPainter, createHallPainter, paintCertificate, paintGlyph } from './scene.js';

const $ = (selector) => document.querySelector(selector);
const byId = (id) => document.getElementById(id);
const text = (id, value) => { byId(id).textContent = value; };
const { manifest, tutorial, instrument } = presentation;
const rules = window.GAME_RULES;
const { config } = rules;
const { api: G, kernel } = createDuel(manifest, { id: manifest.id, version: manifest.version, digest: 'browser' },
  window.GAKernel, rules);
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const paint = [createBenchPainter(byId('own-canvas'), instrument, 0), createBenchPainter(byId('rival-canvas'), instrument, 1)];
const hall = createHallPainter(byId('hall-canvas'), instrument);
const table = byId('table');
const stage = byId('stage');
const hand = byId('hand');
const end = byId('end');
const menu = byId('menu');
const dictionaries = {};
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let sound = false;
let dirty = true;
let guide;
let performanceTime = 0;
let effect = null;
let step = null;
let resetGuide = false;
let skipGuide = false;

window.__GA__ = G;
window.__GA_READY__ = false;
window.__GA_ART_STAGE__ = () => ({ scene: 'instrument-bench', subjects: [paint[0].subject()].filter(Boolean) });
window.__GA_LIFE__ = () => ({ actors: [paint[0].reaction()].filter(Boolean) });

const t = (key, values = {}) => dictionaries[lang][key].replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
const number = (value) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
const metric = (value) => `${number(value)} ${t('unit')}`;

function goal() {
  return t('goal', { rival: t('rival'), quota: kernel.S.quota });
}

function tutorialStrings() {
  return { ...dictionaries[lang], goal: goal() };
}

function button({ card, id, legal, selected, reading }) {
  const element = document.createElement('button');
  element.className = 'ga-button fitting';
  element.type = 'button';
  element.dataset.gaAction = id;
  element.dataset.gaWorldObject = id;
  element.dataset.join = card.join;
  element.disabled = !legal;
  if (selected) element.dataset.tutorialFocus = '';
  const values = { join: t(card.join), part: t('component'), value: metric(card.value), cost: card.cost,
    preview: metric(rules.connect(reading, card)) };
  element.setAttribute('aria-label', t('cardLabel', values));
  const icon = document.createElement('span');
  icon.className = 'fitting-icon';
  icon.setAttribute('aria-hidden', 'true');
  const glyph = document.createElement('canvas');
  glyph.width = Math.round(112 * devicePixelRatio);
  glyph.height = Math.round(56 * devicePixelRatio);
  paintGlyph(glyph, instrument, card.join);
  icon.append(glyph);
  const name = document.createElement('strong');
  name.textContent = values.join;
  const readingTag = document.createElement('span');
  readingTag.className = 'part-value';
  readingTag.textContent = values.value;
  const cost = document.createElement('span');
  cost.className = 'part-cost';
  cost.textContent = t('workCost', values);
  element.append(icon, name, readingTag, cost);
  element.onclick = () => act(id);
  return element;
}

function updateHand(S) {
  const bench = S.benches[0];
  hand.dataset.count = bench.hand.length;
  const legal = new Set(S.active === 0 ? G.legalActions().map(({ id }) => id) : []);
  const cards = bench.hand.map((part, slot) => {
    const id = 'card-' + slot;
    if (part !== -1) return button({
      card: config.parts[part], id, legal: legal.has(id), reading: bench.reading,
      selected: S.round === 0 && S.turn === slot,
    });
    const empty = document.createElement('div');
    empty.className = 'fitting used';
    empty.setAttribute('aria-label', t('socket'));
    empty.innerHTML = '<span aria-hidden="true"></span>';
    return empty;
  });
  hand.replaceChildren(...cards);
  byId('lock').disabled = !legal.has('lock');
}

function update() {
  dirty = false;
  const S = kernel.S;
  const status = G.status();
  const view = rules.env.observe(S, 'player');
  const { heat, target, nextTarget, quota, work, scores, readings, errors, bands } = view;
  const rival = t('rival');
  const turnReview = S.record.at(-1);
  const liveResult = turnReview && (S.events.includes('heat-scored') || status !== 'playing');
  const lastRival = liveResult ? turnReview.readings[1] : readings[1];
  const projected = rules.grade(readings[0], target, bands);

  document.documentElement.lang = lang;
  document.documentElement.dataset.pack = manifest.templateStyle.pack;
  document.title = t('title');
  $('[data-ga-copy="title"]').textContent = t('title');
  $('[data-ga-copy="subtitle"]').textContent = t('subtitle');
  $('.goal').textContent = goal();
  stage.dataset.status = status;
  stage.dataset.paused = String(paused);
  table.inert = paused || status !== 'playing';
  menu.hidden = !paused;
  end.hidden = status === 'playing';
  text('heat', t('heat', { heat, total: config.rounds }));
  text('target-label', t('target'));
  text('target-value', metric(target));
  text('next-target', nextTarget ? t('nextTarget', { reading: metric(nextTarget) }) : '');
  text('own-name', t('you'));
  text('own-detail', t('measurement'));
  text('own-score', scores[0]);
  text('own-reading', metric(readings[0]));
  text('own-preview', t('pointPreview', { points: projected }));
  text('rival-name', t('rivalBench', { rival }));
  text('rival-detail', t('rivalHand', { count: S.benches[1].hand.filter((id) => id >= 0).length }));
  text('rival-score', scores[1]);
  text('rival-reading', metric(lastRival));
  text('rival-preview', liveResult ? t('locked') : turnReview ? t('lastReading', { reading: metric(turnReview.readings[1]) }) : t('reading'));
  text('work', t('work', { left: work, max: config.work }));
  text('piles', t('draw', { count: view.draw }) + '  /  ' + t('discard', { count: view.discard.length }));
  text('hand-title', t('yourHand'));
  text('tolerance', t('tolerance', { error: metric(bands.at(-1)) }));
  text('lock', t('lock'));

  let feedback = t('statusReady');
  if (liveResult) feedback = t('heatResult', { you: turnReview.points[0], them: turnReview.points[1], rival });
  else if (S.last?.kind === 'connect' && S.last.seat === 0) {
    const delta = readings[0] - target;
    feedback = Math.abs(delta) < 1e-9 ? t('statusMatch') : t(delta > 0 ? 'statusHigh' : 'statusLow', { difference: metric(Math.abs(delta)) });
  }
  const firstFit = S.round === 0 && S.turn === 1 && S.benches[0].hand[0] === -1;
  const feedbackNode = byId('feedback');
  if (firstFit) feedbackNode.dataset.gaConfirmed = 'card-0';
  else delete feedbackNode.dataset.gaConfirmed;
  text('feedback', firstFit ? t('confirm') : feedback);
  byId('target-ticket').dataset.match = String(Math.abs(readings[0] - target) < 1e-9);
  ['locale', 'sound', 'pause', 'menu-title', 'resume', 'reset', 'restart'].forEach((id) => {
    const label = { locale: 'language', sound: sound ? 'mute' : 'sound', 'menu-title': 'paused', reset: 'again', restart: 'again' }[id] ?? id;
    text(id, t(label));
  });
  byId('sound').setAttribute('aria-pressed', String(sound));

  if (status !== 'playing') {
    const keys = {
      won: ['win', scores[0] === scores[1] ? 'winTieBreak' : 'winCause'],
      lost: ['loss', scores[0] < quota ? 'lossShort' : scores[0] === scores[1] ? 'lossTieBreak' : 'lossRival'],
      draw: ['drawResult', Math.max(...scores) < quota ? 'drawShort' : 'drawTie'],
    }[status];
    text('result-title', t(keys[0], { rival }));
    end.querySelector('[data-ga-cause]').textContent = t(keys[1], { quota, rival });
    byId('tally').children[0].textContent = `${t('you')}  ${scores[0]}`;
    byId('tally').children[1].textContent = `${rival}  ${scores[1]}`;
    const tie = byId('tie-errors');
    tie.hidden = scores[0] !== scores[1] || scores[0] < quota;
    tie.textContent = t('tieErrors', { yours: metric(errors[0]), theirs: metric(errors[1]), rival });
    paintCertificate(byId('result-art'), status);
  }
  updateHand(S);
  if (resetGuide) {
    guide?.setStrings(tutorialStrings());
    guide?.start();
  } else if (step && !guide?.actionApplied(step)) {
    skipGuide = true;
  }
  if (skipGuide || S.round > 0 || S.turn > 2) guide?.skip();
  resetGuide = skipGuide = false;
  step = null;
  document.body.classList.toggle('past-tutorial', S.turn >= 2 || S.round > 0);
}

function act(id) {
  if (paused || G.status() !== 'playing') return;
  const fromKeyboard = document.activeElement?.matches(':focus-visible') && document.activeElement.dataset.gaAction === id;
  if (!G.step(id)) return;
  update();
  if (sound) playCue(G.status() === 'won' ? 'won' : G.status() === 'lost' ? 'miss' : 'good', instrument === 'spring' ? 'square' : 'triangle');
  if (G.status() !== 'playing') byId('restart').focus();
  else if (fromKeyboard) (hand.querySelector('[data-tutorial-focus]:not(:disabled), button:not(:disabled)') ?? byId('lock')).focus();
}

function restart() {
  paused = false;
  G.reset(seed);
  update();
  hand.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}

function pause(next) {
  if (G.status() !== 'playing') return;
  paused = next;
  update();
  byId(paused ? 'resume' : 'pause').focus();
}

kernel.on((event, action) => {
  dirty = true;
  if (event === 'reset' || event === 'restore') {
    effect = null;
    if (event === 'reset') resetGuide = true;
    return;
  }
  const { last } = kernel.S;
  if (last.seat === 0) {
    step = action.id;
    effect = { t: performance.now(), kind: last.kind, id: last.id, action: action.id, revision: kernel.S.turn };
  }
});

byId('locale').onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guide?.setStrings(tutorialStrings());
  update();
};
byId('sound').onclick = () => {
  sound = !sound;
  if (sound) playCue('good', 'triangle');
  update();
};
byId('pause').onclick = () => pause(true);
byId('resume').onclick = () => pause(false);
byId('reset').onclick = byId('restart').onclick = restart;
byId('lock').onclick = () => act('lock');
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pause(!paused);
  const index = '1234'.indexOf(event.key);
  if (event.key.length === 1 && index >= 0 && !event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey) {
    act('card-' + index);
  }
});

function frame(now) {
  if (dirty) update();
  if (!paused) performanceTime = now;
  const S = kernel.S;
  const record = S.events.includes('heat-scored') ? S.record.at(-1) : null;
  hall(performanceTime, reduced.matches);
  const target = S.series[Math.min(S.round, config.rounds - 1)].target;
  paint.forEach(({ draw }, index) => {
    const settled = index === 1 && record;
    draw({
      time: performanceTime, reduced: reduced.matches,
      reading: settled ? record.readings[index] : S.benches[index].reading,
      target: settled ? record.target : target,
      parts: (settled ? record.parts[index] : S.benches[index].parts).map((id) => config.parts[id]),
      effect: index === 0 && effect ? { ...effect, age: performanceTime - effect.t, card: config.parts[effect.id] } : null,
    });
  });
  requestAnimationFrame(frame);
}

try {
  await Promise.all(manifest.i18n.locales.map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    dictionaries[locale] = await response.json();
  }));
  G.reset(seed);
  update();
  guide = createTutorial({ script: tutorial, strings: tutorialStrings(), onReplay: restart });
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  byId('feedback').textContent = error.message;
  throw error;
}
