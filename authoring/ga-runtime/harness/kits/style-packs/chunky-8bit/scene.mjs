export const TILE = 8;
export const HEIGHT = 96;
const WIDTH = 160;
const NARROW_WIDTH = 144;
const COLUMNS = 36;
const FLOOR = 72;
const START = 3;
const GATE = 12;
const RELAY = 32;
const CROPS = [7, 22];
const ALL_FRUIT = 3;
const CEL = 16;
const ATLAS_COLUMNS = 20;
const STEP_MS = 112;
const STEP_INTERVAL = 136;
const GLYPHS = { fruit: 41, lamp: 53, gate: 81, sprig: 13, actor: 321, stepA: 322, stepB: 323 };
const footX = (tile) => tile * TILE + TILE / 2;
const held = (state, index) => Boolean(state.cropMask & (1 << index));

export function resetOrchard() {
  return { tile: START, facing: 1, cropMask: 0, won: false, event: 'ready', object: START };
}

export function orchardAction(state, action) {
  if (action === 'retry') return resetOrchard();
  if (state.won) return state;
  if (action === 'pick') {
    const crop = CROPS.indexOf(state.tile);
    if (crop < 0 || held(state, crop)) return { ...state, event: 'empty', object: state.tile };
    return { ...state, cropMask: state.cropMask | (1 << crop), event: crop === 0 ? 'gate-open' : 'picked', object: state.tile };
  }
  if (action !== 'left' && action !== 'right') return state;
  const facing = action === 'left' ? -1 : 1;
  const next = state.tile + facing;
  if (next < 0 || next >= COLUMNS) return { ...state, facing, event: 'edge', object: state.tile };
  if (next === GATE && !held(state, 0)) return { ...state, facing, event: 'blocked', object: GATE };
  if (next === RELAY && state.cropMask !== ALL_FRUIT) return { ...state, facing, event: 'relay-closed', object: RELAY };
  const won = next === RELAY;
  return { ...state, tile: next, facing, won, event: won ? 'delivered' : 'move', object: next };
}

// Round inward to whole device pixels and use a tile-aligned crop on narrow screens.
export function fitOrchard(rect, dpr) {
  const left = Math.ceil(rect.left * dpr);
  const top = Math.ceil(rect.top * dpr);
  const availableWidth = Math.floor(rect.right * dpr) - left;
  const availableHeight = Math.floor(rect.bottom * dpr) - top;
  const sourceWidth = availableWidth < 2 * WIDTH ? NARROW_WIDTH : WIDTH;
  const scale = Math.floor(Math.min(availableWidth / sourceWidth, availableHeight / HEIGHT));
  if (scale < 1) return null;
  const width = sourceWidth * scale;
  const height = HEIGHT * scale;
  return {
    left: left + Math.floor((availableWidth - width) / 2),
    top: top + Math.floor((availableHeight - height) / 2),
    width, height, sourceWidth, scale, dpr,
  };
}

export function cameraX(foot, sourceWidth) {
  return Math.max(0, Math.min(COLUMNS * TILE - sourceWidth, Math.round(foot - sourceWidth / 2)));
}

export function orchardPoint(rect, clientX, clientY, view) {
  const u = (clientX - rect.left) / rect.width;
  const v = (clientY - rect.top) / rect.height;
  if (!Number.isFinite(u + v) || u < 0 || u >= 1 || v < 0 || v >= 1) return null;
  return { x: Math.floor(u * view.width) + view.camera, y: Math.floor(v * HEIGHT) };
}

export function orchardTarget(point, state) {
  if (!point || point.y < 42 || point.y >= FLOOR + TILE) return null;
  const crop = CROPS.findIndex((tile, i) => !held(state, i) && Math.abs(footX(tile) - point.x) <= TILE && point.y < 63);
  if (crop >= 0) return { tile: CROPS[crop], pick: true };
  return { tile: Math.floor(point.x / TILE), pick: false };
}

