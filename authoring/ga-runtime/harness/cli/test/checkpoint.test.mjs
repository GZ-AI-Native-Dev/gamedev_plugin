import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openCheckpoint, recordCheckpoint } from '../lib/checkpoint.mjs';

async function fixture(t, { entry, i18n } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'checkpoint-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'ga.json'), JSON.stringify({
    id: 'retail-demo', title: 'Shop <&> Day', version: '0.0.1', entry, i18n,
  }));
  await mkdir(path.join(root, 'production', 'evidence'), { recursive: true });
  return root;
}

const still = (root, background) => sharp({
  create: { width: 48, height: 30, channels: 3, background },
}).png().toFile(path.join(root, 'production', 'evidence', 'target.png'));

test('style checkpoint names missing evidence without a filesystem stack', async (t) => {
  const root = await fixture(t);
  const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
  const run = (...flags) => spawnSync(process.execPath, [cli, 'checkpoint', root, 'style', '--json', ...flags],
    { encoding: 'utf8' });
  for (const [relative, flags] of [
    ['production/evidence/target.png', []],
    ['custom.png', ['--still', 'custom.png']],
    ['custom.json', ['--target-set', 'custom.json']],
  ]) {
    const result = run(...flags);
    assert.equal(result.status, 2);
    assert.ok(result.stderr.includes(relative));
    assert.doesNotMatch(result.stderr, /ENOENT|\n\s+at /);
  }
  assert.match(run().stderr, /--still <image> or --target-set <json>/);
});

test('the style review page serves four exact views and the English phone alone can stale the verdict', async (t) => {
  const root = await fixture(t);
  const rows = [[1280, 800], [390, 844]].flatMap(([width, height]) =>
    ['zh-CN', 'en'].map((locale) => ({ width, height, locale, path: `production/evidence/${width}-${locale}.png` })));
  const image = ({ width, height, path: relative }, background) =>
    sharp({ create: { width, height, channels: 3, background } }).png().toFile(path.join(root, relative));
  for (const row of rows) await image(row, 'green');
  const set = path.join(root, 'production/evidence/target-set.json');
  await writeFile(set, JSON.stringify(rows));
  const review = await openCheckpoint(root, 'target');
  t.after(review.close);
  assert.equal(review.views.length, 4);
  const html = await fetch(review.url).then((res) => res.text());
  for (const view of review.views) {
    assert.ok(html.includes(`${view.width}×${view.height} · ${view.locale}`));
    assert.ok(html.includes(`src="./${view.name}"`));
    const original = await readFile(path.join(root, view.path));
    const served = await fetch(new URL(view.name, review.url)).then((res) => res.arrayBuffer());
    assert.deepEqual(Buffer.from(served), original);
    assert.equal(view.sha256, createHash('sha256').update(original).digest('hex'));
  }
  const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
  const record = (revision) => spawnSync(process.execPath, [cli, 'checkpoint', root, 'style',
    '--revision', revision, '--verdict', 'approve', '--note', 'Opening works.', '--json'], { encoding: 'utf8' });
  const before = record(review.revision);
  assert.equal(before.status, 0, before.stderr);
  assert.deepEqual(JSON.parse(before.stdout).decision.views, review.views);
  await image(rows.at(-1), 'red');
  const after = record(review.revision);
  assert.equal(after.status, 2);
  assert.match(after.stderr, /review revision differs/);
  const ledger = JSON.parse(await readFile(path.join(root, 'production/checkpoints.json'), 'utf8'));
  assert.equal(ledger.decisions.length, 1);

  await writeFile(set, JSON.stringify(rows.slice(1)));
  await assert.rejects(openCheckpoint(root, 'target'), /needs 4 distinct image paths/);
  await writeFile(set, JSON.stringify(rows));
  await still(root, 'green');
  await writeFile(path.join(root, rows[0].path), await readFile(path.join(root, 'production/evidence/target.png')));
  await assert.rejects(openCheckpoint(root, 'target'), /must be 1280×800 pixels/);
});

