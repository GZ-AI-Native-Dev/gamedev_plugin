import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { publishDirectory } from '../../kits/genre-templates/_shared/publish-dir.mjs';

// Windows refuses to rename a directory onto any existing directory, even an empty one.
const windowsRename = (from, to) => {
  if (existsSync(to)) throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: 'EPERM' });
  renameSync(from, to);
};

function scene() {
  const root = mkdtempSync(path.join(tmpdir(), 'ga-publish-'));
  const staging = path.join(root, '.stage');
  mkdirSync(staging);
  writeFileSync(path.join(staging, 'ga.json'), '{}');
  return { root, staging, target: path.join(root, 'game') };
}

for (const platform of ['win32', 'linux']) {
  test(`publishDirectory moves the staged files into a new directory (${platform})`, () => {
    const { root, staging, target } = scene();
    try {
      publishDirectory(staging, target, { platform, rename: platform === 'win32' ? windowsRename : renameSync });
      assert.equal(readFileSync(path.join(target, 'ga.json'), 'utf8'), '{}');
      assert.equal(existsSync(staging), false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  test(`publishDirectory leaves an existing directory untouched (${platform})`, () => {
    const { root, staging, target } = scene();
    try {
      mkdirSync(target);
      writeFileSync(path.join(target, 'mine.txt'), 'keep');
      assert.throws(() => publishDirectory(staging, target, { platform, rename: windowsRename }), { code: 'EEXIST' });
      assert.equal(readFileSync(path.join(target, 'mine.txt'), 'utf8'), 'keep');
      assert.ok(statSync(path.join(staging, 'ga.json')).isFile());
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}

test('publishDirectory does not retry a Windows-style refusal off Windows', () => {
  const { root, staging, target } = scene();
  try {
    assert.throws(() => publishDirectory(staging, target, { platform: 'linux', rename: windowsRename }), { code: 'EPERM' });
    assert.equal(existsSync(target), false, 'the empty claim is released');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('publishDirectory releases its claim when the move fails for another reason', () => {
  const { root, staging, target } = scene();
  const broken = () => { throw Object.assign(new Error('EIO'), { code: 'EIO' }); };
  try {
    assert.throws(() => publishDirectory(staging, target, { platform: 'win32', rename: broken }), { code: 'EIO' });
    assert.equal(existsSync(target), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
