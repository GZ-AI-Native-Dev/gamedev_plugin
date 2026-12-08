import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { NodeIO } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import sharp from 'sharp';

const cli = fileURLToPath(new URL('../../../../cli/ga.mjs', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const lock = readJson(new URL('./sources.lock.json', import.meta.url));
const recipe = (id) => readJson(new URL(`./recipes/${id}.json`, import.meta.url));
const root = process.env.GA_SOURCE_CATALOGUE_DIR && resolve(process.env.GA_SOURCE_CATALOGUE_DIR);
const offline = { skip: root ? false : 'Set GA_SOURCE_CATALOGUE_DIR to the prepared sources.' };
const sha256 = (body) => createHash('sha256').update(body).digest('hex');

test('source pins and recipe IDs', () => {
  assert.equal(new Set(lock.sources.map((row) => row.id)).size, lock.sources.length);
  for (const source of lock.sources) {
    assert.match(source.release, /^https:\/\//);
    assert.match(source.licenseUrl, /^https:\/\//);
    assert.match(source.license, /^(CC0-1\.0|OFL-1\.1)$/);
    assert.ok(source.author && source.version && source.files.length, source.id);
    for (const file of source.files) {
      assert.match(file.sha256, /^[0-9a-f]{64}$/);
      assert.ok(file.bytes > 0);
      if (file.url) assert.match(file.url, /^https:\/\//);
      else assert.ok(file.member && source.files.some(({ path }) => path === file.archive));
    }
  }
});

test('downloaded and extracted bytes match the source pins', offline, (t) => {
  const files = lock.sources.flatMap((source) => source.files);
  for (const file of files) {
    const body = readFileSync(join(root, file.path));
    assert.equal(body.length, file.bytes, file.path);
    assert.equal(sha256(body), file.sha256, file.path);
  }
  t.diagnostic(`${lock.sources.length} sources, ${files.length} pinned files`);
});

test('atlas recipes point to occupied cells on the pinned sheets', offline, async (t) => {
  const sheets = [
    ['farm', 'crops.png', 192, 160],
    ['farm-structures', 'farm-structures.png', 320, 128],
    ['interior', 'interior.png', 160, 112],
    ['hi-bit', 'nature.png', 512, 224],
    ['isometric', 'iso.png', 256, 288],
    ['controller', 'controller.png', 48, 27],
  ];
  for (const [id, file, width, height] of sheets) {
    const image = sharp(join(root, file));
    const metadata = await image.metadata();
    assert.deepEqual([metadata.width, metadata.height, metadata.hasAlpha], [width, height, true], file);
    const format = recipe(id);
    const frames = format.frames ?? [{ name: id, rect: [0, 0, width, height] }];
    for (const { name, rect, pivot = format.pivot } of frames) {
      const [left, top, w, h] = rect;
      assert.ok(left >= 0 && top >= 0 && left + w <= width && top + h <= height, name);
      assert.ok(pivot[0] >= 0 && pivot[0] <= w && pivot[1] >= 0 && pivot[1] <= h, name);
      const { data } = await image.clone().extract({ left, top, width: w, height: h })
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.ok(data.some((alpha, index) => index % 4 === 3 && alpha > 240), name);
    }
    t.diagnostic(`${id}: ${width}x${height}, ${frames.length} occupied ${frames.length === 1 ? 'frame' : 'frames'}`);
  }
});

test('model fits the geometry starting budget and prepared maps decode at 512px', offline, async (t) => {
  const io = new NodeIO();
  const file = join(root, 'crate.glb');
  const crate = await io.read(file);
  const source = await io.read(join(root, 'crate', 'wooden_crate_02_1k.gltf'));
  const sourceBounds = getBounds(source.getRoot().getDefaultScene());
  const mergedBounds = getBounds(crate.getRoot().getDefaultScene());
  for (const key of ['min', 'max']) {
    for (const [axis, value] of sourceBounds[key].entries()) {
      assert.ok(Math.abs(value - mergedBounds[key][axis]) < 0.000001, `${key} ${axis}`);
    }
  }
  const glb = await io.binaryToJSON(readFileSync(file));
  assert.ok(glb.json.buffers.every((buffer) => buffer.uri === undefined));
  assert.ok(glb.json.images.every((image) => image.bufferView !== undefined));
  const primitives = crate.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
  const triangles = primitives.reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0);
  const limits = recipe('model').budgets.phone;
  assert.equal(triangles, 5176);
  assert.equal(primitives.length, 1);
  assert.ok(triangles <= limits.triangles && primitives.length <= limits.drawCalls);
  const maps = ['diff', 'nor_gl', 'arm'];
  for (const map of maps) {
    const file = join(root, 'wood-512', `${map}.jpg`);
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [512, 512]);
    assert.ok(data.length > 0);
    t.diagnostic(`${map}.jpg: 512x512, ${readFileSync(file).length} B`);
  }
  t.diagnostic(`embedded GLB: ${triangles} triangles, ${primitives.length} primitive`);
});

test('asset check accepts the texture and font ledger, then rejects a missing file', offline, (t) => {
  const pkg = mkdtempSync(join(root, 'ledger-probe-'));
  t.after(() => rmSync(pkg, { recursive: true, force: true }));
  const assets = join(pkg, 'game', 'assets');
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(pkg, 'ga.json'), JSON.stringify({
    id: 'catalogue-probe', title: 'Catalogue Probe', genre: 'sandbox',
    entry: 'game/index.html', version: '0.1.0', knowledgeGoal: 'Place a crate on level ground.',
    art: { line: 'open' },
  }));

  const entries = [
    ['texture', 'texture', 'wood-512/diff.jpg', 'wood-diff.jpg'],
    ['cjk', 'font', 'game-cjk-sample.woff2', 'game-cjk-sample.woff2'],
  ].map(([id, kind, input, output]) => {
    const { author, license, release: url } = lock.sources.find((source) => source.id === id);
    const body = readFileSync(join(root, input));
    if (kind === 'font') assert.equal(body.toString('ascii', 0, 4), 'wOF2');
    writeFileSync(join(assets, output), body);
    return { path: output, kind, sha256: sha256(body), source: { kind: 'pack', author, license, url } };
  });

  const manifest = join(assets, 'manifest.json');
  const initial = JSON.stringify({ version: 1, assets: entries });
  writeFileSync(manifest, initial);
  const run = (args) => spawnSync(process.execPath, [cli, 'assets', ...args], { encoding: 'utf8' });
  const accepted = run(['check', pkg]);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /2 asset files \(pack 2\)/);
  t.diagnostic(accepted.stdout.trim());

  const badPng = join(pkg, 'bad.png');
  writeFileSync(badPng, 'invalid PNG bytes');
  const rejected = run(['import', pkg, badPng, '--kind', 'sprite', '--license', 'own']);
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /image bytes must match the PNG extension/);
  assert.equal(readFileSync(manifest, 'utf8'), initial);
  assert.equal(existsSync(join(assets, 'imported')), false);
  t.diagnostic(`invalid PNG exit ${rejected.status}: ${rejected.stderr.split('\n')[0]}`);

  rmSync(join(assets, 'wood-diff.jpg'));
  const missing = run(['check', pkg]);
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /wood-diff\.jpg is in the manifest but missing on disk/);
  t.diagnostic(missing.stdout.trim());
});
