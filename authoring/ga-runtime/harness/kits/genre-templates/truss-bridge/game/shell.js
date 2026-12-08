// Shared template shell adapted to a worksite with a per-action daylight clock.
import { beginTest, geometry, paint } from './scene.js';
import { playCue } from './sound.js';
import { createTutorial } from './tutorial.mjs';
import presentation from './presentation.js';

const $ = (selector) => document.querySelector(selector);
const ui = Object.fromEntries(['stage', 'objects', 'scenery', 'settings', 'stats', 'news', 'end', 'menu',
  'pause', 'resume', 'reset', 'restart', 'locale', 'sound'].map((id) => [id, $('#' + id)]));
const canvas = $('canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const kernel = window.GAKernel(window.GAME_RULES);
const G = kernel.api;
const { MATERIALS, SITES } = kernel.def.lib;
const { tutorial, art, pack } = presentation;
const query = new URLSearchParams(location.search);
const seed = (Number(query.get('seed')) >>> 0) || 1;
const fast = query.has('fast');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const dictionary = {};
const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const tokens = getComputedStyle(document.documentElement);
const p = Object.fromEntries(roles.map((key) => [key, tokens.getPropertyValue('--ga-' + key).trim()]));
const wave = pack === 'monochrome-dither' ? 'square' : 'triangle';
let lang = query.get('lang') === 'en' ? 'en' : 'zh-CN';
let paused = false;
let pausedAt = 0;
let pausedFor = 0;
let sound = false;
let layout;
let dirty = true;
let effect = null;
let edit = null;
let guide;
let pendingGuide;
let guideStep = 0;
let guideAbandoned = false;
let previousSite;
let previousTest;
let lastFocus;
let interacted = false;
let motionOrigin = performance.now();

window.__GA__ = G;
window.__GA_READY__ = false;
const t = (key, data = {}) => dictionary[lang][key].replace(/\{(\w+)\}/g, (_, name) => data[name] ?? '');
const setText = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const wallTime = () => ((paused ? pausedAt : performance.now()) - pausedFor - motionOrigin) / 1000;

function node(parent, tag, cls, copy) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (copy) el.textContent = copy;
  parent.append(el);
  return el;
}
function actionButton(parent, { id, name, cls, legal, label, selected = false, primary = false }) {
  const el = node(parent, 'button', cls === 'member' ? cls : 'ga-button ' + cls, name);
  el.type = 'button';
  if (label) el.setAttribute('aria-label', label);
  if (primary) el.dataset.primary = '';
  if (!legal && selected) el.setAttribute('aria-disabled', 'true');
  else if (!legal) el.disabled = true;
  else {
    el.dataset.gaAction = id;
    el.dataset.gaWorldObject = id;
    el.onclick = () => act(id);
  }
  if (cls === 'tool') el.setAttribute('aria-pressed', String(selected));
  return el;
}
function act(id) {
  if (paused || effect || G.status() !== 'playing') return;
  const focus = document.activeElement;
  lastFocus = focus?.matches(':focus-visible') && focus.dataset.gaAction === id ? id : undefined;
  interacted = true;
  if (!G.step(id)) return;
  if (sound && !effect) cue();
  draw();
}
function cue() {
  const event = kernel.S.events[0];
  const kind = G.status() === 'won' ? 'won' : event?.kind === 'collapse' ? 'miss' : 'good';
  playCue(kind, wave);
}
function size() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (layout?.w === w && layout?.h === h && layout?.dpr === dpr) return;
  layout = { w, h, phone: w < 680, dpr };
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  dirty = true;
}
function stat(copy, opts = {}) {
  const el = node(ui.stats, 'span', 'measure', copy);
  if (opts.meter) Object.assign(el.dataset, opts.meter);
  return el;
}
function info(text, cls, x, y) {
  const el = node(ui.scenery, 'div', 'annotation ' + cls, text);
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  return el;
}

function controls(S, g, status) {
  const site = S.site;
  const locale = dictionary[lang];
  const tools = node(ui.objects, 'div', 'workbench');
  const rack = node(tools, 'div', 'tool-rack');
  const legal = new Set(G.legalActions().map(({ id }) => id));
  for (const material of site.tools) {
    const id = 'tool-' + material;
    const selected = S.tool === material;
    const cost = MATERIALS[material].cost;
    const name = locale.materials[material];
    const duty = t(MATERIALS[material].tensionOnly ? 'tensionOnly' : 'rigid');
    const label = t('tool', { material: name, cost, duty });
    const tool = actionButton(rack, { id, cls: 'tool', legal: legal.has(id), selected, label });
    tool.title = label;
    const icon = node(tool, 'span', 'tool-icon ' + material);
    icon.setAttribute('aria-hidden', 'true');
    node(tool, 'span', 'tool-name', name);
    node(tool, 'span', 'tool-cost', String(cost));
  }
  const send = actionButton(tools, { id: 'test', cls: 'send', legal: legal.has('test'), primary: true });
  const icon = node(send, 'span', 'send-icon');
  icon.setAttribute('aria-hidden', 'true');
  node(send, 'span', '', t('test'));
  if (status !== 'playing') return;

  const hinted = S.siteIndex === 0 ? tutorial.steps[guideStep]?.action : undefined;
  site.slots.forEach((slot, index) => {
    const id = slot.id;
    if (site.locked[index]) return;
    const mat = site.mats[index];
    const button = actionButton(ui.objects, { id, cls: 'member', legal: legal.has(id), primary: id === hinted,
      label: t('slot', { kind: locale.kinds[slot.kind], n: index + 1, material: mat ? locale.materials[mat] : t('empty') }) });
    button.style.left = g.markers[index].x + 'px';
    button.style.top = g.markers[index].y + 'px';
    button.dataset.material = mat || 'empty';
    const mark = S.marks[index];
    if (Math.abs(mark) >= .5) button.dataset.force = mark > 0 ? 'pull' : 'push';
  });
}

