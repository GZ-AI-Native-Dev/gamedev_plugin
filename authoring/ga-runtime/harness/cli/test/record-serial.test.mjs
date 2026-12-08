import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { test } from 'node:test';
import { record } from '../lib/record.mjs';
import { starter } from './record-fixture.mjs';

const serialFFmpeg = process.env.GA_RECORD_TEST_FFMPEG || 'ffmpeg';
test('serial fixed-timestep recording tracks each device and logical tick', {
  timeout: 300000,
  skip: spawnSync(serialFFmpeg, ['-version']).status !== 0 && 'requires FFmpeg for the paired serial integration run',
}, async (t) => {
  const ctx = await starter(t, 'plain');
  await assert.rejects(record(ctx, { tickMs: 0 }), /tick-ms must be an integer/);
  const progress = [];
  const result = await record({ ...ctx, progress: (message) => progress.push(message) },
    { seed: 1001, round: 8, ffmpeg: serialFFmpeg, serial: true, tickMs: 950 });
  assert.ok(progress.indexOf('record: win-desktop preparing highlight') >= 0);
  assert.ok(progress.indexOf('record: win-desktop preparing highlight') < progress.findIndex((message) => message.startsWith('record: phone capturing')));
  const persisted = JSON.parse(await readFile(ctx.pkg.path(result.manifest), 'utf8'));
  assert.deepEqual(persisted, result);
  assert.deepEqual(result.clips.map(({ device }) => device), ['desktop', 'phone']);
  for (const clip of result.clips) {
    assert.equal(clip.pacing.mode, 'fixed');
    assert.equal(clip.pacing.tickMs, 950);
    assert.ok(clip.duration >= 30 && clip.duration <= 60);
    assert.ok((await stat(ctx.pkg.path(result.dir, clip.file))).size > 10000);
    assert.deepEqual(clip.pacing.tickToSourceSeconds, clip.timeline.map(({ time }) => time));
    assert.equal(clip.pacing.tickToSourceSeconds.length, clip.steps);
    assert.ok(clip.timeline.some(({ events }) => events.includes('harvest')));
    assert.ok(clip.pacing.tickToSourceSeconds.every((time, i, times) => i === 0 || time > times[i - 1]));
    t.diagnostic(`${clip.file}: ${clip.steps} mapped ticks and ${clip.duration}s highlight`);
  }
});
