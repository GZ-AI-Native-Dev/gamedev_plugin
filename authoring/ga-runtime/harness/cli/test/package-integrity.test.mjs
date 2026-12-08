import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkManifest } from '../lib/assets.mjs';
import { playableIdentity } from '../lib/blind.mjs';
import { verificationDigest } from '../lib/registry.mjs';
import { loadPackage } from '../lib/runtime.mjs';
import { listStylePacks } from '../lib/styles.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const cli = path.join(repo, 'harness/cli', 'ga.mjs');

function temp(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-package-integrity-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function put(root, file, content) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function fixture(t) {
  const root = temp(t);
  const manifest = { id: 'package-integrity-fixture', title: 'Packaging fixture', genre: 'puzzle',
    knowledgeGoal: 'Pick a route', entry: 'game/index.html', version: '1.0.0' };
  put(root, 'ga.json', JSON.stringify(manifest));
  put(root, 'game/index.html', '<img src="store/play.gif" alt=""><script src="main.js"></script>');
  put(root, 'game/main.js', 'window.rounds = 1;');
  put(root, 'game/store/play.gif', 'original runtime image');
  return { root, manifest };
}

function ga(args, env = process.env) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env });
  assert.ifError(result.error);
  return result;
}

test('storefront media can be re-recorded while code and runtime media still invalidate verification', (t) => {
  const { root, manifest } = fixture(t);
  const media = ['store/play.gif', 'store/play.webp', 'store/play-sheet.jpg', 'store/cover-16x9.en.png'];
  for (const file of media) put(root, file, 'original store image');
  const verified = verificationDigest(root);
  const playable = playableIdentity(root, manifest).digest;

  for (const file of media) put(root, file, 'replacement store image');
  assert.equal(verificationDigest(root), verified);
  assert.equal(playableIdentity(root, manifest).digest, playable);

  put(root, 'game/main.js', 'window.rounds = 2;');
  assert.notEqual(verificationDigest(root), verified);
  assert.notEqual(playableIdentity(root, manifest).digest, playable);
  put(root, 'game/main.js', 'window.rounds = 1;');
  assert.equal(verificationDigest(root), verified);

  put(root, 'game/store/play.gif', 'replacement runtime image');
  assert.notEqual(verificationDigest(root), verified);
  assert.notEqual(playableIdentity(root, manifest).digest, playable);
});

test('session --run explains explicit package trust before executing the selected host', (t) => {
  const { root } = fixture(t);
  const marker = path.join(root, 'fixture-host-started');
  put(root, 'fixture-host.cjs', "require('node:fs').writeFileSync('fixture-host-started', 'started'); process.exit(23);");
  const env = { ...process.env, GA_AGENT_COMMAND: 'node fixture-host.cjs' };
  const review = ['session', 'review', root, '--host', 'command', '--run'];
  const studio = ['session', 'producer', root, '--host', 'command', '--model', 'fixture', '--run'];

  for (const args of [review, studio]) {
    const denied = ga(args, env);
    assert.notEqual(denied.status, 0);
    assert.match(denied.stderr, /requires --trusted-package even for games in this repository/);
    assert.match(denied.stderr, /ga session review <dir> --host codex --run --trusted-package/);
    assert.equal(existsSync(marker), false);
    assert.equal(existsSync(path.join(root, 'qa')), false);
  }

  const trustedManual = ga(['session', 'review', root, '--host', 'manual', '--run', '--trusted-package'], env);
  assert.notEqual(trustedManual.status, 0);
  assert.match(trustedManual.stderr, /--run requires --host codex, claude, workbuddy or command/);
  assert.equal(existsSync(marker), false);

  const trustedStudio = ga([...studio, '--trusted-package'], env);
  assert.match(trustedStudio.stderr, /supply current package-relative artifacts via --evidence/);
  const trusted = ga([...review, '--trusted-package'], env);
  assert.match(trusted.stderr, /host exited 23/);
  assert.equal(readFileSync(marker, 'utf8'), 'started');
});

test('cozy-pixel init records pinned attribution and the asset gate still rejects an omitted credit', (t) => {
  const root = path.join(temp(t), 'game-package');
  const result = ga(['init', root, '--id', 'package-integrity-cozy', '--title', 'Packaging fixture', '--style', 'cozy-pixel']);
  assert.equal(result.status, 0, result.stderr);
  const pkg = loadPackage(root);
  const ledgerPath = pkg.path('game', 'assets', 'manifest.json');
  const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
  const pack = listStylePacks(repo).find(({ id }) => id === 'cozy-pixel');
  assert.ok(pack.assets.length > 0);
  for (const asset of pack.assets) {
    const relative = `style-${pack.id}/${asset.path}`;
    const entry = ledger.assets.find(({ path }) => path === relative);
    assert.ok(entry, `missing attribution for ${relative}`);
    assert.equal(entry.source.kind, 'reuse');
    assert.equal(entry.source.author, asset.author);
    assert.equal(entry.source.license, asset.license);
    assert.equal(entry.source.sha256, asset.sha256);
  }
  for (const location of ['CREDITS.md', 'game/CREDITS.md', 'game/assets/CREDITS.md']) {
    assert.equal(existsSync(pkg.path(location)), false, location);
  }
  assert.deepEqual(checkManifest(pkg).problems, []);

  const missing = `style-${pack.id}/${pack.assets[0].path}`;
  ledger.assets = ledger.assets.filter(({ path }) => path !== missing);
  writeFileSync(ledgerPath, JSON.stringify(ledger));
  const check = checkManifest(pkg);
  assert.equal(check.ok, false);
  assert.ok(check.problems.some((problem) => problem.includes(missing)), check.problems.join('\n'));
});
