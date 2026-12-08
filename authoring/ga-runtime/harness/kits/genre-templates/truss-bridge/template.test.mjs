import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { compileRules } from './build-rules.mjs';
import { materializeTrussBridge } from './materialize.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const names = ['default', 'glasshouse', 'relay'];
const inputs = Object.fromEntries(names.map((name) => [name, JSON.parse(read('rules/' + name + '.json'))]));
const base = inputs.default;
const source = read('rules/domain.js');
const rulesFor = (config) => {
  const window = {};
  runInNewContext(compileRules(config, source), { window });
  return window.GAME_RULES;
};
const near = (actual, expected, epsilon = 1e-7) => assert(Math.abs(actual - expected) < epsilon, `${actual} ≈ ${expected}`);
const defaultLib = rulesFor(base).lib;
const shape = (lib, bays, h, pier, truck = base.trucks.clay) => ({
  ...lib.layout(bays, h, pier), bays, h, pier, truck,
});
const frame = (site) => site.slots.map(({ kind }, k) =>
  kind !== 'diag' || site.slots[k - 1].kind !== 'diag' ? 'timber' : '');
const mem = (site, mats = frame(site)) => site.slots.map((s, k) => mats[k] ? { ...s, mat: mats[k] } : null);
const readPackage = (dir, name) => readFileSync(path.join(dir, name), 'utf8');

test('K1: a diagonal changes the same unbraced panel into a stable truss', () => {
  const site = shape(defaultLib, 3, 3, 0);
  const loads = site.nodes.map((node) => node.deck ? 10 : 0);
  const bays = site.slots.map(({ kind }) => kind === 'diag' ? '' : 'timber');
  assert.equal(defaultLib.analyse(site.nodes, mem(site, bays), loads).stable, false);
  bays[site.slots.findIndex(({ kind }) => kind === 'diag')] = 'timber';
  assert.equal(defaultLib.analyse(site.nodes, mem(site, bays), loads).stable, true);
});

test('K2: a two-bay symmetric truss matches hand equilibrium and axle weight is conserved', () => {
  const { BAY, DEAD } = defaultLib;
  const site = shape(defaultLib, 2, 2.5, 0);
  const w = 30;
  const result = defaultLib.analyse(site.nodes, mem(site), [0, w, 0, 0]);
  assert(result.stable);
  const chord = w * BAY / (2 * site.h);
  const end = -w * Math.hypot(BAY, site.h) / (2 * site.h);
  [chord, chord, end, end, w].forEach((expected, i) => near(result.force[i], expected));
  const loads = defaultLib.truckLoads(site.nodes, 2, site.truck, BAY);
  near(loads.reduce((sum, n) => sum + n, 0), site.truck.weight + 3 * DEAD);
  near(loads[0], DEAD + site.truck.weight * site.truck.axles[1] * site.truck.spacing / BAY);
});

test('K3: a compressed tie goes slack, a tension tie carries the same load', () => {
  const lib = defaultLib;
  const site = shape(lib, 2, 2.5, 0);
  const mats = frame(site);
  mats[0] = 'cable';
  assert(lib.truckTest(site, mats).pass);
  mats[2] = 'cable';
  const failed = lib.truckTest(site, mats);
  assert.equal(failed.cause, 'slack');
  assert(failed.broken.includes(2));
});

test('K4: doubling an Euler-limited rod length quarters its capacity, and reducing EI changes the test', () => {
  const lib = defaultLib;
  near(lib.capacity('timber', 5).compression / lib.capacity('timber', 10).compression, 4);
  const cfg = structuredClone(base);
  cfg.materials.timber.ei = 4;
  const weak = rulesFor(cfg).lib;
  const site = shape(lib, 2, 2.5, 0);
  assert(lib.truckTest(site, frame(site)).pass);
  assert.equal(weak.truckTest(site, frame(site)).cause, 'buckle');
});

test('K5: the light cart crosses and the heavier one buckles the same truss partway', () => {
  const lib = defaultLib;
  const site = shape(lib, 2, 2.5, 0);
  const mats = frame(site);
  assert(lib.truckTest(site, mats).pass);
  const result = lib.truckTest({ ...site, truck: { ...site.truck, weight: 150 } }, mats);
  assert.equal(result.pass, false);
  assert.equal(result.cause, 'buckle');
  assert(result.at > 0 && result.at < result.positions - 1);
});

test('K6: a new interior support reverses a deck member beside it', () => {
  const lib = defaultLib;
  const noPier = shape(lib, 6, 3.5, 0);
  const withPier = shape(lib, 6, 3.5, 3);
  const weight = noPier.nodes.map((node) => node.deck ? 4 : 0);
  const mats = noPier.slots.map(() => 'steel');
  const before = lib.analyse(noPier.nodes, mem(noPier, mats), weight);
  const after = lib.analyse(withPier.nodes, mem(withPier, mats), weight);
  assert(before.stable && after.stable);
  assert(before.force[2] > 0 && after.force[2] < 0, `${before.force[2]} → ${after.force[2]}`);
});

