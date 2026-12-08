import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { materializeFixture } from './fixtures/materialize.mjs';

const exec = promisify(execFile);
const cwd = path.resolve(import.meta.dirname, '../../..');
const run = (...args) => exec(process.execPath, args, { cwd });

async function scratch(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-run-card-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return path.join(dir, 'new card');
}

async function readCard(dir) {
  return JSON.parse(await readFile(path.join(dir, 'run-card.json'), 'utf8'));
}

async function reproduce(card) {
  const { stdout } = await exec('sh', ['-c', card.reproduce.command], { cwd });
  return JSON.parse(stdout);
}

test('Corner Bakery card reproduces verifier results using its printed command', async (t) => {
  const out = await scratch(t);
  await run('harness/cli/lib/runcard.mjs', '--out', out);
  const card = await readCard(out);
  const arena = await reproduce(card);
  assert.equal(card.format, 'ga.run-card.v1');
  assert.equal(card.game.id, 'corner-bakery');
  assert.equal(card.game.version, arena.game.version);
  assert.equal(card.game.digest, arena.game.digest);
  assert.equal(card.capability.id, 'deadline-service');
  assert.equal(card.capability.evaluationSplit, 'heldout');
  assert.equal(card.sample.n, 32);
  assert.equal(card.sample.episodes, 64);
  assert.equal(card.sample.split, 'showcase');
  assert.deepEqual(card.sample.seeds, arena.tasks.map(({ seed }) => seed));
  for (const role of ['baseline', 'candidate']) {
    const policy = card.policies[role];
    const summary = arena.table.find(({ policy: id }) => id === policy.id);
    assert.match(policy.entrySha256, /^[a-f0-9]{64}$/);
    assert.equal(card.result[role].successes, summary.wins);
    assert.deepEqual(card.result[role].interval, summary.interval);
    assert.equal(card.benchmark.metrics[role].successes, summary.wins);
    assert.deepEqual(card.benchmark.metrics[role].wilson95, summary.interval);
    assert.ok(Number.isFinite(card.benchmark.metrics[role].meanReturn));
  }
  assert.equal(card.result.comparison.delta, card.result.candidate.rate - card.result.baseline.rate);
  assert.ok(card.result.comparison.interval[0] > 0);
  assert.ok(card.notCovered.includes('human improvement'));
  assert.deepEqual(Object.keys(card.sample), ['split', 'scenario', 'difficulty', 'seeds', 'n', 'episodes', 'seats']);
  const html = await readFile(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /lang="en"[\s\S]*Corner Bakery/);
  assert.match(html, /lang="zh-CN"[\s\S]*街角面包店/);
  assert.ok(html.includes(card.reproduce.command));
  await assert.rejects(run('harness/cli/lib/runcard.mjs', '--out', out), { code: 2 });
  assert.deepEqual(await readCard(out), card);
});

test('a two-seat card uses one unit per seed and reports candidate minus baseline', async (t) => {
  const out = await scratch(t);
  const duo = path.join(path.dirname(out), 'env-market-duo');
  materializeFixture('env-market-duo', duo);
  await run('harness/cli/ga.mjs', 'runcard', duo, '--out', out,
    '--scenario', 'rival', '--seeds', '700182,702738,701526,707621');
  const card = await readCard(out);
  const { table: [match] } = await reproduce(card);
  assert.equal(card.sample.seats, 2);
  assert.equal(card.result.metric, 'seat-score-difference');
  assert.equal(card.sample.n, match.n);
  assert.equal(card.sample.episodes, 2 * match.n);
  assert.equal(card.result.comparison.delta, match.delta === 0 ? 0 : -match.delta);
  assert.deepEqual(card.result.comparison.interval, [-match.interval[1], -match.interval[0]]);
  assert.equal(card.benchmark.metrics.candidate.n, 2 * match.n);
  assert.equal(card.benchmark.metrics.candidate.wilson95, null);
});

test('held-out seeds cannot appear in a public run card', async (t) => {
  const out = await scratch(t);
  await assert.rejects(run('harness/cli/lib/runcard.mjs', '--seeds', '400001', '--out', out),
    { code: 2, stderr: /Seed is outside split showcase/ });
  await assert.rejects(access(out), { code: 'ENOENT' });
});

test('private benchmark cards can select held-out data and emit only JSON', async (t) => {
  const out = await scratch(t);
  const pack = 'harness/cli/test/fixtures/env-market';
  await assert.rejects(run('harness/cli/lib/runcard.mjs', pack, '--split', 'heldout', '--out', out),
    { code: 2, stderr: /Use --private/ });
  await run('harness/cli/lib/runcard.mjs', pack, '--private', '--split', 'heldout', '--difficulty', '3',
    '--scenario', 'solo', '--seeds', '400001,400002', '--out', out,
    '--window-policy', 'informed', '--window-n', '2');
  const card = await readCard(out);
  assert.equal(card.sample.split, 'heldout');
  assert.deepEqual(card.sample.seeds, [400001, 400002]);
  assert.equal(card.benchmark.format, 'ga.rl-benchmark.v1');
  assert.ok(card.benchmark.availableSplits.includes('train'));
  assert.equal(card.benchmark.difficultyWindow.split, 'train');
  assert.equal(card.benchmark.difficultyWindow.curve.length, 7);
  assert.ok(card.benchmark.difficultyWindow.curve.every((rung) => rung.n === 2 && rung.band.endsWith('-window')));
  assert.equal(card.benchmark.knowledgeAblation.status, 'not-measured');
  assert.equal(card.benchmark.humanLadder.status, 'not-measured');
  assert.match(card.reproduce.command, /--split heldout/);
  await assert.rejects(access(path.join(out, 'index.html')), { code: 'ENOENT' });
});
