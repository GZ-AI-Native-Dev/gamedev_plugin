import { destinations, reset, sail } from './rules.mjs';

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
  ctx.fillStyle = '#245259';
  ctx.fillRect(0, 0, 800, 500);
  ctx.strokeStyle = '#427275';
  ctx.lineWidth = 2;
  for (let y = 22; y < 500; y += 24) {
    ctx.beginPath();
    for (let x = -15; x < 800; x += 11) ctx.lineTo(x, y + Math.sin(x * 0.045 + y) * 2);
    ctx.stroke();
  }
  for (const [x, y, rx, ry, angle] of [[810, 50, 150, 45, 0.22], [15, 470, 147, 60, -0.4], [460, 550, 135, 65, 0.2]]) {
    for (const [extra, color] of [[24, '#477773'], [13, '#7d9878'], [0, '#9dac79']]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx + extra, ry + extra, angle, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const byId = new Map(level.nodes.map((node) => [node.id, node]));
  const legal = destinations(level, state);
  for (const { from, to } of level.links) {
    ctx.strokeStyle = from === state.point && legal.includes(to) ? '#f1d891' : '#7ca39a';
    ctx.lineWidth = from === state.point ? 4 : 2;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(...center(byId.get(from)));
    ctx.lineTo(...center(byId.get(to)));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const [x, y] = center(byId.get(state.point));
  ctx.fillStyle = '#f0be73';
  ctx.beginPath();
  ctx.moveTo(x - 25, y + 19);
  ctx.lineTo(x + 20, y + 19);
  ctx.lineTo(x + 11, y + 33);
  ctx.lineTo(x - 13, y + 33);
  ctx.fill();
  ctx.fillStyle = '#fdf0cd';
  ctx.beginPath();
  ctx.moveTo(x, y + 1);
  ctx.lineTo(x, y + 17);
  ctx.lineTo(x + 13, y + 17);
  ctx.fill();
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
    button.setAttribute('aria-label', t('sail', { place: name(node.id) }));
    button.addEventListener('click', () => { state = sail(level, state, node.id); draw(); });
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
