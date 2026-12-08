(() => {
  // Transfer Float32 PCM without quantizing it before measurement.
  const encodePcm = samples => {
    const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
    if (bytes.toBase64) return bytes.toBase64();
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  };

  const rate = 48000;
  const offline = seconds => new OfflineAudioContext(2, Math.round(rate * seconds), rate);
  const channels = buffer => [buffer.getChannelData(0), buffer.getChannelData(1)];
  const renders = new Map();
  async function bounce(seconds, mix, options) {
    const context = offline(seconds);
    mix(GAAudio.create({ context, ...options }));
    return channels(await context.startRendering()).map(encodePcm);
  }

  // Playwright invokes these commands after the trusted first click.
  globalThis.__gaAudioCheck = {
    probe: () => window.__GA_AUDIO_PROBE__,
    now: () => performance.now(),
    hasApi: () => !!window.__GA__?.legalActions,
    state: (snapshot) => ({
      status: __GA__.status(),
      acts: __GA__.legalActions().map(({ id }) => id),
      snapshot: snapshot && __GA__.status() === 'playing' ? __GA__.snapshot?.() : undefined,
    }),
    restore: ({ id, snapshot }) => {
      if (typeof __GA__.restore !== 'function') return false;
      __GA__.restore(snapshot);
      return __GA__.status() === 'playing' && __GA__.legalActions().some(action => action.id === id)
        && JSON.stringify(__GA__.snapshot()) === JSON.stringify(snapshot);
    },
    muteControl: el => ({
      tag: el.tagName, tab: el.tabIndex, pressed: el.getAttribute('aria-pressed'), checked: el.checked,
      label: el.getAttribute('aria-label') || el.textContent.trim(),
    }),
    async visibility(hidden) {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(resolve => setTimeout(resolve, 400));
      return __GA_AUDIO_PROBE__.contexts.map(context => context.states.at(-1)[1]);
    },
    rate: () => __GA_AUDIO_PROBE__.contexts[0]?.sampleRate || 0,
    reset: (seed) => { __GA__.reset(seed); },
    capture(recording) {
      const probe = __GA_AUDIO_PROBE__;
      if (recording) {
        __GA__.reset(7);
        probe.rec = {};
      }
      probe.recording = recording;
      if (!recording) return Object.entries(probe.rec).map(([id, tracks]) => ({
        sampleRate: probe.contexts[id].sampleRate, channels: tracks.map(blocks => blocks.map(encodePcm)),
      }));
    },
    evidence: (...fields) => ({
      ...Object.fromEntries(fields.map(key => [key, __GA_AUDIO_PROBE__[key]])),
      phase: window.__GA__?.phase?.(), status: window.__GA__?.status?.(),
    }),
    musicReady: () => typeof window.__GA__?.phase === 'function',
    musicSettled: id => {
      const cue = __GA_AUDIO_PROBE__.musicCues.at(-1);
      const ramp = cue?.gain.find(event => event.key === 'linearRampToValueAtTime' && event.value === 1);
      return cue?.id === id && ramp && cue.sampledAt >= ramp.at + 0.05;
    },
    recipes: () => GAAudio.create({ context: offline(1) }).recipes,
    kit(name, kind) {
      const session = kind === 'session', seconds = session ? 60 : kind === 'recipe' ? 2 : 20;
      return bounce(seconds, audio => {
        if (session || kind === 'ambience') audio.ambience('murmur');
        if (session || kind === 'music') {
          audio.music.intensity(session ? .5 : 1);
          audio.music.start({ until: seconds });
        }
        if (kind === 'recipe') audio.play(name, { vary: false });
        if (!session) return;
        const answers = ['coin', 'spend', 'coin', 'thud', 'whoosh', 'coin', 'warn', 'deny'];
        for (let at = 1; at < seconds - 2; at += 2) {
          audio.play('tick', { at, vary: false });
          audio.play(answers[(at - 1) / 2 % answers.length], { at: at + .25, vary: false });
        }
        audio.play('success', { at: 30 });
        audio.play('failure', { at: 58 });
      }, { storageKey: 'measure-' + name });
    },
    async pack(mode, id, cue, gainDb) {
      const [{ moods }, { composeMood }, { createMoodPlayer, loadEffects, playEffect }] =
        await Promise.all([import('../moods.mjs'), import('../compose.mjs'), import('../player.mjs')]);
      const mix = (seconds, play, reduced) => bounce(seconds, play, { persist: false, reduced });
      if (!renders.has(id)) renders.set(id, (async () => {
        const sourceList = await fetch('../sources.json').then(response => response.json());
        const score = await composeMood(Tone, moods[id], rate);
        const audio = GAAudio.create({ context: offline(1), persist: false });
        const { buffers, missing } = await loadEffects(audio, sourceList.moods[id]);
        if (missing.length) throw new Error(`Missing ${id} effects: ${missing.join(', ')}`);
        return { score, buffers };
      })());
      const { score, buffers } = await renders.get(id);
      const player = (audio, options) => createMoodPlayer(audio, id, score, options);
      const effect = (audio, name, at, options) => playEffect(audio, id, buffers, name, { at, vary: false, ...options });
      if (mode === 'metadata') {
        const first = Math.round(score.loopStart * rate), last = Math.round(score.loopEnd * rate) - 1;
        return {
          effects: Object.keys(buffers), stingers: Object.keys(score.stingers),
          sections: { intro: score.loopStart, loop: score.loopEnd - score.loopStart, outro: score.end - score.loopEnd },
          seam: Object.values(score.stems).flatMap(buffer => channels(buffer).map(x => [x[first], x[last]])),
        };
      }
      const gain = gainDb == null ? undefined : { gainDb };
      if (mode === 'effect') return mix(2.5, audio => effect(audio, cue, .1, gain));
      if (mode === 'stinger') return mix(2, audio => player(audio).stinger(cue, cue, .1, gain));
      function playBed(audio, level, options) {
        const bed = player(audio, options);
        bed.intensity(level);
        bed.start(.1);
      }
      if (mode === 'bed') return mix(gain ? 22 : 24, audio => playBed(audio, .35, gain));
      if (mode === 'session') return mix(60, audio => {
        const scorePlayer = player(audio);
        scorePlayer.start(.1);
        const actions = ['contact', 'confirm', 'contact', 'select', 'blocked',
          'contact', 'confirm', 'contact', 'contact', 'blocked'];
        for (let i = 0; i < 23; i++) effect(audio, actions[i % actions.length], 2 + 2.35 * i);
        scorePlayer.intensity(.52, 13);
        scorePlayer.stinger('level-up', 'progress-1', 19);
        scorePlayer.intensity(.93, 28);
        scorePlayer.stinger('level-up', 'progress-2', 36.5);
        scorePlayer.intensity(.41, 46);
        scorePlayer.finish('win', 'result', 52.5);
      });
      if (mode === 'reducedBlocked') return mix(2, audio => effect(audio, 'blocked', .12), true);
      if (mode === 'reducedSelect') return mix(1.4, audio => {
        playBed(audio, 1);
        effect(audio, 'select', .3);
      }, true);
      if (mode === 'mute') return mix(1.4, audio => {
        audio.setMuted(true);
        effect(audio, 'contact', .12);
      });
      if (mode === 'auditions') return mix(19, audio => {
        const scorePlayer = player(audio);
        ['select', 'confirm', 'blocked', 'contact'].forEach((key, i) => effect(audio, key, .2 + i * 1.4));
        ['win', 'lose', 'level-up'].forEach((key, i) => scorePlayer.stinger(key, key, 6 + i * 2.5));
        scorePlayer.intensity(.82);
        scorePlayer.start(13.5);
      });
      throw new Error(`Unknown pack render: ${mode}`);
    },
    async takes(takes, extra = []) {
      const { cues } = await import('/recipes.mjs');
      const { renderCue, captionFor, sampleRate } = await import('/physical-sfx.mjs');
      takes ??= Object.entries(cues).flatMap(([id, cue]) => cue.takes.map((_, take) => ({ id, take, scene: {} })));
      return {
        sampleRate, cues,
        takes: [...takes, ...extra].map(({ id, take, scene }) => ({
          id, take, scene, channels: renderCue(id, take, scene).map(encodePcm),
          captions: { en: captionFor(id, scene), 'zh-CN': captionFor(id, { ...scene, locale: 'zh-CN' }) },
        })),
      };
    },
    async grid(grid, rate) {
      const { scoreGrid } = await import('/ga-score.mjs');
      try { return { grid: scoreGrid(grid ?? {}, rate) }; }
      catch (error) { return { problem: error.message }; }
    },
  };
})();
