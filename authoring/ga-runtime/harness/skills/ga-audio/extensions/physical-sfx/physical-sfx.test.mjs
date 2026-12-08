import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { captionFor, createPhysicalSfx, renderCue, sampleRate, spatialAt } from './physical-sfx.mjs';

const power = (channel, start = 0, end = channel.length) =>
  channel.subarray(start, end).reduce((sum, value) => sum + value ** 2, 0);

test('moving cues pan by direction, attenuate with distance and cover, and keep a reduced mono cue', () => {
  const id = 'wheel-pass';
  const scene = { pan: -1, endPan: 1, speed: 0.8, direction: 'right' };
  const [left, right] = renderCue(id, 1, scene);
  const [reverseLeft, reverseRight] = renderCue(id, 1, { ...scene, pan: 1, endPan: -1 });
  const half = Math.floor(left.length / 2);
  assert.ok(power(left, 0, half) > 2 * power(right, 0, half));
  assert.ok(power(right, half) > 2 * power(left, half));
  assert.deepEqual(left, reverseRight);
  assert.deepEqual(right, reverseLeft);
  const near = renderCue(id, 1, { distance: 1 });
  const far = renderCue(id, 1, { distance: 8 });
  const behindWall = renderCue(id, 1, { distance: 8, occlusion: 1 });
  const reduced = renderCue(id, 1, { ...scene, mono: true, reduced: true });
  assert.deepEqual(reduced[0], reduced[1]);
  assert.ok(reduced[0].length < left.length);
  assert.ok(power(reduced[0]) > 0);
  assert.ok(power(near[0]) > 10 * power(far[0]));
  assert.ok(power(far[0]) > 5 * power(behindWall[0]));
  assert.ok(spatialAt({ occlusion: 1 }).cutoffHz < spatialAt({ occlusion: 0.5 }).cutoffHz);
  assert.equal(captionFor(id, { ...scene, locale: 'zh-CN' }).text, '车辆驶过 · 向右 · 快速');
  assert.equal(captionFor(id, { ...scene, reduced: true, mono: true }).text, captionFor(id, scene).text);
});

// Trace the real kit's graph in Node. These nodes record calls and never render Web Audio.
function recordingContext() {
  const starts = [];
  const parameter = () => ({
    value: 0, ramps: [], cancelScheduledValues() {},
    setValueAtTime(value) { this.value = value; },
    linearRampToValueAtTime(value, at) { this.ramps.push({ value, at }); this.value = value; },
  });
  const node = (type, properties = {}) => ({ type, ...properties, connect(target) { this.target = target; return target; } });
  return {
    state: 'running', currentTime: 0, sampleRate, starts, destination: node('destination'),
    createGain: () => node('gain', { gain: parameter() }),
    createDynamicsCompressor: () => node('compressor', Object.fromEntries(
      ['threshold', 'knee', 'ratio', 'attack', 'release'].map(key => [key, parameter()]))),
    createBuffer(channels, frames, rate) {
      const data = Array.from({ length: channels }, () => new Float32Array(frames));
      return { duration: frames / rate, getChannelData: i => data[i] };
    },
    createBufferSource() {
      return node('source', { playbackRate: parameter(), start(at) { starts.push({ at, source: this }); } });
    },
  };
}

const read = relative => readFile(new URL(relative, import.meta.url), 'utf8');

async function loadLocalScripts(files) {
  const sandbox = createContext({ window: {}, document: {} });
  for (const file of files) runInContext(await read(file), sandbox);
  return sandbox.window;
}

