// Classic script, loaded by the export shell before the engine loader runs.
(() => {
  const query = new URLSearchParams(location.search);
  const seed = Number(query.get('seed')) || 1;
  const fast = query.get('fast') === '1';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const kernel = window.GAKernel(window.GAME_RULES);
  const game = kernel.api;
  const stage = document.querySelector('[data-ga-world]');
  const controls = [...stage.querySelectorAll('[data-ga-action]')];
  const loading = document.querySelector('#loading');
  const hud = document.querySelector('#hud');
  const readings = document.querySelector('#readings');
  const manifest = document.querySelector('#manifest');
  const score = document.querySelector('#score');
  const queue = document.querySelector('#queue');
  const warning = document.querySelector('[data-ga-warning]');
  const feedback = document.querySelector('#feedback');
  const restart = document.querySelector('#restart');
  const speech = document.querySelector('#speech');
  const portrait = speech.querySelector('canvas');
  const line = speech.querySelector('[data-ga-life-line]');
  let translate, painted, audio, error;
  let stageWidth = stage.clientWidth;
  let stageHeight = stage.clientHeight;
  let speechHalf = 0;
  let revision = 0;
  let changedAt = performance.now();

  new ResizeObserver(() => {
    stageWidth = stage.clientWidth;
    stageHeight = stage.clientHeight;
    speechHalf = speech.offsetWidth / 2;
  }).observe(stage);

  function refresh() {
    if (!translate) return;
    const { capacity, size, delivered, target, turn } = kernel.def.env.observe(kernel.S);
    const status = game.status();
    const ready = window.__GA_READY__;
    const due = Number(manifest.dataset.gaDue);
    const danger = status === 'playing' && delivered < target && due - turn <= Math.max(1, target - delivered);
    readings.textContent = translate('readings', { capacity, size });
    score.textContent = translate('score', { delivered, target });
    queue.textContent = translate('queue', { posted: turn, total: due });
    manifest.dataset.gaTarget = target;
    manifest.dataset.gaLevel = danger ? 'danger' : 'ok';
    warning.hidden = !danger;
    feedback.textContent = status === 'playing' ? '' : translate(status);
    hud.hidden = !ready;
    restart.hidden = !ready || status === 'playing';
    const legal = new Set(game.legalActions().map(({ id }) => id));
    for (const control of controls) control.hidden = !ready || !legal.has(control.dataset.gaAction);
  }

  function changed() {
    changedAt = performance.now();
    revision++;
    refresh();
  }

  function playCue() {
    if (!window.AudioContext) return;
    audio ??= new AudioContext();
    const signal = kernel.S.lastResult;
    audio.resume().then(() => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const now = audio.currentTime;
      tone.frequency.value = signal === 'clear' ? 480 : 180;
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      tone.connect(gain).connect(audio.destination);
      tone.start(now);
      tone.stop(now + 0.17);
    }).catch(() => {});
  }

  function say(actor, key, kind, exchange = '', recipient = '') {
    const { id, x, y } = actor;
    const idForLine = `${exchange || revision}-${id}-${key}`;
    if (speech.dataset.gaLifeSpeech === idForLine) {
      speech.hidden = false;
      positionSpeech(x, y);
      return;
    }
    Object.assign(speech.dataset, { gaLifeSpeech: idForLine, speaker: id, recipient, kind, exchange });
    line.textContent = translate(key);
    const context = portrait.getContext('2d');
    context.setTransform(3, 0, 0, 3, 0, 0);
    context.fillStyle = id === 'west' ? '#39696a' : id === 'east' ? '#722f36' : '#17494e';
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = '#eeca91';
    context.fillRect(9, 11, 14, 13);
    context.fillStyle = '#182e33';
    context.fillRect(7, 8, 18, 6);
    speech.hidden = false;
    speechHalf = speech.offsetWidth / 2;
    positionSpeech(x, y);
  }

  function positionSpeech(x, y) {
    const center = Math.max(speechHalf + 4, Math.min(x, stageWidth - speechHalf - 4));
    speech.style.left = `${center}px`;
    speech.style.top = `${y}px`;
    speech.style.setProperty('--tail', `${x - center}px`);
  }

  kernel.on(changed);
  motion.addEventListener('change', changed);
  for (const control of controls) {
    control.addEventListener('click', (event) => {
      if (game.step(control.dataset.gaAction) && event.isTrusted) playCue();
    });
  }
  restart.addEventListener('click', () => game.reset(seed));
  window.__GA_READY__ = false;
  game.reset(seed);
  window.__GA__ = game;
  performance.mark('ga:rules-ready');
  window.__GA_LIFE__ = () => painted ?? null;

  const locale = window.GAI18n.then((t) => {
    translate = t;
    if (error) loading.textContent = translate('error');
    refresh();
    return t;
  });

  window.GAEngine = Object.freeze({
    locale,
    now: () => performance.now() / 1000,
    fail(reason) {
      if (error) return;
      error = true;
      console.error(reason);
      loading.hidden = false;
      if (translate) loading.textContent = translate('error');
      // A loader error must reach the gate's pageerror listener.
      queueMicrotask(() => { throw new Error('GA engine did not start', { cause: reason }); });
    },
    // The component-editor engine and the scene-editor engine read the same projection. Future arrivals stay out of presentation.
    frame(previousRevision) {
      if (previousRevision === revision) return '';
      const { capacity, size } = kernel.def.env.observe(kernel.S);
      const { lastAction, lastResult, variation } = kernel.S;
      return JSON.stringify({
        revision, capacity, size, lastAction, lastResult, variation, changedAt: changedAt / 1000,
        status: game.status(), fast, reduced: motion.matches,
      });
    },
    // Coordinates come from the renderer's just-drawn frame in the 1000 × 700 design space.
    paint(drawnRevision, px, py, wx, wy, ex, ey) {
      if (error || !translate || drawnRevision !== revision) return;
      const point = (x, y) => ({ x: x * stageWidth / 1000, y: y * stageHeight / 700 });
      const elapsed = performance.now() - changedAt;
      const { lastAction, lastResult } = kernel.S;
      const reacting = !!lastAction && elapsed < 370;
      const actor = (id, role, x, y, pose) => ({
        id, role, ...point(x, y), height: 56 * stageHeight / 700,
        state: pose, revision: drawnRevision, action: reacting ? lastAction : '',
      });
      const player = actor('sorter', 'player', px, py, reacting ? lastResult === 'clear' ? 'work' : 'react' : 'idle');
      const west = actor('west', 'npc', wx, wy, 'idle');
      const east = actor('east', 'npc', ex, ey, 'idle');
      painted = { actors: [player, west, east],
        depth: { mode: 'orthographic', origin: point(500, 485), across: point(560, 485),
          away: point(514, 432), raised: point(500, 447) } };
      if (motion.matches || fast) {
        if (lastAction) say(player, lastResult, 'bark');
        else speech.hidden = true;
      } else if (!lastAction && elapsed < 2800) {
        if (elapsed < 1300) say(west, 'exchangeA', 'exchange', `opening-${revision}`, 'east');
        else say(east, 'exchangeB', 'exchange', `opening-${revision}`, 'west');
      } else if (lastAction && elapsed < 360) say(player, lastResult, 'bark');
      else speech.hidden = true;
      if (!window.__GA_READY__) {
        window.__GA_READY__ = true;
        performance.mark('ga:first-paint');
        loading.hidden = true;
        refresh();
      }
    },
  });
})();
