const canvas = document.querySelector('#field');
const pen = canvas.getContext('2d');
const panel = document.querySelector('#score');
let score = 0;
let ticks = 0;
let timeout = false;
let ready = false;
let timestamp = 0;
let random = Math.random();

document.addEventListener('DOMContentLoaded', () => { ready = true; });
setTimeout(() => { timeout = true; }, 15);
setInterval(() => { ticks++; }, 10);

function point() {
  score++;
  panel.textContent = score;
  random = Math.random();
}
document.addEventListener('keydown', (event) => { if (event.key === 'ArrowRight') point(); });
canvas.addEventListener('pointerdown', (event) => canvas.setPointerCapture(event.pointerId));
canvas.addEventListener('pointerup', () => point());
canvas.addEventListener('touchend', (event) => { if (event.changedTouches.length === 1) point(); });

function frame(now) {
  timestamp = now;
  pen.fillStyle = score % 2 ? '#fe8600' : '#125b8e';
  pen.fillRect(0, 0, 80, 40);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.readRound = () => ({
  score, ticks, timeout, ready, timestamp, random, now: performance.now(),
  epoch: Date.now(), date: new Date().getTime(),
  opacity: getComputedStyle(canvas).opacity,
});
