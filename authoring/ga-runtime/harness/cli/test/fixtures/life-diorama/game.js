const stage = document.querySelector('#stage');
const portrait = document.querySelector('#portrait').getContext('2d');
const bubble = document.querySelector('#speech');
const line = bubble.querySelector('[data-ga-life-line]');
const g = stage.getContext('2d');
const actors = [
  { id: 'mechanic', role: 'player', floor: [2.6, 1.5], coat: '#c87d50' },
  { id: 'valve', role: 'npc', floor: [0.55, 1.1], coat: '#88b5ae' },
  { id: 'pump', role: 'npc', floor: [1.5, .2], coat: '#c6a06d' },
];
const point = (u, v, elevation = 0) =>
  ({ x: innerWidth / 2 + (u - v) * 68, y: innerHeight * .51 + (u + v) * 29 - elevation * 34 });
const polygon = (color, ...vertices) => {
  g.beginPath();
  vertices.forEach(({ x, y }, i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
  g.fillStyle = color;
  g.fill();
};

let turn, started, acted, painted;
window.__GA__ = {
  version: 1,
  reset: () => { turn = 0; started = performance.now(); acted = -Infinity; },
  state: () => ({ turn }),
  snapshot: () => ({ turn }),
  restore: (snap) => { turn = snap.turn; },
  status: () => turn >= 5 ? 'won' : 'playing',
  progress: () => turn / 5,
  legalActions: () => turn < 5 ? [{ id: 'crank' }, { id: 'wait', idle: true }] : [],
  actionTags: (action) => action.id === 'wait' ? ['K1:violate'] : [],
  step(id) {
    id = typeof id === 'string' ? id : id.id;
    if (turn >= 5) return false;
    turn++;
    acted = performance.now();
    return id === 'crank' || id === 'wait';
  },
};
window.__GA__.reset();
window.__GA_LIFE__ = () => painted;
document.querySelector('button').onclick = () => window.__GA__.step('crank');

function paint(now) {
  if (stage.width !== innerWidth) stage.width = innerWidth;
  if (stage.height !== innerHeight) stage.height = innerHeight;
  g.clearRect(0, 0, stage.width, stage.height);
  polygon('#574736', point(0, 4), point(4, 4), point(4, 4, -.6), point(0, 4, -.6));
  polygon('#3c352b', point(4, 0), point(4, 4), point(4, 4, -.6), point(4, 0, -.6));
  polygon('#9b8060', point(0, 0), point(4, 0), point(4, 4), point(0, 4));
  for (const u of [0, 1, 2, 3]) {
    polygon('#5b6d6d', point(u + .12, .2), point(u + .55, .2), point(u + .55, .65), point(u + .12, .65));
  }

  const reacting = now - acted < 340;
  const speaking = now - started < 1650 ? actors[1] : now - started < 3300 ? actors[2] : null;
  const samples = [];
  for (const actor of [...actors].sort((a, b) => a.floor[0] + a.floor[1] - b.floor[0] - b.floor[1])) {
    const p = point(...actor.floor);
    const response = reacting && actor.role === 'player';
    const lean = response ? (turn % 2 ? 10 : -8) : Math.sin(now / 350) * 2;
    g.fillStyle = '#312a25';
    g.beginPath(); g.ellipse(p.x, p.y, 16, 5, 0, 0, 7); g.fill();
    polygon(actor.coat, { x: p.x - 13, y: p.y - 6 }, { x: p.x + 12, y: p.y - 6 },
      { x: p.x + 11 + lean, y: p.y - 30 }, { x: p.x - 9 + lean, y: p.y - 30 });
    g.fillStyle = actor === speaking ? '#ffdc91' : '#f4d8aa';
    g.beginPath(); g.arc(p.x + lean, p.y - 33, 9, 0, 7); g.fill();
    samples.push({ id: actor.id, role: actor.role, state: response ? (turn % 2 ? 'work' : 'react') : 'idle',
      revision: actor.role === 'player' ? turn : 0,
      action: response ? 'crank' : null, x: p.x + lean, y: p.y - 44, height: 44 });
  }

  const speaker = speaking ?? (turn ? actors[0] : null);
  bubble.hidden = !speaker;
  if (speaker) {
    const subject = samples.find(({ id }) => id === speaker.id);
    bubble.style.left = subject.x + 'px';
    bubble.style.top = subject.y + 'px';
    bubble.dataset.gaLifeSpeech = speaking ? speaker.id : `crank-${turn}`;
    bubble.dataset.speaker = speaker.id;
    bubble.dataset.recipient = speaker === actors[1] ? actors[2].id : speaker === actors[2] ? actors[1].id : '';
    bubble.dataset.kind = speaking ? 'exchange' : 'bark';
    bubble.dataset.exchange = speaking ? 'start' : '';
    line.textContent = speaker === actors[1] ? 'Prime the pump.' : speaker === actors[2] ? 'Pressure steady.' : 'Turning.';
    portrait.fillStyle = speaker.coat;
    portrait.fillRect(0, 0, 36, 32);
    portrait.fillStyle = '#f4d8aa';
    portrait.beginPath(); portrait.arc(18, 16, 8, 0, 7); portrait.fill();
  }

  painted = { actors: samples, depth: { mode: 'isometric', origin: point(0, 0), across: point(1, 0),
    away: point(0, 1), raised: point(0, 0, 1) } };
  requestAnimationFrame(paint);
}
requestAnimationFrame(paint);