export function orchardPose(state, { from = footX(state.tile), actionMs = Infinity, beat = 0, reduced = false } = {}) {
  const moving = !reduced && state.event === 'move' && actionMs < STEP_MS;
  const target = footX(state.tile);
  const foot = moving ? Math.round(from + (target - from) * (Math.floor(actionMs / 16) * 16 / STEP_MS)) : target;
  const cel = moving ? (actionMs < STEP_MS / 2 ? GLYPHS.stepA : GLYPHS.stepB) : GLYPHS.actor;
  return { foot, cel, beat: reduced ? 0 : beat, reduced };
}

export function paintOrchard(pen, state, view, pose) {
  const { width, camera } = view;
  const box = (x, y, w, h, role) => pen.box(x - camera, y, w, h, role);
  const glyph = (id, x, y, role, flip) => pen.glyph(id, x - camera - CEL / 2, y, role, flip);
  pen.box(0, 0, width, HEIGHT, 'sky');

  // A bank of evening light behind stepped orchard terraces.
  const parallax = Math.floor(camera / 3);
  const sun = 117 - parallax;
  pen.box(sun - 11, 13, 22, 24, 'ground');
  pen.box(sun - 15, 18, 30, 14, 'ground');
  pen.box(sun - 8, 13, 16, 12, 'surface');
  pen.box(sun - 12, 18, 24, 7, 'surface');
  for (let i = 0; i < 5; i++) {
    const x = 11 + 48 * i - parallax + (pose.beat + i * 5) % 12;
    const y = 12 + i % 3 * 8;
    pen.box(x, y, 16, 2, 'mid');
    pen.box(x + 5, y - 2, 8, 2, 'mid');
  }
  for (let x = 0; x < 224; x += TILE) {
    const y = 37 + Math.floor(Math.abs((x + 21) % 63 - 31) / 3);
    pen.box(x - parallax, y, TILE, FLOOR - y, 'mid');
  }
  for (let tile = 0; tile < COLUMNS; tile++) {
    const x = tile * TILE;
    if (tile % 3 === 0) {
      const y = 46 + (tile % 5);
      box(x + 3, y + 1, 2, FLOOR - y, 'night');
      box(x - 2, y - 1, 12, 8, 'night');
      box(x, y - 4, 8, 3, 'night');
      box(x, y - 1, 5, 2, 'mid');
    }
    box(x, FLOOR, TILE, HEIGHT - FLOOR, 'night');
    box(x, FLOOR, TILE, 2, 'ground');
    box(x + 1, FLOOR + 2, TILE - 2, 4, 'mid');
    box(x + (tile % 3), 84 + tile % 3 * 2, 4, 1, 'mid');
  }

  const gateX = footX(GATE);
  const open = held(state, 0);
  box(gateX - 10, 33, 3, FLOOR - 33, 'ink');
  box(gateX + 7, 33, 3, FLOOR - 33, 'ink');
  box(gateX - 12, 31, 24, 3, 'surface');
  box(gateX - 11, open ? 35 : 59, 22, 4, open ? 'success' : 'danger');
  glyph(GLYPHS.gate, gateX, open ? 34 : 56, open ? 'success' : 'surface');
  if (state.event === 'blocked') {
    box(gateX - 13, 54, 3, 2, 'danger');
    box(gateX - 16, 58, 3, 2, 'danger');
    box(gateX - 13, 62, 3, 2, 'danger');
  }

  CROPS.forEach((tile, i) => {
    const x = footX(tile);
    const picked = held(state, i);
    box(x - 6, 67, 12, 5, 'accent');
    box(x, 59, 2, 9, 'success');
    glyph(GLYPHS.sprig, x, 52, 'success');
    if (!picked) {
      glyph(GLYPHS.fruit, x, 45, 'on-accent');
      box(x - 1, 48, 2, 2, 'ground');
    } else if (state.object === tile && (state.event === 'gate-open' || state.event === 'picked')) {
      box(x - 5, 49, 2, 2, 'on-accent');
      box(x + 4, 45, 2, 2, 'on-accent');
      box(x, 42, 2, 2, 'on-accent');
    }
  });

  const relay = footX(RELAY);
  box(relay - 8, 49, 16, 23, 'ink');
  box(relay - 10, 66, 20, 6, 'ground');
  glyph(GLYPHS.lamp, relay, 37, state.won ? 'on-accent' : 'ground');
  for (let i = 0; i < 2; i++) {
    box(relay - 5 + i * 7, 54, 3, 5, held(state, i) ? 'on-accent' : 'mid');
  }
  if (state.event === 'relay-closed') box(relay - 7, 60, 14, 2, 'danger');
  if (state.won) {
    box(relay - 1, 14, 2, 22, 'success');
    box(relay - 5, 20, 10, 3, 'success');
    box(relay - 11, 26, 4, 3, 'surface');
    box(relay + 7, 26, 4, 3, 'surface');
  }

  const { foot, cel } = pose;
  box(foot - 6, FLOOR - 1, 12, 1, 'ink');
  glyph(cel, foot, FLOOR - CEL, 'on-accent', state.facing < 0);
  const eyeX = foot + 3 * state.facing;
  box(eyeX, FLOOR - 8, 2, 2, 'ink');
  if (state.event === 'ready') {
    box(foot - 3, FLOOR - 22, 6, 2, 'on-accent');
    box(foot - 2, FLOOR - 20, 4, 1, 'on-accent');
    box(foot - 1, FLOOR - 19, 2, 1, 'on-accent');
  }
}

