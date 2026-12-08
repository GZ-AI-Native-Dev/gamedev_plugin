import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const releaseAsset = /^games\/[^/]+\/(?:store|design)\//u;
const unixHome = /(?:^|[\s\0"'(<={\[>:]|file:\/\/)\/(?:Users|home)\/[^\s/"'<>]+/iu;
const windowsFolders = /(?:^|[\s\0"'(<={\[>]|file:\/\/\/)[a-z]:(?:\\+|\/)[a-z\d_.~ -]+(?:\\+|\/)[a-z\d_.~ -]+/iu;
const windowsPathInText = /(?:^|[\s"'(<={\[>]|file:\/\/\/)[a-z]:(?:\\+|\/)[^\s\\/"'<>]+/iu;

function assertPortableAssets(directory, trackedFiles) {
  const violations = trackedFiles.filter((file) => {
    if (!releaseAsset.test(file)) return false;
    const contents = readFileSync(join(directory, file), 'utf8').replaceAll('\\/', '/');
    const text = !contents.includes('\0') && !contents.includes('\uFFFD');
    return unixHome.test(contents) || windowsFolders.test(contents)
      || (text && windowsPathInText.test(contents));
  });
  assert.deepEqual(violations, [], 'Tracked store/design files must use portable paths (file names only)');
}

test('tracked store and design files contain no workstation paths', (t) => {
  const tracked = execFileSync('git', ['ls-files', '-z', '--cached'], {
    cwd: root, encoding: 'utf8',
  }).split('\0').filter((file) => releaseAsset.test(file));
  assert.ok(tracked.length > 0, 'Git must list store or design files');
  t.diagnostic(`Checked ${tracked.length} tracked store/design files`);
  assertPortableAssets(root, tracked);
});

test('the privacy guard accepts relative paths and rejects planted workstation paths', (t) => {
  const fixture = mkdtempSync(join(tmpdir(), 'ga-release-privacy-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const tracked = ['games/demo/store/provenance.json', 'games/demo/design/art.md', 'games/demo/store/cover.jpg'];
  const portable = 'Reference: games/demo/design/home/cover.jpg\nURL: https://example.invalid/home/covers\n';
  for (const file of tracked) {
    mkdirSync(dirname(join(fixture, file)), { recursive: true });
    writeFileSync(join(fixture, file), portable);
  }
  assertPortableAssets(fixture, tracked);

  for (const [file, content] of [
    [tracked[0], '{"reference":"/Users/synthetic/game.webp"}'],
    [tracked[0], String.raw`{"reference":"\/home\/synthetic\/game.webp"}`],
    [tracked[0], '{"reference":"file:///Users/synthetic/game.webp"}'],
    [tracked[1], String.raw`"C:\\Users\\synthetic\\game.webp"`],
    [tracked[1], '"D:/Users/synthetic/game.webp"'],
    [tracked[1], String.raw`"C:\\capture.jpg"`],
    [tracked[1], '"D:/capture.jpg"'],
    [tracked[2], Buffer.from('\x00source=/Users/synthetic/game.webp\x00', 'latin1')],
  ]) {
    writeFileSync(join(fixture, file), content);
    assert.throws(() => assertPortableAssets(fixture, tracked), (error) => (
      error.code === 'ERR_ASSERTION' && error.actual.length === 1 && error.actual[0] === file
    ));
    writeFileSync(join(fixture, file), portable);
  }
});
