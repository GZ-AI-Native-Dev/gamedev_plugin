import { applyAction, cameraFor, controlGeometry, freshProof, STYLES } from './scene.mjs';
import { createPainter, gradePhoto } from './paint.mjs';

const urls = new URLSearchParams(location.search);
const language = urls.get('lang') === 'en' ? 'en' : 'zh-CN';
const cover = urls.get('cover') === '1';
const still = urls.get('still') === '1';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const copy = {
  'zh-CN': {
    title: '末班校样', oil: '油画', sketch: '速写', collage: '拼贴', styles: '画法', stage: '校样台',
    choose: '选一张能接上燕纹的右半样纸。',
    reference: '左半纹样接在偏上的位置。',
    check: '看一眼接缝。可以换纸，也可以压柄出样。',
    aligned: '燕纹接上了，校样可用。',
    offset: '燕纹在接缝处错开了。',
    upper: '样纸，纹样从偏上的位置起笔', lower: '样纸，纹样从偏下的位置起笔', press: '压柄出样',
    retry: '换张新纸', photos: '照片素材', load: '加载示例照片', swap: '更换示例木纹',
    bench: '木桌照片', cloth: '台垫照片', close: '回到校样台', ready: '照片已就位。',
    photoIntro: '加载示例会下载两张素材。也可直接选本地照片替换。',
    loading: '正在处理照片…', waiting: '当前使用手绘底材。', failed: '照片未能载入。可以重试或选本地照片。',
    oversized: '请选择 8 MB 以内的照片。',
  },
  en: {
    title: 'Night Proof', oil: 'Oil', sketch: 'Sketch', collage: 'Collage', styles: 'Medium', stage: 'Proofing bench',
    choose: 'Choose the right half that joins the swallow print.',
    reference: 'The left mark ends high.',
    check: 'Check the seam. Swap the paper or pull the press.',
    aligned: 'The swallow joins. The proof is ready.',
    offset: 'The swallow breaks at the seam.',
    upper: 'Swatch with a high join', lower: 'Swatch with a low join', press: 'Pull the press',
    retry: 'Start a new proof', photos: 'Source photos', load: 'Load sample photos', swap: 'Swap sample wood',
    bench: 'Bench photo', cloth: 'Cloth photo', close: 'Back to the bench', ready: 'Photos in place.',
    photoIntro: 'Loading the sample downloads two textures. You can also choose local photos.',
    loading: 'Processing photos…', waiting: 'The drawn surfaces are in use.',
    failed: 'The photo did not load. Try again or choose a local photo.',
    oversized: 'Choose a photo no larger than 8 MB.',
  },
}[language];

const PHOTO_ROOT = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/';
const WOODS = ['fine_grained_wood/fine_grained_wood_col_1k.jpg', 'wood_table_large/wood_table_large_diff_1k.jpg'];
const CLOTH = 'rough_linen/rough_linen_diff_1k.jpg';

const stage = document.querySelector('#stage');
const canvas = document.querySelector('#scene');
const painter = createPainter(canvas);
const targets = [...document.querySelectorAll('[data-piece]')];
const styleButtons = [...document.querySelectorAll('[data-style]')];
const retry = document.querySelector('#retry');
const prompt = document.querySelector('#prompt');
const photoDialog = document.querySelector('#photo-dialog');
const photoOpen = document.querySelector('#photo-open');
const photoLoad = document.querySelector('#photo-load');
const photoSwap = document.querySelector('#photo-swap');
const benchPhoto = document.querySelector('#bench-photo');
const clothPhoto = document.querySelector('#cloth-photo');
const photoStatus = document.querySelector('#photo-status');
const photos = {};
let style = STYLES.includes(urls.get('style')) ? urls.get('style') : 'oil';
let proof = freshProof();
let width, height, dpr, camera;
let shift = { x: 0, y: 0 };
let hover = null;
let effect = null;
let audio = null;
let raf = null;
let currentWood = 0;

function updateLanguage() {
  document.documentElement.lang = language;
  document.title = copy.title;
  for (const element of document.querySelectorAll('[data-copy]')) {
    element.textContent = copy[element.dataset.copy];
  }
  stage.setAttribute('aria-label', copy.stage);
  document.querySelector('#styles').setAttribute('aria-label', copy.styles);
  for (const target of targets) target.setAttribute('aria-label', copy[target.dataset.piece]);
  const switcher = document.querySelector('#language');
  const nextLang = language === 'en' ? 'zh-CN' : 'en';
  switcher.lang = nextLang;
  switcher.textContent = nextLang === 'en' ? 'EN' : '中文';
  urls.set('lang', nextLang);
  switcher.href = `?${urls}`;
}

function updateControls() {
  const message = copy[proof.outcome ?? proof.phase];
  if (prompt.textContent !== message) prompt.textContent = message;
  for (const target of targets) {
    const id = target.dataset.piece;
    target.disabled = proof.phase === 'result' || (id === 'press' && proof.phase !== 'check');
    if (id !== 'press') target.setAttribute('aria-pressed', String(id === proof.swatch));
  }
  for (const button of styleButtons) button.setAttribute('aria-pressed', String(button.dataset.style === style));
  retry.hidden = proof.phase !== 'result';
  photoOpen.hidden = style !== 'collage';
  if (hover && targets.find(target => target.dataset.piece === hover).disabled) hover = null;
}

function refreshBase() {
  painter.paintBase(camera, width, height, dpr, style, photos);
  schedule();
}

