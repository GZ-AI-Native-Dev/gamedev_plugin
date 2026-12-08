import { exposureTime, feelPresets, impactAt } from '../kit/feel.js';
import { motionPreference } from '../kit/motion.js';
import { actorStates } from '../kit/actors.js';
import { locales } from './locales.js';

const query = new URLSearchParams(location.search);
const lang = query.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
const copy = locales[lang];
const packs = { smooth:'flat-vector', pixel:'cozy-pixel', paper:'ink-and-paper', clay:'toon-3d' };
document.documentElement.lang = lang;
document.title = copy.title;
const get = (id) => document.getElementById(id);
for (const element of document.querySelectorAll('[data-text]')) element.textContent = copy[element.dataset.text];

const link = get('language');
link.textContent = lang === 'en' ? '中文' : 'English';
link.hreflang = lang === 'en' ? 'zh-CN' : 'en';
const langLink = new URL(location.href);
langLink.searchParams.set('lang', link.hreflang);
get('rigs').setAttribute('aria-label', copy.rigTitle);

const preference = motionPreference();
const checkbox = get('reduce');
const reduced = () => preference.reduced(checkbox.checked);
const frames = [get('before'), get('after')];
const status = get('sampleStatus');
const samples = new URL(get('sample-root').content, location.href);
let scene;
let rigs;
let rigLoading;
let rigFrame;
let previous;
let currentTake;

function configureTake() {
  checkbox.setAttribute('aria-disabled', String(preference.reduced()));
  if (!currentTake?.ready) return;
  const preset = feelPresets[scene];
  frames.forEach((frame, i) => {
    frame.contentWindow.gaMotionDemo.configure({
      preset,
      still: () => i === 0 || reduced(),
      impact: (ms, still) => impactAt(preset, ms, still),
      exposure: (ms) => exposureTime(ms, preset.exposure),
    });
  });
}
preference.subscribe(configureTake);
checkbox.addEventListener('change', configureTake);

function reset() {
  currentTake?.abort();
  const take = new AbortController();
  currentTake = take;
  const { signal } = take;
  const url = new URL(packs[scene] + '/' + lang + '.html?workshop=1', samples);
  status.textContent = copy.loadingScene;
  delete get('comparison').dataset.ready;
  get('pair').inert = true;
  const loaded = new Set();
  let mirroring = false;
  frames.forEach((frame, index) => {
    frame.title = copy[index ? 'after' : 'before'] + ' · ' + copy[scene + 'Name'];
    frame.addEventListener('load', () => {
      const doc = frame.contentDocument;
      if (!doc?.body || !frame.contentWindow.gaMotionDemo) {
        status.textContent = copy.unavailableScene;
        return;
      }
      const register = () => {
        loaded.add(index);
        doc.addEventListener('ga-motion-action', ({ detail }) => {
          if (mirroring) return;
          mirroring = true;
          try {
            frames[1-index].contentDocument.querySelectorAll('.target')[detail]?.click();
          } finally {
            mirroring = false;
          }
        }, { signal });
        if (loaded.size === frames.length) {
          take.ready = true;
          configureTake();
          get('pair').inert = false;
          get('comparison').dataset.ready = 'true';
          status.textContent = '';
        }
      };
      if (doc.body.dataset.ready) register();
      else doc.addEventListener('ga-motion-ready', register, { signal, once: true });
    }, { signal });
    frame.src = url.href;
  });
}

for (const state of actorStates) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = copy[state];
  button.dataset.pose = state;
  button.setAttribute('aria-pressed', String(state === 'idle'));
  get('poses').append(button);
}
get('poses').addEventListener('click', (event) => {
  if (!event.target.matches('[data-pose]') || !rigs) return;
  rigs.set(event.target.dataset.pose);
  for (const button of get('poses').children) button.setAttribute('aria-pressed', String(event.target === button));
});

function drawRig(now) {
  const delta = Math.max(0, now - (previous ?? now));
  previous = now;
  rigs.draw(delta, reduced());
  rigFrame = requestAnimationFrame(drawRig);
}

function startRig() {
  if (scene !== 'rigs') return;
  rigs.resize();
  previous = undefined;
  rigFrame = requestAnimationFrame(drawRig);
}

function select(style) {
  scene = style;
  for (const button of get('exhibits').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.exhibit === style));
  }
  get('comparison').hidden = style === 'rigs';
  get('rigs').hidden = style !== 'rigs';
  langLink.searchParams.set('scene', style);
  link.href = langLink;
  cancelAnimationFrame(rigFrame);
  if (style !== 'rigs') {
    get('scene-name').textContent = copy[style + 'Name'];
    reset();
    return;
  }
  currentTake?.abort();
  currentTake = undefined;
  frames.forEach(frame => frame.removeAttribute('src'));
  if (rigs) startRig();
  if (rigLoading) return;
  const rigStatus = get('rigStatus');
  rigStatus.textContent = copy.loading;
  rigLoading = import('./rig-view.js').then(({ rigView }) => rigView(get('rigView')))
    .then((view) => {
      rigs = view;
      startRig();
      rigStatus.textContent = '';
      get('rigView').dataset.ready = 'true';
    })
    .catch((error) => {
      rigStatus.textContent = copy.unavailable;
      get('rigView').dataset.ready = 'false';
      console.warn(error.message);
    });
}
get('replay').addEventListener('click', reset);
get('exhibits').addEventListener('click', (event) => {
  const style = event.target.dataset.exhibit;
  if (style && style !== scene) select(style);
});
window.addEventListener('resize', () => { if (scene === 'rigs') rigs?.resize(); });

const initial = query.get('scene');
select(Object.hasOwn(packs, initial) || initial === 'rigs' ? initial : 'clay');
configureTake();
