import assert from 'node:assert/strict';
import test from 'node:test';
import { createRecorder, eraseLocalSession, LIMITS, localSessions, parseSession, summarizeSession } from '../lib/telemetry.mjs';

function lab() {
  let now = 0;
  let sample;
  let storageReads = 0;
  const data = new Map();
  const root = new EventTarget();
  root.contains = () => false;
  const document = new EventTarget();
  document.hidden = false;
  const win = Object.assign(new EventTarget(), {
    document, innerWidth: 1280, innerHeight: 800,
    crypto: globalThis.crypto,
    performance: { now: () => now },
    setInterval: (handler) => { sample = handler; return 1; },
    clearInterval: () => { sample = undefined; },
  });
  Object.defineProperty(win, 'localStorage', { get() {
    storageReads++;
    return {
      length: data.size,
      key: (index) => [...data.keys()][index],
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    };
  } });
  const newRecorder = () => createRecorder({
    game: 'test-build', build: 'abc123', locale: 'en', source: 'scripted',
    steps: ['opening', 'play', 'result'], actions: ['try', 'choose'], root, win,
  });
  return { root, win, data, newRecorder, at: (t) => { now = t; }, poll: () => sample?.(),
    storageReads: () => storageReads,
    hide: (hidden) => {
      document.hidden = hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    } };
}

test('consent is explicit, memory-only by default, and discard clears the recording', () => {
  const env = lab();
  const recorder = env.newRecorder();
  assert.equal(recorder.start({ consent: 'yes', recover: true }), false);
  recorder.action('try', 'failed');
  assert.equal(recorder.read(), undefined);
  assert.equal(env.storageReads(), 0);
  assert.equal(recorder.start({ consent: true }), true);
  assert.equal(recorder.start({ consent: true }), false);
  recorder.action('private-input', 'failed');
  recorder.action('try', 'user-supplied-text');
  recorder.step('opening');
  recorder.step('opening');
  recorder.frame('opening');
  recorder.frame('opening');
  recorder.frame('https://example.invalid/screenshot');
  assert.deepEqual(recorder.read().events.map((event) => event.type), ['view', 'visible', 'step', 'frame']);
  env.at(700);
  assert.equal(recorder.finish('quit').end, 'quit');
  env.at(1000);
  recorder.action('try', 'accepted');
  assert.equal(recorder.read().durationMs, 700);
  assert.equal(env.storageReads(), 0);
  assert.equal(recorder.discard(), true);
  assert.equal(recorder.read(), undefined);
});

test('recovery saves independent JSON drafts, records a page departure, and can erase one session', () => {
  const env = lab();
  const one = env.newRecorder();
  assert.equal(one.start({ consent: true, recover: true }), true);
  assert.equal(one.recoveryStatus(), 'local');
  env.at(2200);
  one.action('try', 'accepted');
  env.poll();
  assert.equal(localSessions(env.win)[0].session.durationMs, 2200);
  env.at(3000);
  env.win.dispatchEvent(new Event('pagehide'));
  const two = env.newRecorder();
  two.start({ consent: true, recover: true });
  env.at(4000);
  two.finish('completed');
  const entries = localSessions(env.win);
  assert.deepEqual(entries.map(({ session }) => session.end), ['page-left', 'completed']);
  assert.deepEqual(summarizeSession(entries[0].session).moments.map(({ kind }) => kind), ['page-left']);
  assert.equal(eraseLocalSession(entries[0].key, env.win), true);
  assert.equal(localSessions(env.win).length, 1);
  assert.equal(two.discard(), true);
  assert.equal(env.data.size, 0);
});

test('blocked local storage leaves explicit export available', () => {
  const env = lab();
  const win = Object.create(env.win, { localStorage: { get: () => { throw new Error('blocked'); } } });
  win.addEventListener = env.win.addEventListener.bind(env.win);
  win.removeEventListener = env.win.removeEventListener.bind(env.win);
  const recorder = createRecorder({ game: 'test', build: '1', locale: 'en', source: 'scripted',
    steps: [], actions: [], root: env.root, win });
  recorder.start({ consent: true, recover: true });
  assert.equal(recorder.recoveryStatus(), 'unavailable');
  assert.equal(parseSession(JSON.stringify(recorder.finish())).end, 'stopped');
});

