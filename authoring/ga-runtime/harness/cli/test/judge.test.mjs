import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { runVisualJudge, verifyVisualJudge, VISUAL_CHECKLIST } from '../lib/judge.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-judge-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function image(id, color, width = 32, height = 24) {
    const file = id + '.png';
    const bytes = await sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
    await writeFile(path.join(root, file), bytes);
    return { file, sha256: hash(bytes) };
  }
  const source = 'https://example.test/ref.png';
  const game = { buildDigest: 'frozen-build', packDigest: 'frozen-style',
    pack: { id: 'paper', references: [{ screenshot: source }] } };
  const anchor = { ...await image('ref', '#123456'), id: 'ref', kind: 'reference', source, note: 'Readable layers' };
  const good = { ...await image('good', '#345678'), id: 'opening', stage: 'first', view: 'desktop', locale: 'en',
    anchors: [{ id: 'ref', compare: 'Silhouette and hierarchy' }] };
  const bad = { ...good, ...await image('bad', '#987654') };
  const plan = { version: 1, mode: 'calibration', builder: 'builder-session', builderModel: 'claude-fable-5-1',
    anchors: [anchor], cases: [
      { id: 'good-case', expected: 'pass', labelSource: 'Test fixture', brief: 'Arrange a paper street.', screens: [good] },
      { id: 'bad-case', expected: 'fail', labelSource: 'Test fixture', brief: 'Arrange a paper street.', screens: [bad] },
    ] };
  const planFile = path.join(root, 'plan.json');
  const ballots = path.join(root, 'ballots.json');
  const out = path.join(root, 'out');
  const reportFile = path.join(out, 'result.json');
  async function freeze(plan) {
    await writeFile(planFile, JSON.stringify(plan));
    return hash(await readFile(planFile));
  }
  await freeze(plan);
  return { root, plan, planFile, ballots, out, reportFile, game, image, freeze };
}

function ballot(winner, candidateSide, failedCheck, status = 'fail') {
  const side = () => ({ reason: 'A bright foreground against the horizon.',
    checks: Object.fromEntries(Object.keys(VISUAL_CHECKLIST).map((key) => [key, 'pass'])),
    crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
  });
  const row = { winner, reason: 'The stronger shot has a clearer silhouette.', a: side(), b: side() };
  if (failedCheck) row[candidateSide].checks[failedCheck] = status;
  return row;
}

async function writeBallots(f, pairs, reviewer = 'Independent reviewer') {
  await writeFile(f.ballots, JSON.stringify({ planDigest: hash(await readFile(f.planFile)), reviewer, ballots: pairs }));
}

test('human board is pending and swaps screen order without showing calibration labels', async (t) => {
  const f = await fixture(t);
  const result = await runVisualJudge({ ...f, game: undefined, ballots: undefined });
  assert.equal(result.status, 'pending');
  assert.deepEqual(result.agreement, { agreed: 0, judged: 0, total: 2,
    sides: { pass: { agreed: 0, judged: 0, total: 1 }, fail: { agreed: 0, judged: 0, total: 1 } } });
  const board = await readFile(result.board, 'utf8');
  const data = JSON.parse(board.match(/const data = (.+);/)[1]);
  const good = 'evidence-' + f.plan.cases[0].screens[0].sha256 + '.png';
  const ref = 'evidence-' + f.plan.anchors[0].sha256 + '.png';
  assert.deepEqual(data.items.find(({ id }) => id === 'pair-1-forward').images, [good, ref]);
  assert.deepEqual(data.items.find(({ id }) => id === 'pair-1-swapped').images, [ref, good]);
  assert.doesNotMatch(board, /Test fixture|good-case|bad-case/);
});

test('swapped preferences cancel position bias and a placeholder overrides two raw wins', async (t) => {
  const f = await fixture(t);
  await writeBallots(f, {
    'pair-1-forward': ballot('a', 'a'), 'pair-1-swapped': ballot('a', 'b'),
    'pair-2-forward': ballot('a', 'a', 'placeholders'), 'pair-2-swapped': ballot('b', 'b'),
  });
  const result = await runVisualJudge({ ...f, game: undefined, host: 'human' });
  assert.equal(result.status, 'pass');
  assert.equal(result.agreement.agreed, 2);
  assert.deepEqual(result.pairs[0].preferences, ['win', 'loss']);
  assert.equal(result.pairs[0].result, 'tie');
  assert.equal(result.pairs[0].orderDisagreement, true);
  assert.equal(result.pairs[1].raw, 'win');
  assert.equal(result.pairs[1].result, 'loss');
  assert.deepEqual(result.pairs[1].failed, ['placeholders']);
  const crop = await sharp(path.join(f.out, result.pairs[1].ballots.swapped.crops.b)).metadata();
  assert.deepEqual([crop.width, crop.height], [16, 12]);
});

