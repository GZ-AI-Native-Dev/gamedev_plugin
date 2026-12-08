import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = 'scripts/sync-hosts.mjs';

function sync(dir, ...args) {
  const run = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
  if (run.error) throw run.error;
  return run;
}

test('the host tables match hosts.json', () => {
  const run = sync(root, '--check');
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, '');
});

test('check reports a hand edit to a host table without replacing it, and generation repairs it', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-host-drift-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const item of [script, 'harness/cli/lib/hosts.json', 'integrations', 'README.md', 'README_zh.md']) {
    cpSync(path.join(root, item), path.join(dir, item), { recursive: true });
  }
  const readme = path.join(dir, 'README_zh.md');
  const edited = readFileSync(readme, 'utf8').replace('| nanobot | — | — |', '| nanobot | ✓ | — |');
  writeFileSync(readme, edited);
  const check = sync(dir, '--check');
  assert.equal(check.status, 1);
  assert.match(check.stderr, /Host table drift: README_zh\.md/u);
  assert.equal(readFileSync(readme, 'utf8'), edited);
  assert.equal(sync(dir).status, 0);
  assert.equal(sync(dir, '--check').status, 0);
});

test('every review host has a session adapter and every model host an image adapter', async () => {
  const { REVIEW_HOSTS, MODEL_HOSTS } = await import('../lib/hosts.mjs');
  const { SESSION_ADAPTERS } = await import('../lib/session.mjs');
  for (const host of REVIEW_HOSTS) assert.ok(SESSION_ADAPTERS.includes(host), host);
  const source = readFileSync(path.join(root, 'harness/cli/lib/review-host.mjs'), 'utf8');
  for (const host of MODEL_HOSTS) assert.match(source, new RegExp(`^  ${host}: \\[`, 'm'), host);
});
