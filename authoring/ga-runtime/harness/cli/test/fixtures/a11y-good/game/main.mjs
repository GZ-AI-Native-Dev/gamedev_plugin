const lang = new URLSearchParams(location.search).get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
const words = await fetch(`i18n/${lang}.json`).then((response) => response.json());
const el = (id) => document.getElementById(id);
document.documentElement.lang = lang;
document.querySelector('h1').textContent = document.title = words.title;
el('goal').textContent = words.goal;
el('crate').textContent = words.sort;
el('retry').textContent = words.retry;
el('painted-label').textContent = words.sign;
const paint = document.querySelector('canvas').getContext('2d');
paint.fillStyle = '#f6d79f';
paint.fillRect(0, 0, 240, 60);

let sorted = 0;
const action = { id: 'sort' };
const game = {
  version: 1,
  reset() { sorted = 0; render(); },
  state: () => ({ sorted }),
  status: () => sorted === 2 ? 'won' : 'playing',
  legalActions: () => sorted === 2 ? [] : [action],
  step(move) {
    if (move.id === action.id && game.status() === 'playing') sorted++;
    render();
  },
};
function render() {
  el('status').textContent = words.progress[sorted];
  el('crate').hidden = sorted === 2;
  el('retry').hidden = sorted !== 2;
}
el('crate').onclick = () => game.step(action);
el('retry').onclick = () => game.reset();
game.reset();
window.__GA__ = game;