function occupation(S, g) {
  const site = effect?.site || S.site;
  const locale = dictionary[lang];
  const badge = info('', 'site-tag', g.w / 2, g.deck - g.rise - (g.phone ? 58 : 62));
  node(badge, 'strong', '', locale.sites[site.id]);
  node(badge, 'span', 'tag-divider');
  node(badge, 'span', '', locale.vehicles[site.truck.kind] + ' · ' + t('load', { n: site.truck.weight }));
  if (effect || S.marks.some((m) => Math.abs(m) >= .5)) {
    const legend = info('', 'force-key', g.w / 2, g.deck + (g.phone ? 46 : 53));
    node(legend, 'span', 'pull', '↤ ' + t('pull') + ' ↦');
    node(legend, 'span', 'push', '↦ ' + t('push') + ' ↤');
  }
  if (!interacted && !effect && S.turn === 0 && !g.phone) {
    info(t('crewReply'), 'crew-note', g.left - 44, g.deck - 86);
  }
}

function statusCopy(S) {
  if (effect) return [effect.result.dusk ? t('dusk') : t('testing'), ''];
  const ev = S.events[0];
  if (!ev) return [S.site.practiceAttempts ? t('practice') : '', ''];
  if (ev.kind === 'crossed') return [t('crossed', { n: ev.left }), 'success'];
  if (ev.kind === 'collapse') return [ev.crew ? t('crew') : t(ev.cause), ev.crew ? 'success' : 'danger'];
  if (ev.kind === 'remove') return [t('removed'), ''];
  if (ev.kind === 'place' && S.turn > tutorial.steps.length) return [t('placed', { material: dictionary[lang].materials[ev.mat] }), ''];
  return ['', ''];
}

function render(S, g) {
  dirty = false;
  const status = G.status();
  const live = status === 'playing' || !!effect;
  const site = effect?.site || S.site;
  document.documentElement.lang = lang;
  document.documentElement.dataset.pack = pack;
  document.title = t('title');
  setText($('#mast h1'), t('title'));
  setText($('.goal'), t('subtitle'));
  setText(ui.pause, t('pause'));
  setText(ui.locale, t('language'));
  setText(ui.sound, t(sound ? 'mute' : 'sound'));
  ui.sound.setAttribute('aria-pressed', String(sound));
  setText($('#menu h2'), t('paused'));
  setText(ui.resume, t('resume'));
  setText(ui.reset, t('restart'));
  setText(ui.restart, t('restart'));
  ui.pause.disabled = !live;
  ui.stats.replaceChildren();
  ui.objects.replaceChildren();
  ui.scenery.replaceChildren();
  const index = effect ? S.spec.sites.findIndex(({ base }) => SITES[base].id === site.id) : S.siteIndex;
  stat(t('site', { n: Math.min(index + 1, S.spec.sites.length), total: S.spec.sites.length }));
  stat(t('stock', { n: site.budget }));
  const remaining = site.daylight - site.day;
  stat(t('moves', { n: remaining }), { meter: {
    gaMeter: 'moves', gaMin: 0, gaMax: site.daylight, gaThreshold: 1, gaFail: 'below',
    gaMeterLabel: t('moves', { n: remaining }), gaLevel: remaining <= 3 ? 'danger' : 'ok',
  } });
  stat(t('tests', { n: S.trucks }), { meter: {
    gaMeter: 'carts', gaMin: 0, gaMax: S.trucksStart, gaThreshold: 1, gaFail: 'below',
    gaMeterLabel: t('tests', { n: S.trucks }), gaLevel: S.trucks === 1 ? 'danger' : 'ok',
  } });
  if (!effect) controls(S, g, status);
  occupation(S, g);
  ui.objects.inert = paused || !live;
  ui.end.hidden = live;
  ui.menu.hidden = !paused;
  ui.stage.dataset.status = live ? 'playing' : status;
  const [copy, tone] = statusCopy(S);
  setText(ui.news, copy);
  ui.news.dataset.tone = tone;
  ui.news.hidden = !copy || !live;
  if (!live) {
    const won = status === 'won';
    const cause = $('#end [data-ga-cause]');
    cause.dataset.gaCause = won ? '' : 'carts';
    setText($('#end h2'), t(won ? 'win' : 'loss'));
    setText(cause, won ? t('winReason') : t('lossReason', { reason: t(S.lastTest.cause) }));
    setText($('#end .recap'), t('recap', { cleared: S.results.length, total: S.spec.sites.length }));
    const tally = $('#tally');
    tally.replaceChildren();
    node(tally, 'span', 'measure', t('score', { n: S.score }));
    node(tally, 'span', 'measure', t('saved', { n: S.results.reduce((total, r) => total + r.left, 0) }));
  }
  if (pendingGuide === 'reset') guide?.start();
  else if (pendingGuide && guide?.actionApplied(pendingGuide)) {
    guideStep++;
    dirty = true;
  }
  pendingGuide = null;
  if (!guideAbandoned && (S.siteIndex > 0 || S.turn > tutorial.steps.length)) {
    guide?.skip();
    guideAbandoned = true;
  }
  document.body.classList.toggle('past-tutorial', S.siteIndex > 0 || S.turn > tutorial.steps.length || !!effect);
  if (lastFocus && !effect) {
    const focused = ui.objects.querySelector('[data-ga-action="' + lastFocus + '"]') ||
      ui.objects.querySelector('.member[data-primary]') || ui.objects.querySelector('[data-ga-action]') || ui.restart;
    focused.focus({ preventScroll: true });
    lastFocus = undefined;
  }
}

