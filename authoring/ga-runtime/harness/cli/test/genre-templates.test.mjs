import test from 'node:test';
import assert from 'node:assert/strict';
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { loadEnv } from '../lib/env.mjs';
import { checkManifest } from '../lib/assets.mjs';
import { loadPackage } from '../lib/runtime.mjs';
import { tableProblems } from '../lib/i18n.mjs';
import { lintRequirements } from '../lib/suites.mjs';
import { materializeTemplate } from '../../kits/genre-templates/build.mjs';
import { discoverTemplates, templateRoot } from '../../kits/genre-templates/registry.mjs';
import { checkRuleSources } from '../../skills/ga-domain/rule-sources.mjs';

const variants = {
  'room-management': ['default', 'bicycle', 'print'],
  'card-roguelite': ['default', 'derby', 'stage'],
  'builder-sandbox': ['default', 'water', 'bridge'],
};

test('all themes build from their editable sources', () => {
  const manifests = discoverTemplates();
  const themes = manifests.reduce((count, manifest) => count + manifest.themes.length, 0);
  const output = execFileSync(process.execPath, ['harness/kits/genre-templates/build.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(output.trim(), `${themes} themes from ${manifests.length} genre templates built successfully`);
});

test('template contracts carry executable requirements without inherited quotes', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-template-contracts-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  for (const { id } of discoverTemplates()) {
    const root = materializeTemplate(id, path.join(workspace, id));
    const req = JSON.parse(await readFile(path.join(root, 'requirements.json'), 'utf8'));
    assert.equal(Object.hasOwn(req, 'userWords'), false, id);
    assert(req.requirements.some(({ source }) => source === 'template'), id);
    assert(req.requirements.every(({ source, quote }) =>
      source !== 'user' && (source !== 'template' || quote === undefined)), id);
    assert.deepEqual(lintRequirements(req), [], id);
    if (id === 'traffic-3d' || req.ruleSources?.some(({ file }) => file?.startsWith('design/'))) {
      const { knowledge } = loadPackage(root);
      assert.deepEqual(await checkRuleSources(root, req, { knowledge, publicRelease: true }), [], id);
    }
    await assert.rejects(access(path.join(root, 'production')), { code: 'ENOENT' });
  }
});

test('fresh Logic Puzzle ships the solver used by the default Arena policy', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-logic-arena-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'logic-puzzle');
  const cli = 'harness/cli/ga.mjs';
  execFileSync(process.execPath, [cli, 'init', root, '--id', 'logic-puzzle',
    '--title', 'Logic Puzzle', '--template', 'logic-puzzle']);
  const { table } = JSON.parse(execFileSync(process.execPath, [cli, 'arena', root, '--n', '1'], { encoding: 'utf8' }));
  assert.deepEqual(table.map(({ policy, n }) => [policy, n]), [['informed', 1], ['random', 1]]);
  assert.equal(table[0].wins, 1);
});

test('fresh Story RPG ships provenance outside its asset inventory', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-story-provenance-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const pkg = loadPackage(materializeTemplate('story-rpg', path.join(workspace, 'story-rpg')));
  assert.match(await readFile(pkg.path('game', 'PROVENANCE.md'), 'utf8'), /^# Asset provenance/m);
  assert.deepEqual(checkManifest(pkg).problems, []);
});

test('--check identifies a template directory with a broken manifest', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-broken-template-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'harness', 'kits', 'genre-templates');
  await mkdir(path.join(root, 'broken-template'), { recursive: true });
  await mkdir(path.join(root, '_shared'));
  for (const file of ['build.mjs', 'registry.mjs', 'production.mjs', '_shared/build-rules.mjs', '_shared/policy.mjs', '_shared/publish-dir.mjs']) {
    await cp(path.join(templateRoot, file), path.join(root, file));
  }
  // build.mjs applies the shared package layout rule.
  for (const file of ['harness/cli/lib/package-layout.mjs', 'harness/kits/schemas/package-layout.json']) {
    await mkdir(path.dirname(path.join(workspace, file)), { recursive: true });
    await cp(path.join(templateRoot, '..', '..', '..', file), path.join(workspace, file));
  }
  await writeFile(path.join(root, 'broken-template', 'template.json'), JSON.stringify({ id: 'wrong-id' }));
  const result = spawnSync(process.execPath, [path.join(root, 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /harness\/kits\/genre-templates\/broken-template\/template\.json: id must match its directory \(broken-template\)/);
});

