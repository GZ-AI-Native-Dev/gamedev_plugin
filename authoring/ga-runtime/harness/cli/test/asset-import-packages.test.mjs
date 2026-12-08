import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { checkManifest } from '../lib/assets.mjs';
import { loadPackage, serve } from '../lib/runtime.mjs';
import { buildStyleGallery } from '../lib/styles.mjs';
import { writeFixtures } from './fixtures/asset-import-original/fixture.mjs';
import { edit, installOrchardProbe, installSkaterClips, playSamples } from './fixtures/import-style-packs/browser-witness.mjs';
import { workerBrowser } from './worker-browser.mjs';

const getBrowser = workerBrowser();
const execute = promisify(execFile);
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const cli = path.join(repo, 'harness/cli/ga.mjs');
const require = createRequire(import.meta.url);
const own = ['--license', 'own', '--author', 'Game-Anything contributors'];
const ffmpeg = spawnSync(process.env.GA_ASSET_FFMPEG || 'ffmpeg', ['-version']).status === 0;
const readJSON = (file) => JSON.parse(readFileSync(file));
const writeJSON = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const digest = (body) => createHash('sha256').update(body).digest('hex');
const kept = process.env.GA_ASSET_IMPORT_EVIDENCE_DIR;
let workspace;
let fixture;
const slices = [];

before(async () => {
  if (kept) mkdirSync(kept, { recursive: true });
  workspace = mkdtempSync(path.join(kept ? path.resolve(kept) : os.tmpdir(), 'ga-asset-import-'));
  fixture = await writeFixtures(workspace, { sharp, ...require('@gltf-transform/core') });
});
after(() => { if (workspace && !kept) rmSync(workspace, { recursive: true, force: true }); });

async function runImport(pkg, file, recipe, flags = []) {
  const recipeFile = pkg.path('design', 'recipe.json');
  writeJSON(recipeFile, recipe);
  const { stdout } = await execute(process.execPath, [cli, 'assets', 'import', pkg.root, file, '--recipe', recipeFile, '--json', ...flags]);
  return JSON.parse(stdout);
}

function makePackage(gallery, spec) {
  const { id, pack, title } = spec;
  const root = path.join(workspace, id);
  mkdirSync(root);
  mkdirSync(path.join(root, 'design'));
  cpSync(path.join(gallery, pack), path.join(root, 'game'), { recursive: true });
  cpSync(path.join(gallery, '_shared'), path.join(root, '_shared'), { recursive: true });
  cpSync(new URL('./fixtures/import-style-packs/use-imports.mjs', import.meta.url), path.join(root, '_shared', 'use-imports.mjs'));
  const meshopt = path.join(path.dirname(require.resolve('meshoptimizer')), 'meshopt_decoder.mjs');
  cpSync(meshopt, path.join(root, '_shared', 'meshopt_decoder.mjs'));
  cpSync(path.join(path.dirname(meshopt), 'LICENSE.md'), path.join(root, '_shared', 'MESHOPT-LICENSE.md'));
  writeJSON(path.join(root, 'ga.json'), { id, title, genre: 'arcade', version: '0.0.1',
    domain: spec.domain, knowledgeGoal: spec.capability, art: { line: 'open' }, entry: 'game/en.html' });
  const pkg = loadPackage(root);
  edit(pkg.path('_shared', 'world3d.mjs'), "import * as THREE from './three/three.module.js';",
    "import * as THREE from './three/three.module.js';\nimport { loadModel } from './use-imports.mjs';");
  edit(pkg.path('_shared', 'world3d.mjs'), '(await loader.loadAsync(`assets/style-${document.documentElement.dataset.pack}/${file}`)).scene',
    'await loadModel(loader, file)');
  edit(pkg.path('_shared', 'sample.mjs'), 'export const W', "import { soundUrl } from './use-imports.mjs';\n\nexport const W");
  edit(pkg.path('_shared', 'sample.mjs'), 'const audio = new Audio(hitFile);', 'const audio = new Audio(soundUrl(hitFile));');
  return pkg;
}

const packages = [
  {
    id: 'skate-import', pack: 'toon-3d', model: 'rider.glb', title: 'Skate the Line',
    domain: 'Skating', capability: 'Time a jump at the gate',
    markers: { attachments: { 'right-grip': { node: 'arm-right', translation: [0, -.13, .035] } },
      pivots: { 'ground-contact': { node: 'character-skate-girl' } },
      colliders: { body: { node: 'torso', shape: 'capsule', size: [.15, .29] } } },
    clips: { skate: 'roll', 'skate-grab': 'grab-board' }, previewClips: ['roll', 'grab-board'],
    modelNode: 'character-skate-girl',
  },
  {
    id: 'orchard-import', pack: 'low-poly-diorama', model: 'cart.glb', title: 'Apple Cart',
    domain: 'Orchard picking', capability: 'Pick the available fruit',
    markers: { attachments: { basket: { node: 'cart', translation: [0, .42, 0] } },
      pivots: { axle: { node: 'cart', translation: [0, .21, 0] } },
      colliders: { bed: { node: 'cart', shape: 'box', size: [.8, .3, .6] } } },
    modelNode: 'cart',
  },
];

