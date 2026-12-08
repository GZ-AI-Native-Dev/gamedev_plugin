import './game.js';

const { terrainTiles } = await fetch('./data/content.json').then((response) => response.json());
const canvas = document.querySelector('canvas');
const paint = canvas.getContext('2d');
const output = document.querySelector('output');
const unit = 106;
const left = 90;
const top = 53;
let origin, mode;

function draw() {
  paint.fillStyle = '#203c3c';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.lineWidth = 2;
  paint.strokeStyle = '#3c6260';
  for (let line = 0; line < 12; line++) {
    paint.beginPath();
    for (let x = 0; x <= 600; x += 4) paint.lineTo(x, 10 + line * 25 + 5 * Math.sin(x / 21 + line));
    paint.stroke();
  }
  for (const tile of terrainTiles) {
    if (!tile.buildable) continue;
    const moved = tile.id === mode?.record?.id ? mode.record : tile;
    const x = left + unit * moved.x;
    const y = top + unit * moved.y;
    paint.fillStyle = '#a18a64';
    paint.fillRect(x, y + 9, unit - 5, unit - 5);
    paint.fillStyle = tile.id === mode?.record?.id ? '#a8aa6d' : '#738362';
    paint.fillRect(x, y, unit - 5, unit - 5);
    paint.strokeStyle = '#324536';
    paint.strokeRect(x + 9, y + 9, unit - 25, unit - 25);
    paint.fillStyle = '#3f4e36';
    paint.fillRect(x + 23, y + 40, 60, 40);
    paint.fillStyle = '#d1aa6d';
    for (let i = 0; i < 3; i++) paint.fillRect(x + 23 + i * 19, y + 39, 15, 23);
  }
  paint.strokeStyle = '#9e8764';
  paint.setLineDash([7, 8]);
  paint.strokeRect(left, top, unit * 4, unit * 2);
  paint.setLineDash([]);
  const state = window.__GA__.state();
  output.textContent = 'Turn ' + state.season + ' · Reserve ' + state.reserve;
}

document.querySelectorAll('[data-ga-action]').forEach((button) => {
  button.addEventListener('click', () => {
    window.__GA__.step({ id: button.dataset.gaAction });
    draw();
  });
});

if (new URLSearchParams(location.search).get('editor') === '1' && parent !== window) {
  window.addEventListener('message', (event) => {
    if (event.source !== parent || !/^http:\/\/127\.0\.0\.1:\d+$/.test(event.origin) || event.data?.version !== 1) return;
    if (event.data.type === 'ga-editor:hello') {
      origin = event.origin;
      parent.postMessage({ type: 'ga-editor:ready', version: 1, picks: ['tile'] }, origin);
    }
    if (event.origin === origin && event.data.type === 'ga-editor:mode') {
      mode = event.data.pick === 'tile' ? event.data : null;
      canvas.toggleAttribute('data-editor-picking', mode !== null);
      draw();
    }
  });
  canvas.addEventListener('click', (event) => {
    if (!mode) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) * canvas.width / rect.width - left) / unit);
    const y = Math.floor(((event.clientY - rect.top) * canvas.height / rect.height - top) / unit);
    if (x < 0 || x >= 4 || y < 0 || y >= 2) return;
    parent.postMessage({ type: 'ga-editor:pick', version: 1, request: mode.request, point: { x, y } }, origin);
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mode) {
      parent.postMessage({ type: 'ga-editor:cancel', version: 1, request: mode.request }, origin);
    }
  });
}
draw();
