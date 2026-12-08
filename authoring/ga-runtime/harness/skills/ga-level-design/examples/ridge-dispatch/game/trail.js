import { destinations, reset, walk } from './rules.mjs';
import { drawRoute, landscape } from './land.js';

const params = new URLSearchParams(location.search);
const lang = params.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
const load = (path) => fetch(path).then((response) => response.json());
const [copy, catalog] = await Promise.all([load('./i18n/' + lang + '.json'), load('./data/levels.json')]);
const $ = (id) => document.getElementById(id);
const t = (key, values = {}) => (copy[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
const name = (id) => id.startsWith('point-') ? t('point', { n: id.slice(6) }) : t(id);
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const center = (node) => [(node.x + 0.5) * 100, (node.y + 0.5) * 100];
let level, state;

document.documentElement.lang = lang;
function draw() {
  const legal = destinations(level, state);
  landscape(ctx);
  drawRoute(ctx, level, state, center, legal);
  $('stops').replaceChildren(...level.nodes.map((node) => {
    const spot = document.createElement('div');
    spot.className = 'stop';
    spot.toggleAttribute('data-current', node.id === state.point);
    const [x, y] = center(node);
    spot.style.left = x / 8 + '%';
    spot.style.top = y / 5 + '%';
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = !legal.includes(node.id);
    button.setAttribute('aria-label', t('walk', { place: name(node.id) }));
    button.addEventListener('click', () => { state = walk(level, state, node.id); draw(); });
    const label = document.createElement('span');
    label.textContent = name(node.id);
    spot.append(button, label);
    return spot;
  }));
  $('position').textContent = t('location', { place: name(state.point) });
  $('result').hidden = !state.won;
}

function start(next) {
  level = next;
  state = reset(level);
  $('title').textContent = document.title = t(level.titleKey);
  $('goal').textContent = t(level.goalKey);
  draw();
}
$('arrival').textContent = t('arrived');
$('retry').textContent = t('retry');
$('retry').addEventListener('click', () => start(level));
start(catalog.levels.find(({ id }) => id === params.get('level')) ?? catalog.levels.find(({ optional }) => !optional));

if (params.get('editor') === '1' && parent !== window) {
  let editorOrigin;
  window.addEventListener('message', (event) => {
    if (event.source !== parent || !/^http:\/\/127\.0\.0\.1:\d+$/.test(event.origin) || event.data?.version !== 1) return;
    const reply = (message) => parent.postMessage({ version: 1, ...message }, event.origin);
    if (event.data.type === 'ga-editor:hello') {
      editorOrigin = event.origin;
      reply({ type: 'ga-editor:ready', picks: [], drafts: ['level-catalog'] });
    }
    if (event.data.type === 'ga-editor:test' && event.origin === editorOrigin && event.data.path === 'game/data/levels.json') {
      const next = event.data.catalog.levels.find(({ id }) => id === event.data.level);
      if (!next) return;
      start(next);
      reply({ type: 'ga-editor:test-ready', request: event.data.request });
    }
  });
}