const words = {
  en: {
    title: 'Lanternfruit Run', controls: 'Orchard controls', left: 'Walk left', right: 'Walk right',
    pick: 'Pick', retry: 'Try again', sound: 'Sound', loading: 'Opening the orchard…',
    missing: 'The orchard could not load. Reload to try again.',
    goal: 'Pick two lantern fruits. Tap the path or use ← → and Space.',
    'gate-open': 'First fruit picked. The gate is up.', picked: 'Both fruits picked. Keep right to the lantern.',
    blocked: 'Gate down. Pick the fruit on the left.', 'relay-closed': 'The lantern needs both fruits.',
    empty: 'Stand beneath a fruit to pick it.', edge: 'The path ends here.', delivered: 'The lantern is lit!',
  },
  'zh-CN': {
    title: '灯果小径', controls: '果园操作', left: '向左走', right: '向右走',
    pick: '采摘', retry: '再试', sound: '声音', loading: '果园正在载入…',
    missing: '果园加载失败。请刷新重试。',
    goal: '采两颗灯果。点小径，或用 ← → 和空格。',
    'gate-open': '采到第一颗，闸门升起了。', picked: '两颗已采齐。向右走到灯台。',
    blocked: '闸门落着。先采左边的灯果。', 'relay-closed': '灯台还缺灯果。',
    empty: '走到灯果下方再采。', edge: '小径到头了。', delivered: '灯台亮了！',
  },
};

function makeAtlas(image) {
  const source = document.createElement('canvas');
  source.width = source.height = ATLAS_COLUMNS * CEL;
  const ctx = source.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const rgba = ctx.getImageData(0, 0, source.width, source.height);
  for (let i = 0; i < rgba.data.length; i += 4) rgba.data[i + 3] = rgba.data[i];
  ctx.putImageData(rgba, 0, 0);
  return source;
}

function rasterPen(ctx, atlas, palette) {
  const cels = new Map();
  function cel(id, role) {
    const key = `${id}/${role}`;
    if (cels.has(key)) return cels.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CEL;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(atlas, id % ATLAS_COLUMNS * CEL, Math.floor(id / ATLAS_COLUMNS) * CEL, CEL, CEL, 0, 0, CEL, CEL);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = palette[role];
    g.fillRect(0, 0, CEL, CEL);
    cels.set(key, canvas);
    return canvas;
  }
  return {
    box(x, y, w, h, role) {
      ctx.fillStyle = palette[role];
      ctx.fillRect(x, y, w, h);
    },
    glyph(id, x, y, role, flip) {
      const sprite = cel(id, role);
      if (!flip) {
        ctx.drawImage(sprite, x, y);
        return;
      }
      ctx.save();
      ctx.translate(x + CEL, y);
      ctx.scale(-1, 1);
      ctx.drawImage(sprite, 0, 0);
      ctx.restore();
    },
  };
}

