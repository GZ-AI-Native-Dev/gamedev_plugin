import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { importAsset } from '../lib/asset-import.mjs';
import { checkManifest, checkPixels } from '../lib/assets.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { writeFixtures } from './fixtures/asset-import-original/fixture.mjs';
import { spawnSync as __which } from 'node:child_process';
// Audio import needs `ffmpeg`; skip those cases on machines without it (ga doctor reports it).
const NO_FFMPEG = !process.env.GA_ASSET_FFMPEG && __which('sh', ['-c', 'command -v ffmpeg']).status !== 0 && 'needs ffmpeg on PATH or GA_ASSET_FFMPEG';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const tools = createRequire(process.env.GA_ASSET_TOOLS
  ? path.resolve(process.env.GA_ASSET_TOOLS, 'package.json') : import.meta.url);
const own = { license: 'own', author: 'Game-Anything contributors' };
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
let base, fixture;

const art = {
  ramps: { amber: ['#352519', '#d19c50'], blue: ['#192c35', '#6cb9cd'] },
  defaultRamp: 'amber',
  outline: { width: 1, color: '#161721' },
  light: { direction: [0, 0, 1], ambient: 1, key: 1 },
  shadow: { color: '#161721', opacity: 0, radiusX: 0, radiusY: 0 },
};
const swatches = { '#d23c1e': 'amber', '#3796cd': 'blue' };

before(async () => {
  base = mkdtempSync(path.join(os.tmpdir(), 'ga-asset-import-test-'));
  fixture = await writeFixtures(base, { sharp: tools('sharp'), ...tools('@gltf-transform/core') });
});
after(() => { if (base) rmSync(base, { recursive: true, force: true }); });

