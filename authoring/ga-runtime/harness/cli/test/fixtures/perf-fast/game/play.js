const paint = document.querySelector('canvas').getContext('2d');
const buoy = new Image();
buoy.src = './buoy.svg';
await buoy.decode();

let lit = false;
window.__GA__ = {
  version: 1,
  state: () => ({ lit }),
  legalActions: () => [{ id: 'signal' }, { id: 'wait', idle: true }],
};
document.querySelector('button').addEventListener('click', (event) => {
  if (!event.isTrusted) return;
  lit = !lit;
  void fetch('./later.txt');
});

function draw(time) {
  paint.fillStyle = lit ? '#edb85d' : '#386777';
  paint.fillRect(0, 0, 320, 130);
  paint.drawImage(buoy, 144, 45 + Math.sin(time / 450) * 8, 32, 48);
  requestAnimationFrame(draw);
}
draw(0);
performance.mark('ga:first-playable-frame');
