(() => {
  const K = window.GAKernel(window.GAME_RULES);
  const q = new URLSearchParams(location.search);
  const initialSeed = Number(q.get('seed')) || 1;
  const fast = q.has('fast');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const canvas = $('stage'), g = canvas.getContext('2d');
  const actions = $('actions'), receipt = $('receipt');
  const anchors = {
    'dock-small': [184, 446], 'dock-large': [413, 478], 'sale-tag': [520, 294],
    'premium-tag': [740, 307], register: [823, 498],
  };
  const portraitAnchors = {
    'dock-small': [65, 484], 'dock-large': [174, 484], 'sale-tag': [107, 296],
    'premium-tag': [281, 296], register: [327, 604],
  };
  const position = (id) => (portrait ? portraitAnchors : anchors)[id];
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let width, height, scale, left, top, portrait, watchRun = 0, watching = false, challenge = null, ladder = null;
  let rating = 1000, played = 0;
  try {
    const saved = JSON.parse(localStorage.getItem('corner-market.rating.v1'));
    if (Number.isInteger(saved?.rating) && Number.isInteger(saved?.played)) ({ rating, played } = saved);
  } catch { /* storage may be unavailable */ }

  const poly = (color, points, stroke) => {
    g.beginPath();
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath(); g.fillStyle = color; g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
  };
  const rect = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const ellipse = (color, x, y, rx, ry) => {
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); g.fillStyle = color; g.fill();
  };
  const box = (x, y, w, h, depth, colors) => {
    rect(colors[0], x, y, w, h);
    poly(colors[1], [[x,y],[x+depth,y-depth/2],[x+w+depth,y-depth/2],[x+w,y]], '#2b3430');
    poly(colors[2], [[x+w,y],[x+w+depth,y-depth/2],[x+w+depth,y+h-depth/2],[x+w,y+h]], '#2b3430');
  };
  function crate(x, y, count, palette) {
    ellipse('#212f3266', x + 34, y + 21, 43, 11);
    box(x, y, 61, 26, 13, ['#aa6743', '#634638', '#684631']);
    for (let i = 0; i < count; i++) {
      const xx = x + 8 + i % 5 * 10 + Math.floor(i / 5) * 4;
      const yy = y - 2 - Math.floor(i / 5) * 7;
      ellipse(palette[i % palette.length], xx, yy, 6, 5);
      ellipse('#f9deb16b', xx - 1, yy - 2, 3, 1.4);
    }
    rect('#d69359', x + 2, y + 5, 57, 3);
    rect('#6b4335', x + 22, y + 12, 16, 4);
  }
  function person(x, y, shift, coat, skin, role) {
    g.save(); g.translate(x, y);
    ellipse('#25343355', 0, 8, 21, 7);
    poly('#293735', [[-11,-37],[-2,-33],[-8-shift,1],[-18-shift,1]]);
    poly('#374746', [[2,-33],[11,-37],[13+shift,1],[3+shift,1]]);
    ellipse('#252b26', -13-shift, 2, 8, 3);
    ellipse('#252b26', 8+shift, 2, 8, 3);
    const hem = role === 'coat' ? -17 : -30;
    const shoulders = role === 'basket' ? 9 : 13;
    poly(coat, [[-shoulders,-66],[shoulders,-66],[19,-47],[16,hem],[-17,hem],[-21,-49]], '#262f30');
    if (role === 'cashier') poly('#ecd6a4', [[-8,-62],[6,-62],[10,-31],[-11,-31]]);
    ellipse(skin, -18, -45, 5, 6); ellipse(skin, 18, -44, 5, 6);
    ellipse(skin, -1, -76, 12, 13);
    if (role === 'coat') {
      ellipse('#444740', 0, -88, 18, 3);
      rect('#444740', -9, -97, 17, 10);
    } else if (role === 'basket') {
      ellipse('#4e2f25', -7, -86, 10, 8);
      poly('#aa7045', [[12,-33],[34,-33],[29,-17],[17,-17]], '#634236');
      g.beginPath(); g.arc(23, -34, 8, Math.PI, 0); g.stroke();
    } else ellipse('#423029', -3, -84, 12, 7);
    ellipse('#352e28', 5, -75, 1.6, 1.6);
    g.restore();
  }
  function drawPortrait(s, store, rain, pace) {
    const floor = [[25,244],[396,244],[420,635],[19,688]];
    ellipse('#192b318c', 226, 675, 211, 34);
    poly('#bea77b', floor, '#273731');
    g.save(); g.clip();
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 11; x++) {
        const tileX = x * 47 - 55 + y * 14, tileY = 244 + y * 46;
        poly((x + y) % 2 ? '#b4ab88' : '#ebd2a6',
          [[tileX,tileY],[tileX+46,tileY],[tileX+60,tileY+45],[tileX+14,tileY+45]]);
      }
    }
    g.restore();
    poly('#947b5f', [[19,688],[420,635],[420,649],[19,702]]);
    rect('#245952', 24, 90, 373, 157);
    rect('#306459', 23, 95, 13, 335);
    for (let y = 112; y < 246; y += 19) rect('#193b354d', 36, y, 359, 1);
    const glass = g.createLinearGradient(39, 116, 372, 208);
    glass.addColorStop(0, rain ? '#c3d8d5' : '#efc58f');
    glass.addColorStop(1, '#44615c');
    rect('#173c36', 49, 118, 322, 84);
    rect(glass, 55, 123, 309, 72);
    for (let x = 121; x < 363; x += 58) rect('#2b4c46', x, 123, 5, 72);
    for (let i = 0; i < 12; i++) {
      const x = 20 + i * 32;
      poly(i % 2 ? '#ecd7a8' : '#a74435', [[x,94],[x+32,94],[x+46,63],[x+14,63]]);
    }
    rect('#43372a', 20, 94, 384, 8);
    box(45, 240, 313, 83, 25, ['#945e46', '#e0ad78', '#6e4936']);
    for (let i = 0; i < 4; i++) {
      crate(59 + 72 * i, 238, Math.max(0, Math.min(8, store.fresh * 2 - i * 8)),
        ['#ea9d46','#6a9859','#de7444']);
      crate(49 + 72 * i, 318, Math.max(0, Math.min(8, store.aged * 2 - i * 8)),
        ['#b6944b','#a67b4d','#a1a15f']);
    }
    box(34, 438, 169, 53, 18, ['#48685d', '#889478', '#345147']);
    ellipse('#332d29', 56, 499, 10, 10); ellipse('#332d29', 186, 499, 10, 10);
    crate(34, 432, 6, ['#ed9b48','#c75e39','#f2ba67']);
    crate(125, 438, 10, ['#e6a345','#a95833','#cf7547']);
    person(317, 518, Math.sin(pace * 2) * 2, '#96433b', '#ba7959', 'cashier');
    box(259, 540, 116, 66, 27, ['#9a6951', '#f1d3a0', '#74503c']);
    box(310, 524, 35, 24, 10, ['#304c43', '#7c8c70', '#273c36']);
    rect('#ebc68c', 317, 518, 22, 6);
    const footfall = s.weather[Math.min(s.day, s.days) - 1] === 'rain' ? 2 : 3;
    for (let i = 0; i < footfall; i++) {
      const t = (pace / 17 + i / footfall) % 1;
      person(75 + Math.sin(t * Math.PI * 2) * 22 + t * 171, 658 - t * 247,
        Math.sin(pace * 8 + i) * 6, ['#a44c43','#537878','#ce9b55'][i],
        ['#8e533b','#d6a983','#a76c53'][i], ['coat', 'basket', 'shirt'][i]);
    }
  }

  function draw(now) {
    const s = K.S, store = s.shops.player;
    const rain = s.weather[Math.min(s.day, s.days) - 1] === 'rain';
    const sky = g.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, rain ? '#455c66' : '#486b60');
    sky.addColorStop(1, rain ? '#15383f' : '#a48563');
    rect(sky, 0, 0, width, height);
    for (let i = 0; i < 18; i++) {
      const x = width * i / 17;
      const y = height * (0.16 + (i * 31 % 13) * 0.008);
      rect('#162e303f', x, y, width / 13, height * 0.58 - y);
      for (let j = 0; j < 3; j++) rect('#e7ce9f40', x + width * .015, y + 17 + 19 * j, width * .02, 9);
    }
    rect(rain ? '#687777' : '#baa781', 0, height * 0.62, width, height * 0.38);
    for (let i = 0; i < 9; i++) rect('#474c433c', 0, height * 0.63 + i * height * 0.044, width, 2);

    g.save(); g.translate(left, top); g.scale(scale, scale);
    const pace = reduced || fast ? 0 : now / 1000;
    if (portrait) {
      drawPortrait(s, store, rain, pace);
      g.restore();
      requestAnimationFrame(draw);
      return;
    }
    ellipse('#27373280', 501, 568, 450, 47);
    // Tiled cutaway. The clipping polygon preserves the diagonal at the door.
    const floor = [[75,487],[270,284],[942,284],[958,538],[233,606]];
    poly('#e6cc9c', floor, '#312d26');
    g.save(); g.clip();
    for (let i = -4; i < 18; i++) {
      for (let j = 0; j < 8; j++) {
        const x = i * 66 + j * 26, y = 296 + j * 43;
        poly((i + j) % 2 ? '#b4ab88' : '#ebd2a6', [[x,y],[x+64,y],[x+90,y+41],[x+26,y+41]]);
      }
    }
    g.restore();
    poly('#947b5f', [[75,487],[233,606],[958,538],[958,551],[233,620],[75,501]]);
    poly('#245952', [[270,284],[270,116],[942,116],[942,284]], '#1c3731');
    poly('#306459', [[270,116],[75,317],[75,487],[270,284]], '#1c3731');
    for (let y = 140; y < 297; y += 19) rect('#193b354d', 274, y, 663, 1);
    // Plate glass brings the street lighting into the shop.
    const windowGlow = g.createLinearGradient(320, 155, 720, 280);
    windowGlow.addColorStop(0, rain ? '#b6ccd0' : '#e6b77b');
    windowGlow.addColorStop(1, '#455e59');
    box(316, 150, 545, 83, 4, ['#163a35', '#a9936a', '#163a35']);
    rect(windowGlow, 326, 159, 526, 64);
    for (let x = 340; x < 851; x += 98) rect('#2b4c46', x, 158, 5, 66);
    for (let i = 0; i < 20; i++) {
      poly(i % 2 ? '#eed9ac' : '#a74435', [[268+i*34,117],[301+i*34,117],
        [321+i*34,82],[288+i*34,82]]);
    }
    rect('#44362b', 266, 117, 680, 7);
    for (const x of [380, 620, 830]) {
      rect('#292f2c', x, 124, 3, 45);
      poly('#55382e', [[x-16,178],[x+19,178],[x+10,166],[x-6,166]]);
      ellipse('#ffe2a0a0', x + 1, 179, 13, 3);
    }
    // Delivery cart and two actual order sizes.
    poly('#594238', [[94,396],[219,366],[444,421],[418,491],[186,472]]);
    box(115, 405, 277, 49, 24, ['#48685d', '#889478', '#345147']);
    ellipse('#332d29', 154, 468, 13, 13); ellipse('#332d29', 344, 479, 13, 13);
    crate(138, 399, 6, ['#ed9b48','#c75e39','#f2ba67']);
    crate(326, 429, 10, ['#e6a345','#a95833','#cf7547']);
    // Produce shelves with aged and recent stock in different bins.
    box(437, 254, 337, 93, 34, ['#995a41', '#e0ad78', '#654636']);
    for (let i = 0; i < 5; i++) {
      const fresh = Math.max(0, Math.min(8, store.fresh * 2 - i * 8));
      const aged = Math.max(0, Math.min(8, store.aged * 2 - i * 8));
      crate(443 + i * 64, 255, fresh, ['#ea9d46','#6a9859','#de7444']);
      crate(432 + i * 66, 315, aged, ['#b6944b','#a67b4d','#a1a15f']);
    }
    // Checkout island, cash drawer, paper spool and scanner.
    ellipse('#44372d57', 817, 493, 134, 45);
    box(733, 434, 148, 61, 54, ['#9a6951', '#f1d3a0', '#74503c']);
    box(816, 417, 51, 24, 17, ['#304c43', '#7c8c70', '#273c36']);
    rect('#ebc68c', 827, 408, 26, 7);
    rect('#784a37', 750, 449, 115, 3);
    person(856, 417, Math.sin(pace * 2) * 2, '#96433b', '#ba7959', 'cashier');
    const shoppers = Math.min(7, 3 + (weekdays[(s.day + s.weekStart - 1) % 7] === 'Sat' ? 3 : 0) + (rain ? 0 : 1));
    const people = Array.from({ length: shoppers }, (_, i) => {
      const t = (pace / (12 + i % 3) + i * 0.193) % 1;
      return { x: 230 + 485 * t, y: 530 - 126 * t + (i % 2) * 28, i };
    }).sort((a, b) => a.y - b.y);
    people.forEach(({ x, y, i }) => person(x, y, Math.sin(pace * 8 + i) * 6,
      ['#a44c43','#537878','#ce9b55','#4c574e'][i % 4], ['#8e533b','#d6a983','#a76c53'][i % 3],
      ['coat', 'basket', 'shirt'][i % 3]));
    if (rain) {
      g.strokeStyle = '#c9e4e275'; g.lineWidth = 1.4;
      for (let i = 0; i < 30; i++) {
        const x = 55 + i * 31 % 930, y = (pace * 240 + i * 47) % 580;
        if (x > 90 && y > 124 && y < 492) continue;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 16); g.stroke();
      }
    }
    g.restore();
    requestAnimationFrame(draw);
  }

  const money = (n) => n < 0 ? '−$' + -n : '$' + n;
  function layout() {
    const s = K.S, store = s.shops.player;
    const day = Math.min(s.day, s.days);
    $('hours').textContent = weekdays[(day + s.weekStart - 1) % 7] + ' · ' +
      (s.weather[day - 1] === 'rain' ? 'Rain' : 'Clear') + ' · ' + day + '/' + s.days +
      ' · ' + money(store.cash - 180) + '/' + money(s.target) + ' · ' + money(store.price);
    const buttons = watching ? [] : K.api.legalActions().map((action) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.gaAction = action.id;
      b.textContent = action.label;
      const [x, y] = position(action.at);
      b.style.left = left + x * scale + 'px'; b.style.top = top + y * scale + 'px';
      return b;
    });
    actions.replaceChildren(...buttons);
    $('restart').hidden = !watching && !challenge && K.api.status() === 'playing';
    $('next-bot').hidden = !ladder || watching || Boolean(challenge);
    $('rating').hidden = !ladder;
    if (ladder) $('rating').textContent = 'Rating ' + rating;
  }
  function show(text, keep = false) {
    receipt.textContent = text;
    receipt.className = '';
    void receipt.offsetWidth;
    receipt.className = keep ? 'visible' : 'flash';
  }
  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    portrait = height > width * 1.25;
    const [worldWidth, worldHeight] = portrait ? [430, 760] : [1000, 660];
    scale = Math.min(width / worldWidth, height / worldHeight);
    left = (width - worldWidth * scale) / 2;
    top = (height - worldHeight * scale) / 2 + height * 0.025;
    layout();
  }

  async function loadLadder() {
    if (!ladder) {
      const reply = await fetch('ladder.json');
      if (!reply.ok) throw new Error('The bot ladder is unavailable');
      const file = await reply.json();
      if (file.format !== 'ga.env.ladder.v1' || file.game?.id !== 'env-market' ||
          file.game?.version !== '0.1.0' || !file.bots?.length) throw new Error('The bot ladder has another game version');
      ladder = file;
    }
    return ladder;
  }
  const champion = () => ladder.bots.at(-1);
  const traceFor = (bot) => bot.traces[played % bot.traces.length];
  function stop() {
    watchRun++; watching = false; challenge = null;
    receipt.removeAttribute('style');
    receipt.className = '';
  }
  async function watch() {
    await loadLadder();
    stop();
    const run = watchRun;
    watching = true;
    const trace = traceFor(champion());
    K.api.restore(trace.initial.state);
    layout();
    show(champion().name, true);
    await new Promise((resolve) => setTimeout(resolve, fast ? 20 : 550));
    for (const frame of trace.frames) {
      if (watchRun !== run) return;
      const move = frame.decisions.player.move;
      const id = typeof move === 'string' ? move : move.id;
      const action = K.api.legalActions().find((item) => item.id === id);
      const tags = frame.tags.player;
      K.api.restore(frame.state);
      if (tags.length && action?.at) {
        const [x, y] = position(action.at);
        receipt.style.left = left + x * scale + 'px';
        receipt.style.top = Math.max(109, top + y * scale - 62) + 'px';
        show(action.label, true);
        receipt.classList.add(tags.some((tag) => tag.endsWith(':violate')) ? 'caution' : 'good');
      } else {
        receipt.className = '';
      }
      await new Promise((resolve) => setTimeout(resolve, fast ? 10 : 350));
    }
    if (watchRun !== run) return;
    receipt.removeAttribute('style');
    show(champion().name + ' · ' + money(trace.outcomes.player.score), true);
  }
  async function startChallenge(bot) {
    await loadLadder();
    stop();
    bot ??= champion();
    const trace = traceFor(bot);
    challenge = { bot, score: trace.outcomes.player.score };
    K.api.restore(trace.initial.state);
    layout();
    show(bot.name + ' · ' + money(challenge.score), true);
  }
  function finishChallenge(score) {
    const win = score === challenge.score ? 0.5 : Number(score > challenge.score);
    const expected = 1 / (1 + 10 ** ((challenge.bot.rating - rating) / 400));
    rating = Math.round(rating + 32 * (win - expected));
    played++;
    try { localStorage.setItem('corner-market.rating.v1', JSON.stringify({ rating, played })); } catch {}
    show(money(score) + ' / ' + money(challenge.score) + ' · ' + (win === 1 ? 'Won' : win === 0 ? 'Lost' : 'Draw'), true);
    challenge = null;
    layout();
  }
  const onError = (error) => show(error.message, true);
  $('watch').onclick = () => { watch().catch(onError); };
  $('challenge').onclick = () => { startChallenge().catch(onError); };
  $('next-bot').onclick = () => {
    const bot = ladder.bots.map((opponent) => ({
      opponent, expected: 1 / (1 + 10 ** ((opponent.rating - rating) / 400)),
    })).filter(({ expected }) => expected >= 0.2 && expected <= 0.8)
      .sort((a, b) => Math.abs(a.expected - 0.4) - Math.abs(b.expected - 0.4))[0];
    if (bot) startChallenge(bot.opponent).catch(onError);
    else show('No rival in range', true);
  };
  $('restart').onclick = () => { stop(); K.api.reset(initialSeed); };
  actions.addEventListener('click', (event) => {
    const action = event.target.closest('[data-ga-action]');
    if (action) K.api.step(action.dataset.gaAction);
  });
  K.on((event) => {
    layout();
    if (event !== 'step') return;
    const s = K.S;
    const score = s.shops.player.cash - 180;
    if (K.api.status() !== 'playing') {
      if (challenge) finishChallenge(score);
      else {
        const result = s.shops.player.cash < 0 ? 'Out of cash'
          : K.api.status() === 'won' ? 'Market made' : 'Shutters down';
        show(result + ' · ' + money(score), true);
      }
    } else if (!fast && s.events.some(({ kind }) => kind === 'register')) {
      const f = s.shops.player;
      show('Till ' + money(f.revenue) + ' · Rent ' + money(s.rent) + (f.waste ? ' · ' + f.waste + ' spoiled' : ''));
    }
  });
  K.api.reset(initialSeed);
  window.__GA__ = K.api;
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(draw);
})();
