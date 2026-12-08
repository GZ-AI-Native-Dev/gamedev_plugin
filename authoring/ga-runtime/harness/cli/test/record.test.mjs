import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { record } from '../lib/record.mjs';
import { checkArtifacts, reference, starter } from './record-fixture.mjs';

test('records the plain starter on both devices and includes the optional loss and supplied reference folder', { timeout: 420000, concurrency: true }, async (t) => {
  const ctx = await starter(t, 'plain');
  const refs = path.join(ctx.temp, 'review references');
  await mkdir(refs);
  await writeFile(path.join(refs, 'opening & owner.svg'), reference);
  const ffmpeg = process.env.GA_RECORD_TEST_FFMPEG || 'ffmpeg';
  const hasFfmpeg = spawnSync(ffmpeg, ['-version']).status === 0;
  const result = await record(ctx, { seed: 1001, losing: true, refs, ffmpeg });
  assert.equal(result.dir, path.join('qa', 'video'));
  assert.deepEqual(result.clips.map(({ file }) => file), ['win-desktop.webm', 'win-phone.webm', 'loss-desktop.webm', 'loss-phone.webm']);
  await checkArtifacts(t, ctx, result, 'harvest', 1, hasFfmpeg);
});
