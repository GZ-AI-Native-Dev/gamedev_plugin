import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadPackage, UsageError } from '../lib/runtime.mjs';

const required = {
  id: 'manifest-key-test', title: 'Manifest Key Test', genre: 'simulation',
  entry: 'game/index.html', version: '1.0.0', knowledgeGoal: 'Test manifest keys',
};

function load(t, extra) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-manifest-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'ga.json'), `${JSON.stringify(required).slice(0, -1)}, ${extra}}`);
  return loadPackage(dir).manifest;
}

test('loadPackage rejects a repeated top-level manifest key', (t) => {
  const error = new UsageError('ga.json repeats key at $.id');
  assert.throws(() => load(t, '"id": "replacement"'), error);
});

test('loadPackage identifies a nested duplicate by its full path', (t) => {
  assert.throws(() => load(t, String.raw`"playtest": { "rolloutDepth": 24, "rollout\u0044epth": 12 }`), {
    message: 'ga.json repeats key at $.playtest.rolloutDepth',
  });
  assert.throws(() => load(t, '"groups": [null, [{"timing.ms": 10, "timing.ms": 20}]]'), {
    message: 'ga.json repeats key at $.groups[1][0]["timing.ms"]',
  });
});

test('loadPackage allows keys in separate objects and key-like text inside values', (t) => {
  const description = String.raw`{"rolloutDepth": 1, "rolloutDepth": 2} \ ["quoted"], {"braces"}`;
  const accepted = {
    playtest: { rolloutDepth: 24, description },
    groups: [{ rolloutDepth: 12 }, { rolloutDepth: 18 }],
    ['__proto__']: null,
    constructor: { toString: 'allowed' },
  };
  const extra = JSON.stringify(accepted).slice(1, -1);
  assert.deepEqual(load(t, extra), { ...required, ...accepted });
});
