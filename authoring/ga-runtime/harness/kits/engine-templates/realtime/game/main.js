(async () => {
  const t = await window.GAI18n;
  const params = new URLSearchParams(location.search);
  const fast = params.get('fast') === '1';
  const seed = Number(params.get('seed')) || 1;
  const K = window.GAKernel(window.Switchyard);
  const canvas = document.querySelector('#yard');
  const ctx = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const themed = Boolean(css.getPropertyValue('--ga-pack').trim());
  const role = (name, fallback) => themed ? css.getPropertyValue(`--ga-${name}`).trim() : fallback;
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
  let previousTurn = 0;
  let previousLane = 1;
  let currentTurn;
  let currentLane;
  const warnings = new Map();
  let impact = null;
  let lean = null;
  let audio;
  let voice;
  let acknowledged;
  let acknowledgementTimer;
  const feel = window.createActionFeel();
  let boundaryTime;
  const clock = window.SwitchyardClock(K.def.actionContract.tickMs, (action, now) => {
    boundaryTime = now;
    K.api.step(action);
    boundaryTime = undefined;
    return K.S.status === 'playing';
  });

  // ga also injects its driver on some pages without ?fast=1.
  const autoEnabled = () => !fast && !window.__GA_AGENTS__;
  const running = () => autoEnabled() && !document.hidden && K.api.status() === 'playing';

  function clearAcknowledgement() {
    clearTimeout(acknowledgementTimer);
    acknowledged?.classList.remove('acknowledged');
    acknowledged = null;
  }

  function acknowledge(button) {
    clearAcknowledgement();
    acknowledged = button;
    button.classList.add('acknowledged');
    acknowledgementTimer = setTimeout(clearAcknowledgement, 150);
  }

  function unlockAudio() {
    if (!autoEnabled() || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }

  function playCue(from, to, duration, type = 'sine') {
    if (!autoEnabled() || document.hidden || audio?.state !== 'running') return;
    voice?.stop();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const now = audio.currentTime;
    tone.type = type;
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + duration);
    volume.gain.setValueAtTime(0.0001, now);
    volume.gain.exponentialRampToValueAtTime(0.07, now + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    tone.connect(volume).connect(audio.destination);
    voice = tone;
    tone.onended = () => {
      tone.disconnect();
      volume.disconnect();
      if (voice === tone) voice = null;
    };
    tone.start(now);
    tone.stop(now + duration);
  }

  window.addEventListener('keydown', (event) => {
    const action = keys.get(event.code);
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (event.repeat || K.api.status() !== 'playing') return;
    acknowledge(buttons.find((button) => button.dataset.gaAction === action));
    unlockAudio();
    if (running()) clock.press(event.timeStamp, event.code, action);
    else if (!autoEnabled()) K.api.step(action);
  });
  window.addEventListener('keyup', (event) => {
    if (keys.has(event.code) && running()) clock.release(event.timeStamp, event.code);
  });
  window.addEventListener('blur', clock.clearInput);
  document.addEventListener('visibilitychange', () => clock.reset());

  for (const button of buttons) {
    const action = button.dataset.gaAction;
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      acknowledge(button);
      if (running()) {
        unlockAudio();
        button.setPointerCapture(event.pointerId);
        clock.press(event.timeStamp, event.pointerId, action);
      }
    });
    button.addEventListener('lostpointercapture', (event) => {
      if (running()) clock.release(event.timeStamp, event.pointerId);
    });
    button.addEventListener('click', (event) => {
      // Pointer presses feed the fixed-step loop. Keyboard activation also emits a click.
      if (event.detail === 0) acknowledge(button);
      unlockAudio();
      if (!autoEnabled()) K.api.step(action);
      else if (event.detail === 0 && running()) clock.press(event.timeStamp, null, action);
    });
  }
  document.querySelector('#restart').addEventListener('click', () => K.api.reset(seed));

  K.on((event) => {
    let contacted = false;
    if (event !== 'step') {
      clock.reset();
      clearAcknowledgement();
      warnings.clear();
      impact = null;
      lean = null;
      feel.reset();
      voice?.stop();
    } else {
      for (const [wave, warning] of warnings) {
        if (warning.crossing < K.S.turn) warnings.delete(wave);
      }
      const now = boundaryTime ?? performance.now();
      for (const cue of K.S.events) {
        if (cue.kind === 'telegraph') {
          warnings.set(cue.wave, cue);
          playCue(310, 390, 0.085);
        } else if (cue.kind === 'hit') {
          contacted = true;
          impact = { ...cue, start: now };
          feel.contact(cue, now);
          if (cue.target === 'spark') playCue(620, 1050, 0.17);
          else {
            feel.focus({ pixels: 4, duration: K.def.actionContract.staggerTicks * K.def.actionContract.tickMs }, now);
            playCue(175, 58, 0.18, 'triangle');
          }
        } else if (cue.kind === 'stagger') {
          lean = null;
        } else if (cue.kind === 'steer' || cue.kind === 'cancel') {
          feel.releaseCamera();
          lean = { sign: cue.action === 'left' ? -1 : 1, start: feel.actor('cart', now).time };
        }
      }
    }
    previousTurn = event === 'step' ? currentTurn : K.S.turn;
    previousLane = event === 'step' && !contacted ? currentLane : K.S.lane;
    currentTurn = K.S.turn;
    currentLane = K.S.lane;
  });

  const width = 720;
  const height = 320;
  const crossing = 256;
  const laneX = (lane) => 180 + 180 * lane;
  const mix = (from, to, amount) => from + (to - from) * amount;

  function drawBoard(s, turn, lane, now) {
    const ratio = devicePixelRatio;
    const pixelWidth = Math.round(canvas.clientWidth * ratio);
    const pixelHeight = Math.round(canvas.clientHeight * ratio);
    if (!pixelWidth || !pixelHeight) return;
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    // The canvas fills the screen; the 720x320 yard is fitted inside and its ground extends to
    // every edge, so no aspect ratio shows a border.
    const fit = Math.min(pixelWidth / width, pixelHeight / height);
    const portrait = pixelHeight > pixelWidth * 1.2;
    const top = portrait ? Math.min(0, 120 * ratio / fit - (pixelHeight / fit - height) / 2) : 0;
    const bottom = portrait ? Math.max(height, height / 2 + (pixelHeight / 2 - 140 * ratio) / fit) : height;
    const approach = portrait ? Math.min(28, (crossing - top) / K.def.sightTicks) : 12;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = role('ground', '#d8c6a6');
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    const age = impact ? Math.max(0, now - impact.start) : Infinity;
    const still = reducedMotion.matches || !autoEnabled();
    const decay = Math.max(0, 1 - age / 200);
    const camera = feel.camera(now, still);
    ctx.setTransform(fit, 0, 0, fit, (pixelWidth - width * fit) / 2 + camera.x * fit,
      (pixelHeight - height * fit) / 2);
    ctx.fillStyle = role('ground', '#d8c6a6');
    ctx.fillRect(0, top, width, bottom - top);
    ctx.fillStyle = role('sky', '#e9dcc0');
    ctx.fillRect(90, top, 540, bottom - top);
    ctx.fillStyle = role('surface', '#e2d2b3');
    ctx.fillRect(270, top, 180, bottom - top);
    ctx.fillStyle = role('mid', '#a18a65');
    for (const edge of [90, 630]) {
      const side = edge < width / 2 ? -1 : 1;
      for (const [distance, inset, weight] of [[8, 0, 3], [15, 11, 2], [22, 24, 1]]) {
        ctx.fillRect(edge + side * distance, top + inset, weight, bottom - top - inset * 2);
      }
    }
    if (portrait) {
      ctx.globalAlpha = .34;
      for (let y = top + 32; y < bottom; y += 42) {
        for (const x of [laneX(0), laneX(1), laneX(2)]) {
          ctx.fillRect(x - 68, y, 13, 3);
          ctx.fillRect(x + 55, y, 13, 3);
        }
      }
      ctx.globalAlpha = 1;
    }

    ctx.strokeStyle = role('mid', '#a18a65');
    ctx.lineWidth = 2;
    for (const x of [90, 270, 450, 630]) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }

    // This signal can animate while the harness owns the clock. It never affects rules.
    const signal = reducedMotion.matches ? 1 : (Math.sin(now / 220) + 1) / 2;
    ctx.fillStyle = s.status === 'won' ? role('success', '#4b7950') : s.status === 'lost' ? role('danger', '#983e27')
      : role('accent', '#8f5a13') + Math.round((.26 + .48 * signal) * 255).toString(16).padStart(2,'0');
    ctx.fillRect(90, crossing - 5, 540, 10);
    for (const warning of warnings.values()) {
      ctx.fillStyle = role('accent', '#bb7629');
      for (const blocked of warning.lanes) {
        ctx.fillRect(laneX(blocked) - 48, crossing - 7, 96, 14);
      }
    }

    for (const wave of s.waves) {
      const ahead = wave.tick === impact?.tick && impact.tick === s.turn ? 0 : wave.tick - turn;
      if (ahead < 0 || ahead > K.def.sightTicks) continue;
      const y = crossing - ahead * approach;
      for (const blocked of wave.blocked) {
        const id = `${wave.id ?? wave.tick}:barrier:${blocked}`;
        if (id !== impact?.id || still) drawBarrier(laneX(blocked), y, wave.fatal);
      }
      drawSpark(laneX(wave.spark), y);
    }
    if (!still && impact?.target === 'barrier' && age < 200 && s.status === 'playing') {
      const actor = feel.actor(impact.id, now);
      drawBarrier(laneX(impact.lane), crossing + Math.max(0, actor.time - impact.start) * .35, false);
    }

    drawTender(feel.actor('tender', now, still).time, still);
    const cart = feel.actor('cart', now, still);
    const x = laneX(cart.held ? impact.lane : lane);
    const staggered = s.staggerUntil >= s.turn && s.turn > 0;
    const leanAmount = !still && lean
      ? lean.sign * Math.max(0, 1 - (cart.time - lean.start) / 140) * 0.13 : 0;
    ctx.save();
    ctx.translate(x, crossing);
    ctx.rotate(leanAmount);
    ctx.fillStyle = staggered ? role('danger', '#6c452d') : role('ink', '#263c31');
    ctx.beginPath();
    ctx.roundRect(-32, -20, 64, 40, 10);
    ctx.fill();
    ctx.fillStyle = staggered ? role('on-accent', '#f2c57c') : role('success', '#a9c3a7');
    ctx.fillRect(-20, -11, 40, 10);
    ctx.restore();
    if (s.buffer) {
      const side = s.buffer.id === 'left' ? -1 : 1;
      ctx.fillStyle = role('ink', '#865305');
      ctx.beginPath();
      ctx.moveTo(x + 44 * side, crossing);
      ctx.lineTo(x + 36 * side, crossing - 6);
      ctx.lineTo(x + 36 * side, crossing + 6);
      ctx.closePath();
      ctx.fill();
    }

    // Reduced motion keeps a static impact mark in the same lane.
    if (impact && (still ? impact.tick === s.turn : age < 200)) {
      ctx.strokeStyle = impact.target === 'spark' ? role('accent', '#a16b11') : role('danger', '#983e27');
      ctx.lineWidth = 4;
      ctx.globalAlpha = still ? 1 : decay;
      const spread = still ? 0 : 12 * (1 - decay);
      const contact = laneX(impact.lane);
      ctx.strokeRect(contact - 40 - spread, crossing - 26 - spread, 80 + spread * 2, 52 + spread * 2);
      ctx.globalAlpha = 1;
    }

    if (s.status === 'won') {
      for (const offset of [-38, 0, 38]) drawSpark(x + offset, crossing - 56);
    } else if (s.status === 'lost') {
      drawBarrier(x, crossing, true);
    }
  }

  function drawTender(time, still) {
    const stride = still ? 0 : Math.sin(time / 270);
    const x = 55 + stride * 15;
    const y = 212;
    ctx.fillStyle = role('mid', '#a18a65');
    ctx.fillRect(16, 224, 64, 3);
    ctx.strokeStyle = role('ink', '#263c31');
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 7, y + 11);
    ctx.lineTo(x, y + 3);
    ctx.lineTo(x + 7, y + 11);
    ctx.stroke();
    ctx.fillStyle = role('accent', '#8f5a13');
    ctx.fillRect(x - 6, y - 13, 12, 17);
    ctx.fillStyle = role('ink', '#263c31');
    ctx.beginPath();
    ctx.arc(x, y - 17, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBarrier(x, y, fatal) {
    ctx.fillStyle = fatal ? role('danger', '#983e27') : role('mid', '#835a30');
    ctx.fillRect(x - 66, y - 13, 132, 26);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 66, y - 13, 132, 26);
    ctx.clip();
    ctx.strokeStyle = role('on-accent', '#f5d28f');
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
    ctx.fillStyle = role('on-accent', '#ffe28e');
    ctx.fill();
    ctx.strokeStyle = role('ink', '#68430e');
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function draw(now, alpha) {
    const s = K.S;
    const goalText = t(`goal.${K.api.phase()}`);
    const scoreText = t('hud.score', { count: s.sparks, target: s.target });
    const messageText = s.message ? t(s.message) : '';
    if (goal.textContent !== goalText) goal.textContent = goalText;
    if (score.textContent !== scoreText) score.textContent = scoreText;
    if (message.textContent !== messageText) message.textContent = messageText;
    for (const button of buttons) button.disabled = s.status !== 'playing';
    drawBoard(s, mix(previousTurn, s.turn, alpha), mix(previousLane, s.lane, alpha), now);
  }

  function frame(now) {
    const alpha = running() ? clock.advance(now) : 1;
    if (!running()) clock.reset();
    draw(now, reducedMotion.matches ? 1 : alpha);
    requestAnimationFrame(frame);
  }

  K.api.reset(seed);
  draw(performance.now(), 1);
  window.__GA__ = K.api;
  requestAnimationFrame(frame);
})();