test('visibility, viewport changes, timed stops and overflow stay explicit', () => {
  const env = lab();
  const recorder = env.newRecorder();
  recorder.start({ consent: true });
  recorder.step('opening');
  recorder.frame('desktop');
  env.at(4000);
  env.hide(true);
  env.at(24_000);
  recorder.action('try', 'failed');
  env.hide(false);
  env.at(27_000);
  recorder.action('try', 'accepted');
  env.win.innerWidth = 390;
  env.win.innerHeight = 844;
  env.win.dispatchEvent(new Event('resize'));
  recorder.frame('phone');
  env.at(28_000);
  recorder.step('play');
  for (let i = 0; i < LIMITS.events; i++) recorder.action('try', 'accepted');
  env.at(LIMITS.durationMs + 1);
  env.poll();
  const session = recorder.read();
  assert.equal(session.end, 'time-limit');
  assert.equal(session.truncated, true);
  assert.equal(session.events.length, LIMITS.events);
  const result = summarizeSession(session);
  assert.equal(result.visibleMs, 8000);
  assert.deepEqual(result.firstAction, { name: 'try', t: 27_000, visibleMs: 7000, result: 'accepted' });
  assert.deepEqual(result.moments, []);
  assert.deepEqual(result.frames.map(({ name, w, h, untilMs }) => [name, w, h, untilMs]),
    [['desktop', 1280, 800, 27_000], ['phone', 390, 844, 28_000]]);
});

test('analysis flags repeated failures, spatial bursts and idle without making a comprehension verdict', () => {
  const env = lab();
  const recorder = env.newRecorder();
  recorder.start({ consent: true });
  recorder.step('opening');
  recorder.frame('first');
  env.at(11_000);
  recorder.action('try', 'failed');
  env.at(12_000);
  recorder.action('try', 'rejected');
  env.at(13_000);
  recorder.action('try', 'failed');
  env.at(13_500);
  recorder.action('choose', 'accepted');
  recorder.step('play');
  recorder.frame('mid');
  env.at(15_000);
  const trace = recorder.finish('completed');
  trace.events.push(...[13_600, 13_800, 14_000, 14_300].map((t, index) => ({
    type: 'click', t, x: 12 + index % 2, y: 18,
  })), { type: 'hover', t: 14_800, x: 12, y: 18 });
  const summary = summarizeSession(parseSession(JSON.stringify(trace)));
  assert.deepEqual(summary.moments.map(({ kind, step, t, endMs }) => [kind, step, t, endMs]), [
    ['idle', 'opening', 0, 11_000],
    ['repeated-failure', 'opening', 11_000, 13_000],
    ['rapid-clicks', 'play', 13_600, 14_300],
  ]);
  assert.deepEqual(summary.frames[1].cells, [
    { x: 12, y: 18, clicks: 2, hovers: 1 }, { x: 13, y: 18, clicks: 2, hovers: 0 },
  ]);
  assert.deepEqual(summary.funnel.map(({ name, firstMs, accepted, failed, rejected }) => [name, firstMs, accepted, failed, rejected]),
    [['opening', 0, 1, 2, 1], ['play', 13_500, 0, 0, 0], ['result', null, 0, 0, 0]]);
  assert.equal(summary.check2.status, 'needs-human-review');
  assert.throws(() => parseSession(JSON.stringify({ ...trace, durationMs: 1 })), /event time/);
  assert.throws(() => parseSession(JSON.stringify({ ...trace, events: [...trace.events, { type: 'click', t: 15_000, x: 32, y: 0 }] })), /Invalid playtest event/);
  assert.throws(() => parseSession('x'.repeat(LIMITS.jsonBytes + 1)), /too large/);
});