function resize() {
  const rect = stage.getBoundingClientRect();
  width = Math.max(1, rect.width);
  height = Math.max(1, rect.height);
  dpr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  camera = cameraFor(width, height);
  for (const target of targets) {
    const { x, y, width, height, clip } = controlGeometry(target.dataset.piece, camera);
    Object.assign(target.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`,
      height: `${height}px`, clipPath: clip });
  }
  document.documentElement.style.setProperty('--caption-y', `${camera.y + camera.scale * 551}px`);
  refreshBase();
}

function pressSound() {
  if (!audio || audio.state !== 'running') return;
  const start = audio.currentTime;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(155, start);
  tone.frequency.exponentialRampToValueAtTime(48, start + 0.12);
  gain.gain.setValueAtTime(0.085, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
  tone.connect(gain).connect(audio.destination);
  tone.start(start);
  tone.stop(start + 0.13);
}

function frame(now) {
  raf = null;
  const age = effect ? Math.max(0, now - effect.start) : Infinity;
  const slide = effect?.kind === 'slide' ? Math.max(0, 1 - age / 240) ** 2 : 0;
  const impact = effect?.kind === 'press'
    ? Math.max(0, 1 - Math.abs(age - 115) / (age < 115 ? 115 : 210))
    : 0;
  const reveal = effect?.kind !== 'press' || age >= 115;
  if (effect?.kind === 'press' && reveal && !effect.sounded) {
    pressSound();
    effect.sounded = true;
  }
  if (effect && age >= (effect.kind === 'press' ? 325 : 240)) effect = null;
  const focusedTarget = document.activeElement?.matches('.piece:focus-visible') ? document.activeElement : null;
  painter.render({
    camera, dpr, proof, cover, hover, focus: focusedTarget?.dataset.piece,
    shift, slide, impact, reveal, time: still || motion.matches ? 0 : now,
  });
  if (effect) schedule();
}

function schedule() {
  if (raf === null) raf = requestAnimationFrame(frame);
}

function act(action) {
  const next = applyAction(proof, action);
  if (next === proof) return;
  proof = next;
  if (action === 'press' && !still && window.AudioContext) {
    try {
      audio ??= new AudioContext();
      const resumed = audio.resume();
      if (motion.matches) resumed.then(pressSound).catch(() => {});
      else resumed.catch(() => {});
    } catch {
      // The press still completes on devices with audio unavailable.
    }
  }
  effect = still || motion.matches || action === 'retry' ? null : {
    kind: action === 'press' ? 'press' : 'slide', start: performance.now(), sounded: false,
  };
  updateControls();
  if (proof.phase === 'result') retry.focus();
  if (action === 'retry') targets[0].focus();
  schedule();
}

async function decode(blob, slot) {
  const bitmap = await createImageBitmap(blob);
  try {
    return gradePhoto(bitmap, slot);
  } finally {
    bitmap.close();
  }
}

async function getPhoto(file, slot) {
  const response = await fetch(PHOTO_ROOT + file, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Photo response ${response.status}`);
  return decode(await response.blob(), slot);
}

async function updatePhotos(updates) {
  const controls = [photoLoad, photoSwap, benchPhoto, clothPhoto];
  for (const input of controls) input.disabled = true;
  photoStatus.textContent = copy.loading;
  try {
    Object.assign(photos, await updates());
    photoSwap.hidden = !photos.bench;
    photoStatus.textContent = copy.ready;
    refreshBase();
  } catch {
    photoStatus.textContent = copy.failed;
  } finally {
    for (const input of controls) input.disabled = false;
  }
}

updateLanguage();
updateControls();
photoStatus.textContent = copy.waiting;
resize();
new ResizeObserver(resize).observe(stage);

for (const target of targets) {
  const id = target.dataset.piece;
  target.addEventListener('click', () => act(id));
  target.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') hover = id;
    schedule();
  });
  target.addEventListener('pointerleave', () => {
    if (hover === id) hover = null;
    schedule();
  });
  target.addEventListener('focus', schedule);
  target.addEventListener('blur', schedule);
}

for (const button of styleButtons) {
  button.addEventListener('click', () => {
    style = button.dataset.style;
    urls.set('style', style);
    document.querySelector('#language').href = `?${urls}`;
    updateControls();
    refreshBase();
  });
}

stage.addEventListener('pointermove', event => {
  if (still || motion.matches || event.pointerType !== 'mouse') return;
  shift = { x: 6 * (2 * event.clientX / width - 1), y: 4 * (2 * event.clientY / height - 1) };
  schedule();
});
stage.addEventListener('pointerleave', () => {
  shift = { x: 0, y: 0 };
  schedule();
});
motion.addEventListener('change', () => {
  shift = { x: 0, y: 0 };
  effect = null;
  schedule();
});
if (!still) {
  setInterval(() => {
    if (!motion.matches && !document.hidden && proof.phase === 'check') schedule();
  }, 125);
}

retry.addEventListener('click', () => act('retry'));
photoOpen.addEventListener('click', () => photoDialog.showModal());
photoLoad.addEventListener('click', () => updatePhotos(async () => {
  const [bench, cloth] = await Promise.all([getPhoto(WOODS[0], 'bench'), getPhoto(CLOTH, 'cloth')]);
  currentWood = 0;
  return { bench, cloth };
}));
photoSwap.addEventListener('click', () => updatePhotos(async () => {
  const nextWood = (currentWood + 1) % WOODS.length;
  const bench = await getPhoto(WOODS[nextWood], 'bench');
  currentWood = nextWood;
  return { bench };
}));
for (const [input, slot] of [[benchPhoto, 'bench'], [clothPhoto, 'cloth']]) {
  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 ** 2) {
      photoStatus.textContent = copy.oversized;
      return;
    }
    updatePhotos(async () => ({ [slot]: await decode(file, slot) }));
  });
}
