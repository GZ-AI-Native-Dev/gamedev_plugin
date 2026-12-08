import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { materializeTraffic, trafficPackageFiles } from './materialize.mjs';
import { compileRules } from './build-rules.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const pack = JSON.parse(read('rules/default.json'));
const source = read('rules/domain.js');
const games = ['default', 'glasshouse', 'parade'];

function kernel(data = pack, seed = 1) {
  const window = {};
  const context = vm.createContext({ window });
  vm.runInContext(read('../_shared/ga-kernel.js'), context);
  vm.runInContext(compileRules(data, source), context);
  const rules = window.GAME_RULES;
  const api = window.GAKernel(rules).api;
  api.reset(seed);
  return { api, rules };
}
const step = (api, ...actions) => actions.forEach((id) => assert.equal(api.step(id), true, id));
const snapshot = (api) => JSON.parse(JSON.stringify(api.snapshot()));
const ids = (api) => Array.from(api.legalActions(), ({ id }) => id);

test('compiled domain checks rates and preserves ordered three-gate action IDs', () => {
  assert.throws(() => compileRules({ ...pack, mainDemand: [100] }, source), /demand/);
  assert.throws(() => compileRules({ ...pack, cycle: { ...pack.cycle, initial: 59 } }, source), /timing/);
  const { api } = kernel();
  assert.deepEqual(ids(api), ['cycle-down', 'main-0', 'cross-0', 'run']);
  assert.equal(api.legalActions().filter((a) => a.idle).length, 1);
  const initial = snapshot(api);
  assert.equal(api.step('late-1'), false);
  assert.deepEqual(snapshot(api), initial);
  assert(api.actionTags('main-0').includes('K2:follow'));
  step(api, 'main-0', 'main-0', 'cycle-down');
  assert.equal(api.state().junctions[0].share, pack.split.initial + 2 * pack.split.step);
  assert.deepEqual(ids(api), ['run']);
  step(api, 'run');
  assert.equal(api.state().changes, pack.edits);
  assert.equal(api.phase(), 'opening');
  step(api, 'run');
  assert.equal(api.phase(), 'junctions');
  assert(ids(api).includes('early-1'));
  assert(!ids(api).includes('early-2'));
  assert(ids(api).includes('cycle-up'));
});

test('timing actions and matched offsets change the actual settled release', () => {
  const { api } = kernel();
  const start = snapshot(api);
  step(api, 'run');
  const even = api.state();
  api.restore(start);
  step(api, 'main-0', 'run');
  assert(api.state().junctions[0].peaks[0] < even.junctions[0].peaks[0]);
  step(api, 'run');
  const secondGate = snapshot(api);
  step(api, 'early-1');
  assert.equal(api.state().junctions[1].offset, api.state().cycle - pack.offsetStep);
  api.restore(secondGate);
  step(api, 'run');
  const zero = api.state().lastReport[1].wave;
  api.restore(secondGate);
  step(api, 'late-1', 'late-1', 'late-1', 'run');
  assert(api.state().lastReport[1].wave > zero);
});

test('two consecutive overflows fail and a clear window removes the warning', () => {
  const pressured = structuredClone(pack);
  pressured.junctions[0].blocks[0] = pressured.metresPerUnit;
  const { api, rules } = kernel(pressured);
  step(api, 'run');
  assert.equal(api.status(), 'playing');
  assert.equal(api.state().strikes, 1);
  const warned = snapshot(api);
  step(api, 'run');
  assert.equal(api.status(), 'lost');
  assert.equal(api.state().reason, 'gridlock');
  assert.equal(api.state().strikes, 2);
  assert.equal(rules.env.verify(api.state()).success, false);
  api.restore({ ...warned, scale: .05 });
  step(api, 'run');
  assert.equal(api.status(), 'playing');
  assert.equal(api.state().strikes, 0);
});

test('the same seed and input identify a domain table change', () => {
  const strong = structuredClone(pack);
  strong.saturation += 400;
  const normal = kernel(pack, 17).api;
  const improved = kernel(strong, 17).api;
  step(normal, 'main-0', 'run');
  step(improved, 'main-0', 'run');
  assert.deepEqual(snapshot(normal).junctions[0].flows, snapshot(improved).junctions[0].flows);
  assert(improved.state().avgDelay < normal.state().avgDelay);
});

test('every variant shares the scene, shell, tutorial, action API and provider-independent rule source', () => {
  const artifacts = games.map((name) => trafficPackageFiles(name));
  const base = artifacts[0];
  for (const files of artifacts) {
    for (const name of ['game/scene.js', 'game/shell.js', 'game/ga-kernel.js', 'game/tutorial.mjs', 'game/data/domain.source.txt']) {
      assert.equal(files[name], base[name], name);
    }
    const manifest = JSON.parse(files['ga.json']);
    assert.deepEqual(manifest.env.actionSpace, JSON.parse(base['ga.json']).env.actionSpace);
    assert.deepEqual(Object.keys(JSON.parse(files['game/i18n/en.json'])).sort(),
      Object.keys(JSON.parse(files['game/i18n/zh-CN.json'])).sort());
  }
  assert.equal(new Set(artifacts.map((files) => JSON.parse(files['ga.json']).domain)).size, 3);
  assert.equal(new Set(artifacts.map((files) => JSON.parse(files['ga.json']).look.style)).size, 3);
  assert.throws(() => trafficPackageFiles('../glasshouse'), /lowercase slug/);
  assert.throws(() => trafficPackageFiles('default', { style: 'flat-vector' }), /3D style pack/);
});

test('each materialized v1 env replays exact train and held-out traces through the terminal verifier', async (t) => {
  const qa = new URL('qa/', import.meta.url);
  mkdirSync(qa, { recursive: true });
  const workspace = mkdtempSync(path.join(fileURLToPath(qa), 'test-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  for (const theme of games) {
    const dir = materializeTraffic(path.join(workspace, theme), { theme });
    const policy = await import(pathToFileURL(path.join(dir, 'agents/informed.mjs')));
    const env = await loadEnv(dir);
    try {
      assert.throws(() => env.reset({ seed: 400001, split: 'train', difficulty: 2 }), /seed/i);
      for (const task of [{ seed: 100008, split: 'train', difficulty: 2 }, { seed: 400008, split: 'heldout', difficulty: 3 }]) {
        let view = env.reset(task);
        assert.equal(env.leakCheck().pass, true);
        const initial = env.snapshot();
        const actions = [];
        const hashes = [];
        while (view.status === 'playing') {
          assert(actions.length < 40);
          const id = policy.act(view);
          actions.push(id);
          view = env.step({ action: id });
          hashes.push(env.hash());
          assert.equal(view.rewards.player, view.status === 'playing' ? 0 : view.status === 'won' ? 1 : -1);
        }
        const verdict = env.verify();
        assert.equal(verdict.success, view.status === 'won');
        assert.equal(verdict.score, Math.round(100 - verdict.metrics.avgDelay));
        assert.deepEqual(env.reset(task), env.restore(initial));
        for (const [i, id] of actions.entries()) {
          env.step({ action: id });
          assert.equal(env.hash(), hashes[i]);
        }
        assert.deepEqual(env.verify(), verdict);
      }
    } finally { env.close(); }
  }
});

