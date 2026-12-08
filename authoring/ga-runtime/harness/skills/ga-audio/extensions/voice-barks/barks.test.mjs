import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createBarks, kitVoice } from './barks.mjs';
import { actions, advance, barkFor } from './press.mjs';

const catalog = JSON.parse(await readFile(new URL('./lines.json', import.meta.url), 'utf8'));
const mixerPath = new URL('../../kit/ga-audio.js', import.meta.url);

function fakeClock() {
  let ms = 0;
  const timers = new Map();
  return {
    now: () => ms,
    after(delay, run) {
      const id = Symbol();
      timers.set(id, { at: ms + delay, run });
      return id;
    },
    cancel: (timer) => timers.delete(timer),
    advance(delay) {
      const until = ms + delay;
      while (timers.size) {
        const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (timer.at > until) break;
        ms = timer.at;
        timers.delete(id);
        timer.run();
      }
      ms = until;
    },
  };
}

function fixture({ voiced = true, ...options } = {}) {
  const clock = fakeClock();
  const events = [];
  const played = [];
  const stopped = [];
  let caption = null;
  const barks = createBarks({
    catalog, clock, trace: (e) => events.push(e),
    render(item) { caption = item; },
    playVoice(item) {
      if (!voiced) return null;
      const at = clock.now() / 1000;
      played.push(item);
      return { at, end: at + 1, stop() { stopped.push(item.lineId); return clock.now() / 1000; } };
    },
    ...options,
  });
  return { barks, clock, events, played, stopped, read: () => caption };
}

test('two actors have each beat in both locales with readable subtitles and pending take metadata', () => {
  assert.deepEqual(catalog.locales, ['zh-CN', 'en']);
  const entries = Object.entries(catalog.lines);
  assert.equal(entries.length, 8);
  for (const actor of ['liang', 'qing']) {
    assert.deepEqual(
      entries.filter(([, entry]) => entry.actor === actor).map(([, entry]) => entry.beat).sort(),
      ['ending', 'normal', 'reaction', 'tension'],
    );
  }
  for (const [id, line] of entries) {
    assert.ok(id.startsWith(line.actor + '.'));
    assert.ok(line.sceneCue && line.direction);
    assert.deepEqual(Object.keys(line.locales), catalog.locales);
    for (const [locale, { spoken, caption, captionMs, recording }] of Object.entries(line.locales)) {
      const speed = locale === 'en' ? 20 : 9;
      assert.ok(spoken && caption && [...caption].length <= 40, id);
      assert.ok(captionMs >= Math.max(1500, [...caption].length / speed * 1000), id);
      assert.ok(catalog.actors[line.actor].names[locale]);
      assert.equal(recording.revision, 1);
      assert.ok(recording.targetMs <= captionMs);
      assert.equal(recording.file, null);
      assert.deepEqual(recording.consent, { status: 'pending', recordId: null });
      assert.deepEqual(recording.licence, { id: null, redistributable: false });
    }
  }
});

test('re-render and cooldown never re-announce a line or restart its take', () => {
  const { barks, clock, events, played, read } = fixture();
  assert.ok(barks.cue('liang.ready', 'e1'));
  clock.advance(100);
  assert.equal(barks.cue('liang.ready', 'e1'), false);
  assert.equal(barks.cue('liang.ready', 'e2'), false);
  assert.equal(played.length, 1);
  clock.advance(1500);
  assert.equal(read(), null);
  clock.advance(600);
  assert.equal(barks.cue('liang.ready', 'e2'), false);
  assert.ok(barks.cue('liang.ready', 'e3'));
  assert.equal(played.length, 2);
  assert.deepEqual(events.filter((e) => e.type === 'cue-drop').map((e) => e.reason),
    ['duplicate', 'cooldown', 'duplicate']);
});

test('a higher-priority bark replaces the active caption and voice, and busy barks never queue', () => {
  const { barks, clock, played, stopped, read } = fixture();
  assert.ok(barks.cue('qing.ready', 'e1'));
  clock.advance(150);
  assert.ok(barks.cue('liang.hold', 'e2'));
  assert.equal(barks.cue('qing.ink', 'e3'), false);
  assert.equal(barks.cue('liang.ready', 'e4'), false);
  assert.equal(read().speaker, '梁禾');
  assert.deepEqual(stopped, ['qing.ready']);
  assert.deepEqual(played.map((e) => e.lineId), ['qing.ready', 'liang.hold']);
  clock.advance(1450);
  assert.equal(read().eventId, 'e2');
  clock.advance(350);
  assert.equal(read(), null);
  assert.equal(played.length, 2);
});