function starter(id, artLine = 'code') {
  const dir = path.join(base, id);
  const result = spawnSync(process.execPath, [cli, 'init', dir, '--id', id, '--title', 'Import yard', '--engine', 'scene'],
    { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const file = path.join(dir, 'ga.json');
  writeFileSync(file, JSON.stringify({ ...json(file), art: { line: artLine } }));
  return loadPackage(dir);
}

function asset(pkg, entry) {
  return pkg.path('game', 'assets', entry.path);
}

test('the first sprite import upgrades an empty legacy scaffold ledger', () => {
  const root = path.join(base, 'first-game');
  const init = spawnSync(process.execPath, [cli, 'init', root, '--id', 'first-game',
    '--title', 'Bakery', '--template', 'room-management'], { encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  const pkg = loadPackage(root);
  const ledger = pkg.path('game/assets/manifest.json');
  const run = () => spawnSync(process.execPath, [cli, 'assets', 'import', root, fixture.hero,
    '--kind', 'sprite', '--license', own.license, '--author', own.author, '--json'], { encoding: 'utf8' });

  writeFileSync(ledger, JSON.stringify({ assets: [{ path: 'existing.png' }] }));
  const invalid = run();
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /requires a version 1 manifest/);
  assert.deepEqual(json(ledger), { assets: [{ path: 'existing.png' }] });

  writeFileSync(ledger, JSON.stringify({ assets: [] }));
  const imported = run();
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(json(ledger).version, 1);
  assert.deepEqual(json(ledger).assets, JSON.parse(imported.stdout).entries);
  assert.equal(checkManifest(pkg).ok, true);
});

test('cold import bakes palette, pivots, compressed geometry and trimmed sound, then `phaser` uses the sprite', { timeout: 180_000, skip: NO_FFMPEG }, async (t) => {
  const pkg = starter('import-yard');
  const preexistingAssets = json(pkg.path('game', 'assets', 'manifest.json')).assets;
  writeFileSync(pkg.path('design', 'art-import.json'), JSON.stringify(art));
  const atlasOptions = { ...own, source: fixture.atlas, kind: 'atlas', recipe: {
    grid: '2x1', names: ['rest', 'throw'], pivot: [16, 26], swatches,
  } };
  const atlas = await importAsset(pkg, atlasOptions);
  assert.deepEqual(atlas.entries.map(({ size, pivot }) => ({ size, pivot })), [
    { size: { w: 14, h: 23 }, pivot: { x: 9, y: 22 } },
    { size: { w: 19, h: 18 }, pivot: { x: 11, y: 19 } },
  ]);
  const [rest, thrown] = atlas.entries;
  const sharp = tools('sharp');
  const firstPixel = async (entry) => {
    const { data, info } = await sharp(asset(pkg, entry)).raw().toBuffer({ resolveWithObject: true });
    return Array.from(data.subarray((5 * info.width + 5) * 4, (5 * info.width + 5) * 4 + 4));
  };
  assert.deepEqual(await firstPixel(rest), [209, 156, 80, 255]);
  assert.deepEqual(await firstPixel(thrown), [108, 185, 205, 255]);

  for (const codec of ['meshopt', 'draco']) {
    const result = await importAsset(pkg, { ...own, source: fixture.model, recipe: { codec, maxTexture: 32 } });
    const [model, parts, thumb] = result.entries;
    const modelData = readFileSync(asset(pkg, model));
    assert.equal(modelData.subarray(0, 4).toString(), 'glTF');
    const gltf = JSON.parse(modelData.subarray(20, 20 + modelData.readUInt32LE(12)).toString());
    assert.ok(gltf.extensionsRequired.includes(codec === 'draco' ? 'KHR_draco_mesh_compression' : 'EXT_meshopt_compression'));
    const report = json(asset(pkg, parts));
    const lever = report.parts.find(({ name }) => name === 'Lever');
    const fixtureBase = report.parts.find(({ name }) => name === 'Signal <base>');
    assert.equal(report.parts.length, 2);
    assert.deepEqual(lever.worldPivot, [2, 1, -1]);
    assert.deepEqual(lever.pivot, [2, 1, -1]);
    assert.equal(lever.parent, fixtureBase.index);
    assert.ok(report.dedup.after.accessors < report.dedup.before.accessors);
    assert.ok(report.dedup.after.meshes < report.dedup.before.meshes);
    assert.deepEqual(report.textures[0].size, [32, 21]);
    assert.equal((await sharp(asset(pkg, thumb)).metadata()).width, 192);
    assert.equal(model.parts, parts.path);
    t.diagnostic(`${codec}: ${modelData.length} bytes, dedup ${JSON.stringify(report.dedup)}, texture 96×64 → 32×21`);
  }
  const audio = await importAsset(pkg, { ...own, source: fixture.audio });
  const sound = audio.entries[0];
  assert.ok(Math.abs(sound.trim.start - 0.25) < 0.01, JSON.stringify(sound.trim));
  assert.ok(Math.abs(sound.trim.end - 1.35) < 0.01, JSON.stringify(sound.trim));
  assert.ok(Math.abs(sound.size.duration - 1.1) < 0.02);
  assert.equal(sound.size.channels, 1);
  assert.equal(sound.size.sampleRate, 48_000);
  assert.ok(Math.abs(sound.loudness.lufs + 18) < 0.25, JSON.stringify(sound.loudness));
  assert.ok(sound.loudness.truePeakDb <= -2);
  const wav = readFileSync(asset(pkg, sound));
  const dataOffset = wav.indexOf('data', 36) + 8;
  assert.equal(wav.readInt16LE(dataOffset + 2 * Math.floor(48_000 * 0.48)), 0, 'internal silence survives trim');
  t.diagnostic(`audio: ${sound.size.duration}s, ${sound.loudness.lufs} LUFS, ${sound.loudness.truePeakDb} dBTP`);

  const manifestFile = pkg.path('game', 'assets', 'manifest.json');
  const manifestBefore = readFileSync(manifestFile);
  const previewBefore = readFileSync(atlas.preview);
  assert.equal((await importAsset(pkg, atlasOptions)).reused, true);
  assert.deepEqual(readFileSync(manifestFile), manifestBefore);
  assert.deepEqual(readFileSync(atlas.preview), previewBefore);
  assert.match(previewBefore.toString(), /Isometric mesh preview/);
  assert.match(previewBefore.toString(), /Signal &lt;base&gt;/);
  assert.match(previewBefore.toString(), /<audio controls/);
  const manifest = json(manifestFile);
  assert.equal(manifest.reuse[0].version, '4.2.1');
  assert.equal(manifest.imports.length, 4);
  assert.deepEqual(manifest.assets.slice(0, preexistingAssets.length), preexistingAssets);
  for (const entry of manifest.assets.slice(preexistingAssets.length)) {
    assert.ok(manifest.imports.find((parent) => parent.id === entry.parentAsset && parent.outputs.includes(entry.path)));
  }
  assert.deepEqual(checkManifest(pkg).problems, []);

  // A disposable copy of the actual scene starter preloads the output into the renderer.
  const scene = pkg.path('game', 'main.js');
  const start = readFileSync(scene, 'utf8');
  const probe = `preload() { this.load.image('imported-signal', './assets/${rest.path}'); }`;
  const create = `create() {
    const signal = this.add.image(0, 0, 'imported-signal').setOrigin(${rest.pivot.x / rest.size.w}, ${rest.pivot.y / rest.size.h}).setDepth(2001);
    window.__IMPORTED_SIGNAL__ = signal;`;
  assert.match(start, /class YardScene[\s\S]*?\bcreate\(\) \{/);
  writeFileSync(scene, start.replace('  create() {', `  ${probe}\n\n  ${create}`));
  const server = await serve(pkg.root);
  t.after(server.close);
  const browser = await openBrowser();
  t.after(() => browser.close());
  assert.deepEqual(await checkPixels(pkg, browser), []);
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const imageResponse = page.waitForResponse((res) => res.url().endsWith(rest.path) && res.ok());
  await page.goto(`${server.base}/game/index.html?fast=1&seed=7`);
  await imageResponse;
  await page.waitForFunction(() => window.__GA__?.version === 1 && window.__IMPORTED_SIGNAL__?.texture.key === 'imported-signal');
  const displayed = await page.evaluate(() => {
    const sprite = window.__IMPORTED_SIGNAL__;
    const image = sprite.texture.getSourceImage();
    return { w: image.width, h: image.height, x: sprite.displayOriginX, y: sprite.displayOriginY,
      visible: sprite.visible, attached: !!sprite.displayList };
  });
  assert.deepEqual(displayed, { ...rest.size, ...rest.pivot, visible: true, attached: true });
  assert.deepEqual(errors, []);
});

test('host artifacts require one real hero and cannot chain through another derivative', { timeout: 120_000 }, async () => {
  const pkg = starter('gen-yard', 'gen');
  const gen = { fromGen: true, provider: 'Fixture host', prompt: 'Original yard signals',
    license: 'Fixture MIT terms', termsUrl: 'https://example.org/terms', at: '2026-12-01T02:00:00Z' };
  const options = { ...gen, source: fixture.hero };
  await assert.rejects(importAsset(pkg, options), /single existing generated hero/);
  await assert.rejects(importAsset(pkg, { ...options, anchor: true, termsUrl: 'file:///tmp/terms' }), /HTTP/);
  const hero = await importAsset(pkg, { ...options, anchor: true });
  const anchor = hero.entries[0].path;
  assert.equal(hero.entries[0].anchor, true);
  assert.equal((await importAsset(pkg, { ...options, anchor: true })).reused, true);
  await assert.rejects(importAsset(pkg, { ...options, anchor: true, name: 'other' }), /one hero/);
  const pose = await importAsset(pkg, { ...gen, source: fixture.atlas, kind: 'atlas', derivedFrom: anchor,
    recipe: { frames: [{ name: 'lift', rect: [32, 0, 32, 32], pivot: [12, 26] }] } });
  assert.equal(pose.entries[0].derivedFrom, anchor);
  assert.equal(pose.entries[0].source.termsUrl, gen.termsUrl);
  await assert.rejects(importAsset(pkg, { ...options, derivedFrom: pose.entries[0].path }), /hero image anchor/);
  assert.deepEqual(checkManifest(pkg).problems, []);
  const sym = pkg.path('game', 'assets', anchor);
  writeFileSync(sym, 'changed');
  await assert.rejects(importAsset(pkg, { ...options, anchor: true }), /changed on disk/);
});

test('invalid provenance, unpublished output and audio edge cases preserve the manifest', { timeout: 120_000, skip: NO_FFMPEG }, async () => {
  const pkg = starter('guard-yard', 'open');
  const manifest = pkg.path('game', 'assets', 'manifest.json');
  const before = readFileSync(manifest);
  const open = { source: fixture.hero, sourceUrl: 'https://example.org/fixtures', author: 'Fixture artist' };
  await assert.rejects(importAsset(pkg, { ...open, license: 'CC-BY-NC-4.0' }), /known licence/);
  await assert.rejects(importAsset(pkg, { ...open, license: 'CC-BY-4.0' }), /attribution/);
  await assert.rejects(importAsset(pkg, { ...own, source: fixture.atlas, kind: 'atlas', grid: '3x1' }), /divide evenly/);
  await assert.rejects(importAsset(pkg, { ...own, source: fixture.silent }), /no audible signal/);
  assert.deepEqual(readFileSync(manifest), before);
  assert.deepEqual(readdirSync(pkg.path('qa', 'asset-import')), []);
  const short = (await importAsset(pkg, { ...own, source: fixture.short })).entries[0];
  assert.equal(short.loudness.mode, 'true-peak');
  assert.equal(short.loudness.lufs, null);
  assert.ok(short.loudness.truePeakDb <= -2);
  const unlisted = pkg.path('game', 'assets', 'standalone.png');
  copyFileSync(fixture.hero, unlisted);
  await assert.rejects(importAsset(pkg, { ...own, source: unlisted }), /already have manifest provenance/);
  rmSync(unlisted);
  const locked = pkg.path('game', 'assets', '.fetch-lock');
  writeFileSync(locked, '');
  await assert.rejects(importAsset(pkg, { ...own, source: fixture.hero }), /already in progress/);
  rmSync(locked);
  assert.equal(existsSync(pkg.path('game', 'assets', '.fetch-lock')), false);

  const preview = pkg.path('qa', 'asset-import', 'index.html');
  const previewBackup = readFileSync(preview);
  const manifestBackup = readFileSync(manifest);
  rmSync(preview);
  symlinkSync(fixture.hero, preview);
  await assert.rejects(importAsset(pkg, { ...own, source: fixture.hero }), /preview must be a regular file/);
  assert.deepEqual(readFileSync(manifest), manifestBackup);
  rmSync(preview);
  writeFileSync(preview, previewBackup);
  assert.deepEqual(checkManifest(pkg).problems, []);
});

test('CC-BY import accepts attribution in the enclosing workspace root', async (t) => {
  const pkg = starter('credited-yard', 'open');
  const notices = path.join(base, 'THIRD_PARTY_NOTICES.md');
  t.after(() => rmSync(notices, { force: true }));
  const sourceUrl = 'https://example.org/fixtures';
  const options = {
    source: fixture.hero, sourceUrl, author: 'Fixture artist', license: 'CC-BY-4.0',
  };
  await assert.rejects(importAsset(pkg, options), /THIRD_PARTY_NOTICES\.md/);
  writeFileSync(notices, `## Hero sprite\nFixture artist · ${sourceUrl} · CC-BY-4.0\n`);
  const result = await importAsset(pkg, options);
  assert.equal(result.entries[0].source.url, sourceUrl);
  assert.deepEqual(checkManifest(pkg).problems, []);
  assert.equal(existsSync(pkg.path('game', 'CREDITS.md')), false);
});

test('private owner-authorized sprite keeps its scope and fails the community licence check', async () => {
  const pkg = starter('private-studio', 'open');
  const pending = {
    source: fixture.atlas, kind: 'atlas', sourceKind: 'owner-authorized',
    recipe: { grid: '2x1' }, rightsHolder: 'Fixture Studio',
    authorizationEvidence: 'private-agreement-17', scope: 'private',
  };
  await assert.rejects(importAsset(pkg, { ...pending, license: 'MIT' }), /cannot be recorded as an open licence/);
  const imported = spawnSync(process.execPath, [cli, 'assets', 'import', pkg.root, pending.source,
    '--kind', pending.kind, '--grid', pending.recipe.grid, '--source-kind', pending.sourceKind,
    '--rights-holder', pending.rightsHolder, '--authorization-evidence', pending.authorizationEvidence,
    '--scope', pending.scope, '--json'], { encoding: 'utf8' });
  assert.equal(imported.status, 0, imported.stderr);
  const result = JSON.parse(imported.stdout);
  assert.deepEqual(result.entries[0].source, {
    kind: 'owner-authorized', holder: 'Fixture Studio', evidence: 'private-agreement-17',
    scope: 'private', license: 'LicenseRef-Owner-Authorized',
  });
  assert.deepEqual(checkManifest(pkg).problems, []);
  const { checkAssetLicenses } = await import('../lib/registry.mjs');
  assert.ok(checkAssetLicenses(pkg.root, pkg.manifest).some((problem) =>
    problem.includes(result.entries[0].path) && /private owner-authorized assets cannot be distributed/.test(problem)));
});