let currentGeometry;
let currentSite;
function draw() {
  size();
  const S = kernel.S;
  const time = wallTime();
  if (effect && (reducedMotion.matches || time >= effect.started + effect.duration + .58)) {
    effect = null;
    dirty = true;
    if (sound) cue();
  }
  const site = effect?.site || S.site;
  if (dirty || currentSite !== site.id) {
    currentGeometry = geometry(layout, site);
    currentSite = site.id;
    render(S, currentGeometry);
  }
  ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
  paint(ctx, { g: currentGeometry, S, p, art, time: reducedMotion.matches ? 0 : Math.max(0, time),
    effect, edit: reducedMotion.matches ? null : edit });
}

kernel.on((event, action) => {
  const S = kernel.S;
  dirty = true;
  if (event !== 'step') {
    effect = edit = null;
    interacted = S.turn > 0;
    guideStep = event === 'reset' ? 0 : Math.min(tutorial.steps.length, S.turn);
    guideAbandoned = false;
    pendingGuide = event === 'reset' ? 'reset' : undefined;
    motionOrigin = performance.now();
    pausedFor = 0;
    lastFocus = undefined;
  } else {
    const moved = S.events.find((ev) => ev.kind === 'place' || ev.kind === 'remove');
    if (moved) edit = { slot: moved.slot, started: wallTime() };
    if (S.siteIndex === 0 && moved?.kind === 'place' && tutorial.steps[guideStep]?.action === action.id) pendingGuide = action.id;
    if (!fast && !reducedMotion.matches && S.lastTest && S.lastTest !== previousTest && previousSite) {
      // Simulation commits before the animation. The view holds the outgoing geometry until settle.
      effect = beginTest(previousSite, S.lastTest, wallTime());
    }
  }
  previousSite = { ...S.site };
  previousTest = S.lastTest;
});

function pause(next) {
  if (G.status() !== 'playing' && !effect) return;
  const now = performance.now();
  if (next) pausedAt = now;
  else pausedFor += now - pausedAt;
  paused = next;
  dirty = true;
  draw();
  (paused ? ui.resume : ui.pause).focus();
}
function restart() {
  paused = false;
  G.reset(seed);
  draw();
  ui.objects.querySelector('.member[data-primary]')?.focus();
}
ui.locale.onclick = () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  query.set('lang', lang);
  history.replaceState(null, '', '?' + query);
  guide?.setStrings(dictionary[lang]);
  dirty = true;
  draw();
};
ui.sound.onclick = () => {
  sound = !sound;
  if (sound) playCue('good', wave);
  dirty = true;
  draw();
};
ui.pause.onclick = () => pause(true);
ui.resume.onclick = () => pause(false);
ui.restart.onclick = ui.reset.onclick = restart;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.repeat) pause(!paused);
});

function frame() {
  draw();
  requestAnimationFrame(frame);
}

try {
  await Promise.all(['en', 'zh-CN'].map(async (locale) => {
    const response = await fetch('./i18n/' + locale + '.json');
    if (!response.ok) throw new Error('Locale could not load: ' + locale);
    dictionary[locale] = await response.json();
  }));
  G.reset(seed);
  guide = createTutorial({ script: tutorial, strings: dictionary[lang], onReplay: restart });
  draw();
  window.__GA_READY__ = true;
  requestAnimationFrame(frame);
} catch (error) {
  ui.news.textContent = error.message;
  throw error;
}
