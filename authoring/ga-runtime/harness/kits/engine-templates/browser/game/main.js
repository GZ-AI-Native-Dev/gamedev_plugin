// View: a world drawn from state every frame, a camera that fills any screen, hotspots that follow
// world objects, speech bubbles anchored to characters, and a ceremony layer for big moments.
// These mechanics are scaffolding. Stage the selected pack artwork in drawWorld/drawPlot/drawKeeper.
(async function () {
  const t = await window.GAI18n;
  const K = window.GAKernel(window.GAME_RULES);
  const params = new URLSearchParams(location.search);
  const FAST = params.has('fast');
  const canvas = document.getElementById('stage');
  const g = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const role = (name) => css.getPropertyValue(`--ga-${name}`).trim();
  const hotspots = document.getElementById('hotspots');
  const bubbles = document.getElementById('bubbles');
  const hud = document.getElementById('hud');
  const hudActions = document.getElementById('hud-actions');
  const ceremony = document.getElementById('ceremony');

  // Keep all three plots in frame on narrow screens. The backdrop extends beyond the plots.
  const WORLD = { w: 1600, h: 900 };
  const cam = { s: 1, ox: 0, oy: 0, W: 0, H: 0 };
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cam.W = innerWidth; cam.H = innerHeight;
    canvas.width = Math.round(cam.W * dpr); canvas.height = Math.round(cam.H * dpr);
    canvas.style.width = `${cam.W}px`; canvas.style.height = `${cam.H}px`;
    cam.s = Math.min(cam.W / WORLD.w, cam.H / WORLD.h);
    cam.ox = (cam.W - WORLD.w * cam.s) / 2; cam.oy = (cam.H - WORLD.h * cam.s) / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const toScreen = (x, y) => ({ x: cam.ox + x * cam.s, y: cam.oy + y * cam.s });

  // Objects the player can touch, from state. Each has a world position and radius.
  const objects = (S) => [...S.plots.map((p) => ({ ...p, r: 120 })), { ...S.keeper, r: 90 }];

  // Tweens keyed by id: the view eases toward state, the rules never wait for it.
  const shown = new Map();
  const ease = (key, target, k = 0.18) => {
    const v = shown.has(key) ? shown.get(key) : target;
    const n = FAST ? target : v + (target - v) * k;
    shown.set(key, n); return n;
  };

  function drawWorld(now) {
    g.fillStyle = role('sky'); g.fillRect(0, 0, cam.W, cam.H);           // backdrop beyond the frame
    g.save(); g.translate(cam.ox, cam.oy); g.scale(cam.s, cam.s);
    g.fillStyle = role('sky'); g.fillRect(-400, 0, WORLD.w + 800, 620);  // sky / back wall
    g.fillStyle = role('ground'); g.fillRect(-400, 620, WORLD.w + 800, 400); // ground
    const S = K.S;
    for (const p of S.plots) drawPlot(p, now);
    drawKeeper(S.keeper, now);
    g.restore();
    drawEnding();
  }
  // Endings are staged in the world, not as a text box: the player must tell a win from a loss
  // with every word hidden (the notext gate). Graybox: replace with the art bible's ending.
  function drawEnding() {
    const st = K.api.status();
    if (st === 'playing') return;
    if (st === 'won') {
      const grd = g.createRadialGradient(cam.W / 2, cam.H * 0.4, 10, cam.W / 2, cam.H * 0.4, cam.W * 0.7);
      grd.addColorStop(0, role('surface') + 'd9'); grd.addColorStop(1, role('surface') + '00');
      g.fillStyle = grd; g.fillRect(0, 0, cam.W, cam.H);
      g.fillStyle = role('on-accent');
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; g.fillRect(cam.W / 2 + Math.cos(a) * cam.H * 0.3 - 8, cam.H * 0.4 + Math.sin(a) * cam.H * 0.3 - 8, 16, 16); }
    } else {
      g.fillStyle = role('night') + '9e'; g.fillRect(0, 0, cam.W, cam.H);
      g.strokeStyle = role('ink'); g.lineWidth = Math.max(8, cam.H * 0.02);
      g.beginPath(); g.moveTo(cam.W * 0.35, cam.H * 0.25); g.lineTo(cam.W * 0.65, cam.H * 0.65);
      g.moveTo(cam.W * 0.65, cam.H * 0.25); g.lineTo(cam.W * 0.35, cam.H * 0.65); g.stroke();
    }
  }
  function drawPlot(p, now) {
    const h = ease(`${p.id}.h`, 30 + p.growth * 60);
    g.fillStyle = role('night'); g.beginPath(); g.ellipse(p.x, p.y + 60, 130, 34, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = role('success'); g.fillRect(p.x - 14, p.y + 50 - h + Math.sin(now / 500 + p.x) * 3, 28, h);
  }
  function drawKeeper(c, now) {
    const bob = Math.sin(now / 420) * 4;
    g.fillStyle = role('night'); g.beginPath(); g.ellipse(c.x, c.y + 70, 60, 16, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = role('surface'); g.fillRect(c.x - 40, c.y - 80 + bob, 80, 150);
    g.beginPath(); g.arc(c.x, c.y - 110 + bob, 40, 0, Math.PI * 2); g.fill();
  }

  // Hotspots: one transparent button per legal action that names a world object, placed on it.
  function layout() {
    const S = K.S;
    const byId = new Map(objects(S).map((o) => [o.id, o]));
    hotspots.innerHTML = ''; hudActions.innerHTML = '';
    for (const a of K.api.legalActions()) {
      const b = document.createElement('button');
      b.setAttribute('data-ga-action', a.id);
      const o = a.at && byId.get(a.at);
      if (o) {
        const c = toScreen(o.x, o.y), r = o.r * cam.s;
        b.className = 'hotspot';
        Object.assign(b.style, { left: `${c.x - r}px`, top: `${c.y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
        const tag = document.createElement('span');
        tag.className = 'tag ga-tooltip';
        tag.textContent = t('action.tend');
        b.append(tag);
        hotspots.appendChild(b);
      } else {
        b.textContent = t('action.wait'); b.className = 'ga-button'; hudActions.appendChild(b);
      }
    }
    const k = toScreen(S.keeper.x, S.keeper.y - 200);
    const bubble = document.createElement('div');
    bubble.className = 'bubble ga-dialogue';
    bubble.textContent = t(S.keeper.line);
    bubble.style.top = `${k.y}px`;
    bubbles.replaceChildren(bubble);
    const inset = bubble.offsetWidth / 2 + 6;
    bubble.style.left = `${Math.max(inset, Math.min(k.x, cam.W - inset))}px`;
    const { waterLeft } = K.def.env.observe(S);
    const status = K.api.status();
    const season = t('hud.season', { ...S, day: Math.min(S.day, S.days) });
    const details = [season];
    if (waterLeft !== undefined) details.push(t('hud.water', { count: waterLeft }));
    if (status !== 'playing') {
      details.push(t(`ending.${status}`));
      const retry = document.createElement('button');
      retry.className = 'ga-button';
      retry.setAttribute('data-ga-restart', '');
      retry.setAttribute('data-ga-ui', 'restart');
      retry.textContent = t('action.retry');
      hudActions.replaceChildren(retry);
    }
    hud.textContent = details.join(' · ');
  }
  document.body.addEventListener('click', (e) => {
    const id = e.target.closest('[data-ga-action]')?.getAttribute('data-ga-action');
    if (e.target.closest('[data-ga-restart]')) K.api.reset(Number(params.get('seed')) || 1);
    else if (id) K.api.step(id);
  });

  // Ceremonies: big moments get a staged beat (stamp, zoom, dice roll) in the world, not a pop-up.
  K.on((ev) => {
    layout();
    if (ev !== 'step' || FAST) return;
    for (const e of K.S.events || []) {
      if (e.kind === 'harvest') {
        ceremony.textContent = t('keeper.harvest');
        ceremony.classList.remove('go'); void ceremony.offsetWidth; ceremony.classList.add('go');
      }
    }
  });

  function frame(now) { drawWorld(now); requestAnimationFrame(frame); }
  addEventListener('resize', () => { resize(); layout(); });
  resize();
  K.api.reset(Number(params.get('seed')) || 1);
  window.__GA__ = K.api;
  layout();
  requestAnimationFrame(frame);
})();