test('style review shows a mock-up before an entry exists and appends exact owner words', async (t) => {
  const root = await fixture(t);
  await still(root, 'green');
  const review = await openCheckpoint(root, 'target');
  t.after(review.close);

  const response = await fetch(review.url);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Shop &lt;&amp;&gt; Day/);
  assert.match(html, /定风格.*Approve the style/);
  assert.match(html, new RegExp(review.revision));
  assert.equal((await fetch(new URL('ga.json', review.url))).status, 404);
  const image = await fetch(new URL('target.png', review.url));
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),
    await readFile(path.join(root, 'production', 'evidence', 'target.png')));

  const note = '  字再大一点。\nKeep the camera.  ';
  const first = await recordCheckpoint(root, 'target', { revision: review.revision, verdict: 'revise', note });
  const second = await recordCheckpoint(root, 'target', {
    revision: review.revision, verdict: 'approve', note: '可以继续。',
  });
  const ledger = JSON.parse(await readFile(first.report, 'utf8'));
  assert.equal(first.decision.note, note);
  assert.deepEqual(ledger.decisions, [first.decision, second.decision]);

  await still(root, 'red');
  await assert.rejects(recordCheckpoint(root, 'target', {
    revision: review.revision, verdict: 'approve', note: 'go',
  }), /review revision differs/);
  assert.deepEqual(JSON.parse(await readFile(first.report, 'utf8')), ledger);
});

test('greybox opens both actual HTML entries on an isolated frozen build', async (t) => {
  const root = await fixture(t, { entry: 'game/Shop day.html', i18n: { locales: ['zh-CN', 'en'], default: 'zh-CN' } });
  await mkdir(path.join(root, 'game'));
  const entry = path.join(root, 'game', 'Shop day.html');
  await writeFile(entry, '<h1>First shift</h1>');
  const review = await openCheckpoint(root, 'greybox');
  t.after(review.close);

  const page = await fetch(review.url);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const html = await page.text();
  assert.match(html, /两分钟试玩.*Two-minute playtest/);
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) => new URL(match[1]));
  assert.deepEqual(links.map((url) => url.searchParams.get('lang')), ['zh-CN', 'en']);
  assert.notEqual(new URL(review.url).origin, links[0].origin);
  assert.equal((await fetch(new URL('/ga.json', links[0]))).status, 404);
  const saved = await recordCheckpoint(root, 'greybox', { revision: review.revision, verdict: 'approve', note: 'Go on.' });
  assert.match(saved.decision.buildDigest, /^sha256:[a-f0-9]{64}$/);

  await writeFile(entry, '<h1>Different shift</h1>');
  for (const url of links) {
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.equal(await response.text(), '<h1>First shift</h1>');
  }
  await assert.rejects(recordCheckpoint(root, 'greybox', {
    revision: review.revision, verdict: 'approve', note: 'Go on.',
  }), /review revision differs/);
});

test('invalid evidence or a linked ledger leaves the owner record untouched', async (t) => {
  const root = await fixture(t);
  await assert.rejects(openCheckpoint(root, 'slice'), /style\|greybox/);
  await assert.rejects(openCheckpoint(root, 'target', { still: '../target.png' }), /invalid package path/i);
  const image = path.join(root, 'production', 'evidence', 'target.png');
  await writeFile(image, '<svg/>');
  await assert.rejects(openCheckpoint(root, 'target'), /must be a PNG, JPEG or WebP/);
  await still(root, 'green');
  const review = await openCheckpoint(root, 'target');
  t.after(review.close);
  await symlink(image, path.join(root, 'production', 'checkpoints.json'));
  await assert.rejects(recordCheckpoint(root, 'target', {
    revision: review.revision, verdict: 'approve', note: 'go',
  }), /must be a regular file/);
  assert.equal((await sharp(image).metadata()).format, 'png');
});
