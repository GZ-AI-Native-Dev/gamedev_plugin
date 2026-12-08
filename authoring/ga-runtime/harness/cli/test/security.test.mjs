import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { fetchAsset } from '../lib/assets-fetch.mjs';
import { loadEnv } from '../lib/env.mjs';
import { loadPackage, serve } from '../lib/runtime.mjs';
import { prepareSession, runSession } from '../lib/session.mjs';

async function scratch(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-security-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('the static server serves regular package files and rejects links and noncanonical paths', async (t) => {
  const dir = await scratch(t);
  const root = path.join(dir, 'game');
  const sibling = path.join(dir, 'game-preview');
  await mkdir(root);
  await mkdir(sibling);
  await writeFile(path.join(root, 'index.html'), 'Game');
  await writeFile(path.join(sibling, 'index.html'), 'Preview');
  await symlink(sibling, path.join(root, 'preview'));
  await symlink(path.join(sibling, 'index.html'), path.join(root, 'shortcut.html'));
  const nested = path.join(root, 'nested');
  await mkdir(nested);
  await symlink(path.join(root, 'index.html'), path.join(nested, 'index.html'));
  const { base, close } = await serve(root);
  t.after(close);

  const regular = await fetch(base + '/?lang=en');
  assert.equal(regular.status, 200);
  assert.equal(regular.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await regular.text(), 'Game');
  const head = await fetch(base + '/index.html', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  for (const name of ['shortcut.html', 'preview/index.html', 'nested/']) {
    const response = await fetch(base + '/' + name);
    assert.equal(response.status, 404);
    await response.text();
  }
  const status = (pathname, headers) => new Promise((resolve, reject) => {
    const req = request(base, { path: pathname, headers }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.once('error', reject);
    req.end();
  });
  assert.equal(await status('/./index.html'), 404);
  assert.equal(await status('/index.html', { host: 'unrelated.example' }), 400);
});

test('ga serve --raw serves a plain directory and refuses links outside it', { timeout: 30_000 }, async (t) => {
  const dir = await scratch(t);
  const root = path.join(dir, 'plain');
  await mkdir(root);
  await writeFile(path.join(root, 'index.html'), 'Plain preview');
  const outside = path.join(dir, 'outside.html');
  await writeFile(outside, 'Outside preview');
  await symlink(outside, path.join(root, 'outside.html'));

  const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
  const child = spawn(process.execPath, [cli, 'serve', root, '--raw'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'close');
  t.after(async () => {
    child.kill();
    await exited;
  });

  const lines = createInterface({ input: child.stdout });
  t.after(() => lines.close());
  const [base] = await Promise.race([once(lines, 'line', { signal: t.signal }), exited]);
  assert.match(String(base), /^http:\/\/127\.0\.0\.1:\d+$/);
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), 'Plain preview');
  const denied = await fetch(`${base}/outside.html`);
  assert.equal(denied.status, 404);
  assert.equal(await denied.text(), 'not found');
});

const kernel = new URL('../../kits/engine-templates/browser/game/ga-kernel.js', import.meta.url);
const manifest = { id: 'security-fixture', title: 'Security fixture', knowledgeGoal: 'x', genre: 'x',
  entry: 'game/index.html', version: '1' };

async function rulesFixture(t, rules, exportPrefix = 'window.GAME_RULES =') {
  const dir = await scratch(t);
  await mkdir(path.join(dir, 'game'));
  await writeFile(path.join(dir, 'ga.json'), JSON.stringify(manifest));
  await copyFile(kernel, path.join(dir, 'game', 'ga-kernel.js'));
  await writeFile(path.join(dir, 'game', 'rules.js'), `${exportPrefix} {
    init: () => ({}),
    actions: () => [{ id: 'wait', idle: true }],
    apply() {}, status: (s) => s.turn ? 'won' : 'playing', progress: (s) => s.turn,
    ${rules}
  };`);
  return dir;
}

test('headless calls use plain JSON and keep Node and network APIs out of rules', async (t) => {
  const dir = await rulesFixture(t, `init() {
    return { node: [typeof process, typeof require, typeof Buffer], network: typeof fetch };
  }`);
  const env = await loadEnv(dir);
  t.after(env.close);
  const start = env.reset({ seed: 27 });
  assert.deepEqual(start.observation.node, ['undefined', 'undefined', 'undefined']);
  assert.equal(start.observation.network, 'undefined');
  const saved = env.snapshot();
  saved.state.node.push('host-only');
  assert.equal(env.observe().node.length, 3);
  assert.equal(env.step({ action: 'wait' }).terminated, true);
  assert.deepEqual(env.restore(env.snapshot()).observation.node, start.observation.node);
});

test('headless rule callbacks and their microtasks run inside the turn time budget', async (t) => {
  // Calibrate the callback against CPU time so the fixture holds under scheduler contention.
  const work = (iterations) => `for (let i = 0; i < ${iterations}; i++) Date.now();`;
  const sampleIterations = 1_000_000;
  const sample = new vm.Script(`(() => { ${work(sampleIterations)} })()`);
  const context = vm.createContext(Object.create(null));
  sample.runInContext(context);
  const cpuUsage = process.threadCpuUsage ?? process.cpuUsage;
  const started = cpuUsage();
  sample.runInContext(context);
  const { user, system } = cpuUsage(started);
  const iterations = Math.ceil(sampleIterations * 1_600_000 / (user + system));
  const dir = await rulesFixture(t, `apply() {
    Promise.resolve().then(() => {
      ${work(iterations)}
    });
  }`);
  const env = await loadEnv(dir);
  t.after(env.close);
  assert.equal(env.reset().status, 'playing');
  assert.throws(() => env.step({ action: 'wait' }), /timed out/);
  assert.throws(() => env.reset(), /timed out/);
});

test('headless refuses oversized replies and closes the affected runtime', async (t) => {
  const dir = await rulesFixture(t, `phase: () => 'a'.repeat(9 * 1024 * 1024)`);
  const env = await loadEnv(dir);
  t.after(env.close);
  assert.equal(env.reset().status, 'playing');
  assert.throws(() => env.api.phase(), /response exceeds 8 MiB/);
  assert.throws(() => env.snapshot(), /response exceeds 8 MiB/);
});

test('headless only reads regular files within the source budget', async (t) => {
  const dir = await rulesFixture(t, '');
  const rulesFile = path.join(dir, 'game', 'rules.js');
  await truncate(rulesFile, 4 * 1024 * 1024 + 1);
  await assert.rejects(loadEnv(dir), /source exceeds 4 MiB/);
  await rm(rulesFile);
  await symlink(fileURLToPath(kernel), rulesFile);
  await assert.rejects(loadEnv(dir), /regular package file/);
});

test('headless supports self-contained ES module rules with the Node VM modules flag', {
  skip: typeof vm.SourceTextModule !== 'function' && 'requires Node VM modules support',
}, async (t) => {
  const dir = await rulesFixture(t, '', 'export default');
  const env = await loadEnv(dir);
  t.after(env.close);
  assert.equal(env.reset().status, 'playing');
  assert.equal(env.step({ action: 'wait' }).status, 'won');
});

test('asset imports refuse nonpublic addresses by default and check redirected destinations', async (t) => {
  const dir = await scratch(t);
  await writeFile(path.join(dir, 'ga.json'), JSON.stringify(manifest));
  const pkg = loadPackage(dir);
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    if (req.url === '/redirect') {
      res.writeHead(302, { location: 'http://192.0.2.1/reference.txt' }).end();
    } else if (req.url === '/wrong.txt') {
      res.writeHead(200, { 'content-type': 'image/png' }).end('unused');
    } else {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('reference text');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;
  const run = (url, options = {}) => fetchAsset(pkg, { url, out: 'reference.txt', license: 'CC0', author: 'Fixture', ...options });
  const base = `http://127.0.0.1:${port}`;
  for (const address of ['127.0.0.1', 'localhost', '10.0.0.1', '[::1]', '[::ffff:127.0.0.1]', '[fc00::1]']) {
    await assert.rejects(run(`http://${address}:${port}/reference.txt`), /must resolve to a public address/);
  }
  await assert.rejects(run(base + '/reference.txt', { maxBytes: 64 * 1024 * 1024 + 1 }), /64 MiB/);
  await assert.rejects(run(base + '/reference.txt', { out: 'unexpected.html', kind: 'reference' }), /document extension/);
  assert.equal(requests, 0);
  await assert.rejects(run(base + '/redirect', { allowLoopback: true }), /must resolve to a public address/);
  await assert.rejects(run(base + '/wrong.txt', { allowLoopback: true }), /Content-Type/);
  const { file } = await run(base + '/reference.txt', { allowLoopback: true });
  assert.equal(await readFile(file, 'utf8'), 'reference text');
  assert.equal(requests, 3);
});

test('review sessions reject output links and keep existing logs intact', async (t) => {
  const dir = await scratch(t);
  const root = path.join(dir, 'package');
  await mkdir(root);
  await symlink(dir, path.join(root, 'qa'));
  assert.throws(() => prepareSession('review', { pkg: { root }, repo: dir }, 'manual'), /real directory/);

  const promptFile = path.join(dir, 'review.prompt.md');
  const log = path.join(dir, 'review.log');
  await writeFile(promptFile, 'Review');
  await writeFile(log, 'Prior review');
  const cmd = { bin: process.execPath, args: ['--version'], cwd: dir };
  await assert.rejects(runSession({ promptFile, cmd }), { code: 'EEXIST' });
  assert.equal(await readFile(log, 'utf8'), 'Prior review');
});
