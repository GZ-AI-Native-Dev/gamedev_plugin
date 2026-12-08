import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkManifest, loadManifest } from '../lib/assets.mjs';
import { fetchAsset } from '../lib/assets-fetch.mjs';
import { loadPackage } from '../lib/runtime.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');

async function fixture(t, line = 'open') {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-assets-fetch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'ga.json'), JSON.stringify({
    id: 'fetch-test', title: 'Fetch test', knowledgeGoal: 'x', genre: 'x',
    entry: 'game/index.html', version: '1', art: { line },
  }));
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    const url = new URL(req.url, 'http://localhost');
    switch (url.pathname) {
      case '/eel.png':
        res.writeHead(200, { 'content-type': 'image/png' }).end(png);
        return;
      case '/redirect':
        res.writeHead(302, { location: '/eel.png' }).end();
        return;
      case '/page.png':
        res.writeHead(200, { 'content-type': 'text/html' }).end('<html>Download</html>');
        return;
      case '/broken.png':
        res.writeHead(200, { 'content-type': 'image/png' }).end('not a PNG');
        return;
      case '/big.ogg':
        res.writeHead(200, { 'content-type': 'audio/ogg' });
        res.write(Buffer.alloc(32));
        res.end(Buffer.alloc(32));
        return;
      default:
        res.writeHead(404).end('file not found');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const pkg = loadPackage(root);
  const run = (route, options = {}) =>
    fetchAsset(pkg, { url: base + route, license: 'CC0', author: 'Fixture Artist', allowLoopback: true, ...options });
  return { pkg, run, base, requestCount: () => requests };
}

test('fetch uses the published bytes and appends provenance accepted by the asset gate', async (t) => {
  const { pkg, run, base } = await fixture(t);
  const first = await run('/eel.png?rev=2', { kind: 'sprite' });
  assert.equal(first.file, pkg.path('game', 'assets', 'eel.png'));
  assert.deepEqual(await readFile(first.file), png);
  assert.deepEqual(first.entry.size, { w: 1, h: 1 });
  assert.equal(first.entry.source.url, base + '/eel.png?rev=2');
  const second = await run('/redirect', {
    out: 'fish/silver.png', kind: 'sprite', license: 'cc-by-4.0', sourceUrl: base + '/publisher',
  });
  assert.deepEqual(await readFile(second.file), png);
  assert.deepEqual(second.entry.source, {
    kind: 'pack', url: base + '/publisher', author: 'Fixture Artist', license: 'CC-BY-4.0',
    downloadUrl: base + '/redirect', at: second.entry.source.at,
  });
  assert.ok(Number.isFinite(Date.parse(second.entry.source.at)));
  assert.deepEqual(loadManifest(pkg).assets, [first.entry, second.entry]);
  const notices = pkg.path('THIRD_PARTY_NOTICES.md');
  await writeFile(pkg.path('game', 'CREDITS.md'), 'Fixture Artist — legacy credit\n');
  await writeFile(notices, `## One source\nFixture Artist\n\n## Another source\n${base}/publisher · CC-BY-4.0\n`);
  assert.match(checkManifest(pkg).problems[0], /silver\.png:.*THIRD_PARTY_NOTICES\.md/);
  await rm(pkg.path('game', 'CREDITS.md'));
  await writeFile(notices, `## Second sprite\nFixture Artist · ${base}/publisher · CC-BY-4.0\n`);
  assert.deepEqual(checkManifest(pkg).problems, []);

  await assert.rejects(run('/eel.png'), /already exists/);
  assert.deepEqual(await readFile(first.file), png);
  assert.deepEqual(loadManifest(pkg).assets, [first.entry, second.entry]);
});

