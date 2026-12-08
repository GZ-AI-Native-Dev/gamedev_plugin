import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { verificationDigest } from '../lib/registry.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { styleConformance } from '../lib/styles.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const ga = (...args) => execFileSync(process.execPath, [path.join(repo, 'harness/cli/ga.mjs'), ...args]);

function temp(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-style-refresh-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('store digest excludes pack outputs and still binds other root store files', (t) => {
  const root = temp(t);
  const store = path.join(root, 'store');
  mkdirSync(store);
  const output = path.join(store, 'play.gif');
  const report = path.join(store, 'pack-report.json');
  const runtimeImage = path.join(store, 'board.png');
  const hubCover = path.join(store, 'keyart-3x4.webp');
  for (const file of [output, report, runtimeImage, hubCover]) writeFileSync(file, 'before');
  const verified = verificationDigest(root);
  writeFileSync(output, 'after');
  writeFileSync(report, 'after');
  writeFileSync(hubCover, 'after');
  assert.equal(verificationDigest(root), verified);
  writeFileSync(runtimeImage, 'after');
  assert.notEqual(verificationDigest(root), verified);
});

test('a stale cozy-pixel manifest fails STYLE002 and the refresh command restores canonical bytes', async (t) => {
  const root = path.join(temp(t), 'game-package');
  ga('init', root, '--id', 'style-refresh-fixture', '--title', 'Style fixture', '--style', 'cozy-pixel');
  const pkg = loadPackage(root);
  const installed = pkg.path('game', 'style-pack', 'pack.json');
  const canonical = readFileSync(installed);
  const tokensFile = pkg.path('game', 'style-pack', 'tokens.css');
  const tokens = readFileSync(tokensFile);
  const stalePack = JSON.parse(canonical);
  stalePack.name.en = 'Older revision';
  writeFileSync(installed, JSON.stringify(stalePack));

  const browser = await openBrowser();
  t.after(() => browser.close());
  const server = await serve(root);
  t.after(() => server.close());
  const verify = () => styleConformance(repo, { pkg, browser, base: server.base });
  const stale = await verify();
  assert.equal(stale.status, 'FAIL');
  assert.ok(stale.details.problems.some(({ id, path, message }) =>
    id === 'STYLE002' && path === 'game/style-pack/pack.json' && message.includes('ga style refresh <dir>')));

  ga('style', 'refresh', root);
  assert.deepEqual(readFileSync(installed), canonical);
  assert.deepEqual(readFileSync(tokensFile), tokens);
  const refreshed = await verify();
  assert.equal(refreshed.status, 'PASS', JSON.stringify(refreshed.details.problems));
});
