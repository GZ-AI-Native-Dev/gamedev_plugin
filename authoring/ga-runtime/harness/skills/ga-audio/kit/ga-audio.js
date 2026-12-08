// ga-audio.js - a dependency-free Web Audio kit for Game-Anything games.
// Copy into game/ and load before main.js. The default score and cues are synthesized.
// It is a VIEW-layer module: it never touches the game state and never uses the kernel's rand.
//
//   const audio = GAAudio.create({ storageKey: 'ga-audio-bank-run' });
//   audio.bindUnlock();                       // open audio after the first click / keydown can paint
//   audio.play('coin');                        // returns the caption text for the event
//   audio.toggleMute(); audio.setVolume('music', 0.5);
//   audio.music.start(); audio.music.update(__GA__.phase(), 0.7);
//   audio.music.ceremony('caught', { cue: 'success' });
//
// Bus layout: ui, sfx, stinger -> master;  amb, music -> (ducked) -> master
//             master -> safety compressor -> output gain -> destination
(function (root) {
  const DEFAULT_VOLUMES = { master: 0.9, ui: 0.55, sfx: 0.8, stinger: 0.8, amb: 0.2, music: 0.22, voice: 0.8 };
  const REDUCED_GAIN = { ui: 0.45, sfx: 0.55, stinger: 0.35, amb: 0, music: 0 };
  const MIX = { makeupDb: 4, limitDb: -4, trimDb: -2 };
  const db = (d) => Math.pow(10, d / 20);
  const NOTE = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, E5: 659.25, G5: 783.99, B5: 987.77, C6: 1046.5, E6: 1318.51, A2: 110.0, F2: 87.31,
    C3: 130.81, G2: 98.0, A3: 220.0, G3: 196.0, Gs3: 207.65 };

  // ---------- small building blocks ----------
  function env(g, t, { a = 0.003, peak = 1, d = 0.1, hold = 0 }) {
    // linear attack (no click), exponential decay to -80 dB
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(peak * 1e-4, t + a + hold + d);
    return t + a + hold + d;
  }
  function osc(ctx, type, f, t, end, dest) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t);
    o.connect(dest); o.start(t); o.stop(end + 0.02);
    return o;
  }
  function noise(ctx, buf, t, end, dest) {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.connect(dest); s.start(t, Math.random() * 1.5); s.stop(end + 0.02);
    return s;
  }
  function filter(ctx, type, f, q, dest) {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q;
    b.connect(dest);
    return b;
  }
  function gain(ctx, v, dest) { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; }
  function makeNoise(ctx, kind) {
    const n = Math.floor(ctx.sampleRate * 2), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  // ---------- recipes: (ctx, out, t, k) -> end time.  k = { cents, noise, brown } ----------
  // Peak levels are set so that a single event, through the default buses, lands where
  // references/recipes.md says (measured with the BS.1770 meter in harness/py/ga_harness/audio/loudness.py).
  const R = {
    // UI tick: a 4 ms band-passed noise transient plus a 25 ms sine body. Quiet, dry, bright.
    tick(ctx, out, t, k) {
      const g = gain(ctx, 0, out); env(g, t, { a: 0.001, peak: db(3), d: 0.03 });
      noise(ctx, k.noise, t, t + 0.035, filter(ctx, 'bandpass', 3500, 2, g));
      const g2 = gain(ctx, 0, out); env(g2, t, { a: 0.002, peak: db(-1), d: 0.025 });
      osc(ctx, 'sine', 1800 * k.p, t, t + 0.03, g2);
      return t + 0.04;
    },
    // Hover: barely there. Use sparingly (never on touch).
    hover(ctx, out, t, k) {
      const g = gain(ctx, 0, out); env(g, t, { a: 0.002, peak: db(-18), d: 0.02 });
      osc(ctx, 'sine', 2400 * k.p, t, t + 0.025, g);
      return t + 0.03;
    },
    // Confirm: rising perfect fifth E5 -> B5, triangle, 70 ms per note.
    confirm(ctx, out, t, k) {
      [NOTE.E5, NOTE.B5].forEach((f, i) => {
        const s = t + i * 0.07, g = gain(ctx, 0, out); env(g, s, { a: 0.004, peak: db(-12), d: 0.12 });
        osc(ctx, 'triangle', f * k.p, s, s + 0.13, g);
      });
      return t + 0.22;
    },
    // Cancel / back: the same interval falling.
    cancel(ctx, out, t, k) {
      [NOTE.B5, NOTE.E5].forEach((f, i) => {
        const s = t + i * 0.07, g = gain(ctx, 0, out); env(g, s, { a: 0.004, peak: db(-14), d: 0.1 });
        osc(ctx, 'triangle', f * k.p, s, s + 0.11, g);
      });
      return t + 0.2;
    },
    // Denied / illegal: minor second G3+G#3 (beating), square through a 900 Hz low-pass. Dull, short, not scary.
    deny(ctx, out, t, k) {
      const lp = filter(ctx, 'lowpass', 900, 0.7, out), g = gain(ctx, 0, lp);
      env(g, t, { a: 0.005, peak: db(-15), d: 0.14, hold: 0.03 });
      osc(ctx, 'square', NOTE.G3, t, t + 0.2, g); osc(ctx, 'square', NOTE.Gs3, t, t + 0.2, g);
      return t + 0.22;
    },
    // Coin / gain: B5 (70 ms) then E6 (280 ms tail), square softened by a 6 kHz low-pass.
    coin(ctx, out, t, k) {
      const lp = filter(ctx, 'lowpass', 6000, 0.7, out), g = gain(ctx, 0, lp);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(db(-14), t + 0.003);
      g.gain.setValueAtTime(db(-14), t + 0.07); g.gain.exponentialRampToValueAtTime(db(-14) * 1e-4, t + 0.35);
      const o = osc(ctx, 'square', NOTE.B5 * k.p, t, t + 0.36, g);
      o.frequency.setValueAtTime(NOTE.E6 * k.p, t + 0.07);
      return t + 0.36;
    },
    // Money out / spend: three inharmonic metallic partials + a noise tick (a "till" bell).
    spend(ctx, out, t, k) {
      [2100, 3300, 4700].forEach((f, i) => {
        const g = gain(ctx, 0, out); env(g, t, { a: 0.001, peak: db(-10 - i * 3), d: 0.25 - i * 0.05 });
        osc(ctx, 'sine', f * k.p, t, t + 0.26, g);
      });
      const gn = gain(ctx, 0, out); env(gn, t, { a: 0.001, peak: db(-12), d: 0.02 });
      noise(ctx, k.noise, t, t + 0.03, filter(ctx, 'highpass', 4000, 0.7, gn));
      return t + 0.27;
    },
    // Impact / thud: sine falling 160 -> 45 Hz in 120 ms plus a low-passed noise burst.
    thud(ctx, out, t, k) {
      const g = gain(ctx, 0, out); env(g, t, { a: 0.002, peak: db(0), d: 0.22 });
      const o = osc(ctx, 'sine', 160 * k.p, t, t + 0.25, g);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      const gn = gain(ctx, 0, out); env(gn, t, { a: 0.001, peak: db(-8), d: 0.05 });
      noise(ctx, k.noise, t, t + 0.06, filter(ctx, 'lowpass', 800, 0.7, gn));
      return t + 0.25;
    },
    // Whoosh / transition: band-passed noise sweeping 300 -> 2500 Hz with a bell-shaped gain.
    whoosh(ctx, out, t, k) {
      const g = gain(ctx, 0, out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(db(-9), t + 0.12); g.gain.linearRampToValueAtTime(0, t + 0.3);
      const bp = filter(ctx, 'bandpass', 300, 1.2, g);
      bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2500 * k.p, t + 0.28);
      noise(ctx, k.noise, t, t + 0.3, bp);
      return t + 0.3;
    },
    // Warning (threshold near): heartbeat "lub-dub", two 80 ms sine thumps 120 -> 50 Hz, 180 ms apart.
    warn(ctx, out, t, k) {
      [0, 0.18].forEach((dt, i) => {
        const s = t + dt, g = gain(ctx, 0, out); env(g, s, { a: 0.004, peak: db(i ? -10 : -6), d: 0.12 });
        const o = osc(ctx, 'sine', 120, s, s + 0.14, g); o.frequency.exponentialRampToValueAtTime(50, s + 0.08);
      });
      return t + 0.34;
    },
    // Success stinger: C5 E5 G5 C6 arpeggio, 90 ms steps, triangle + quiet square octave, 0.8 s tail.
    success(ctx, out, t, k) {
      const lp = filter(ctx, 'lowpass', 7000, 0.7, out);
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => {
        const s = t + i * 0.09, last = i === 3, g = gain(ctx, 0, lp);
        env(g, s, { a: 0.005, peak: db(-13), d: last ? 0.8 : 0.16 });
        osc(ctx, 'triangle', f, s, s + (last ? 0.82 : 0.18), g);
        const g2 = gain(ctx, 0, lp); env(g2, s, { a: 0.005, peak: db(-27), d: last ? 0.5 : 0.12 });
        osc(ctx, 'square', f * 2, s, s + (last ? 0.52 : 0.14), g2);
      });
      return t + 1.1;
    },
    // Failure stinger: A4 F4 D4 falling minor triad, triangle, filter closing 2400 -> 500 Hz. Sober, not mocking.
    failure(ctx, out, t, k) {
      const lp = filter(ctx, 'lowpass', 2400, 0.7, out);
      lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(500, t + 1.0);
      [NOTE.A4, NOTE.F4, NOTE.D4].forEach((f, i) => {
        const s = t + i * 0.16, last = i === 2, g = gain(ctx, 0, lp);
        env(g, s, { a: 0.01, peak: db(-12), d: last ? 0.9 : 0.22 });
        osc(ctx, 'triangle', f, s, s + (last ? 0.92 : 0.24), g);
      });
      return t + 1.3;
    },
  };

  // Default event table: the game maps its own event kinds onto these (see references/recipes.md).
  const CAPTIONS = { tick: '', hover: '', confirm: '[confirm]', cancel: '[back]', deny: '[not allowed]',
    coin: '[coins clink]', spend: '[till rings]', thud: '[thud]', whoosh: '[whoosh]', warn: '[heartbeat: warning]',
    success: '[success fanfare]', failure: '[falling chord: failed]' };
  const BUS_OF = { tick: 'ui', hover: 'ui', confirm: 'ui', cancel: 'ui', deny: 'ui', success: 'stinger', failure: 'stinger' };

  function create(opts = {}) {
    const key = opts.storageKey || 'ga-audio';
    const saved = (() => { try { return opts.persist === false ? null : JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } })();
    const state = {
      muted: !!saved?.muted, reduced: !!(saved?.reduced ?? opts.reduced),
      volumes: { ...DEFAULT_VOLUMES, ...(opts.volumes || {}), ...saved?.volumes },
    };
    let ctx = opts.context || null, nodes = null, shared = null, unlocked = !!opts.context;
    let unlockScheduled = false, pendingCue = null;
    const captionListeners = [];
    const last = {}; // per-recipe last start time for anti-machine-gun
    const api = { log: [] };

    const busLevel = (bus) => state.volumes[bus] * (state.reduced ? (REDUCED_GAIN[bus] ?? 1) : 1);
    function build() {
      if (nodes) return;
      if (!ctx) ctx = new (root.AudioContext || root.webkitAudioContext)({ latencyHint: 'interactive' });
      // master -> glue compressor -> makeup -> peak limiter -> trim -> speakers.
      // Calibrated with harness/py/ga_harness/audio/measure_kit.py: a 60 s session lands near -17 LUFS, true peak <= -1 dBTP.
      const trim = ctx.createGain(); trim.gain.value = db(MIX.trimDb); trim.connect(ctx.destination);
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = MIX.limitDb; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.1;
      lim.connect(trim);
      const out = gain(ctx, db(MIX.makeupDb), lim);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
      comp.connect(out);
      const master = gain(ctx, state.muted ? 0 : state.volumes.master, comp);
      const voiceDuck = gain(ctx, 1, master);
      const duck = gain(ctx, 1, voiceDuck);
      nodes = { out, comp, master, duck, voiceDuck };
      for (const b of ['ui', 'sfx', 'stinger', 'voice']) nodes[b] = gain(ctx, busLevel(b), master);
      for (const b of ['amb', 'music']) nodes[b] = gain(ctx, busLevel(b), duck);
      shared = { noise: makeNoise(ctx, 'white'), brown: makeNoise(ctx, 'brown') };
    }
    function save() { try { if (opts.persist !== false) localStorage.setItem(key, JSON.stringify(state)); } catch { /* private mode */ } }

    api.context = () => ctx;
    api.unlock = () => {
      build();
      unlocked = true;
      if (ctx.state === 'suspended') return ctx.resume?.();
    };
    api.bindUnlock = (target = root.document, onReady) => {
      if (!ctx && !root.AudioContext && !root.webkitAudioContext) return;
      const events = ['click', 'keydown'];
      function onGesture(event) {
        if (!event.isTrusted || unlockScheduled) return;
        unlockScheduled = true;
        // A timer inside rAF gives the input handler and its paint a turn
        // before creating the context or allocating the mixer.
        root.requestAnimationFrame(() => root.setTimeout(open, 0));
      }
      async function open() {
        try {
          await api.unlock();
        } catch {
          // Audio can be unavailable. Keep the game usable and retry on a later gesture.
          pendingCue = null;
          return;
        } finally {
          unlockScheduled = false;
        }
        if (ctx.state !== 'running') return;
        events.forEach((name) => target.removeEventListener(name, onGesture, true));
        if (pendingCue) {
          scheduleCue(...pendingCue);
          pendingCue = null;
        }
        onReady?.();
      }
      events.forEach((name) => target.addEventListener(name, onGesture, true));
      // Be polite: stop when the tab is hidden, come back when visible.
      if (root.document) root.document.addEventListener('visibilitychange', () => {
        if (!ctx || !unlocked || !ctx.suspend) return;
        if (root.document.hidden) ctx.suspend(); else ctx.resume();
      });
    };
    // Decode bundled assets without unlocking or starting playback.
    api.load = async (url) => {
      build();
      const res = await root.fetch(url);
      if (!res.ok) throw new Error(`Audio fetch ${res.status}: ${url}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    };
    let stingerEnd = -Infinity, stingerGain = null;
    function playCue(name, o, ceremonyId) {
      const caption = o.caption !== undefined ? o.caption : (CAPTIONS[name] || '');
      api.log.push({ name, t: root.performance ? performance.now() : 0, caption });
      if (api.log.length > 200) api.log.shift();
      if (caption) captionListeners.forEach((f) => f(caption, name));
      if (!unlocked) {
        if (unlockScheduled && ceremonyId === undefined && (R[name] || o.buffer)) pendingCue ??= [name, o];
        return { caption, played: false };
      }
      return { caption, played: scheduleCue(name, o, ceremonyId) };
    }
    function scheduleCue(name, o, ceremonyId) {
      build();
      const recipe = R[name];
      if (!recipe && !o.buffer) return false;
      let t = Math.max(ctx.currentTime, o.at || 0);
      const bus = o.bus || BUS_OF[name] || 'sfx';
      if (state.reduced && o.optional) return false;
      // anti machine-gun: same sound within 30 ms is dropped; repeats get +-50 cents and +-1.5 dB
      if (last[name] !== undefined && t - last[name] < 0.03) return false;
      if (bus === 'stinger' && t < stingerEnd) {
        if (!o.replaceStinger) return false;
        stingerGain.gain.setValueAtTime(stingerGain.gain.value, t);
        t += 0.015;
        stingerGain.gain.linearRampToValueAtTime(0, t);
      }
      last[name] = t;
      const vary = o.vary ?? (bus !== 'stinger' && bus !== 'voice');
      const cents = (o.pitchCents || 0) + (vary ? Math.random() * 100 - 50 : 0);
      const p = Math.pow(2, cents / 1200);
      const g = gain(ctx, db((o.gainDb || 0) + (vary ? Math.random() * 3 - 1.5 : 0)), nodes[bus]);
      let end;
      if (o.buffer) {
        const source = ctx.createBufferSource();
        source.buffer = o.buffer;
        source.playbackRate.value = p;
        source.connect(g);
        source.onended = () => {
          source.disconnect(g);
          g.disconnect(nodes[bus]);
        };
        source.start(t);
        end = t + o.buffer.duration / p;
      } else {
        end = recipe(ctx, g, t, { p, noise: shared.noise, brown: shared.brown });
      }
      if (bus === 'stinger') {
        stingerEnd = end;
        stingerGain = g;
        api.duck(-8, 0.03, end - t, 0.6, t);
      }
      if (bus === 'voice') duckGain(nodes.voiceDuck.gain, -7, 0.04, end - t, 0.32, t);
      if (ceremonyId !== undefined) root.__GA_AUDIO_PROBE__?.observeStinger?.(ceremonyId, g, t, end);
      return true;
    }
    // play(name, {bus, gainDb, pitchCents, at, buffer}) -> caption string
    api.play = (name, o = {}) => playCue(name, o).caption;
    // duck amb+music by `dbAmount` with attack / hold / release in seconds
    const ducks = new WeakMap();
    function duckGain(p, dbAmount, attack, hold, release, t) {
      const old = ducks.get(p);
      let anchor = 1, activeRamp = false;
      if (old && t >= old.start && t < old.end) {
        if (t < old.attackEnd) {
          anchor = old.anchor + (old.depth - old.anchor) * (t - old.start) / (old.attackEnd - old.start);
          activeRamp = true;
        } else if (t > old.releaseStart) {
          anchor = old.depth + (1 - old.depth) * (t - old.releaseStart) / (old.end - old.releaseStart);
          activeRamp = true;
        } else anchor = old.depth;
      }
      p.cancelScheduledValues(t);
      // An explicit anchor prevents a future ramp from attenuating the whole lead-in.
      if (activeRamp && old.start < t) p.linearRampToValueAtTime(anchor, t);
      else p.setValueAtTime(anchor, t);
      const depth = db(dbAmount), attackEnd = t + attack;
      const releaseStart = t + Math.max(attack, hold), end = releaseStart + release;
      p.linearRampToValueAtTime(depth, attackEnd);
      p.setValueAtTime(depth, releaseStart);
      p.linearRampToValueAtTime(1, end);
      ducks.set(p, { start: t, anchor, depth, attackEnd, releaseStart, end });
    }
    api.duck = (dbAmount = -8, attack = 0.03, hold = 0.3, release = 0.5, at) => {
      if (nodes) duckGain(nodes.duck.gain, dbAmount, attack, hold, release, at ?? ctx.currentTime);
    };
    // 30 ms linear ramps: no click, and unlike setTargetAtTime they really reach 0 (true silence).
    const ramp = (param, v) => { const t = ctx.currentTime; param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(v, t + 0.03); };
    api.setMuted = (m) => {
      state.muted = !!m; save();
      if (nodes) ramp(nodes.master.gain, state.muted ? 0 : state.volumes.master);
    };
    api.toggleMute = () => { api.setMuted(!state.muted); return state.muted; };
    api.muted = () => state.muted;
    api.setVolume = (bus, v) => {
      state.volumes[bus] = Math.max(0, Math.min(1, v)); save();
      if (!nodes) return;
      const node = bus === 'master' ? nodes.master : nodes[bus];
      if (bus === 'master' && state.muted) return;
      ramp(node.gain, busLevel(bus));
    };
    api.volumes = () => ({ ...state.volumes });
    api.setReduced = (reduced) => {
      state.reduced = !!reduced; save();
      if (nodes) for (const bus of Object.keys(REDUCED_GAIN)) ramp(nodes[bus].gain, busLevel(bus));
    };
    api.reduced = () => state.reduced;
    api.onCaption = (f) => captionListeners.push(f);

    // ---------- ambience bed: brown noise, low-passed, slow filter drift; optional murmur ----------
    let amb = null;
    api.ambience = (kind = 'room') => {
      if (!unlocked) return;
      build();
      if (amb) { amb.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); const old = amb; setTimeout(() => old.srcs.forEach((s) => s.stop()), 2000); amb = null; }
      if (kind === 'off') return;
      const g = gain(ctx, 0, nodes.amb), t = ctx.currentTime, srcs = [];
      g.gain.setTargetAtTime(1, t, 0.8); // ~2.4 s fade in
      const lp = filter(ctx, 'lowpass', 500, 0.5, gain(ctx, db(-6), g));
      const lfo = ctx.createOscillator(), lfoAmt = ctx.createGain();
      lfo.frequency.value = 0.07; lfoAmt.gain.value = 150; lfo.connect(lfoAmt).connect(lp.frequency); lfo.start(); srcs.push(lfo);
      const s = ctx.createBufferSource(); s.buffer = shared.brown; s.loop = true; s.connect(lp); s.start(); srcs.push(s);
      if (kind === 'murmur') { // crowd: band-passed noise with syllable-rate (4 Hz) amplitude wobble
        const bp = filter(ctx, 'bandpass', 700, 0.8, gain(ctx, db(-14), g)), am = ctx.createGain(); am.gain.value = 0.6; am.connect(bp);
        const w = ctx.createOscillator(), wa = ctx.createGain(); w.frequency.value = 4.3; wa.gain.value = 0.4; w.connect(wa).connect(am.gain); w.start(); srcs.push(w);
        const n = ctx.createBufferSource(); n.buffer = shared.noise; n.loop = true; n.connect(am); n.start(); srcs.push(n);
      }
      amb = { g, srcs };
    };

    // ---------- adaptive music: 4 vertical layers on a lookahead scheduler ----------
    // Am F C G at 96 BPM, or aligned recorded stems on the same four gain buses.
    const music = { on: false, step: 0, next: 0, timer: null, layers: null, level: 0, sources: [] };
    // External score players share the kit's music level, ducking, mute and limiter.
    music.input = () => {
      if (!unlocked) return null;
      build();
      return nodes.music;
    };
    const layerNames = ['pad', 'bass', 'pulse', 'lead'];
    const phaseIntensity = new Map(Object.entries(opts.phaseIntensity || {}));
    const ceremonies = new Set();
    const clamp = (n) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
    function holdGain(p, at) {
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(at);
      else {
        const current = p.value;
        p.cancelScheduledValues(at);
        p.setValueAtTime(current, at);
      }
    }
    const CHORDS = [[NOTE.A3, NOTE.C4, NOTE.E4], [NOTE.F2 * 2, NOTE.A3, NOTE.C4], [NOTE.C3 * 2, NOTE.E4, NOTE.G4], [NOTE.G2 * 2, NOTE.B4 / 2, NOTE.D4]];
    const BASS = [NOTE.A2, NOTE.F2, NOTE.C3, NOTE.G2];
    const LEAD = [NOTE.E5, NOTE.C5, NOTE.G5, NOTE.B4, NOTE.A4 * 2, NOTE.E5, NOTE.C5, NOTE.G4 * 2];
    const BEAT = 60 / 96;
    function scheduleStep(t, step) {
      const bar = Math.floor(step / 8) % 4, eighth = step % 8, L = music.layers;
      if (eighth === 0) CHORDS[bar].forEach((f) => { // pad: 4 beats, slow attack
        const g = gain(ctx, 0, L.pad); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(db(-20), t + 0.4);
        g.gain.setValueAtTime(db(-20), t + BEAT * 3.4); g.gain.linearRampToValueAtTime(0, t + BEAT * 4);
        osc(ctx, 'triangle', f, t, t + BEAT * 4, filter(ctx, 'lowpass', 1200, 0.5, g));
      });
      if (eighth % 4 === 0) { const g = gain(ctx, 0, L.bass); env(g, t, { a: 0.01, peak: db(-12), d: BEAT * 1.6 }); osc(ctx, 'sine', BASS[bar], t, t + BEAT * 1.7, g); }
      if (eighth % 2 === 1) { const g = gain(ctx, 0, L.pulse); env(g, t, { a: 0.001, peak: db(-22), d: 0.05 }); noise(ctx, shared.noise, t, t + 0.06, filter(ctx, 'highpass', 6000, 0.7, g)); }
      if (eighth === 0 || eighth === 3 || eighth === 6) { const g = gain(ctx, 0, L.lead); env(g, t, { a: 0.01, peak: db(-20), d: BEAT * 0.9 }); osc(ctx, 'triangle', LEAD[(bar * 2 + (eighth > 3 ? 1 : 0)) % 8], t, t + BEAT, g); }
    }
    // Two-clock lookahead scheduler: a 25 ms timer schedules every
    // eighth note that falls in the next 100 ms on the audio clock.
    music.scheduleUntil = (until) => {
      if (!music.on || music.sources.length) return;
      const skipped = Math.max(0, Math.ceil((ctx.currentTime - music.next) / (BEAT / 2)));
      music.step += skipped;
      music.next += skipped * BEAT / 2;
      while (music.next < until) { scheduleStep(music.next, music.step); music.step++; music.next += BEAT / 2; }
    };
    function tick() {
      if (ctx.state === 'running') music.scheduleUntil(ctx.currentTime + 0.1);
      music.timer = setTimeout(tick, 25);
    }
    // Supply aligned, decoded buffers keyed by layer, or pre-schedule synthesis with `until`.
    music.start = (o = {}) => {
      if (!unlocked || music.on) return;
      const stems = o.stems && Object.entries(o.stems);
      if (stems) {
        const pad = o.stems.pad;
        if (!(pad instanceof root.AudioBuffer) || stems.some(([key, b]) => !layerNames.includes(key)
          || !(b instanceof root.AudioBuffer) || b.length !== pad.length || b.sampleRate !== pad.sampleRate)) {
          throw new Error('Music stems need a pad and matching decoded frame counts and sample rates');
        }
      }
      build();
      music.layers = Object.fromEntries(layerNames.map((k) => [k, gain(ctx, 0, nodes.music)]));
      music.on = true; music.next = ctx.currentTime + 0.05; music.step = 0;
      applyLayers(music.level);
      if (stems) {
        music.sources = stems.map(([k, buffer]) => {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(music.layers[k]);
          source.start(music.next);
          return source;
        });
      } else if (o.until) music.scheduleUntil(o.until); else tick();
    };
    music.stop = () => {
      if (!music.on) return;
      music.on = false;
      clearTimeout(music.timer);
      const at = ctx.currentTime;
      for (const layer of Object.values(music.layers)) {
        holdGain(layer.gain, at);
        layer.gain.linearRampToValueAtTime(0, at + 0.15);
      }
      for (const source of music.sources) source.stop(at + 0.15);
      music.sources = [];
      music.layers = null;
    };
    function applyLayers(level) {
      const targets = { pad: 1, bass: clamp(level * 4), pulse: clamp((level - 0.25) * 4), lead: clamp((level - 0.5) * 4) };
      for (const k of layerNames) {
        const p = music.layers[k].gain, at = ctx.currentTime;
        holdGain(p, at);
        p.setTargetAtTime(targets[k], at, 0.6);
      }
    }
    music.intensity = (x) => {
      const level = clamp(x);
      if (music.level === level) return;
      music.level = level;
      if (music.on) applyLayers(level);
    };
    music.update = (phase, tension = 0) => {
      const floor = clamp(phaseIntensity.get(phase));
      music.intensity(floor + (1 - floor) * clamp(tension));
    };
    // Stable ids belong to staged view events. Call resetCeremonies() at episode reset.
    music.ceremony = (id, { cue = 'success', ...options } = {}) => {
      if (ceremonies.has(id)) return false;
      const { played } = playCue(cue, { ...options, bus: 'stinger' }, id);
      if (played) ceremonies.add(id);
      return played;
    };
    music.resetCeremonies = () => ceremonies.clear();
    api.music = music;
    api.recipes = Object.keys(R);
    return api;
  }

  root.GAAudio = { create, recipes: R, captions: CAPTIONS, NOTE };
})(typeof window !== 'undefined' ? window : globalThis);
