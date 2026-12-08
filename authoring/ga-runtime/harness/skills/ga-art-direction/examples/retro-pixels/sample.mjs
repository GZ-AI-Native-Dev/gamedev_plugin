import {
  MODES, STATIONS, WORLD, backingSize, fitStage, hitStation, operateKiln, paintRaster,
  resetKiln, visualFrame, worldPoint,
} from './recipe.mjs';

const copy = {
  'zh-CN': {
    title: '窑口接火', goal: '先放热，再抬闸，把火种引进陶盏。', language: '语言',
    modes: '画法', low3d: '低清 3D', crt: '磷光 CRT', actions: '窑场操作',
    vent: '1 放热', latch: '2 抬闸', cup: '3 接火', reset: '重来',
    diagnostics: '显示与取样', blur: 'CSS 拉伸对照', source: '离屏', backing: '可见 backing',
    display: '显示尺寸', motion: '减动', on: '开启', off: '关闭',
    swatch: '右下两片陶砖用来比较边缘。取样读取画布像素，可在控制台运行 retroPixels.sample()。',
    loading: '正在载入低清 3D。', unavailable: '低清 3D 暂不可用，已切回像素画法。',
    feedback: {
      ready: '先打开风口。', blocked: '火路没接通，先操作亮着的装置。',
      vent: '热气出了风口。抬闸。', latch: '闸门升起。给陶盏接火。', cup: '陶盏亮了，火种已接住。',
    },
  },
  en: {
    title: 'Kiln Relay', goal: 'Open the vent, lift the latch, and carry the ember into the clay cup.',
    language: 'Language', modes: 'Rendering mode', low3d: 'Low-res 3D', crt: 'Phosphor CRT', actions: 'Kiln controls',
    vent: '1 Vent', latch: '2 Lift', cup: '3 Catch', reset: 'Retry',
    diagnostics: 'Display and sampling', blur: 'CSS stretch comparison', source: 'Offscreen', backing: 'Visible backing',
    display: 'Display size', motion: 'Reduced motion', on: 'On', off: 'Off',
    swatch: 'Compare the edge between the two tiles in the lower right. Run retroPixels.sample() in the console to read canvas pixels.',
    loading: 'Loading low-res 3D.', unavailable: 'Low-res 3D is unavailable. Pixel rendering is active.',
    feedback: {
      ready: 'Open the vent first.', blocked: 'The ember route is blocked. Use the highlighted station first.',
      vent: 'Heat is flowing. Lift the latch.', latch: 'The latch is up. Catch the ember.', cup: 'The cup is lit. Ember caught.',
    },
  },
};

const byId = (id) => document.getElementById(id);
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const stationButtons = [...document.querySelectorAll('[data-station]')];
const stage = document.querySelector('[data-ga-art-stage]');
const view = byId('view');
const blur = byId('blur');
const notice = byId('render-notice');
const source = document.createElement('canvas');
const raster = source.getContext('2d', { alpha: false });
const display = view.getContext('2d', { alpha: false });
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
let lang = params.get('lang') === 'en' ? 'en' : 'zh-CN';
let mode = '16-bit';
let wanted = mode;
let noticeKey = null;
let state = resetKiln();
let frame = null;
let raf = 0;
let densityQuery;
let lastBeat;
let lastImpact;
let low3d;
let low3dPromise;
const started = performance.now();
let lastAction = -Infinity;

function updateUI() {
  const words = copy[lang];
  document.documentElement.lang = lang;
  document.title = words.title;
  byId('locale').value = lang;
  for (const el of document.querySelectorAll('[data-copy]')) el.textContent = words[el.dataset.copy];
  for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label', words[el.dataset.label]);
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  for (const [index, button] of stationButtons.entries()) {
    button.dataset.next = String(index === state.step);
    button.disabled = state.step === STATIONS.length;
  }
  const feedback = words.feedback[state.feedback];
  if (byId('feedback').textContent !== feedback) byId('feedback').textContent = feedback;
  const message = words[noticeKey] ?? '';
  if (notice.textContent !== message) notice.textContent = message;
  notice.hidden = !message;
  byId('motion').textContent = reduced.matches ? words.on : words.off;
}

function configure() {
  const rect = stage.getBoundingClientRect();
  frame = fitStage(rect, devicePixelRatio, mode);
  if (!frame) return;
  const { width, height } = MODES[mode];
  const [backingWidth, backingHeight] = backingSize(frame, mode, blur.checked);
  if (view.width !== backingWidth) view.width = backingWidth;
  if (view.height !== backingHeight) view.height = backingHeight;
  if (source.width !== width) source.width = width;
  if (source.height !== height) source.height = height;
  view.style.left = `${frame.left - rect.left}px`;
  view.style.top = `${frame.top - rect.top}px`;
  view.style.width = `${frame.width / frame.dpr}px`;
  view.style.height = `${frame.height / frame.dpr}px`;
  byId('source').textContent = `${width} × ${height}`;
  byId('backing').textContent = `${backingWidth} × ${backingHeight}`;
  byId('display').textContent = `${(frame.width / frame.dpr).toFixed(2)} × ${(frame.height / frame.dpr).toFixed(2)} CSS px · DPR ${frame.dpr} · ×${frame.scale.toFixed(2)}`;
  paint(performance.now(), true);
}

