(async () => {
  const t = await window.GAI18n;
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const kernel = window.GAKernel(window.BellRelayRules);
  const timing = kernel.def.timing;
  const feel = window.createActionFeel();
  const status = document.querySelector('#round-status');
  const stages = [...document.querySelectorAll('.stage canvas')];
  const moves = [...document.querySelectorAll('.moves button')];
  let origin = 0;
  let boundary;
  let lastHit = -Infinity;
  let lastHitTick = -Infinity;
  let lastStep = 0;
  let running = false;
  let replay = [];
  let next = 0;
  let lastAction;
  const solo = params.get('play') === '1' || document.body.hasAttribute('data-standalone');
  const autoEnabled = () => params.get('fast') !== '1' && !window.__GA_AGENTS__;
  if (solo) document.body.dataset.solo = '';
  const clock = window.SwitchyardClock(timing.tickMs, (action, now) => {
    boundary = now - origin;
    kernel.api.step(action);
    boundary = undefined;
    return kernel.S.status === 'playing';
  });

  function start(watch = false) {
    kernel.api.reset(Number(params.get('seed')) || 1);
    origin = performance.now();
    running = true;
    clock.advance(origin);
    if (watch) {
      replay = kernel.S.beats.flatMap((beat) => [
        [beat, 'strike'],
        [beat + 2, 'echo'],
      ]);
    } else {
      moves[0].focus({ preventScroll: true });
    }
  }

  function press(action, when) {
    if (!autoEnabled() || (!running && kernel.S.turn > 0)) {
      kernel.api.step(action);
      return;
    }
    if (!running || replay.length) return;
    lastAction = { id: action, expires: when + 120 };
    clock.press(when, null, action);
  }

  kernel.on((event) => {
    if (event !== 'step') {
      running = false;
      replay = [];
      next = 0;
      lastAction = undefined;
      lastHit = -Infinity;
      lastHitTick = -Infinity;
      lastStep = performance.now();
      feel.reset();
      clock.reset();
      return;
    }
    const now = boundary ?? kernel.S.turn * timing.tickMs;
    if (boundary === undefined) lastStep = performance.now();
    for (const cue of kernel.S.events) {
      if (cue.kind === 'hit') {
        lastHit = now;
        lastHitTick = kernel.S.turn;
        feel.contact(cue, now);
        feel.focus({ pixels: 4, zoom: 1.05, duration: cue.hitStopMs + cue.recovery * timing.tickMs }, now);
      } else if (cue.kind === 'handback') {
        feel.releaseCamera();
      }
    }
    if (kernel.S.status !== 'playing') running = false;
  });

  document.querySelector('#play').addEventListener('click', () => start());
  document.querySelector('#replay').addEventListener('click', () => start(true));
  for (const button of moves) {
    button.addEventListener('click', (event) => press(button.dataset.gaAction, event.timeStamp));
  }
  window.addEventListener('keydown', (event) => {
    const action = event.code === 'Space' ? 'strike' : event.code === 'KeyE' ? 'echo' : null;
    if (!action || event.altKey || event.ctrlKey || event.metaKey ||
        (event.code === 'Space' && event.target instanceof HTMLButtonElement)) return;
    event.preventDefault();
    if (!event.repeat) press(action, event.timeStamp);
  });

  function draw(now) {
    const round = kernel.S;
    const roundMs = round.turn * timing.tickMs;
    const elapsed = round.status !== 'playing' ? roundMs
      : running ? Math.max(roundMs, now - origin) : roundMs + Math.max(0, now - lastStep);
    const motion = reduced.matches;
    for (const [index, canvas] of stages.entries()) {
      const effects = index === 0;
      const still = !effects || motion;
      window.drawBellRelay(canvas, {
        round, timing, cue: kernel.def.cue(round), effects, reduced: motion,
        age: elapsed - lastHit, contactMark: motion ? round.turn <= lastHitTick + 8 : elapsed - lastHit < 240,
        camera: feel.camera(elapsed, still),
        ringerTime: feel.actor('ringer', elapsed, still).time, bellTime: feel.actor('bell', elapsed, still).time,
        keeperTime: feel.actor('keeper', elapsed, still).time,
        loaderTime: feel.actor('loader', motion ? roundMs : elapsed).time,
      });
    }
    const text = t(round.status === 'playing' ? running || round.turn > 0 ? 'score' : 'ready' : round.status,
      { count: round.points, target: round.target });
    if (status.textContent !== text) status.textContent = text;
    for (const button of moves) {
      button.toggleAttribute('data-cued', lastAction?.id === button.dataset.gaAction && lastAction.expires > now);
    }
  }

  function frame(now) {
    if (running && autoEnabled()) {
      while (next < replay.length && origin + (replay[next][0] - .5) * timing.tickMs <= now) {
        const [tick, action] = replay[next++];
        const at = origin + (tick - .5) * timing.tickMs;
        lastAction = { id: action, expires: at + 120 };
        clock.press(at, null, action);
      }
      clock.advance(now);
    }
    draw(now);
    requestAnimationFrame(frame);
  }

  kernel.api.reset(Number(params.get('seed')) || 1);
  window.__GA__ = kernel.api;
  draw(performance.now());
  requestAnimationFrame(frame);
})();
