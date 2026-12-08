import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { record } from '../lib/record.mjs';
import { checkArtifacts, reference, starter } from './record-fixture.mjs';

test('records a Phaser scene round without external FFmpeg and discovers owner frames', { timeout: 300000, concurrency: true }, async (t) => {
  const ctx = await starter(t, 'scene');
  const refs = ctx.pkg.path('design', 'refs');
  await mkdir(path.join(refs, 'owner-frames'), { recursive: true });
  await writeFile(path.join(refs, 'owner-frames', 'ceremony.svg'), reference);
  await writeFile(path.join(refs, 'public.svg'), reference);
  const result = await record(ctx, { seed: 1001, round: 2, ffmpeg: false });
  assert.equal(result.dir, path.join('qa', 'video', 'r02'));
  assert.deepEqual(result.clips.map(({ file }) => file), ['win-desktop.webm', 'win-phone.webm']);
  assert.ok(result.warnings.includes('Media encoder unavailable. MP4 was not generated.'));
  await checkArtifacts(t, ctx, result, 'commission', 1, false);
});
