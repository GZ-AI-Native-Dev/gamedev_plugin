import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../lib/env.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));

test('npm package includes export templates and skill references without local authoring files', () => {
  const result = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const files = new Set(JSON.parse(result.stdout)[0].files.map(({ path }) => path));
  for (const required of [
    'harness/kits/engine-templates/starter-godot/ga.json',
    'harness/kits/engine-templates/starter-godot/engine/export_presets.cfg',
    'harness/kits/engine-templates/starter-godot/tools/compress-web.mjs',
    'harness/kits/engine-templates/starter-unity/ga.json',
    'harness/kits/engine-templates/starter-unity/engine/Assets/Plugins/WebGL/GaBridge.jslib',
    'harness/skills/ga-engine-godot/SKILL.md',
    'harness/skills/ga-engine-unity/SKILL.md',
    'harness/kits/engine-templates/README.md',
    'harness/skills/ga-game-design/references/hooks.md',
    'harness/skills/ga-art-direction/references/code-art-recipes.md',
  ]) assert.ok(files.has(required), required);
  for (const omitted of ['harness/skills/ga-assets/modeling/scripts/build_asset.py',
    'harness/skills/ga-assets/modeling/scripts/shapes.py']) assert.ok(!files.has(omitted), omitted);
  for (const file of files) {
    assert.doesNotMatch(file, /^docs\//u, file);
    assert.doesNotMatch(file, /^harness\/kits\/genre-templates\/room-management\/design\/[^/]*-target\.md$/u, file);
    assert.doesNotMatch(file, /^harness\/cli\/test\//u, file);
    assert.doesNotMatch(file, /^harness\/kits\/genre-templates\/[^/]+\/qa\//u, file);
  }
});

test('ga init creates Unity and Godot source packages with a runnable headless environment', async (t) => {
  const workspace = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'ga-engine-init-')));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  for (const [engine, files] of [
    ['unity', ['engine/Assets/GaSample.cs', 'engine/Assets/Plugins/WebGL/GaBridge.jslib', 'engine/Assets/WebGLTemplates/GA/index.html']],
    ['godot', ['engine/sample.gd', 'engine/project.godot', 'engine/export_presets.cfg', 'engine/shell.html']],
  ]) {
    const root = path.join(workspace, engine);
    const args = [cli, 'init', root, '--engine', engine, '--id', `sample-${engine}`, '--title', 'Starter smoke test'];
    const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /RUN.md/);
    const manifest = JSON.parse(readFileSync(path.join(root, 'ga.json')));
    assert.equal(manifest.engine, engine);
    assert.equal(manifest.id, `sample-${engine}`);
    assert.equal(manifest.title, 'Starter smoke test');
    assert.equal(manifest.entry, 'game/web/index.html');
    assert.ok(!existsSync(path.join(root, manifest.entry)), 'entry should be created by the engine');
    const authoring = path.join(workspace, '.ga-tmp', 'engine-source', engine);
    for (const file of files) {
      assert.ok(existsSync(path.join(authoring, file)), file);
      assert.ok(!existsSync(path.join(root, file)), file);
    }
    const policy = manifest.baselines?.informed;
    if (engine === 'godot') assert.equal(policy, 'agents/sample.mjs');
    for (const file of ['game/engine-bridge.js', 'game/i18n/en.json', 'game/i18n/zh-CN.json', ...(policy ? [policy] : [])]) {
      assert.ok(existsSync(path.join(root, file)), file);
    }

    const env = await loadEnv(root);
    try {
      env.reset({ seed: 400000, split: 'heldout', difficulty: 3 });
      assert.equal(env.verify(), null);
      assert.equal(env.leakCheck().pass, true);
      for (let i = 0; i < 24; i++) {
        const { capacity, size } = env.observe();
        env.step({ action: size <= capacity ? 'left' : 'right' });
      }
      const terminal = env.verify();
      assert.equal(terminal.success, true);
      assert.equal(terminal.score, 24);
    } finally {
      env.close();
    }
    assert.equal(spawnSync(process.execPath, args).status, 2, 'refuse an existing path');
  }
  assert.deepEqual(readFileSync(path.join(workspace, 'unity/game/ga-kernel.js')),
    readFileSync(path.join(workspace, 'godot/game/ga-kernel.js')));
});

test('ga init retains the existing engines and rejects unsupported names', (t) => {
  const workspace = mkdtempSync(path.join(os.tmpdir(), 'ga-engine-legacy-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  for (const engine of ['plain', 'realtime', 'scene', '3d']) {
    const result = spawnSync(process.execPath,
      [cli, 'init', path.join(workspace, engine), '--id', 'test', '--title', 'Test', '--engine', engine],
      { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
  const target = path.join(workspace, 'unknown');
  const result = spawnSync(process.execPath,
    [cli, 'init', target, '--id', 'test', '--title', 'Test', '--engine', '../unknown'],
    { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /no template for engine/);
  assert.equal(existsSync(target), false);
});

test('fresh engine starters and standalone Bell Relay run both default Arena policies', (t) => {
  const workspace = mkdtempSync(path.join(os.tmpdir(), 'ga-engine-arena-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  for (const engine of ['realtime', 'scene', '3d', 'unity', 'bell-relay']) {
    const root = path.join(workspace, engine);
    const args = engine === 'bell-relay'
      ? [path.join(repo, 'harness/kits/engine-templates/realtime/feel-gallery/standalone.mjs'), root]
      : [cli, 'init', root, '--engine', engine, '--id', 'arena-starter', '--title', 'Arena starter'];
    execFileSync(process.execPath, args);
    const { table } = JSON.parse(execFileSync(process.execPath, [cli, 'arena', root, '--n', '1'], { encoding: 'utf8' }));
    assert.deepEqual(table.map(({ policy, n }) => [policy, n]), [['informed', 1], ['random', 1]], engine);
    assert.equal(table[0].wins, 1, engine);
  }
});