function paint(now, force = false) {
  if (!frame) return;
  const scene = visualFrame(state, now - started, reduced.matches, now - lastAction);
  if (!force && scene.beat === lastBeat && scene.impact === lastImpact) return;
  lastBeat = scene.beat;
  lastImpact = scene.impact;

  let bitmap = source;
  if (mode === 'low-3d') {
    low3d.renderer.draw(scene);
    bitmap = low3d.canvas;
  } else {
    raster.imageSmoothingEnabled = false;
    paintRaster(mode, scene, (x, y, w, h, colour) => {
      raster.fillStyle = colour;
      raster.fillRect(x, y, w, h);
    });
  }
  display.imageSmoothingEnabled = false;
  display.drawImage(bitmap, 0, 0, view.width, view.height);
}

function schedule() {
  if (raf || reduced.matches || document.hidden) return;
  raf = requestAnimationFrame((now) => {
    raf = 0;
    paint(now);
    schedule();
  });
}

function refreshMotion() {
  cancelAnimationFrame(raf);
  raf = 0;
  updateUI();
  paint(performance.now(), true);
  schedule();
}

function watchDensity() {
  densityQuery?.removeEventListener('change', watchDensity);
  densityQuery = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  densityQuery.addEventListener('change', watchDensity);
  configure();
}

function loseContext() {
  low3d = null;
  low3dPromise = null;
  if (mode !== 'low-3d') return;
  mode = wanted = '16-bit';
  noticeKey = 'unavailable';
  updateUI();
  configure();
}

async function chooseMode(next) {
  if (!Object.hasOwn(MODES, next)) return;
  wanted = next;
  noticeKey = null;
  if (next === 'low-3d' && !low3d) {
    noticeKey = 'loading';
    updateUI();
    try {
      low3dPromise ??= import('./low3d.mjs').then(({ createLow3D }) => {
        const canvas = document.createElement('canvas');
        return { canvas, renderer: createLow3D(canvas, loseContext) };
      });
      low3d = await low3dPromise;
    } catch (error) {
      low3dPromise = null;
      if (wanted !== next) return;
      wanted = mode;
      noticeKey = 'unavailable';
      updateUI();
      console.warn('Low-resolution renderer unavailable', error);
      return;
    }
    if (wanted !== next) return;
  }
  mode = next;
  noticeKey = null;
  updateUI();
  configure();
}

function act(id) {
  const next = operateKiln(state, id);
  if (next === state) return;
  state = next;
  lastAction = performance.now();
  updateUI();
  if (state.step === STATIONS.length && stationButtons.includes(document.activeElement)) byId('reset').focus();
  paint(lastAction, true);
}

for (const button of modeButtons) button.addEventListener('click', () => { void chooseMode(button.dataset.mode); });
for (const button of stationButtons) button.addEventListener('click', () => act(button.dataset.station));
view.addEventListener('click', (event) => {
  const id = hitStation(worldPoint(view.getBoundingClientRect(), event.clientX, event.clientY));
  if (id) act(id);
});
document.addEventListener('keydown', (event) => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLSelectElement) return;
  const station = STATIONS.find((_, index) => event.key === String(index + 1));
  if (station) act(station.id);
});
byId('reset').addEventListener('click', () => {
  state = resetKiln();
  lastAction = -Infinity;
  updateUI();
  paint(performance.now(), true);
});
byId('locale').addEventListener('change', (event) => {
  lang = event.target.value;
  const url = new URL(location.href);
  url.searchParams.set('lang', lang);
  history.replaceState(null, '', url);
  updateUI();
});
blur.addEventListener('change', configure);
document.addEventListener('visibilitychange', refreshMotion);
reduced.addEventListener('change', refreshMotion);
window.addEventListener('resize', configure);
new ResizeObserver(configure).observe(stage);

function pixels(context, canvas) {
  const { width, height } = canvas;
  const screenEdge = Math.ceil(143 * width / WORLD.width);
  const sample = (x, y) => Array.from(context.getImageData(x, y, 1, 1).data);
  const point = (x, y) => sample(Math.floor(x * width / WORLD.width), Math.floor(y * height / WORLD.height));
  return {
    size: [width, height],
    checker: [point(86.25, 36.25), point(87.25, 36.25)],
    scanRows: [point(15.25, 10.25), point(15.25, 11.25)],
    tileEdge: [-2, -1, 0, 1, 2].map((offset) => sample(
      Math.max(0, Math.min(width - 1, screenEdge + offset)), Math.floor(81 * height / WORLD.height),
    )),
  };
}

window.retroPixels = {
  sample() {
    if (!frame) return null;
    paint(performance.now(), true);
    if (mode === 'low-3d') raster.drawImage(low3d.canvas, 0, 0);
    const rect = view.getBoundingClientRect();
    return {
      mode, state: { ...state }, reduced: reduced.matches, cssBlur: blur.checked, dpr: frame.dpr,
      scale: frame.scale, cssSize: [rect.width, rect.height],
      backingRatio: [view.width / (rect.width * frame.dpr), view.height / (rect.height * frame.dpr)],
      offscreen: pixels(raster, source), backing: pixels(display, view),
    };
  },
};

blur.checked = params.get('blur') === '1';
updateUI();
watchDensity();
schedule();
void chooseMode(params.get('mode'));
