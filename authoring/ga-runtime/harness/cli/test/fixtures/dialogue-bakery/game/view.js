import { layout, paintBakery } from './bakery-art.js';

const q = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 1;
const fast = params.get('fast') === '1';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let lang = params.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
const locales = Object.fromEntries(await Promise.all(['en', 'zh-CN'].map(async (locale) => {
  const response = await fetch(`./i18n/${locale}.json`);
  if (!response.ok) throw new Error(`Missing bakery locale ${locale}`);
  return [locale, await response.json()];
})));
const t = (key) => locales[lang][key];
const canvas = q('#bakery');
const ctx = canvas.getContext('2d');
const hotspots = q('#hotspots');
const bubble = q('#speech');
const next = q('[data-ga-dialogue-next]');
const skip = q('[data-ga-dialogue-skip]');
const clock = q('#clock');
const value = document.createElement('b');
const clockLabel = document.createElement('span');
clock.append(value, clockLabel);

const game = window.GAKernel(window.GAME_RULES);
const api = game.api;
let lineIndex = 0;
let action;
let actionAt = -10000;
let g;
let message;
const saveKey = 'ga.dialogue-bakery.shift';

function getSave() {
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey));
    return saved?.state?.story?.program === game.S.story.program ? saved : null;
  } catch {
    return null;
  }
}

function place(element, { x, y }) {
  element.style.left = `${x}px`;
  element.style.top = `${y}px`;
}

function actionPosition(id) {
  if (id === 'mix') return { x: g.bowl.x, y: g.bowl.y + 26 * g.unit, object: 'mixing-bowl' };
  if (id === 'wait') return { ...g.bell, object: 'counter-bell' };
  if (id.startsWith('check-')) {
    const person = id.slice('check-'.length);
    const { x, y } = g.actors[person];
    return { x, y: y + 10 * g.unit, object: `${person}-ticket` };
  }
  return { x: g.oven.x, y: g.oven.y + 40 * g.unit, object: 'oven' };
}

function renderSpeech() {
  const lines = game.S.story.lines;
  const line = lines[lineIndex];
  bubble.hidden = !line;
  if (!line) return;
  const actor = g.actors[line.speaker];
  const width = Math.min(g.width * .84, g.width < 620 ? 265 : 300);
  const left = Math.min(g.width - width - 8, Math.max(8, actor.x - width * .34));
  bubble.style.setProperty('--x', `${left}px`);
  bubble.style.setProperty('--y', `${actor.y - (g.width < 620 ? 148 : 127) * g.unit}px`);
  bubble.style.setProperty('--tail', `${actor.x - left - 7}px`);
  bubble.dataset.speaker = line.speaker;
  bubble.dataset.expression = line.expression;
  q('#speaker').textContent = t(`actor.${line.speaker}`);
  q('[data-ga-life-line]').textContent = t(line.key);
  next.hidden = lineIndex + 1 >= lines.length;
  next.setAttribute('aria-label', t('dialogue.next'));
  skip.setAttribute('aria-label', t('life.skip'));
}

function render() {
  const { story } = game.S;
  document.documentElement.lang = lang;
  document.title = t('title');
  q('h1').textContent = t('title');
  q('#room').textContent = t(`scene.${story.scene}`);
  q('#save').textContent = t('save');
  q('#load').textContent = t('load');
  q('#load').disabled = !getSave();
  const otherLanguage = lang === 'en' ? 'zh-CN' : 'en';
  q('#lang').textContent = locales[otherLanguage].language;
  q('#lang').lang = otherLanguage;
  q('#notice').textContent = message ? t(message) : '';
  value.textContent = story.variables.ticks;
  clockLabel.textContent = t('clock');
  hotspots.replaceChildren(...api.legalActions().map(({ id, label, idle }) => {
    const button = document.createElement('button');
    const { x, y, object } = actionPosition(id);
    place(button, { x, y });
    button.type = 'button';
    button.dataset.gaAction = id;
    button.dataset.gaWorldObject = object;
    if (idle) button.dataset.idle = '';
    button.textContent = t(label);
    button.addEventListener('click', () => api.step(id));
    return button;
  }));
  renderSpeech();
  const result = q('#result');
  result.hidden = !story.ended;
  if (story.ended) {
    result.querySelector('strong').textContent = t(api.status());
    result.querySelector('button').textContent = t('retry');
  }
}

function resize() {
  const { width, height } = q('#stage').getBoundingClientRect();
  const scale = Math.min(devicePixelRatio, 3);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  g = layout(width, height);
  render();
}

next.addEventListener('click', () => { lineIndex++; renderSpeech(); });
skip.addEventListener('click', () => { lineIndex = game.S.story.lines.length; renderSpeech(); });
q('#lang').addEventListener('click', () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  const url = new URL(location.href);
  url.searchParams.set('lang', lang);
  history.replaceState(null, '', url);
  render();
});
q('#save').addEventListener('click', () => {
  localStorage.setItem(saveKey, JSON.stringify({ state: api.snapshot(), lineIndex }));
  message = 'saved';
  render();
});
q('#load').addEventListener('click', () => {
  const saved = getSave();
  if (!saved) return;
  api.restore(saved.state);
  lineIndex = saved.lineIndex;
  message = 'restored';
  render();
});
q('#result button').addEventListener('click', () => api.reset(seed));
api.reset(seed);
game.on((_event, move) => {
  action = move?.id;
  actionAt = performance.now();
  lineIndex = 0;
  message = null;
  render();
});
resize();
addEventListener('resize', resize);
window.__GA__ = api;
requestAnimationFrame(function paint(tick) {
  paintBakery(ctx, g, game.S.story, { tick, action, elapsed: fast ? 1000 : tick - actionAt },
    game.S.story.lines[lineIndex], reduced.matches);
  requestAnimationFrame(paint);
});
