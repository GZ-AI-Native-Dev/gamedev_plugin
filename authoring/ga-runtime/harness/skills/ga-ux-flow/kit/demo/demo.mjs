import { createTutorial } from '../tutorial.mjs';
import { railway } from './railway.mjs';

const query = new URLSearchParams(location.search);
const lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
const packId = query.get('pack') === 'bold-comic' ? 'bold-comic' : 'ink-and-paper';
const styles = new URL(`../../../../kits/style-packs/${packId}/`, import.meta.url);
const get = (url) => fetch(url).then((response) => {
  if (!response.ok) throw new Error(`Cannot load ${url}: HTTP ${response.status}`);
  return response.json();
});
const [pack, strings, script] = await Promise.all([
  get(new URL('pack.json', styles)), get(`./i18n/${lang}.json`), get('./tutorial.json'),
]);

const root = document.documentElement;
const doc = (selector) => document.querySelector(selector);
root.lang = lang;
root.dataset.pack = packId;
document.title = doc('h1').textContent = strings.title;
const theme = document.createElement('link');
theme.rel = 'stylesheet';
theme.href = new URL('theme.css', styles);
document.head.append(theme);

const { palette, type, border, radii, shadow, spacing } = pack.tokens;
const fontFallback = type.serif ? '"Songti SC", Georgia, serif' : '"PingFang SC", system-ui, sans-serif';
const props = {
  ...palette,
  font: `"${type.family}", ${fontFallback}`,
  weight: type.weight,
  'type-body': `${type.scale[1]}px`,
  'space-md': `${spacing[2]}px`,
  'space-sm': `${spacing[1]}px`,
  border: `${border}px`,
  'radius-action': `${radii[0]}px`,
  'radius-edge': `${radii[1]}px`,
  shadow,
  fast: `${pack.motion.fastMs}ms`,
  idle: `${pack.motion.idleMs}ms`,
  ease: pack.motion.ease,
};
for (const [key, value] of Object.entries(props)) root.style.setProperty(`--ga-${key}`, value);

const canvas = doc('canvas');
const draw = railway(canvas, palette, packId === 'bold-comic');
const lever = doc('[data-ga-action="pull-lever"]');
const signal = doc('[data-ga-action="clear-signal"]');
const result = doc('.result');
const retry = doc('.free-retry');
retry.textContent = strings.again;
lever.firstElementChild.textContent = strings.pull;
signal.firstElementChild.textContent = strings.clear;
result.textContent = strings.reached;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const fast = query.get('fast') === '1';
let beat = 0;
let changedAt = 0;
let tutorial;
let frame = 0;

function render(now = performance.now()) {
  const age = Math.max(0, now - changedAt);
  const still = motion.matches || fast;
  const pull = 1 - Math.pow(1 - Math.min(1, age / pack.motion.fastMs), 3);
  const track = beat === 0 ? 0 : beat > 1 || still ? 1 : pull;
  const travel = beat < 2 ? 0 : still ? 1 : Math.min(1, age / 1700);
  draw.paint({ beat, track, travel, time: still ? 0 : now / 1000 });
  lever.hidden = beat !== 0;
  signal.hidden = beat !== 1;
  result.hidden = beat !== 2 || travel < 1;
  retry.hidden = Boolean(tutorial) || result.hidden;
  for (const [button, key] of [[lever, 'lever'], [signal, 'signal']]) {
    const { x, y, width, height } = draw.target(key);
    Object.assign(button.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
  }
  cancelAnimationFrame(frame);
  if (!still) frame = requestAnimationFrame(render);
}

function resetWorld() {
  beat = 0;
  changedAt = performance.now();
  render();
}

function reset() {
  resetWorld();
  tutorial?.start();
}

function legalActions() {
  if (beat >= 2) return [];
  const action = beat === 0 ? { id: 'pull-lever', label: strings.pull } : { id: 'clear-signal', label: strings.clear };
  return [action, { id: 'wait', label: strings.wait, idle: true }];
}

function step(action, { fromPlayer = false } = {}) {
  const id = typeof action === 'string' ? action : action?.id;
  if (!legalActions().some((row) => row.id === id) || id === 'wait') return false;
  const focus = document.activeElement;
  beat++;
  changedAt = performance.now();
  render();
  tutorial?.actionApplied(id);
  if (fromPlayer) {
    if (focus === lever) signal.focus({ preventScroll: true });
    if (focus === signal) (doc('[data-tutorial-control="replay"]') ?? retry).focus({ preventScroll: true });
  }
  return true;
}

for (const button of [lever, signal]) {
  button.addEventListener('click', () => step(button.dataset.gaAction, { fromPlayer: true }));
}
retry.addEventListener('click', reset);
motion.addEventListener('change', () => render());
addEventListener('resize', () => render());
resetWorld();
tutorial = createTutorial({ script, strings, onReplay: resetWorld });

window.__GA__ = {
  version: 1, reset, step, legalActions,
  state: () => ({ beat }),
  status: () => beat === 2 ? 'won' : 'playing',
  progress: () => beat / 2,
  snapshot: () => ({ beat }),
  restore(snapshot) {
    beat = snapshot.beat;
    changedAt = -Infinity;
    render();
    if (beat === 0) tutorial?.start();
    else tutorial?.skip();
  },
  actionTags: () => [],
  phase: () => ['opening', 'signal', 'crossed'][beat],
};