test('two distinct style sample packages publish the same import contract', { timeout: 180_000 }, async (t) => {
  const gallery = await buildStyleGallery(repo, { dest: path.join(workspace, 'gallery') });
  for (const spec of packages) assert.ok(!gallery.warnings.some((warning) => warning.startsWith(spec.pack)));
  for (const spec of packages) {
    const pkg = makePackage(gallery.root, spec);
    const style = readJSON(pkg.path('game', 'style-pack', 'pack.json'));
    const prefix = `style-${spec.pack}`;
    const source = pkg.path('game', 'assets', prefix, spec.model);
    const texture = style.assets.find(({ path: file }) => file === 'Textures/colormap.png');
    const sourceHash = style.assets.find(({ path: file }) => file === spec.model).sha256;
    assert.equal(digest(readFileSync(source)), sourceHash);
    assert.equal(digest(readFileSync(pkg.path('game', 'assets', prefix, texture.path))), texture.sha256);
    const recipe = { resources: { [texture.path]: texture.sha256 }, maxTexture: 256, ...spec.markers,
      ...(spec.clips && { clips: spec.clips, previewClips: spec.previewClips }),
      budgets: { desktop: { bytes: 2_000_000, triangles: 30_000, textureEdge: 1024, joints: 120 },
        mobile: { bytes: 800_000, triangles: 8_000, textureEdge: 256, decodedTextureBytes: 262_144, joints: 64 } } };
    const imported = await runImport(pkg, source, recipe);
    const model = imported.entries[0];
    const parts = readJSON(pkg.path('game', 'assets', model.parts));
    assert.equal(digest(readFileSync(source)), sourceHash);
    assert.equal(model.derivedFrom, `${prefix}/${spec.model}`);
    assert.equal(model.source.license, 'CC0-1.0');
    assert.equal(parts.markers.length, 3);
    assert.ok(parts.textures.length > 0);
    const output = readFileSync(pkg.path('game', 'assets', model.path));
    const gltf = JSON.parse(output.subarray(20, 20 + output.readUInt32LE(12)));
    assert.ok(gltf.images.every(({ bufferView, uri }) => Number.isInteger(bufferView) && uri === undefined));
    assert.ok(gltf.extensionsRequired.includes('EXT_meshopt_compression'));
    const [shaded, clay, skeleton] = imported.previews;
    for (const file of [shaded, clay]) assert.deepEqual((await sharp(file).metadata()).width, 928);
    assert.equal((await sharp(skeleton).metadata()).height, spec.clips ? 600 : 342);
    const rgb = (file, region) => sharp(file).extract(region).removeAlpha().raw().toBuffer();
    for (let i = 0; i < 4; i++) {
      const region = { left: 19 + i * 224, top: 50, width: 218, height: 224 };
      const textPixels = await rgb(shaded, region);
      const clayPixels = await rgb(clay, region);
      assert.ok(textPixels.some((value, j) => value !== textPixels[j % 3]), 'textured view contains geometry');
      assert.ok(clayPixels.some((value, j) => value !== clayPixels[j % 3]), 'clay view contains geometry');
      assert.notDeepEqual(textPixels, clayPixels);
    }
    if (spec.clips) {
      const pixels = await rgb(skeleton, { left: 19, top: 50, width: 218, height: 224 });
      let cyan = 0;
      for (let i = 0; i < pixels.length; i += 3) {
        if (pixels[i] === 130 && pixels[i + 1] === 222 && pixels[i + 2] === 245) cyan++;
      }
      assert.ok(cyan > 5, 'the sheet paints visible bone lines');
      assert.deepEqual(parts.clips.filter(({ name }) => ['roll', 'grab-board'].includes(name)).map(({ name }) => name), ['roll', 'grab-board']);
      installSkaterClips(pkg);
    } else installOrchardProbe(pkg);
    const manifestFile = pkg.path('game', 'assets', 'manifest.json');
    const before = readFileSync(manifestFile);
    assert.equal((await runImport(pkg, source, recipe)).reused, true);
    assert.deepEqual(readFileSync(manifestFile), before);
    writeJSON(pkg.path('design', 'asset-budgets.json'), { mobile: { triangles: parts.metrics.triangles - 1 } });
    await assert.rejects(runImport(pkg, source, recipe), (error) => {
      const message = `mobile triangles: measured ${parts.metrics.triangles}, limit ${parts.metrics.triangles - 1}`;
      assert.ok(error.stderr.includes(message), error.stderr);
      t.diagnostic(`${spec.id} budget rejection · ${message}`);
      return true;
    });
    rmSync(pkg.path('design', 'asset-budgets.json'));
    await assert.rejects(runImport(pkg, source, { resources: { [texture.path]: 'f'.repeat(64) } }), /GLB image digest mismatch/);
    await assert.rejects(runImport(pkg, source, { resources: { '../colormap.png': texture.sha256 } }), /invalid pinned GLB image URI/);
    await assert.rejects(runImport(pkg, source, { ...recipe, colliders: { extra: { node: spec.modelNode, shape: 'sphere', size: [-1] } } }), /positive dimensions/);
    assert.deepEqual(readFileSync(manifestFile), before);
    assert.equal(readdirSync(pkg.path('qa', 'asset-import')).filter((file) => file.startsWith('.stage-')).length, 0);
    const sound = ffmpeg ? (await runImport(pkg, pkg.path('game', 'assets', prefix, 'contact.ogg'),
      { budgets: { mobile: { decodedAudioBytes: 300_000 } } })).entries[0] : null;
    assert.deepEqual(checkManifest(pkg).problems, []);
    slices.push({ spec, pkg, model, sound });
    t.diagnostic(`${spec.id} · ${JSON.stringify(imported.budgets.measured)} · ${parts.clips.length} clips, ${parts.skins.length} skins · ${imported.preview}`);
  }
});