test('unseen evidence stays pending and a wrong calibration vote is counted', async (t) => {
  const f = await fixture(t);
  await writeBallots(f, {
    'pair-1-forward': ballot('a', 'a', 'ui', 'unseen'), 'pair-1-swapped': ballot('b', 'b'),
    'pair-2-forward': ballot('a', 'a'), 'pair-2-swapped': ballot('b', 'b'),
  });
  const result = await runVisualJudge({ ...f, game: undefined, host: 'human' });
  assert.equal(result.status, 'fail');
  assert.deepEqual(result.cases.map(({ agrees, observed }) => [agrees, observed]), [[null, 'pending'], [false, 'pass']]);
});

test('refuses matching models, private provider images, self-judging humans and invalid ballots', async (t) => {
  const f = await fixture(t);
  await assert.rejects(runVisualJudge({ planFile: f.planFile, out: f.out, model: 'fable' }), /human judge takes no model/);
  await assert.rejects(runVisualJudge({ planFile: f.planFile, out: f.out, host: 'claude', model: 'fable' }), /matches builder/);
  f.plan.cases[0].screens[0].localOnly = true;
  await f.freeze(f.plan);
  await assert.rejects(runVisualJudge({ planFile: f.planFile, out: f.out, host: 'claude', model: 'fable', allowSameModel: true }), /local-only/);
  const pairs = {
    'pair-1-forward': ballot('a', 'a'), 'pair-1-swapped': ballot('b', 'b'),
    'pair-2-forward': ballot('a', 'a'), 'pair-2-swapped': ballot('b', 'b'),
  };
  await writeBallots(f, pairs, '  BUILDER-session ');
  await assert.rejects(runVisualJudge({ ...f, game: undefined, host: 'human' }), /differ from the builder/);
  pairs['pair-2-swapped'].b.crop.width = 0.9;
  await writeBallots(f, pairs);
  await assert.rejects(runVisualJudge({ ...f, game: undefined, host: 'human' }), /crop inside/);
  await writeFile(path.join(f.root, 'ref.png'), await readFile(path.join(f.root, 'good.png')));
  await assert.rejects(runVisualJudge({ ...f, game: undefined, host: 'human' }), /image changed/);
});

test('release requires the exact build and pack, every slot and both anchors, and recomputes the ballot result', async (t) => {
  const f = await fixture(t);
  const plan = { ...f.plan, mode: 'game', brief: 'Arrange the boats and reach shore.', checklist: { subjects: 'Show the active boat.' },
    pack: { id: f.game.pack.id, digest: f.game.packDigest }, buildDigest: f.game.buildDigest, screens: [] };
  plan.anchors.push({ ...await f.image('sample', '#ffaaaa'), kind: 'sample', id: 'sample', pack: 'paper' });
  for (const stage of ['first', 'mid-play', 'result']) for (const [view, width, height] of [['desktop', 1280, 800], ['phone', 390, 844]]) {
    for (const locale of ['en', 'zh-CN']) {
      const id = [stage, view, locale.toLowerCase()].join('-');
      plan.screens.push({ ...await f.image(id, { r: 12 + plan.screens.length, g: 40, b: 70 }, width, height), id, stage, view, locale,
        anchors: [{ id: 'sample', compare: 'HUD material' }, { id: 'ref', compare: 'Figure scale' }] });
    }
  }
  const last = plan.screens.pop();
  const options = { ...f, ballots: undefined, host: 'human' };
  await f.freeze(plan);
  await assert.rejects(runVisualJudge(options), /missing result \/ phone \/ zh-CN/);
  plan.screens.push(last);
  await f.freeze(plan);
  await assert.rejects(runVisualJudge({ ...options, game: { ...f.game, packDigest: 'stale-style' } }), /current style pack/);
  const rows = Object.fromEntries(Array.from({ length: 24 }, (_, i) => i + 1).flatMap((i) =>
    [[`pair-${i}-forward`, ballot('a', 'a')], [`pair-${i}-swapped`, ballot('b', 'b')]]));
  await writeBallots(f, rows);
  await runVisualJudge({ ...options, ballots: f.ballots });
  assert.equal((await verifyVisualJudge(f)).status, 'PASS');
  const result = JSON.parse(await readFile(f.reportFile));
  result.pairs[0].ballots.swapped.b.checks.placeholders = 'fail';
  await writeFile(f.reportFile, JSON.stringify(result));
  await assert.rejects(verifyVisualJudge(f), /do not support/);
});