test('cancel clears voice and caption, retries can reuse occurrence IDs, and stale timers stay cleared', () => {
  const { barks, clock, stopped, read } = fixture();
  barks.cue('liang.ready', 'e1');
  clock.advance(400);
  barks.cancel('skip');
  barks.cancel('skip');
  assert.equal(read(), null);
  assert.deepEqual(stopped, ['liang.ready']);
  barks.reset();
  assert.ok(barks.cue('liang.ready', 'e1'));
  clock.advance(1200);
  assert.equal(read().eventId, 'e1');
  clock.advance(400);
  assert.equal(read(), null);
});

test('a live language switch translates the same cue, stops speech, and gives a full target read window', () => {
  const { barks, clock, read, played, stopped } = fixture();
  const state = advance(advance('ready', 'check'), 'check');
  barks.cue(barkFor(state), 'e1');
  clock.advance(700);
  assert.ok(barks.setLocale('en'));
  assert.equal(read().eventId, 'e1');
  assert.equal(read().locale, 'en');
  assert.equal(read().text, "Hold! Ink's past the guide mark!");
  assert.deepEqual(actions(state), ['blot', 'press']);
  assert.equal(advance(state, 'blot'), 'blotted');
  assert.equal(advance(state, 'press'), 'smudged');
  assert.deepEqual(stopped, ['liang.hold']);
  assert.equal(played.length, 1);
  assert.equal(barks.setLocale('en'), false);
  assert.equal(barks.setLocale('fr'), false);
  clock.advance(2099);
  assert.equal(read().locale, 'en');
  clock.advance(1);
  assert.equal(read(), null);
  assert.ok(barks.cue('qing.smudged', 'e2'));
  assert.equal(played.at(-1).locale, 'en');
});

test('mute stops audio and preserves the active caption; playback failure still leaves a usable caption', () => {
  const { barks, read, stopped } = fixture();
  barks.cue('liang.hold', 'e1');
  barks.silence();
  assert.deepEqual(stopped, ['liang.hold']);
  assert.equal(read().lineId, 'liang.hold');

  const failed = fixture({ playVoice() { throw new Error('decode failed'); } });
  assert.equal(failed.barks.cue('qing.ink', 'e2'), true);
  assert.equal(failed.read().lineId, 'qing.ink');
  assert.ok(failed.events.some((event) => event.type === 'voice-error'));
});

test('the caption-only press fixture preserves both legal decisions and results in both locales', () => {
  for (const locale of catalog.locales) {
    for (const [moves, outcome] of [
      [['hold', 'check', 'blot', 'check', 'press'], 'finished'],
      [['check', 'check', 'press'], 'smudged'],
    ]) {
      const { barks, read, played, clock } = fixture({ locale, voiced: false });
      let state = 'ready';
      const history = [];
      moves.forEach((action, index) => {
        assert.ok(actions(state).includes(action));
        state = advance(state, action);
        assert.ok(barks.cue(barkFor(state), String(index)));
        assert.equal(read().locale, locale);
        history.push(read().lineId);
        clock.advance(2500);
      });
      assert.equal(state, outcome);
      assert.equal(history.at(-1), barkFor(outcome));
      assert.deepEqual(actions(state), []);
      assert.equal(played.length, 0);
    }
  }
});

test('the live legacy kit falls back to subtitles without unlocking or queuing a cue', async () => {
  const context = {};
  runInNewContext(await readFile(mixerPath, 'utf8'), context);
  const audio = context.GAAudio.create({ persist: false });
  const { barks, read, events } = fixture({ playVoice: kitVoice(audio) });
  barks.cue('qing.ink', 'e1');
  assert.equal(audio.context(), null);
  assert.equal(audio.log.length, 0);
  assert.equal(read().speaker, '许青');
  assert.ok(events.some((event) => event.type === 'caption-only'));
});

test('voice adapter requires approved takes, permits explicit test buffers, and respects voice and master controls', () => {
  const buffer = { duration: 1 };
  let mute = false;
  let state = 'running';
  const volumes = { voice: 0.8, master: 0.9 };
  const calls = [];
  const audio = {
    context: () => ({ state }),
    muted: () => mute,
    volumes: () => volumes,
    playVoice(id, options) {
      calls.push([id, options]);
      return { at: 0, end: 1, stop() {} };
    },
  };
  const getBuffer = () => buffer;
  const normal = kitVoice(audio, { getBuffer });
  const take = { lineId: 'liang.ready', locale: 'en', recording: catalog.lines['liang.ready'].locales.en.recording };
  assert.equal(normal(take), null);
  const demo = kitVoice(audio, { demoBuffer: () => buffer });
  assert.equal(demo(take).mode, 'synthetic-test');
  const recorded = {
    ...take,
    recording: {
      file: 'voice/liang-ready.en.opus', performer: 'fixture-credit',
      consent: { status: 'approved', recordId: 'fixture-consent' },
      licence: { id: 'fixture-licence', redistributable: true },
    },
  };
  assert.equal(normal(recorded).mode, 'recorded');
  assert.deepEqual(calls, Array(2).fill(['bark/liang.ready/en', { buffer, caption: '' }]));
  state = 'suspended';
  assert.equal(normal(recorded), null);
  state = 'running';
  mute = true;
  assert.equal(normal(recorded), null);
  mute = false;
  volumes.voice = 0;
  assert.equal(normal(recorded), null);
  volumes.voice = 0.8;
  volumes.master = 0;
  assert.equal(normal(recorded), null);
  assert.equal(calls.length, 2);
});

