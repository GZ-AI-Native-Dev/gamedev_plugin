import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadWrappedEnv } from '../lib/wrap-env.mjs';

const ga = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/wrap-clock/', import.meta.url));
const run = promisify(execFile);
const cli = (...args) => run(process.execPath, [ga, ...args], { timeout: 60000 });
const adapter = path.join(fixture, 'adapter.json');

test('wrapped page sees seed, virtual schedules, pixels and declared Browser events', { timeout: 60000 }, async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ga-wrap-test-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const out = path.join(tmp, 'out');
  const { stdout } = await cli('wrap', fixture, '--out', out, '--adapter', adapter);
  assert.equal(JSON.parse(stdout).id, 'wrap-wrap-clock');
  assert.match(await readFile(path.join(out, 'env-card.md'), 'utf8'), /adds no domain ground truth/);
  assert.deepEqual(await readFile(path.join(out, 'game/source/index.html')), await readFile(path.join(fixture, 'index.html')));

  const env = await loadWrappedEnv(out);
  try {
    const initial = env.reset(7);
    assert.deepEqual(initial.legal.map(({ id }) => id), ['wait', 'right', 'point', 'touch']);
    assert.equal(initial.observation.state.ready, true);
    assert.equal(initial.observation.state.timeout, true);
    assert.equal(initial.observation.state.ticks, 2);
    assert.equal(initial.observation.state.epoch, Date.UTC(2020, 0, 1) + 20);
    assert.equal(initial.observation.state.epoch, initial.observation.state.date);
    assert.equal(initial.observation.state.timestamp, initial.observation.state.now);
    assert.equal(initial.observation.state.opacity, '1');
    assert.equal(initial.observation.pixels.width, 8);
    const observed = env.step({ action: 'right' });
    assert.equal(observed.rewards.player, 1);
    assert.notEqual(observed.observation.pixels.data, initial.observation.pixels.data);
    const saved = env.snapshot();
    const pointer = env.step({ action: 'point' });
    assert.equal(pointer.observation.state.timestamp, 60);
    assert.equal(pointer.observation.score, 2);
    const touch = env.step({ action: 'touch' });
    assert.equal(touch.terminated, true);
    assert.deepEqual(touch.outcomes.player, { success: true, outcome: 'won', score: 3 });
    env.restore(saved);
    assert.deepEqual(env.step({ action: 'point' }), pointer);
    assert.deepEqual(env.step({ action: 'touch' }), touch);
    assert.notEqual(env.reset(9).observation.state.random, initial.observation.state.random);
    assert.deepEqual(env.reset(7), initial);
    assert.throws(() => env.step({ action: 'absent' }), /Illegal action/);
    assert.deepEqual(env.observe(), initial.observation);
    let idle;
    for (let i = 0; i < 12; i++) idle = env.step({ action: 'wait' });
    assert.deepEqual(idle.outcomes.player, { success: false, outcome: 'draw', score: 0 });
  } finally { env.close(); }

  const report = await cli('validate', out, '--only', 'determinism', '--json');
  assert.equal(JSON.parse(report.stdout).suites.determinism.status, 'PASS');
});

test('probe reports canvas, key and score candidates from random play', { timeout: 60000 }, async () => {
  const { stdout } = await cli('wrap', '--probe', fixture);
  const { adapter: draft, signals, randomTrial } = JSON.parse(stdout);
  assert.equal(draft.canvas.selector, '#field');
  assert(draft.actions.some(({ id }) => id === 'right'));
  assert(signals.scoreCandidates.some(({ selector, text }) => selector === '#score' && text === '0'));
  assert.equal(signals.keyboardListeners, 1);
  assert.equal(randomTrial.steps, 32);
  assert(randomTrial.changingActions.includes('right'));
});

test('caught unsupported browser APIs fail wrapping and leave no output', { timeout: 60000 }, async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ga-wrap-reject-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const source = path.join(tmp, 'game');
  await cp(fixture, source, { recursive: true });
  const script = path.join(source, 'round.js');
  const original = await readFile(script, 'utf8');
  await writeFile(script, original + "\nfor (const operation of [() => new Worker('worker.js'), () => fetch('/data'), () => new AudioContext(), () => canvas.getContext('webgl')]) { try { operation(); } catch {} }\n");
  const out = path.join(tmp, 'out');
  await assert.rejects(cli('wrap', source, '--out', out, '--adapter', adapter), (error) => {
    assert.match(error.stderr, /Worker is unsupported/);
    assert.match(error.stderr, /fetch is unsupported/);
    assert.match(error.stderr, /WebAudio is unsupported/);
    assert.match(error.stderr, /shader clocks/);
    return true;
  });
  await assert.rejects(stat(out), { code: 'ENOENT' });
});
