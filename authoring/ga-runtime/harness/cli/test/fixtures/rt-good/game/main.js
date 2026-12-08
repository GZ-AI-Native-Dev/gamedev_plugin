(() => {
  const params = new URLSearchParams(location.search);
  const fast = params.get('fast') === '1';
  const seed = Number(params.get('seed')) || 1;
  const tickMs = 1000 / 10;
  const K = window.GAKernel(window.Switchyard);
  const canvas = document.querySelector('#yard');
  const ctx = canvas.getContext('2d');
  const goal = document.querySelector('#goal');
  const score = document.querySelector('#score');
  const message = document.querySelector('#message');
  const buttons = [...document.querySelectorAll('[data-ga-action]')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const keys = new Map([
    ['ArrowLeft', 'left'], ['KeyA', 'left'],
    ['ArrowRight', 'right'], ['KeyD', 'right'],
    ['Space', 'wait'],
  ]);
  const goals = {
    training: 'Collect four sparks. Striped training barriers are harmless.',
    traffic: 'Dodge the live barriers and collect sparks.',
    narrow: 'Find the one open lane at each crossing.',
  };
  const held = new Map();
  let queued = null;
  let lastFrame = null;
  let elapsed = 0;
  let previousTurn = 0;
  let previousLane = 1;

  // ga also injects its driver on some pages without ?fast=1.
  const autoEnabled = () => !fast && !window.__GA_AGENTS__;

  function clearInput() {
    held.clear();
    queued = null;
  }

  function arm(source, action) {
    held.set(source, action);
    queued = action; // A tap between ticks still supplies one input.
  }

  function tick() {
    const action = queued ?? [...held.values()].at(-1) ?? 'wait';
    queued = null;
    K.api.step(action);
  }

  window.addEventListener('keydown', (event) => {
    const action = keys.get(event.code);
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (event.repeat || K.api.status() !== 'playing') return;
    if (autoEnabled()) arm(event.code, action);
    else K.api.step(action);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    clearInput();
    lastFrame = null;
    elapsed = 0;
  });

  for (const button of buttons) {
    const action = button.dataset.gaAction;
    button.addEventListener('pointerdown', (event) => {
      if (!autoEnabled() || event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      arm(event.pointerId, action);
    });
    button.addEventListener('lostpointercapture', (event) => held.delete(event.pointerId));
    button.addEventListener('click', (event) => {
      // Pointer presses feed the fixed-step loop. Keyboard activation also emits a click.
      if (!autoEnabled()) K.api.step(action);
      else if (event.detail === 0) queued = action;
    });
  }
  document.querySelector('#restart').addEventListener('click', () => K.api.reset(seed));

  let currentTurn;
  let currentLane;
  K.on((event) => {
    if (event !== 'step') {
      clearInput();
      lastFrame = null;
      elapsed = 0;
    }
    previousTurn = event === 'step' ? currentTurn : K.S.turn;
    previousLane = event === 'step' ? currentLane : K.S.lane;
    currentTurn = K.S.turn;
    currentLane = K.S.lane;
  });

  const width = 720;
  const height = 320;
  const crossing = 256;
  const laneX = (lane) => 180 + 180 * lane;
  const mix = (from, to, amount) => from + (to - from) * amount;

  function drawBoard(turn, lane, now) {
    const ratio = devicePixelRatio;
    const pixelWidth = Math.round(canvas.clientWidth * ratio);
    const pixelHeight = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    // The canvas fills the screen; the 720x320 yard is fitted inside and its ground extends to
    // every edge, so no aspect ratio shows a border.
    const fit = Math.min(pixelWidth / width, pixelHeight / height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#d8c6a6';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    ctx.setTransform(fit, 0, 0, fit, (pixelWidth - width * fit) / 2, (pixelHeight - height * fit) / 2);
    ctx.fillStyle = '#d8c6a6';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#e9dcc0';
    ctx.fillRect(90, 0, 540, height);
    ctx.fillStyle = '#e2d2b3';
    ctx.fillRect(270, 0, 180, height);

    ctx.strokeStyle = '#a18a65';
    ctx.lineWidth = 2;
    for (const x of [90, 270, 450, 630]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // This signal can animate while the harness owns the clock. It never affects rules.
    const signal = reducedMotion.matches ? 1 : (Math.sin(now / 220) + 1) / 2;
    ctx.fillStyle = `rgba(143, 90, 19, ${0.26 + 0.48 * signal})`;
    ctx.fillRect(90, crossing - 5, 540, 10);

    for (const wave of K.S.waves) {
      const y = crossing - (wave.tick - turn) * 12;
      if (y < -20 || y > crossing) continue;
      for (const blocked of wave.blocked) drawBarrier(laneX(blocked), y, wave.fatal);
      drawSpark(laneX(wave.spark), y);
    }

    const x = laneX(lane);
    ctx.fillStyle = '#263c31';
    ctx.beginPath();
    ctx.roundRect(x - 32, crossing - 20, 64, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#a9c3a7';
    ctx.fillRect(x - 20, crossing - 11, 40, 10);
  }

  function drawBarrier(x, y, fatal) {
    ctx.fillStyle = fatal ? '#983e27' : '#835a30';
    ctx.fillRect(x - 66, y - 13, 132, 26);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 66, y - 13, 132, 26);
    ctx.clip();
    ctx.strokeStyle = '#f5d28f';
    ctx.lineWidth = 8;
    for (let offset = -84; offset <= 68; offset += 20) {
      ctx.beginPath();
      ctx.moveTo(x + offset, y + 13);
      ctx.lineTo(x + offset + 25, y - 13);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSpark(x, y) {
    ctx.beginPath();
    ctx.moveTo(x, y - 17);
    ctx.lineTo(x + 17, y);
    ctx.lineTo(x, y + 17);
    ctx.lineTo(x - 17, y);
    ctx.closePath();
    ctx.fillStyle = '#ffe28e';
    ctx.fill();
    ctx.strokeStyle = '#68430e';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function draw(now, alpha) {
    const s = K.S;
    const goalText = goals[K.api.phase()];
    const scoreText = `Sparks ${s.sparks} / ${K.def.target}`;
    if (goal.textContent !== goalText) goal.textContent = goalText;
    if (score.textContent !== scoreText) score.textContent = scoreText;
    if (message.textContent !== s.message) message.textContent = s.message;
    for (const button of buttons) button.disabled = s.status !== 'playing';
    drawBoard(mix(previousTurn, s.turn, alpha), mix(previousLane, s.lane, alpha), now);
  }

  function frame(now) {
    const auto = autoEnabled() && !document.hidden && K.api.status() === 'playing';
    if (auto) {
      if (lastFrame !== null) elapsed += Math.min(now - lastFrame, 4 * tickMs);
      lastFrame = now;
      while (elapsed >= tickMs && K.api.status() === 'playing') {
        elapsed -= tickMs;
        tick();
      }
    } else {
      lastFrame = null;
      elapsed = 0;
      clearInput();
    }

    const interpolate = auto && K.api.status() === 'playing' && !reducedMotion.matches;
    draw(now, interpolate ? elapsed / tickMs : 1);
    requestAnimationFrame(frame);
  }

  K.api.reset(seed);
  draw(performance.now(), 1);
  window.__GA__ = K.api;
  requestAnimationFrame(frame);
})();
