/* NEON RUSH — an original three-lane city runner.
   Everything here (art, geometry, character, sound) is generated at runtime. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game');
  var view;
  try {
    view = window.createNeonScene(canvas);
  } catch (error) {
    $('playBtn').disabled = true;
    $('playBtn').textContent = 'WebGL unavailable';
    throw error;
  }

  var BEST_KEY = 'neon-rush-best-v1';
  var MUTE_KEY = 'neon-rush-muted-v1';

  function readStore(key, fallback) {
    try {
      var v = window.localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeStore(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (e) {}
  }

  var best = parseInt(readStore(BEST_KEY, '0'), 10) || 0;
  var muted = readStore(MUTE_KEY, '0') === '1';

  var W = 0, H = 0, DPR = 1;
  var horizon = 0, focal = 800;
  var camBaseY = 4.5;
  var state = 'menu';
  var lastTime = 0;
  var elapsed = 0;
  var params = new URLSearchParams(window.location.search);
  var requestedSeed = params.has('seed') && Number.isSafeInteger(Number(params.get('seed')))
    ? Number(params.get('seed')) >>> 0 : null;
  var roundSeed = requestedSeed;
  var randomState = 0;
  var stepDriven = params.get('fast') === '1';
  var fixedStep = 1 / 60;
  var carry = 0;
  var redraw = true;

  // Dedicated gameplay RNG. Scenery, particles and audio never consume its sequence.
  function nextRuleRandom() {
    randomState = (randomState + 0x6D2B79F5) >>> 0;
    var t = Math.imul(randomState ^ (randomState >>> 15), randomState | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function ruleIndex(size) {
    return Math.floor(nextRuleRandom() * size);
  }

  var BASE_SPEED = 17;
  var MAX_SPEED = 46;
  var LANES = [-2.4, 0, 2.4];

  var player = {
    lane: 1, x: 0, y: 0, vy: 0, sliding: 0, slideQueued: 0,
    runPhase: 0, tilt: 0, stumble: 0
  };
  var cam = { x: 0, y: 4.5, z: -9.4 };

  var distance = 0, speed = BASE_SPEED, coinCount = 0, score = 0;
  var travelScore = 0, bonusScore = 0;
  var spawnAcc = 0, nextMilestone = 500, nextGap = 40;
  var rowsLeft = 0, pendingRows = [], safeLane = 1, prevFree = [0, 1, 2];
  var breather = 0, streak = 0, streakTimer = 0, nearMisses = 0;
  var objects = [], coinList = [], particles = [], floaters = [];
  var buildings = [], gates = [], lamps = [], stars = [], skyline = [];
  var crashTimer = 0;
  var hudTimer = 0;
  var camShake = 0;
  var attractTime = 0;

  var reducedMotion = false;
  try {
    reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}

  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(n) { return Math.floor(Math.random() * n); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function shade(hex, amount) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(((n >> 16) & 255) + amount, 0, 255);
    var g = clamp(((n >> 8) & 255) + amount, 0, 255);
    var b = clamp((n & 255) + amount, 0, 255);
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* ------------------------------------------------------------------ */
  /* Sound: tiny WebAudio synth, no external files.                      */
  /* ------------------------------------------------------------------ */
  function Sound() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.musicOn = false;
    this.nextNote = 0;
    this.step = 0;
    this.tempo = 0.155;
  }
  Sound.prototype.init = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = muted ? 0 : 0.62;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.13;
    this.musicGain.connect(this.master);
  };
  Sound.prototype.setMuted = function (m) {
    muted = m;
    writeStore(MUTE_KEY, m ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.62, this.ctx.currentTime, 0.04);
    }
  };
  Sound.prototype.tone = function (freq, dur, type, vol, slideTo, delay, dest) {
    if (!this.ctx || muted) return;
    var t0 = this.ctx.currentTime + (delay || 0);
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.16), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest || this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  };
  Sound.prototype.noise = function (dur, vol, filterFreq, delay) {
    if (!this.ctx || muted) return;
    var t0 = this.ctx.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = this.ctx.createBufferSource();
    src.buffer = buf;
    var f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq || 900;
    f.Q.value = 0.8;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0);
  };
  Sound.prototype.coin = function () {
    if (!this.ctx || muted) return;
    this.tone(1568, 0.075, 'triangle', 0.16, 0, 0);
    this.tone(2093, 0.14, 'triangle', 0.13, 0, 0.055);
    this.tone(2637, 0.1, 'sine', 0.07, 0, 0.09);
  };
  Sound.prototype.jump = function () {
    this.tone(250, 0.24, 'sawtooth', 0.09, 620);
    this.noise(0.16, 0.045, 1300);
  };
  Sound.prototype.slide = function () {
    this.noise(0.28, 0.13, 520);
    this.tone(170, 0.16, 'sine', 0.06, 90);
  };
  Sound.prototype.lane = function () {
    this.tone(560, 0.055, 'triangle', 0.07, 720);
  };
  Sound.prototype.nearMiss = function () {
    this.tone(880, 0.08, 'square', 0.055, 0, 0);
    this.tone(1318.5, 0.09, 'square', 0.05, 0, 0.06);
    this.tone(1760, 0.12, 'triangle', 0.05, 0, 0.12);
  };
  Sound.prototype.clear = function () {
    this.tone(660, 0.07, 'triangle', 0.05, 990);
  };
  Sound.prototype.crash = function () {
    this.noise(0.55, 0.3, 320);
    this.tone(120, 0.5, 'sawtooth', 0.2, 40);
    this.tone(70, 0.6, 'square', 0.12, 30);
  };
  Sound.prototype.milestone = function () {
    var self = this;
    [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
      self.tone(f, 0.2, 'triangle', 0.1, 0, i * 0.07);
    });
  };
  Sound.prototype.startMusic = function () {
    if (!this.ctx) return;
    this.musicOn = true;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.06;
  };
  Sound.prototype.stopMusic = function () { this.musicOn = false; };
  Sound.prototype.update = function () {
    if (!this.ctx || !this.musicOn) return;
    if (muted) { this.nextNote = this.ctx.currentTime + 0.1; return; }
    var now = this.ctx.currentTime;
    var bass = [55, 55, 65.41, 49, 55, 73.42, 65.41, 49];
    var arp = [220, 277.18, 329.63, 440, 329.63, 277.18, 392, 329.63];
    while (this.nextNote < now + 0.18) {
      var s = this.step;
      var b = bass[s % bass.length];
      var a = arp[s % arp.length];
      this.tone(b, 0.16, 'triangle', 0.2, 0, Math.max(0, this.nextNote - now), this.musicGain);
      this.tone(a, 0.09, 'square', 0.05, 0, Math.max(0, this.nextNote - now), this.musicGain);
      if (s % 4 === 2) this.tone(a * 2, 0.07, 'sine', 0.03, 0, Math.max(0, this.nextNote - now), this.musicGain);
      this.nextNote += this.tempo;
      this.step++;
    }
  };
  Sound.prototype.setTempo = function (t) { this.tempo = t; };

  var sound = new Sound();

  /* ------------------------------------------------------------------ */
  /* World setup                                                         */
  /* ------------------------------------------------------------------ */
  var palette = ['#21305e', '#2a2350', '#143a52', '#3a2350', '#1d3557', '#342b63'];

  function resize() {
    var host = document.getElementById('gameShell');
    W = (host && host.clientWidth) || window.innerWidth;
    H = (host && host.clientHeight) || window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    view.resize(W, H);
    redraw = true;
    focal = Math.min(W * 1.28, H * 1.06);
    horizon = H * 0.355;
    camBaseY = H < 620 ? 4.1 : 4.55;
    makeStars();
    makeSkyline();
    if (!buildings.length) makeCity();
    syncTouchMode();
  }

  function makeStars() {
    stars = [];
    var n = Math.round(clamp(W * H / 16000, 40, 110));
    for (var i = 0; i < n; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * horizon * 0.95,
        r: rand(0.5, 1.7),
        a: rand(0.2, 0.9),
        ph: rand(0, 6.28)
      });
    }
  }

  function makeSkyline() {
    skyline = [];
    var x = -30;
    while (x < W + 60) {
      var w = rand(18, 54);
      var h = rand(18, Math.max(30, horizon * 0.52));
      skyline.push({ x: x, w: w, h: h, lit: Math.random() < 0.75, seed: Math.random() });
      x += w + rand(3, 12);
    }
  }

  function makeCity() {
    buildings = [];
    gates = [];
    lamps = [];
    var i;
    for (i = 0; i < 9; i++) {
      [-1, 1].forEach(function (side) {
        buildings.push({
          side: side,
          x: side * rand(8.3, 11.2),
          z: -18 + i * 26 + rand(-4, 4),
          w: rand(3.6, 6.4),
          d: rand(6, 10),
          h: rand(8, 28),
          color: palette[randInt(palette.length)],
          seed: Math.random(),
          ant: Math.random() < 0.45
        });
      });
    }
    for (i = 0; i < 3; i++) gates.push({ z: 32 + i * 78 });
    for (i = 0; i < 8; i++) {
      lamps.push({ side: -1, z: -8 + i * 26 });
      lamps.push({ side: 1, z: -8 + i * 26 + 13 });
    }
  }

  function recycleCity(step) {
    var i, b;
    for (i = 0; i < buildings.length; i++) {
      b = buildings[i];
      b.z -= step;
      if (b.z < -30) {
        b.z += 234;
        b.h = rand(8, 28);
        b.color = palette[randInt(palette.length)];
        b.seed = Math.random();
        b.ant = Math.random() < 0.45;
      }
    }
    for (i = 0; i < gates.length; i++) {
      gates[i].z -= step;
      if (gates[i].z < -14) gates[i].z += 234;
    }
    for (i = 0; i < lamps.length; i++) {
      lamps[i].z -= step;
      if (lamps[i].z < -18) lamps[i].z += 208;
    }
  }

  function resetRun() {
    distance = 0;
    speed = BASE_SPEED;
    coinCount = 0;
    score = 0;
    travelScore = 0;
    bonusScore = 0;
    spawnAcc = 0;
    nextMilestone = 500;
    nextGap = 40;
    rowsLeft = 0;
    pendingRows = [];
    safeLane = 1;
    prevFree = [0, 1, 2];
    breather = 0;
    streak = 0;
    streakTimer = 0;
    nearMisses = 0;
    objects = [];
    coinList = [];
    particles = [];
    floaters = [];
    camShake = 0;
    crashTimer = 0;
    elapsed = 0;
    player.lane = 1;
    player.x = 0;
    player.y = 0;
    player.vy = 0;
    player.sliding = 0;
    player.slideQueued = 0;
    player.runPhase = 0;
    player.tilt = 0;
    player.stumble = 0;
    objects.push({ kind: 'tall', lane: 0, z: 28, hit: false, passed: false, closeT: -1 });
    objects.push({ kind: 'tall', lane: 2, z: 39, hit: false, passed: false, closeT: -1 });
    addCoinLine(1, 34, 6, 0.9);
    addCoinLine(ruleIndex(3), 58, 4, 0.9);
  }

  function resetMenu() {
    objects = [];
    coinList = [];
    particles = [];
    floaters = [];
    player.lane = 1;
    player.x = 0;
    player.y = 0;
    player.vy = 0;
    player.sliding = 0;
    player.tilt = 0;
    for (var i = 0; i < 5; i++) {
      coinList.push({
        x: LANES[randInt(3)], y: 0.9, z: 28 + i * 20,
        phase: rand(0, 6.28), spin: rand(0, 6.28)
      });
    }
  }

  function addCoinLine(lane, z, count, y, arc) {
    var lx = LANES[lane];
    for (var i = 0; i < count; i++) {
      var cy = y || 0.9;
      if (arc) cy = 0.9 + arc * Math.sin((i + 0.5) / count * Math.PI);
      coinList.push({
        x: lx, y: cy, z: z + i * 2.15,
        phase: rand(0, 6.28), spin: rand(0, 6.28)
      });
    }
  }

  // Adapted from Craft Anything's formation rows: 'W' blocks a lane outright,
  // 'B' is a barrier you jump or slide.
  var formations = [
    {
      "rows": [
        [
          "B",
          null,
          null
        ]
      ],
      "safe": [
        1,
        2
      ]
    },
    {
      "rows": [
        [
          "W",
          null,
          "B"
        ],
        [
          "B",
          null,
          null
        ]
      ],
      "safe": [
        1
      ]
    },
    {
      "rows": [
        [
          "B",
          null,
          null
        ],
        [
          null,
          "B",
          null
        ]
      ],
      "safe": [
        2
      ]
    },
    {
      "rows": [
        [
          "B",
          null,
          "B"
        ]
      ]
    },
    {
      "rows": [
        [
          "W",
          "B",
          null
        ],
        [
          null,
          null,
          "B"
        ]
      ]
    },
    {
      "rows": [
        [
          "B",
          null,
          null
        ],
        [
          null,
          "W",
          null
        ]
      ]
    },
    {
      "rows": [
        [
          null,
          "B",
          null
        ],
        [
          "B",
          null,
          "B"
        ],
        [
          null,
          "B",
          null
        ]
      ]
    }
  ];

  // Adapted from Craft Anything's formation rows. Every row is repaired before it
  // spawns so a continuous safe path exists from the previous row and the coin
  // trail always runs along a lane that is free for the whole formation.
  function lanesFree(cells) {
    var out = [];
    for (var i = 0; i < 3; i++) if (!cells[i]) out.push(i);
    return out;
  }

  function rowGap() { return Math.max(12, speed * 0.44); }

  function patternGap() {
    var rest = rowGap() * (1.9 + ruleIndex(3) * 0.3);
    return breather > 0 ? rest * 1.55 : rest;
  }

  function pickSafeLane() {
    var near = [0, 1, 2].filter(function (l) {
      return prevFree.some(function (p) { return Math.abs(p - l) <= 1; });
    });
    var pool = near.length ? near : [0, 1, 2];
    return pool[ruleIndex(pool.length)];
  }

  function repairRow(cells, maxBlock) {
    cells[safeLane] = null;
    var blocked = [0, 1, 2].filter(function (l) { return !!cells[l]; });
    while (blocked.length > maxBlock) cells[blocked.pop()] = null;
    // The free lanes must stay reachable from the lanes that were free before.
    var reachable = function () {
      return lanesFree(cells).some(function (l) {
        return prevFree.some(function (p) { return Math.abs(p - l) <= 1; });
      });
    };
    while (!reachable() && blocked.length) cells[blocked.pop()] = null;
    return cells;
  }

  function startFormation() {
    var pattern = formations[ruleIndex(formations.length)];
    var mirror = nextRuleRandom() < 0.5;
    safeLane = pickSafeLane();
    pendingRows = pattern.rows.map(function (row) {
      return mirror ? [row[2], row[1], row[0]] : row.slice();
    });
    rowsLeft = pendingRows.length;
    var span = rowGap() * (rowsLeft - 1) + 10;
    addCoinLine(safeLane, 100, Math.max(3, Math.round(span / 2.15)), 0.9);
  }

  function spawnRow() {
    if (rowsLeft <= 0) startFormation();
    var cells = repairRow(pendingRows.shift(), 1);
    rowsLeft--;
    // Past the opening stretch the second blocker appears more often.
    var dense = distance > 160 && nextRuleRandom() < 0.22 + clamp(distance / 900, 0, 1) * 0.68;
    if (dense) {
      var extra = [0, 1, 2].filter(function (l) { return l !== safeLane && !cells[l]; });
      if (extra.length) cells[extra[ruleIndex(extra.length)]] = 'B';
      cells = repairRow(cells, 2);
    }
    prevFree = lanesFree(cells);
    for (var lane = 0; lane < 3; lane++) {
      var cell = cells[lane];
      if (!cell) continue;
      var kind = cell === 'W' ? 'tall'
        : distance > 130 && (rowsLeft + lane) % 3 === 0 ? 'high' : 'low';
      objects.push({ kind: kind, lane: lane, z: 104, hit: false, passed: false, closeT: -1 });
    }
    nextGap = rowsLeft > 0 ? rowGap() : patternGap();
  }

  function addFloater(text, x, y, color, size) {
    floaters.push({
      text: text, x: x, y: y, vx: rand(-8, 8), vy: -42,
      life: 1, max: 1, color: color || '#ffd166', size: size || 18
    });
  }

  function burst(x, y, color, count, power) {
    for (var i = 0; i < count; i++) {
      var a = rand(0, Math.PI * 2);
      var sp = rand(power * 0.25, power);
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - power * 0.35,
        life: rand(0.35, 0.9), max: 0.9,
        size: rand(1.6, 4.2),
        color: color || '#ffd166',
        gravity: 260,
        shape: Math.random() < 0.35 ? 'rect' : 'dot'
      });
    }
  }

  function proj(x, y, z) {
    var dz = z - cam.z;
    if (dz < 0.55) dz = 0.55;
    var s = focal / dz;
    return {
      x: W * 0.5 + (x - cam.x) * s,
      y: horizon + (cam.y - y) * s,
      s: s,
      d: dz
    };
  }

  /* ------------------------------------------------------------------ */
  /* Drawing helpers                                                     */
  /* ------------------------------------------------------------------ */
  function updateEffects(dt) {
    var i;
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (i = floaters.length - 1; i >= 0; i--) {
      var f = floaters[i];
      f.life -= dt * 1.15;
      if (f.life <= 0) { floaters.splice(i, 1); continue; }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
    }
  }

  function updateHud(force) {
    hudTimer -= 1;
    if (!force && hudTimer > 0) return;
    hudTimer = 6;
    var shown = Math.floor(score);
    $('scoreValue').textContent = fmt(shown);
    $('multiplier').textContent = '×' + multiplier();
    $('coinValue').textContent = fmt(coinCount);
    $('hudBest').textContent = fmt(best);
    var pct = clamp((speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED), 0, 1);
    $('speedFill').style.width = (8 + pct * 92) + '%';
    var chip = $('streakChip');
    chip.classList.toggle('is-hidden', streak < 1);
    if (streak > 0) $('streakValue').textContent = '×' + streak;
  }

  function fmt(n) {
    return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function multiplier() { return Math.min(4, 1 + Math.floor(distance / 250)); }

  // Rewards the two moments that make a lane runner feel sharp: leaving a lane
  // at the last instant, and clearing a barrier in the lane you are already in.
  function awardPass(o, dx) {
    var bonus = 0, label = '';
    if (dx <= 0.84) {
      if (o.kind === 'low' && player.y > 0.02) { bonus = 10; label = 'CLEARED'; }
      else if (o.kind === 'high' && player.sliding > 0) { bonus = 10; label = 'DUCKED'; }
      else return;
    } else if (o.closeT >= 0 && elapsed - o.closeT <= 0.5) {
      streak = streakTimer > 0 ? Math.min(streak + 1, 5) : 1;
      streakTimer = 4;
      nearMisses++;
      bonus = 25 * streak;
      label = streak > 1 ? 'NEAR MISS ×' + streak : 'NEAR MISS';
    } else return;
    bonusScore += bonus;
    score = Math.floor(travelScore + coinCount * 25 + bonusScore);
    if (bonus >= 25) sound.nearMiss(); else sound.clear();
    var p = proj(player.x, player.y + 2.0, 0);
    addFloater(label + ' +' + bonus, p.x, p.y - 8, bonus >= 25 ? '#7cf7f5' : '#ffe9a8', bonus >= 25 ? 19 : 14);
    if (bonus >= 25) burst(p.x, p.y + 30, '#7cf7f5', 6, 150);
    updateHud(true);
  }

  function updateGame(dt) {
    elapsed += dt;
    var move = speed * dt;
    distance += move;
    travelScore += move * 1.1 * multiplier();
    spawnAcc += move;
    // Pace follows distance only, easing in fast and flattening near the cap,
    // so the run reads the same however long the player dawdles.
    speed = Math.min(MAX_SPEED, BASE_SPEED + (MAX_SPEED - BASE_SPEED) * (1 - Math.exp(-distance / 1200)) * 1.04);
    sound.setTempo(0.157 - clamp((speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED), 0, 1) * 0.038);

    if (breather > 0) breather -= dt;
    if (streakTimer > 0) {
      streakTimer -= dt;
      if (streakTimer <= 0) { streakTimer = 0; streak = 0; }
    }

    if (spawnAcc >= nextGap) {
      spawnAcc = 0;
      spawnRow();
    }

    if (player.sliding > 0) {
      player.sliding -= dt;
      if (player.sliding < 0) player.sliding = 0;
    }
    if (player.slideQueued > 0) player.slideQueued -= dt;

    if (player.y > 0 || player.vy !== 0) {
      player.vy -= 32 * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) {
        player.y = 0;
        player.vy = 0;
        if (player.slideQueued > 0) {
          player.slideQueued = 0;
          player.sliding = 0.62;
          sound.slide();
          burst(proj(player.x, 0.1, 0).x, proj(player.x, 0.1, 0).y, '#9ffbff', 5, 80);
        }
      }
    }

    var target = LANES[player.lane];
    var k = 1 - Math.exp(-15 * dt);
    player.x += (target - player.x) * k;
    player.tilt = clamp((target - player.x) * 0.85, -1, 1);
    player.runPhase += dt * (5.5 + speed * 0.42);

    var i, o, c;
    for (i = objects.length - 1; i >= 0; i--) {
      o = objects[i];
      o.z -= move;
      if (o.z < -8) { objects.splice(i, 1); continue; }
      if (o.hit) continue;
      var dx = Math.abs(player.x - LANES[o.lane]);
      if (dx <= 0.84 && o.z <= 5.5 && o.z >= -1.25) o.closeT = elapsed;
      if (!o.passed && o.z < -1.25) { o.passed = true; awardPass(o, dx); }
      if (dx > 0.84) continue;
      if (o.z > 1.25 || o.z < -1.25) continue;
      var hit = false;
      if (o.kind === 'low') hit = player.y < 1.02;
      else if (o.kind === 'high') hit = !(player.sliding > 0 && player.y < 0.6);
      else hit = true;
      if (hit) { o.hit = true; crash(); return; }
    }

    for (i = coinList.length - 1; i >= 0; i--) {
      c = coinList[i];
      c.z -= move;
      if (c.z < -7) { coinList.splice(i, 1); continue; }
      if (c.z > 1.15 || c.z < -1.1) continue;
      if (Math.abs(c.x - player.x) > 0.9) continue;
      if (Math.abs(c.y - (player.y + 1.0)) > 1.2) continue;
      coinList.splice(i, 1);
      coinCount++;
      score = Math.floor(travelScore + coinCount * 25 + bonusScore);
      sound.coin();
      var cp = proj(c.x, c.y, c.z);
      burst(cp.x, cp.y, '#ffd166', 5, 130);
      addFloater('+25', cp.x, cp.y - 10, '#ffe9a8', 13);
    }

    recycleCity(move);
    score = Math.floor(travelScore + coinCount * 25 + bonusScore);

    if (distance >= nextMilestone) {
      nextMilestone += 500;
      // Every milestone opens a short breather: wider spacing, calmer music.
      breather = 3;
      sound.milestone();
      var mp = proj(player.x, 2.4, 0);
      addFloater(Math.round(distance) + ' m', mp.x, mp.y - 40, '#4cf5ff', 20);
    }

    updateHud(false);
  }

  function updateMenu(dt) {
    elapsed += dt;
    attractTime += dt;
    player.runPhase += dt * 4.2;
    player.tilt = Math.sin(attractTime * 1.3) * 0.12;
    recycleCity(dt * 6.5);
    for (var i = 0; i < coinList.length; i++) {
      var c = coinList[i];
      c.z -= dt * 6.5;
      if (c.z < -4) {
        c.z = rand(95, 150);
        c.y = 0.9;
        c.x = LANES[randInt(3)];
        c.phase = rand(0, 6.28);
        c.spin = rand(0, 6.28);
      }
    }
  }

  function updateCrash(dt) {
    elapsed += dt;
    crashTimer += dt;
    player.runPhase += dt * 2;
    recycleCity(dt * 2.5);
    if (crashTimer > 0.85 && state === 'crashing') finishCrash();
  }

  function crash() {
    if (state !== 'playing') return;
    state = 'crashing';
    crashTimer = 0;
    camShake = reducedMotion ? 0 : 18;
    sound.crash();
    sound.stopMusic();
    var p = proj(player.x, player.y + 1.1, 0);
    burst(p.x, p.y, '#ff6b57', 26, 380);
    burst(p.x, p.y, '#4cf5ff', 14, 260);
    if (!stepDriven && score > best) {
      best = Math.floor(score);
      writeStore(BEST_KEY, best);
      newBestFlag = true;
    } else {
      newBestFlag = false;
    }
    updateBestLabels();
  }

  function finishCrash() {
    state = 'gameover';
    shell.dataset.dshGameState = 'finished';
    $('overScore').textContent = fmt(score);
    $('overCoins').textContent = fmt(coinCount);
    $('overDistance').textContent = Math.floor(distance) + ' m';
    $('overNear').textContent = fmt(nearMisses);
    $('overBest').textContent = fmt(best);
    $('newBest').classList.toggle('is-hidden', !newBestFlag);
    $('overTitle').textContent = newBestFlag ? 'New city record!' : 'City wins this round';
    $('overEyebrow').textContent = newBestFlag ? 'Personal best' : 'Run complete';
    hud.classList.add('is-hidden');
    hideTouch();
    showScreen('overScreen');
  }

  /* ------------------------------------------------------------------ */
  /* UI, input and loop                                                  */
  /* ------------------------------------------------------------------ */
  var shell = $('gameShell');
  var roundInputs = 0;
  var hud = $('hud');
  var touchControls = $('touchControls');
  var toastEl = $('toast');
  var newBestFlag = false;
  var toastTimer = null;
  var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  function touchMode() { return isTouch || window.innerWidth < 760; }
  function syncTouchMode() {
    document.body.classList.toggle('is-touch', touchMode());
    if (state === 'playing' && touchMode()) showTouch();
    else if (!touchMode()) hideTouch();
  }
  if (touchMode()) document.body.classList.add('is-touch');

  function showScreen(id) {
    ['startScreen', 'pauseScreen', 'overScreen'].forEach(function (sid) {
      $(sid).classList.toggle('is-hidden', sid !== id);
    });
  }

  // Keeps a clicked button from stealing Space and Enter during the run.
  function releaseFocus() {
    var el = document.activeElement;
    if (el && el !== document.body && el.blur) el.blur();
  }

  function showTouch() {
    if (touchMode()) touchControls.classList.remove('is-hidden');
  }
  function hideTouch() {
    touchControls.classList.add('is-hidden');
  }

  function updateBestLabels() {
    $('menuBest').textContent = fmt(best);
    $('hudBest').textContent = fmt(best);
  }

  function updateSoundBtn() {
    var btn = $('soundBtn');
    btn.classList.toggle('is-muted', muted);
    btn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('is-hidden');
    void toastEl.offsetWidth;
    toastEl.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove('show');
      window.setTimeout(function () { toastEl.classList.add('is-hidden'); }, 240);
    }, 1500);
  }

  function startGame(seed) {
    var seeded = Number.isSafeInteger(seed);
    if (seeded) roundSeed = seed >>> 0;
    else if (requestedSeed !== null) roundSeed = requestedSeed;
    else if (!stepDriven || roundSeed === null) roundSeed = Math.floor(Math.random() * 4294967296);
    randomState = roundSeed;
    carry = 0;
    redraw = true;
    if (!stepDriven) sound.init();
    resetRun();
    roundInputs = 0;
    shell.dataset.dshProgress = '0';
    newBestFlag = false;
    state = 'playing';
    shell.dataset.dshGameState = 'playing';
    showScreen(null);
    releaseFocus();
    hud.classList.remove('is-hidden');
    showTouch();
    updateBestLabels();
    updateHud(true);
    if (!stepDriven) sound.startMusic();
    sound.setTempo(0.157);
    lastTime = performance.now();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    redraw = true;
    shell.dataset.dshGameState = 'paused';
    sound.stopMusic();
    $('pauseScore').textContent = fmt(score);
    $('pauseCoins').textContent = fmt(coinCount);
    $('pauseBest').textContent = fmt(best);
    showScreen('pauseScreen');
    hud.classList.add('is-hidden');
    hideTouch();
  }

  function resumeGame() {
    if (state !== 'paused') return;
    redraw = true;
    state = 'playing';
    shell.dataset.dshGameState = 'playing';
    showScreen(null);
    releaseFocus();
    hud.classList.remove('is-hidden');
    showTouch();
    sound.init();
    sound.startMusic();
    lastTime = performance.now();
  }

  function goHome() {
    state = 'menu';
    redraw = true;
    shell.dataset.dshGameState = 'ready';
    sound.stopMusic();
    resetMenu();
    showScreen('startScreen');
    hud.classList.add('is-hidden');
    hideTouch();
    updateBestLabels();
  }

  function restartGame() {
    startGame();
  }

  function acceptInput() {
    shell.dataset.dshProgress = String(++roundInputs);
    redraw = true;
  }

  function moveLane(dir) {
    if (state !== 'playing') return;
    var next = clamp(player.lane + dir, 0, 2);
    if (next !== player.lane) {
      player.lane = next;
      acceptInput();
      sound.lane();
    } else {
      player.tilt = dir * 0.75;
    }
  }

  function jump() {
    if (state !== 'playing') return;
    if (player.y <= 0.015) {
      player.vy = 10.7;
      player.y = 0.02;
      player.sliding = 0;
      acceptInput();
      sound.jump();
      var p = proj(player.x, 0.08, 0);
      burst(p.x, p.y, '#9ffbff', 7, 100);
    }
  }

  function slide() {
    if (state !== 'playing') return;
    acceptInput();
    if (player.y > 0.015) {
      player.vy = Math.min(player.vy, -15);
      player.slideQueued = 0.35;
    } else {
      player.sliding = 0.62;
      sound.slide();
      var p = proj(player.x, 0.08, 0);
      burst(p.x, p.y, '#4cf5ff', 8, 110);
    }
  }

  function toggleMute() {
    sound.init();
    sound.setMuted(!muted);
    updateSoundBtn();
    showToast(muted ? 'Sound off' : 'Sound on');
  }

  /* Buttons */
  $('playBtn').addEventListener('click', startGame);
  $('pauseBtn').addEventListener('click', pauseGame);
  $('resumeBtn').addEventListener('click', resumeGame);
  $('pauseRestartBtn').addEventListener('click', restartGame);
  $('pauseHomeBtn').addEventListener('click', goHome);
  $('restartBtn').addEventListener('click', restartGame);
  $('homeBtn').addEventListener('click', goHome);
  $('soundBtn').addEventListener('click', toggleMute);

  /* Touch buttons */
  Array.prototype.forEach.call(document.querySelectorAll('.touch-btn'), function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var action = btn.getAttribute('data-action');
      if (action === 'left') moveLane(-1);
      else if (action === 'right') moveLane(1);
      else if (action === 'jump') jump();
      else if (action === 'slide') slide();
    });
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  });

  /* Swipes and taps on the play area */
  var swipe = { id: null, x: 0, y: 0, t: 0 };

  shell.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('button')) return;
    if (state !== 'playing') return;
    swipe.id = e.pointerId;
    swipe.x = e.clientX;
    swipe.y = e.clientY;
    swipe.t = performance.now();
  });

  shell.addEventListener('pointerup', function (e) {
    if (swipe.id !== e.pointerId) return;
    swipe.id = null;
    if (state !== 'playing') return;
    var dx = e.clientX - swipe.x;
    var dy = e.clientY - swipe.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 16) { jump(); return; }
    if (Math.abs(dx) > Math.abs(dy)) {
      if (Math.abs(dx) > 22) moveLane(dx > 0 ? 1 : -1);
    } else if (Math.abs(dy) > 22) {
      if (dy < 0) jump(); else slide();
    }
  });

  shell.addEventListener('pointercancel', function () { swipe.id = null; });

  shell.addEventListener('touchmove', function (e) {
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  /* Keyboard */
  window.addEventListener('keydown', function (e) {
    var k = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var onButton = !!(e.target && e.target.closest && e.target.closest('button'));
    // A focused button already handles Enter/Space itself; during a run the
    // keys must reach the runner instead.
    if (onButton && state !== 'playing' && (k === 'Enter' || k === 'Space')) return;
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown' ||
        k === 'Space' || k === 'KeyW' || k === 'KeyA' || k === 'KeyS' || k === 'KeyD') {
      e.preventDefault();
    }
    if (k === 'KeyM') { if (!e.repeat) toggleMute(); return; }
    if (k === 'KeyP' || k === 'Escape') {
      if (e.repeat) return;
      if (state === 'playing') pauseGame();
      else if (state === 'paused') resumeGame();
      return;
    }
    if (k === 'KeyR') {
      if (e.repeat) return;
      if (state === 'playing' || state === 'paused' || state === 'gameover') restartGame();
      else if (state === 'menu') startGame();
      return;
    }
    if (state === 'menu' || state === 'gameover') {
      if ((k === 'Enter' || k === 'Space') && !e.repeat) startGame();
      return;
    }
    if (state === 'paused') {
      if ((k === 'Enter' || k === 'Space') && !e.repeat) resumeGame();
      return;
    }
    if (state !== 'playing') return;
    // One press is one action: key repeat must never double-step a lane or hop.
    if (e.repeat) return;
    if (k === 'ArrowLeft' || k === 'KeyA') moveLane(-1);
    else if (k === 'ArrowRight' || k === 'KeyD') moveLane(1);
    else if (k === 'ArrowUp' || k === 'KeyW' || k === 'Space') jump();
    else if (k === 'ArrowDown' || k === 'KeyS') slide();
  });

  document.addEventListener('visibilitychange', function () {
    if (!stepDriven && document.hidden && state === 'playing') pauseGame();
  });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { window.setTimeout(resize, 160); });
  if (typeof ResizeObserver !== 'undefined') {
    var shellRO = new ResizeObserver(function () { resize(); });
    shellRO.observe(shell);
  }
  document.addEventListener('pointerdown', function () { sound.init(); });

  function tick() {
    if (state === 'playing') updateGame(fixedStep);
    else if (state === 'crashing') updateCrash(fixedStep);
  }

  /* Real play and the Game API share a fixed-step simulation. The renderer is independent. */
  function loop(now) {
    var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    if (!stepDriven) {
      if (state === 'playing' || state === 'crashing') {
        carry += dt;
        while (carry >= fixedStep) { tick(); carry -= fixedStep; }
      } else if (state === 'menu') updateMenu(dt);
      updateEffects(dt);
      sound.update();
      render();
    } else if (redraw) {
      redraw = false;
      render();
    }
  }

  var lastRaf = 0;
  function rafLoop(now) {
    lastRaf = performance.now();
    loop(now);
    window.requestAnimationFrame(rafLoop);
  }

  function captureRun() {
    return {
      seed: roundSeed, randomState: randomState, phase: state, elapsed: elapsed,
      distance: distance, score: score, travelScore: travelScore, bonusScore: bonusScore,
      speed: speed, coins: coinCount, spawnAcc: spawnAcc, nextMilestone: nextMilestone,
      nextGap: nextGap, rowsLeft: rowsLeft,
      pendingRows: pendingRows.map(function (row) { return row.slice(); }),
      safeLane: safeLane, prevFree: prevFree.slice(), breather: breather,
      streak: streak, streakTimer: streakTimer, nearMisses: nearMisses,
      crashTimer: crashTimer, roundInputs: roundInputs,
      player: Object.assign({}, player),
      obstacles: objects.map(function (o) {
        return { kind: o.kind, lane: o.lane, z: o.z, hit: o.hit, passed: !!o.passed, closeT: o.closeT };
      }),
      pickups: coinList.map(function (c) { return { x: c.x, y: c.y, z: c.z }; })
    };
  }

  function restoreRun(snapshot) {
    stepDriven = true;
    sound.stopMusic();
    var run = structuredClone(snapshot);
    roundSeed = run.seed;
    randomState = run.randomState;
    state = run.phase;
    elapsed = run.elapsed;
    distance = run.distance;
    score = run.score;
    travelScore = run.travelScore;
    bonusScore = run.bonusScore || 0;
    speed = run.speed;
    coinCount = run.coins;
    spawnAcc = run.spawnAcc;
    nextMilestone = run.nextMilestone;
    nextGap = run.nextGap;
    rowsLeft = run.rowsLeft;
    pendingRows = run.pendingRows || [];
    safeLane = run.safeLane;
    prevFree = run.prevFree || [0, 1, 2];
    breather = run.breather || 0;
    streak = run.streak || 0;
    streakTimer = run.streakTimer || 0;
    nearMisses = run.nearMisses || 0;
    crashTimer = run.crashTimer;
    roundInputs = run.roundInputs;
    player = run.player;
    objects = run.obstacles;
    coinList = run.pickups;
    particles = [];
    floaters = [];
    carry = 0;
    redraw = true;
    shell.dataset.dshProgress = String(roundInputs);
    if (state === 'gameover') {
      newBestFlag = false;
      finishCrash();
    } else if (state === 'paused') {
      state = 'playing';
      pauseGame();
    } else {
      var ready = state === 'menu';
      shell.dataset.dshGameState = ready ? 'ready' : 'playing';
      showScreen(ready ? 'startScreen' : null);
      hud.classList.toggle('is-hidden', ready);
      if (ready) hideTouch();
      else showTouch();
      updateHud(true);
    }
    return captureRun();
  }

  var idleAction = { id: 'wait', label: 'Keep running', idle: true };
  var runActions = {
    left: { id: 'left', label: 'Move left' },
    right: { id: 'right', label: 'Move right' },
    jump: { id: 'jump', label: 'Jump' },
    slide: { id: 'slide', label: 'Slide' },
    start: { id: 'start', label: 'Play now' },
    resume: { id: 'resume', label: 'Resume run' }
  };

  function legalActions() {
    if (state === 'gameover') return [];
    if (state === 'menu') return [runActions.start, idleAction];
    if (state === 'paused') return [runActions.resume, idleAction];
    if (state === 'crashing') return [idleAction];
    var actions = [];
    if (player.lane > 0) actions.push(runActions.left);
    if (player.lane < LANES.length - 1) actions.push(runActions.right);
    if (player.y <= 0.015) actions.push(runActions.jump);
    actions.push(runActions.slide, idleAction);
    return actions;
  }

  window.__GA__ = {
    version: 1,
    reset: function (seed) {
      if (!Number.isSafeInteger(seed)) throw new TypeError('reset requires an integer seed');
      stepDriven = true;
      sound.stopMusic();
      startGame(seed);
      return captureRun();
    },
    state: captureRun,
    status: function () { return state === 'gameover' ? 'lost' : 'playing'; },
    legalActions: legalActions,
    step: function (action) {
      var id = typeof action === 'string' ? action : action && action.id;
      if (!legalActions().some(function (legal) { return legal.id === id; })) {
        throw new Error('Illegal Neon Rush action: ' + id);
      }
      stepDriven = true;
      if (id === 'start') startGame(roundSeed === null ? 0 : roundSeed);
      else if (id === 'resume') resumeGame();
      else if (id === 'left') moveLane(-1);
      else if (id === 'right') moveLane(1);
      else if (id === 'jump') jump();
      else if (id === 'slide') slide();
      for (var i = 0; i < 12; i++) tick();
      redraw = true;
      updateHud(true);
      return captureRun();
    },
    progress: function () { return Math.min(1, distance / 1000); },
    snapshot: captureRun,
    restore: restoreRun,
    actionTags: function () { return []; },
    phase: function () { return state; }
  };

  /* Test hook: useful for automated verification, harmless in play. */
  window.__neonRush = {
    start: startGame,
    pause: pauseGame,
    resume: resumeGame,
    restart: restartGame,
    home: goHome,
    jump: jump,
    slide: slide,
    end: crash,
    setLane: function (n) { player.lane = clamp(n, 0, 2); },
    spawnAt: function (kind, lane, z) {
      objects.push({ kind: kind, lane: lane, z: z, phase: 0, hit: false, passed: false, closeT: -1 });
    },
    get state() { return state; },
    get snapshot() {
      return {
        state: state, score: Math.floor(score), distance: Math.floor(distance),
        coins: coinCount, speed: Math.round(speed * 10) / 10, lane: player.lane,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100,
        sliding: player.sliding > 0, obstacles: objects.length,
        coinsOnTrack: coinList.length, best: best, muted: muted,
        nearMisses: nearMisses, streak: streak
      };
    }
  };

  function render() {
    view.draw(player, objects, coinList, state === 'menu' ? attractTime * 6.5 : distance, elapsed);
  }

  resize();
  resetMenu();
  updateBestLabels();
  updateSoundBtn();
  showScreen('startScreen');
  hud.classList.add('is-hidden');
  hideTouch();

  // A fresh fast-replay page must match the same seeded state as reset(seed).
  if (stepDriven) startGame(requestedSeed ?? 0);

  /* A tiny opt-in harness used while verifying the build. */
  if (/[?&]debug/.test(window.location.search)) {
    window.addEventListener('error', function (e) {
      var pre = document.getElementById('runtimeError');
      if (!pre) {
        pre = document.createElement('pre');
        pre.id = 'runtimeError';
        pre.style.cssText = 'position:fixed;left:0;bottom:0;z-index:999;color:#f66;background:#000;font:11px monospace;max-width:100%;white-space:pre-wrap;padding:4px;';
        document.body.appendChild(pre);
      }
      pre.textContent = 'ERR ' + e.message + ' @ ' + (e.filename || '') + ':' + (e.lineno || '');
    });
    window.setInterval(function () {
      var snap = window.__neonRush.snapshot;
      document.title = 'NR ' + JSON.stringify(snap);
      var pre = document.getElementById('debugState');
      if (!pre) {
        pre = document.createElement('pre');
        pre.id = 'debugState';
        pre.style.cssText = 'position:fixed;left:0;bottom:24px;z-index:998;color:#8ff;background:#000;font:10px monospace;padding:4px;margin:0;';
        document.body.appendChild(pre);
      }
      pre.textContent = JSON.stringify(snap);
    }, 400);
  }
  if (/[?&]autostart/.test(window.location.search)) {
    window.setTimeout(startGame, 300);
  }

  window.requestAnimationFrame(rafLoop);
  window.setInterval(function () {
    if (performance.now() - lastRaf > 150) loop(performance.now());
  }, 50);
})();