test('fresh ga init emits complete first-look answer keys for every shipped locale', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-firstlook-templates-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  for (const family of Object.keys(variants)) {
    const root = path.join(workspace, family);
    execFileSync(process.execPath, ['harness/cli/ga.mjs', 'init', root, '--id', family,
      '--title', 'Opening Test', '--title-zh', '开场测试', '--template', family]);
    const { manifest } = loadPackage(root);
    await assert.rejects(access(path.join(root, 'game/CREDITS.md')), { code: 'ENOENT' });
    assert.deepEqual(Object.keys(manifest.firstlook).sort(), [...manifest.i18n.locales].sort(), family);
    for (const locale of manifest.i18n.locales) {
      const key = manifest.firstlook[locale];
      const copy = JSON.parse(await readFile(path.join(root, manifest.i18n.dir, locale + '.json'), 'utf8'));
      assert(key.about.includes(copy.title), family + '/' + locale);
      assert(key.confirmed.includes(copy.confirm), family + '/' + locale);
      for (const field of ['about', 'goal', 'firstAction', 'confirmed', 'nextAction']) {
        assert(key[field]?.length && key[field].every((answer) => typeof answer === 'string' && answer.trim()),
          family + '/' + locale + '/' + field);
      }
    }
  }
});

test('action templates keep the asset ledger and bundled engine licence without per-game credits', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-action-credits-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  for (const family of ['balance-3d', 'conveyor-action']) {
    const root = materializeTemplate(family, path.join(workspace, family));
    const pkg = loadPackage(root);
    const { assets, reuse } = JSON.parse(await readFile(pkg.path('game', 'assets', 'manifest.json'), 'utf8'));
    assert.ok(assets.length > 0, family);
    if (family === 'balance-3d') {
      const engine = reuse.find(({ path }) => path.endsWith('/three.module.js'));
      assert.equal(engine.source.license, 'MIT');
      assert.match(await readFile(pkg.path('game', engine.licenseFile), 'utf8'), /MIT License/i);
    }
    await assert.rejects(access(pkg.path('game', 'CREDITS.md')), { code: 'ENOENT' });
  }
});

test('data-only variants preserve browser code and support the same public headless interface', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'ga-genre-test-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const looks = new Set();
  for (const [family, themes] of Object.entries(variants)) {
    const rendered = {};
    for (const theme of themes) {
      const root = materializeTemplate(family, path.join(workspace, family + '-' + theme), { theme });
      assert.throws(() => materializeTemplate(family, root, { theme }), /already exists/);
      const pkg = loadPackage(root);
      assert.deepEqual(tableProblems(pkg), []);
      const look = pkg.manifest.look.style + '/' + pkg.manifest.look.dimension;
      assert(!looks.has(look), look);
      looks.add(look);
      for (const file of ['game/scene.js', 'game/scene.css', 'game/shell.js', 'game/data/domain.source.txt', 'game/ga-kernel.js']) {
        const body = await readFile(pkg.path(file), 'utf8');
        if (theme === 'default') rendered[file] = body;
        else assert.equal(body, rendered[file], family + '/' + file);
      }
      const compiler = fileURLToPath(new URL('../../kits/genre-templates/_shared/build-rules.mjs', import.meta.url));
      execFileSync(process.execPath, [compiler, root, '--check']);
      const env = await loadEnv(root);
      try {
        for (const animation of pkg.manifest.anim.cases) {
          let view = env.reset(animation.seed);
          for (const id of [...animation.prefix, animation.action]) {
            assert(view.legal.some((action) => action.id === id), family + '/' + animation.id + '/' + id);
            view = env.step({ action: id });
          }
        }
        const policy = await import(pathToFileURL(pkg.path(pkg.manifest.baselines.informed)));
        const task = { seed: 400111, split: 'heldout', difficulty: 2, scenario: 'solo' };
        const start = env.reset(task);
        assert.deepEqual(env.reset(task), start);
        assert(env.leakCheck().pass);
        assert(!Object.hasOwn(start.observation, 'future'));
        assert.throws(() => env.reset({ ...task, split: 'train' }), /outside split/);
        const run = (idle) => {
          let view = env.reset(task);
          let steps = 0;
          while (view.status === 'playing' && steps < pkg.playtest.maxSteps) {
            const action = idle ? view.legal.find((a) => a.idle).id : policy.act(view);
            view = env.step({ action });
            steps++;
          }
          return { steps, result: env.verify() };
        };
        const played = run(false);
        assert.equal(played.result?.outcome, 'won', JSON.stringify({ family, theme, played }));
        assert(played.steps >= 20, family);
        assert.equal(run(true).result?.outcome, 'lost', family);
      } finally { env.close(); }
    }
  }
  assert.throws(() => materializeTemplate('room-management', path.join(workspace, 'bad'), { theme: '../print' }),
    /lowercase slug/);
});