async function mountOrchard(root) {
  const byId = (id) => document.getElementById(id);
  const copy = words[document.documentElement.lang] ?? words.en;
  const stage = byId('stage');
  const field = byId('field');
  const tools = byId('tools');
  const status = byId('result');
  const sound = byId('sound');
  const retry = byId('restart');
  const score = byId('score');
  const makeButton = (label, title = label) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ga-button';
    button.textContent = label;
    button.setAttribute('aria-label', title);
    return button;
  };
  field.append(stage);
  field.setAttribute('data-ga-world', '');
  field.setAttribute('data-ga-art-stage', '');
  const notices = document.createElement('div');
  notices.id = 'orchard-notices';
  notices.append(byId('hint'), status);
  const controls = document.createElement('div');
  controls.id = 'orchard-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', copy.controls);
  const left = makeButton('←', copy.left);
  const right = makeButton('→', copy.right);
  const pick = makeButton(copy.pick);
  controls.append(left, pick, right, retry, sound);
  tools.append(notices, controls);
  root.querySelector('h1').textContent = copy.title;
  byId('hint').textContent = copy.loading;
  retry.textContent = copy.retry;
  sound.textContent = copy.sound;
  sound.setAttribute('aria-pressed', 'false');
  root.dataset.embed = String(new URLSearchParams(location.search).has('embed'));

  const assetDir = 'assets/style-chunky-8bit/';
  const image = new Image();
  image.src = assetDir + 'orchard-atlas.png';
  try {
    await image.decode();
  } catch {
    byId('hint').textContent = copy.missing;
    for (const button of controls.children) button.disabled = true;
    return;
  }
  const atlas = makeAtlas(image);
  const source = document.createElement('canvas');
  source.height = HEIGHT;
  const raster = source.getContext('2d', { alpha: false });
  const display = stage.getContext('2d', { alpha: false });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const style = getComputedStyle(root);
  const palette = Object.fromEntries(['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground']
    .map((role) => [role, style.getPropertyValue(`--ga-${role}`).trim()]));
  const pen = rasterPen(raster, atlas, palette);
  const audio = new Audio(assetDir + 'contact.ogg');
  audio.preload = 'none';
  audio.volume = 0.26;
  let audible = false;
  let state = resetOrchard();
  let frame;
  let view;
  let fittedDpr;
  let renderedFoot;
  let from = footX(state.tile);
  let actionAt = -Infinity;
  let destination = null;
  let paintKey;
  let raf;

  function play() {
    if (!audible) return;
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  }

  function update() {
    const count = Number(held(state, 0)) + Number(held(state, 1));
    score.textContent = `${count} / 2`;
    const message = copy[state.event] ?? '';
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
    const danger = ['blocked', 'relay-closed', 'edge', 'empty'].includes(state.event);
    status.dataset.tone = danger ? 'danger' : 'success';
    byId('hint').hidden = Boolean(message);
    retry.hidden = !state.won;
    left.hidden = right.hidden = pick.hidden = state.won;
    if (state.won) root.dataset.complete = 'true';
    else delete root.dataset.complete;
  }

  function apply(action, now) {
    const next = orchardAction(state, action);
    if (next === state) return;
    const focusInControls = [left, right, pick, retry].includes(document.activeElement);
    from = renderedFoot ?? footX(state.tile);
    actionAt = now;
    if (next.cropMask > state.cropMask || next.won) play();
    state = next;
    update();
    if (focusInControls && state.won) retry.focus();
    if (focusInControls && action === 'retry') right.focus();
    paintKey = undefined;
  }

  function direct(action) {
    destination = null;
    const now = performance.now();
    apply(action, now);
    paint(now);
  }

  function configure() {
    const rect = field.getBoundingClientRect();
    fittedDpr = window.devicePixelRatio;
    frame = fitOrchard(rect, fittedDpr);
    stage.hidden = !frame;
    if (!frame) {
      view = undefined;
      return;
    }
    const { width, height, sourceWidth, dpr } = frame;
    if (stage.width !== width) stage.width = width;
    if (stage.height !== height) stage.height = height;
    if (source.width !== sourceWidth) source.width = sourceWidth;
    stage.style.left = `${frame.left / dpr - rect.left}px`;
    stage.style.top = `${frame.top / dpr - rect.top}px`;
    stage.style.width = `${width / dpr}px`;
    stage.style.height = `${height / dpr}px`;
    raster.imageSmoothingEnabled = false;
    display.imageSmoothingEnabled = false;
    paintKey = undefined;
    paint(performance.now());
  }

  function paint(now) {
    if (!frame) return;
    const pose = orchardPose(state, { from, actionMs: now - actionAt, beat: Math.floor(now / 144), reduced: reduced.matches });
    const key = `${pose.foot}/${pose.cel}/${pose.beat}`;
    if (paintKey === key) return;
    paintKey = key;
    renderedFoot = pose.foot;
    view = { width: frame.sourceWidth, camera: cameraX(pose.foot, frame.sourceWidth) };
    paintOrchard(pen, state, view, pose);
    display.drawImage(source, 0, 0, frame.width, frame.height);
    if (!document.body.dataset.ready) document.body.dataset.ready = 'true';
  }

  function advance(now) {
    if (!destination) return;
    const { tile, pick: shouldPick } = destination;
    if (tile === state.tile) {
      destination = null;
      if (shouldPick) apply('pick', now);
      return;
    }
    apply(tile < state.tile ? 'left' : 'right', now);
    if (state.event !== 'move') destination = null;
  }

  function run(now) {
    if (fittedDpr !== window.devicePixelRatio) configure();
    if (frame && destination && now - actionAt >= STEP_INTERVAL) advance(now);
    paint(now);
    raf = requestAnimationFrame(run);
  }

  for (const [button, action] of [[left, 'left'], [right, 'right'], [pick, 'pick'], [retry, 'retry']]) {
    button.addEventListener('click', () => direct(action));
  }
  stage.addEventListener('click', (event) => {
    if (!frame || !view || state.won) return;
    destination = orchardTarget(orchardPoint(stage.getBoundingClientRect(), event.clientX, event.clientY, view), state);
    if (destination) {
      const now = performance.now();
      advance(now);
      paint(now);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const action = ({ ArrowLeft: 'left', ArrowRight: 'right', ' ': 'pick' })[event.key];
    if (!action || (action === 'pick' && event.target instanceof HTMLButtonElement) || state.won) return;
    event.preventDefault();
    if (!event.repeat || (action !== 'pick' && performance.now() - actionAt >= STEP_MS)) direct(action);
  });
  sound.addEventListener('click', () => {
    audible = !audible;
    sound.setAttribute('aria-pressed', String(audible));
    if (audible) play();
  });
  reduced.addEventListener('change', () => {
    paintKey = undefined;
    paint(performance.now());
  });
  const observer = new ResizeObserver(configure);
  observer.observe(field);
  window.addEventListener('resize', configure);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(run);
  });
  window.chunky8bit = {
    sample() {
      const rect = stage.getBoundingClientRect();
      return {
        state: { ...state }, camera: view?.camera ?? null, source: [source.width, source.height],
        backing: [stage.width, stage.height], css: [rect.width, rect.height], origin: [rect.left, rect.top],
        dpr: window.devicePixelRatio, scale: frame?.scale ?? null, reduced: reduced.matches,
        backingRatio: frame ? [stage.width / (rect.width * frame.dpr), stage.height / (rect.height * frame.dpr)] : null,
      };
    },
  };
  byId('hint').textContent = copy.goal;
  update();
  configure();
  raf = requestAnimationFrame(run);
}

if (typeof document !== 'undefined') {
  const room = document.querySelector('html[data-pack="chunky-8bit"] #room');
  if (room) void mountOrchard(room);
}