for (const spec of packages) {
  test(`${spec.title} plays through with imported assets and restarts`, { timeout: 180_000 }, async () => {
    const slice = slices.find((entry) => entry.spec === spec);
    assert.ok(slice, 'package import succeeded');
    const server = await serve(workspace);
    try {
      await playSamples(await getBrowser(), server.base, slice);
    } finally {
      await server.close();
    }
  });
}

test('sample-exact audio loop reduces the seam jump and rejects incomplete tails', { timeout: 30_000, skip: !ffmpeg }, async (t) => {
  const root = path.join(workspace, 'loop');
  mkdirSync(path.join(root, 'design'), { recursive: true });
  writeJSON(path.join(root, 'ga.json'), { id: 'loop', title: 'Loop', genre: 'arcade', entry: 'game/index.html',
    version: '0.0.1', art: { line: 'code' }, knowledgeGoal: 'Hear the beat' });
  const pkg = loadPackage(root);
  const original = readFileSync(fixture.audio);
  const start = .2843, end = 1.002859, crossfade = .081;
  const imported = await runImport(pkg, fixture.audio, { loop: { start, end, crossfade },
    budgets: { mobile: { bytes: 90_000, decodedAudioBytes: 160_000 } } }, own);
  const [entry] = imported.entries;
  const output = readFileSync(pkg.path('game', 'assets', entry.path));
  const frames = Math.round(end * 48000) - Math.round(start * 48000);
  assert.deepEqual(entry.loop, { startSample: 0, endSample: frames, sampleRate: 48000, crossfadeSamples: 3888 });
  assert.equal(entry.size.duration * 48000, frames);
  assert.ok(entry.loudness.truePeakDb <= -2);
  const rawJump = Math.abs(original.readInt16LE(44 + Math.round(start * 48000) * 2) -
    original.readInt16LE(44 + (Math.round(end * 48000) - 1) * 2));
  const offset = output.indexOf('data', 36) + 8;
  const loopJump = Math.abs(output.readInt16LE(offset) - output.readInt16LE(offset + (frames - 1) * 2));
  assert.ok(loopJump < rawJump / 4, `raw ${rawJump}, loop ${loopJump}`);
  assert.match(readFileSync(imported.preview, 'utf8'), /<audio controls loop/);
  const manifest = pkg.path('game', 'assets', 'manifest.json');
  const before = readFileSync(manifest);
  await assert.rejects(runImport(pkg, fixture.audio, { loop: { start, end: 1.69, crossfade } }, own), /end \+ crossfade/);
  assert.deepEqual(readFileSync(manifest), before);
  const server = await serve(root);
  t.after(server.close);
  const browser = await getBrowser();
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.goto(`${server.base}/qa/asset-import/index.html`);
  const audio = page.locator('audio');
  await audio.evaluate((el) => { el.muted = true; el.play(); });
  await page.waitForFunction(() => document.querySelector('audio').currentTime > .60);
  await page.waitForFunction(() => document.querySelector('audio').currentTime < .35);
  assert.equal(await audio.evaluate((el) => el.paused), false);
  t.diagnostic(`PCM seam ${rawJump} → ${loopJump}, ${frames} samples, ${entry.loudness.lufs} LUFS, ${entry.loudness.truePeakDb} dBTP`);
});
