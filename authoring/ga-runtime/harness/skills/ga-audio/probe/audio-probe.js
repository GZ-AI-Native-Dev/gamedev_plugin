// Browser init script. Install before navigation to observe trusted input, Web Audio,
// media play calls and destination levels via window.__GA_AUDIO_PROBE__.
(function () {
  if (window.__GA_AUDIO_PROBE__) return;
  const now = () => performance.now();
  const active = () => !!(navigator.userActivation && navigator.userActivation.hasBeenActive);
  const P = (window.__GA_AUDIO_PROBE__ = {
    contexts: [], starts: [], media: [], inputs: [], levels: [], stingers: [], musicCues: [],
    recording: false, rec: {},
  });
  const realtime = (ctx) => !(window.OfflineAudioContext && ctx instanceof OfflineAudioContext);
  function keep(rows, row, max, trim = 1) {
    rows.push(row);
    if (rows.length > max) rows.splice(0, trim);
  }

  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Orig = window[name];
    if (!Orig) continue;
    const Wrapped = function (...args) {
      const ctx = new Orig(...args);
      const rec = { id: P.contexts.length, sampleRate: ctx.sampleRate, created: now(), activeAtCreate: active(),
        baseLatency: ctx.baseLatency || 0, outputLatency: ctx.outputLatency || 0, states: [[now(), ctx.state, active()]] };
      P.contexts.push(rec);
      ctx.__gaId = rec.id;
      ctx.addEventListener('statechange', () => {
        rec.states.push([now(), ctx.state, active()]);
        rec.outputLatency = ctx.outputLatency || rec.outputLatency;
      });
      return ctx;
    };
    Wrapped.prototype = Orig.prototype;
    Object.setPrototypeOf(Wrapped, Orig);
    window[name] = Wrapped;
  }

  const scoreSources = new WeakMap();
  const scoreGains = new WeakMap();
  // AudioBufferSourceNode declares its own start(when, offset, duration).
  for (const type of [window.AudioScheduledSourceNode, window.AudioBufferSourceNode]) {
    const prototype = type?.prototype;
    if (!prototype || !Object.hasOwn(prototype, 'start')) continue;
    const { start, stop } = prototype;
    prototype.start = function (when = 0, ...rest) {
      if (realtime(this.context)) {
        const c = this.context;
        keep(P.starts, { t: now(), ctx: c.__gaId, when, now: c.currentTime, kind: this.constructor.name,
          latency: (c.baseLatency || 0) + (c.outputLatency || 0) }, 20000, 10000);
      }
      const result = start.call(this, when, ...rest);
      scoreSources.get(this)?.starts.push({ when, offset: rest[0] ?? 0, loop: this.loop,
        duration: this.buffer?.duration });
      return result;
    };
    if (Object.hasOwn(prototype, 'stop')) prototype.stop = function (when = 0) {
      const result = stop.call(this, when);
      scoreSources.get(this)?.stops.push(when || this.context.currentTime);
      return result;
    };
  }
  for (const key of ['setValueAtTime', 'linearRampToValueAtTime']) {
    const method = AudioParam.prototype[key];
    AudioParam.prototype[key] = function (value, at) {
      const result = method.call(this, value, at);
      scoreGains.get(this)?.push({ key, value, at });
      return result;
    };
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) {
    P.media.push({ t: now(), src: this.currentSrc || this.src, muted: this.muted, volume: this.volume });
    return play.apply(this, a);
  };

  for (const type of ['pointerdown', 'keydown', 'click', 'touchend']) {
    window.addEventListener(type, (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-ga-action]') : null;
      P.inputs.push({ t: now(), type, trusted: e.isTrusted, action: el ? el.getAttribute('data-ga-action') : null });
    }, true);
  }

  // Every connection to a realtime destination also feeds the corresponding mix tap.
  const connect = AudioNode.prototype.connect, disconnect = AudioNode.prototype.disconnect;
  const seen = new Set();
  function meters(node) {
    const ctx = node.context, split = ctx.createChannelSplitter(2);
    connect.call(node, split);
    const channels = [0, 1].map((index) => {
      const analyser = ctx.createAnalyser();
      connect.call(split, analyser, index);
      return { analyser, data: new Float32Array(analyser.fftSize) };
    });
    return { channels, split };
  }
  function peakOf(channels) {
    let peak = 0;
    for (const { analyser, data } of channels) {
      analyser.getFloatTimeDomainData(data);
      for (const v of data) peak = Math.max(peak, Math.abs(v));
    }
    return peak ? 20 * Math.log10(peak) : -200;
  }
  const pendingStingers = new Set();
  const playingCues = new Set();
  // Registration identifies score nodes. Start times, gain ramps and PCM come from Web Audio.
  P.observeMusicCue = (id, node, sources) => {
    const ctx = node.context;
    if (!realtime(ctx) || !sources.length) return;
    const record = { id, ctx: ctx.__gaId, sources: sources.map(() => ({ starts: [], stops: [] })),
      gain: [], peakDb: -200 };
    keep(P.musicCues, record, 1000);
    scoreGains.set(node.gain, record.gain);
    sources.forEach((source, i) => scoreSources.set(source, record.sources[i]));
    const meter = meters(node);
    const tap = { ctx, record, ...meter };
    playingCues.add(tap);
    sources[0].addEventListener('ended', () => {
      try { disconnect.call(node, meter.split); } catch { /* bank already disconnected */ }
      playingCues.delete(tap);
    }, { once: true });
  };
  // Measure each routed cue on its own gain, before the mix. Ordinary SFX cannot satisfy A8.
  P.observeStinger = (id, node, when, end) => {
    const ctx = node.context;
    if (!realtime(ctx)) return;
    const t = now();
    const delayMs = Math.max(0, when - ctx.currentTime) * 1000;
    const record = { id, t, scheduledAt: t + delayMs + (ctx.baseLatency + (ctx.outputLatency || 0)) * 1000,
      peakDb: -200, audibleAt: null };
    keep(P.stingers, record, 1000);
    pendingStingers.add({ record, ctx, when, end: Math.min(end, when + 0.4) + 0.05, ...meters(node), node });
  };
  function tapOf(ctx) {
    if (ctx.__gaTap) return ctx.__gaTap;
    seen.add(ctx);
    const sum = ctx.createGain();
    if (ctx.createScriptProcessor) { // recorder for loudness metering (only stores while P.recording)
      const sp = ctx.createScriptProcessor(4096, 2, 2), sink = ctx.createGain();
      sink.gain.value = 0;
      sp.onaudioprocess = (e) => {
        if (!P.recording) return;
        const channels = P.rec[ctx.__gaId] ??= [[], []];
        for (let c = 0; c < 2; c++) channels[c].push(new Float32Array(e.inputBuffer.getChannelData(c)));
      };
      connect.call(sum, sp); connect.call(sp, sink); connect.call(sink, ctx.destination);
    }
    ctx.__gaTap = { sum, ...meters(sum) };
    return ctx.__gaTap;
  }
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode && realtime(dest.context)) connect.call(this, tapOf(dest.context).sum, rest[0] ?? 0, 0);
    return connect.call(this, dest, ...rest);
  };
  AudioNode.prototype.disconnect = function (...args) {
    const ctx = this.context;
    if (ctx && ctx.__gaTap && (args.length === 0 || args[0] instanceof AudioDestinationNode)) {
      try { disconnect.call(this, ctx.__gaTap.sum); } catch { /* was not tapped */ }
    }
    return disconnect.apply(this, args);
  };
  // Sample the level of every tapped context every 20 ms.
  setInterval(() => {
    if (P.activationAt === undefined && active()) P.activationAt = now(); // self-check for the harness
    const running = [...seen].filter(ctx => ctx.__gaTap && ctx.state === 'running');
    if (running.length) {
      const peak = running.reduce((max, ctx) => Math.max(max, peakOf(ctx.__gaTap.channels)), -200);
      keep(P.levels, [now(), peak], 60000, 30000);
    }
    for (const { ctx, record, channels } of playingCues) {
      if (ctx.state === 'running') {
        record.sampledAt = ctx.currentTime;
        record.peakDb = Math.max(record.peakDb, peakOf(channels));
      }
    }
    for (const cue of pendingStingers) {
      if (cue.ctx.currentTime >= cue.end || cue.ctx.state === 'closed') {
        disconnect.call(cue.node, cue.split);
        pendingStingers.delete(cue);
      } else if (cue.ctx.state === 'running' && cue.ctx.currentTime >= cue.when) {
        const peakDb = peakOf(cue.channels);
        cue.record.peakDb = Math.max(cue.record.peakDb, peakDb);
        if (peakDb > -50 && cue.record.audibleAt === null) cue.record.audibleAt = now();
      }
    }
  }, 20);
})();