function instrumentedAudioContext() {
  class Param {
    value = 0;
    events = [];
    setValueAtTime(v, t) { this.events.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); }
    cancelScheduledValues(t) { this.events = this.events.filter((event) => event[2] < t); }
  }
  const gains = [];
  const sources = [];
  return {
    gains, sources, currentTime: 1, state: 'running', sampleRate: 8000, destination: {},
    createBuffer: (_channels, frames) => ({ getChannelData: () => new Float32Array(frames) }),
    createGain() {
      const node = { gain: new Param(), connect() {}, disconnect() {} };
      gains.push(node);
      return node;
    },
    createDynamicsCompressor: () => ({
      threshold: new Param(), knee: new Param(), ratio: new Param(),
      attack: new Param(), release: new Param(), connect() {},
    }),
    createBufferSource() {
      const node = {
        playbackRate: new Param(), connect() {}, disconnect() {},
        start(t) { this.started = t; }, stop(t) { this.stopped = t; },
      };
      sources.push(node);
      return node;
    },
  };
}

const proposedMixer = process.env.GA_KIT_F23_PROPOSED_MIXER;
test('the proposed mixer schedules exclusive voice stops and releases only the voice duck', {
  skip: !proposedMixer,
}, async () => {
  const sandbox = {};
  runInNewContext(await readFile(proposedMixer, 'utf8'), sandbox);
  const context = instrumentedAudioContext();
  const buffer = { duration: 1 };
  const audio = sandbox.GAAudio.create({ context, persist: false });

  const first = audio.playVoice('first', { buffer });
  assert.equal(first.at, 1);
  assert.equal(first.end, 2);
  // Graph creates trim, output, master, voice duck and stinger duck in that order.
  const [, , , voiceDuck, stingerDuck] = context.gains;
  assert.deepEqual(voiceDuck.gain.events.map(([type]) => type), ['set', 'ramp', 'set', 'ramp']);
  assert.equal(voiceDuck.gain.events[1][1], 10 ** (-7 / 20));
  assert.equal(voiceDuck.gain.events.at(-1)[2], 2.32);
  assert.equal(audio.playVoice('first', { buffer }), null);
  assert.equal(context.sources[0].stopped, undefined);
  assert.ok(audio.music.ceremony('impact', { buffer }));
  const stingerAutomation = structuredClone(stingerDuck.gain.events);

  context.currentTime = 1.2;
  const next = audio.playVoice('second', { buffer });
  assert.equal(context.sources[0].stopped, next.at);
  assert.equal(next.at, 1.212);
  assert.equal(context.sources[2].started, next.at);
  const replacementAutomation = structuredClone(voiceDuck.gain.events);
  context.sources[0].onended();
  assert.equal(first.stop(), 1.212);
  assert.deepEqual(voiceDuck.gain.events, replacementAutomation);
  assert.deepEqual(stingerDuck.gain.events, stingerAutomation);

  context.currentTime = 1.5;
  assert.equal(next.stop(), 1.512);
  assert.deepEqual(voiceDuck.gain.events.at(-1), ['ramp', 1, 1.82]);
  assert.deepEqual(stingerDuck.gain.events, stingerAutomation);
  audio.setMuted(true);
  assert.equal(audio.playVoice('muted', { buffer }), null);
  audio.setMuted(false);
  context.state = 'suspended';
  assert.equal(audio.playVoice('suspended', { buffer }), null);
  assert.equal(context.sources.length, 3);

  context.state = 'running';
  context.currentTime = 2;
  const { barks, read } = fixture({ playVoice: kitVoice(audio, { demoBuffer: () => buffer }) });
  assert.ok(barks.cue('liang.ready', 'e1'));
  assert.equal(context.sources[3].started, 2);
  context.currentTime = 2.2;
  assert.ok(barks.setLocale('en'));
  assert.equal(read().locale, 'en');
  assert.equal(context.sources[3].stopped, 2.212);
  assert.equal(context.sources.length, 4);
});