test('real kit routes physical cues through SFX and ambience and rotates on eligible repeats', async () => {
  const { GAAudio } = await loadLocalScripts(['../../kit/ga-audio.js']);
  const ctx = recordingContext();
  const audio = GAAudio.create({ context: ctx, persist: false });
  const physical = createPhysicalSfx(audio);
  ctx.state = 'suspended';
  physical.play('gravel-step');
  assert.equal(ctx.starts.length, 0);
  ctx.state = 'running';
  for (const time of [0, 0.02, 0.10, 0.16, 0.2, 0.3]) {
    ctx.currentTime = time;
    physical.play('gravel-step');
  }
  assert.deepEqual(ctx.starts.map(({ at }) => at), [0, 0.10, 0.2, 0.3]);
  for (const [i, { source }] of ctx.starts.entries()) {
    const bus = source.target.target;
    assert.equal(bus.gain.value, audio.volumes().sfx);
    assert.deepEqual(source.buffer.getChannelData(0), renderCue('gravel-step', i % 3)[0]);
  }
  physical.play('yard-wash');
  const sfx = ctx.starts[0].source.target.target;
  const amb = ctx.starts.at(-1).source.target.target;
  assert.equal(amb.gain.value, audio.volumes().amb);
  assert.equal(amb.target.target.target, sfx.target);
  audio.duck(-8, 0.03, 0.3, 0.6);
  assert.deepEqual(amb.target.gain.ramps, [{ value: 10 ** (-8 / 20), at: 0.3 + 0.03 }, { value: 1, at: 1.2 }]);
  assert.deepEqual(sfx.gain.ramps, []);
  audio.setReduced(true);
  ctx.currentTime = 0.4;
  physical.play('yard-wash');
  assert.equal(ctx.starts.length, 5);
  physical.play('gravel-step', { mono: true });
  assert.deepEqual(ctx.starts.at(-1).source.buffer.getChannelData(0), renderCue('gravel-step', 1, { reduced: true, mono: true })[0]);
  audio.setMuted(true);
  assert.equal(sfx.target.gain.value, 0);
  ctx.currentTime = 0.6;
  physical.play('gravel-step');
  assert.equal(ctx.starts.length, 6);
});

test('live traffic rules and captions produce identical decisions with audio, mute and unavailable context', async t => {
  const { GAAudio, GAME_RULES, GAKernel } = await loadLocalScripts([
    '../../kit/ga-audio.js', '../../../../../games/traffic/game/ga-kernel.js', '../../../../../games/traffic/game/rules.js',
  ]);
  function replay(mode) {
    const ctx = mode === 'unavailable' ? null : recordingContext();
    const audio = GAAudio.create({ context: ctx, persist: false });
    audio.setMuted(mode === 'mute');
    const physical = createPhysicalSfx(audio);
    const game = GAKernel(GAME_RULES).api;
    game.reset(7);
    const trace = [];
    for (let i = 0; game.status() === 'playing' && i < 16; i++) {
      const action = i < 2 ? 'main-0' : 'run';
      const legal = game.legalActions().map(option => option.id);
      assert.ok(legal.includes(action));
      assert.ok(game.step(action));
      if (ctx) ctx.currentTime += 0.22;
      const cue = action === 'run' ? 'wheel-pass' : 'clutch-seat';
      const scene = { pan: -0.5, endPan: 0.7, direction: 'right', speed: 0.5 };
      physical.play(cue, scene);
      trace.push({ action, legal, state: game.state(), caption: captionFor(cue, scene) });
    }
    assert.notEqual(game.status(), 'playing');
    return { trace, outcome: game.status(), starts: ctx?.starts.length ?? 0 };
  }
  const normal = replay('normal');
  for (const mode of ['mute', 'unavailable']) {
    const result = replay(mode);
    assert.deepEqual(result.trace, normal.trace);
    assert.equal(result.outcome, normal.outcome);
    assert.equal(result.starts, 0);
  }
  assert.equal(normal.starts, normal.trace.length);
  const hash = createHash('sha256').update(JSON.stringify(normal.trace)).digest('hex');
  t.diagnostic(`seed=7 steps=${normal.trace.length} outcome=${normal.outcome} starts normal/mute/unavailable=${normal.starts}/0/0 trace-sha256=${hash}`);
});