test('fractional sampling includes rear axle exit and malformed tables fail before compilation', () => {
  const lib = rulesFor(inputs.glasshouse).lib;
  const path = lib.positions(2, inputs.glasshouse.trucks.irrigation);
  assert.equal(path[0], 0);
  assert.equal(path.at(-1), 8.25);
  const odd = lib.positions(2, { spacing: 2.1 });
  assert.equal(odd.at(-1), 8.1);
  assert(odd.every((x, i) => i === 0 || x > odd[i - 1]));
  const cfg = structuredClone(base);
  cfg.trucks.clay.axles = [.5, .6];
  assert.throws(() => compileRules(cfg, source), /two axle shares/);
  cfg.trucks.clay.axles = [.4, .6];
  cfg.sites[0].tools = ['cable'];
  assert.throws(() => compileRules(cfg, source), /invalid site/);
});

test('all authored stock and load ranges have a passing reference build', () => {
  for (const name of names) {
    const config = inputs[name];
    const lib = rulesFor(config).lib;
    for (const [id, site] of config.sites.entries()) {
      const weights = new Set();
      const truck = config.trucks[site.truck];
      for (const tier of config.difficulties.filter((tier) => tier.sites.includes(id))) {
        const low = Math.round(tier.load * (1 - config.loadJitter) * 100);
        const high = Math.round(tier.load * (1 + config.loadJitter) * 100);
        for (let load = low; load <= high; load++) weights.add(Math.round(truck.weight * load / 100));
      }
      for (const weight of weights) {
        const model = { ...shape(lib, site.bays, site.h, site.pier, { ...truck, weight }), tools: site.tools };
        const design = lib.referenceDesign(model);
        assert(design && lib.truckTest(model, design).pass, `${name}/${site.id}/${weight} kN`);
      }
    }
  }
});

test('materialized themes share the same browser and policy code and distinct authored packs and mechanics', (t) => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'ga-truss-materialize-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const variants = names.map((theme) => materializeTrussBridge(path.join(scratch, theme), { theme }));
  for (const file of ['game/shell.js', 'game/scene.js', 'game/scene.css', 'game/ga-kernel.js', 'game/tutorial.mjs', 'agents/informed.mjs']) {
    const versions = new Set(variants.map((dir) => readPackage(dir, file)));
    assert.equal(versions.size, 1, file);
  }
  const manifests = variants.map((dir) => JSON.parse(readPackage(dir, 'ga.json')));
  assert.equal(new Set(manifests.map((m) => m.style.pack)).size, names.length);
  assert.equal(new Set(manifests.map((m) => m.domain)).size, names.length);
  assert.equal(new Set(variants.map((dir) => JSON.parse(readPackage(dir, 'game/data/rules.json')).bayLength)).size, names.length);
  assert.equal(new Set(manifests.map((m) => JSON.stringify(m.env.actionSpace))).size, 1);
  assert.throws(() => materializeTrussBridge(variants[0]), /already exists/);
});

test('the real env replays across splits, restores mid-run, and verifies reward and terminal score', async (t) => {
  const work = mkdtempSync(path.join(tmpdir(), 'ga-truss-env-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const src = materializeTrussBridge(path.join(work, 'default'));
  const env = await loadEnv(src);
  t.after(() => env.close());
  const { act, reset } = await import(pathToFileURL(path.join(src, 'agents/informed.mjs')));
  function run(task) {
    reset();
    let view = env.reset(task);
    assert.equal(env.leakCheck().pass, true);
    assert.equal(view.status, 'playing');
    assert.throws(() => env.step({ action: 'slot-24' }));
    const opening = view.observation;
    const initial = env.snapshot();
    const trace = [];
    for (let turn = 0; view.status === 'playing' && turn < 180; turn++) {
      const action = act(view);
      view = env.step({ action });
      if (turn === 2) {
        const saved = env.snapshot();
        const next = act(view);
        const after = env.step({ action: next });
        env.restore(saved);
        assert.deepEqual(env.step({ action: next }), after);
        view = env.restore(saved);
      }
      trace.push({ action, rewards: view.rewards, observation: view.observation });
    }
    assert.equal(view.status, 'won');
    assert.equal(trace.at(-1).rewards.player, 1.5);
    const terminal = env.verify();
    assert.equal(terminal.success, true);
    assert.equal(terminal.metrics.sitesCleared, opening.sites);
    assert.equal(terminal.score, opening.sites * 10 + terminal.metrics.budgetLeft);
    return { initial, trace, terminal, final: env.hash() };
  }
  for (const [split, seed] of [['train', 100011], ['heldout', 400111]]) {
    const task = { split, seed, difficulty: 2 };
    assert.deepEqual(run(task), run(task), split);
  }
  env.reset({ seed: 400111, split: 'heldout', difficulty: 2 });
  for (let i = 0; i < 3; i++) {
    const view = env.step({ action: 'test' });
    assert.equal(view.rewards.player, -.25);
    assert.equal(view.observation.trucks, 3);
  }
  assert.equal(env.observe().site, 1);
  env.step({ action: 'test' });
  env.step({ action: 'test' });
  const lost = env.step({ action: 'test' });
  assert.equal(lost.status, 'lost');
  assert.equal(lost.rewards.player, -1.25);
  assert.equal(env.verify().success, false);
});