test('refuses restricted licences, unknown licences, unsafe output paths and credentials before downloading', async (t) => {
  const { pkg, run, requestCount } = await fixture(t);
  for (const license of ['CC-BY-NC-4.0', 'cc-by-nd', 'CC-BY-NC-ND-3.0', 'CC-BY-4.0 AND CC-BY-NC-4.0',
    'MIT-extra', 'OtherFree', 'CC-BY-9.0', 'own', '']) {
    await assert.rejects(run('/eel.png', { license }), /unsupported asset licence/);
  }
  for (const out of ['../escape.png', 'fish/../../escape.png', '/tmp/escape.png', 'fish\\escape.png',
    '.hidden.png', 'manifest.json', 'fish/MANIFEST.json', 'fish//eel.png']) {
    await assert.rejects(run('/eel.png', { out }), /safe relative file path/);
  }
  await assert.rejects(run('/%2e%2e%2Fescape.png'), /safe relative file path/);
  await assert.rejects(run('/eel.png', { url: 'file:///tmp/eel.png' }), /HTTP\(S\)/);
  await assert.rejects(run('/eel.png', { url: 'http://user:password@127.0.0.1/eel.png' }), /credentials/);
  await assert.rejects(run('/eel.png', { author: ' ' }), /author is required/);
  assert.equal(requestCount(), 0);
  assert.equal(loadManifest(pkg), null);
});

test('bad responses leave the previously shipped bytes and manifest intact', async (t) => {
  const { pkg, run } = await fixture(t);
  const existing = await run('/eel.png');
  await assert.rejects(run('/missing.png'), /HTTP 404/);
  await assert.rejects(run('/page.png'), /HTML page/);
  await assert.rejects(run('/broken.png'), /valid PNG header/);
  await assert.rejects(run('/big.ogg', { maxBytes: 16 }), /exceeds 16 bytes/);
  assert.deepEqual(await readdir(pkg.path('game', 'assets')), ['eel.png', 'manifest.json']);
  assert.deepEqual(await readFile(existing.file), png);
  assert.deepEqual(loadManifest(pkg).assets, [existing.entry]);
});

test('parallel downloads retain both entries and never overwrite an existing disk file', async (t) => {
  const { pkg, run } = await fixture(t);
  const [a, b] = await Promise.all([
    run('/eel.png', { out: 'a.png' }),
    run('/eel.png', { out: 'b.png' }),
  ]);
  assert.deepEqual(new Set(loadManifest(pkg).assets.map((entry) => entry.path)), new Set(['a.png', 'b.png']));
  const existing = pkg.path('game', 'assets', 'existing.png');
  await writeFile(existing, 'other bytes');
  await assert.rejects(run('/eel.png', { out: 'existing.png' }), { code: 'EEXIST' });
  assert.equal(await readFile(existing, 'utf8'), 'other bytes');
  assert.equal(loadManifest(pkg).assets.length, 2);
  assert.deepEqual(await readFile(a.file), await readFile(b.file));
});

test('respects the art line and never follows a symlink out of the asset directory', async (t) => {
  const { pkg, run, requestCount } = await fixture(t, 'code');
  await assert.rejects(run('/eel.png'), /outside the code art line/);
  assert.equal(requestCount(), 0);
  const result = await run('/eel.png', { sourceKind: 'reuse', license: 'MIT' });
  assert.equal(result.entry.source.kind, 'reuse');
  assert.equal(checkManifest(pkg).ok, true);
  await assert.rejects(run('/redirect', { sourceKind: 'reuse', out: 'reference.data' }), /cannot infer asset kind/);
  const custom = await run('/redirect', { sourceKind: 'reuse', out: 'reference.data', kind: 'reference' });
  assert.equal(custom.entry.kind, 'reference');
  assert.deepEqual(await readFile(custom.file), png);

  const outside = pkg.path('outside');
  await mkdir(outside);
  await symlink(outside, pkg.path('game', 'assets', 'link'), 'dir');
  await assert.rejects(run('/eel.png', { sourceKind: 'reuse', out: 'link/new.png' }), /real directory/);
  assert.deepEqual(await readdir(outside), []);
  assert.deepEqual(loadManifest(pkg).assets, [result.entry, custom.entry]);
});
