import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { serve } from '../lib/runtime.mjs';

function get(base, url, encoding, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(base + url, { method, headers: { 'accept-encoding': encoding } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

test('engine sidecars negotiate encoding and preserve native MIME, HEAD and identity fallback', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-engine-serve-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const raw = Buffer.alloc(2048);
  const br = brotliCompressSync(raw), gzip = gzipSync(raw);
  await writeFile(path.join(root, 'index.wasm'), raw);
  await writeFile(path.join(root, 'index.wasm.br'), br);
  await writeFile(path.join(root, 'index.wasm.gz'), gzip);
  await writeFile(path.join(root, 'index.pck'), raw);
  await writeFile(path.join(root, 'index.pck.br'), br);
  const server = await serve(root);
  t.after(() => server.close());

  const wasm = await get(server.base, '/index.wasm', 'gzip, br');
  assert.equal(wasm.status, 200);
  assert.equal(wasm.headers['content-type'], 'application/wasm');
  assert.equal(wasm.headers['content-encoding'], 'br');
  assert.equal(wasm.headers.vary, 'Accept-Encoding');
  assert.equal(wasm.headers['content-length'], String(br.length));
  assert.deepEqual(wasm.body, br);

  const head = await get(server.base, '/index.wasm', 'br;q=0.3, gzip', 'HEAD');
  assert.equal(head.headers['content-encoding'], 'gzip');
  assert.equal(head.headers['content-length'], String(gzip.length));
  assert.equal(head.body.length, 0);

  const disabled = await get(server.base, '/index.wasm', 'br;q=0,gzip;q=0');
  assert.equal(disabled.headers['content-encoding'], undefined);
  assert.deepEqual(disabled.body, raw);

  const pck = await get(server.base, '/index.pck', 'br');
  assert.equal(pck.headers['content-type'], 'application/octet-stream');
  assert.deepEqual(pck.body, br);

  await utimes(path.join(root, 'index.wasm.br'), 0, 0);
  const stale = await get(server.base, '/index.wasm', 'br');
  assert.equal(stale.headers['content-encoding'], undefined);
  assert.deepEqual(stale.body, raw);
});
