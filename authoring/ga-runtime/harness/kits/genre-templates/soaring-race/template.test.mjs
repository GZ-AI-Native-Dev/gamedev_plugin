import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { compileRules } from '../_shared/build-rules.mjs';
import { materializeSoaringRace } from './materialize.mjs';
import { validateConfig } from './rules/validate.mjs';

const here = (name) => new URL(name, import.meta.url);
const read = (name) => readFileSync(here(name), 'utf8');
const config = () => JSON.parse(read('./rules/default.json'));
const source = read('./rules/domain.js');
const kernelSource = read('../_shared/ga-kernel.js');
const themes = ['default', 'glasshouse', 'snowmelt'];
const root = mkdtempSync(path.join(tmpdir(), 'ga-soaring-'));
const copies = themes.map((theme) => materializeSoaringRace(path.join(root, theme), { theme }));
test.after(() => rmSync(root, { recursive: true, force: true }));

function setup(data = config(), seed = 1) {
  validateConfig(data);
  const world = vm.createContext({ window: {} });
  vm.runInContext(kernelSource, world);
  vm.runInContext(compileRules(data, '', source), world);
  const R = world.window.GAME_RULES;
  const kernel = world.window.GAKernel(R);
  kernel.api.reset(seed);
  return { R, kernel, api: kernel.api };
}

function stepUntil(api, limit, action = 'wait') {
  let steps = 0;
  for (; steps < limit && api.status() === 'playing'; steps++) assert.equal(api.step(action), true);
  return steps;
}

test('three independent packages share the scene and kernel and rebuild identical rules', () => {
  const bytes = (dir, file) => readFileSync(path.join(dir, file));
  const manifests = copies.map((dir) => JSON.parse(bytes(dir, 'ga.json')));
  for (const file of ['game/shell.js', 'game/scene.js', 'game/ga-kernel.js', 'game/tutorial.mjs', 'game/data/domain.source.txt']) {
    assert.deepEqual(bytes(copies[0], file), bytes(copies[1], file), file);
    assert.deepEqual(bytes(copies[0], file), bytes(copies[2], file), file);
  }
  assert.equal(new Set(manifests.map(({ domain }) => domain)).size, 3);
  assert.equal(new Set(manifests.map(({ look }) => look.style)).size, 3);
  for (const [i, dir] of copies.entries()) {
    execFileSync(process.execPath, [path.join(dir, 'build-rules.mjs'), '--check']);
    assert.deepEqual(manifests[i].i18n.locales, ['en', 'zh-CN']);
    for (const lang of manifests[i].i18n.locales) {
      const copy = JSON.parse(bytes(dir, 'game/i18n/' + lang + '.json'));
      assert(copy.goal && copy['tutorial.faster'] && copy['tutorial.fasterOk'] && copy['tutorial.steeper']);
    }
  }
  assert.throws(() => materializeSoaringRace(copies[0]), /already exists/);
  assert.throws(() => materializeSoaringRace(path.join(root, 'bad'), { theme: '../default' }), /slug/);
});

test('the same opening speed action spends altitude, and the same slow turn can stall', () => {
  const { R, api } = setup();
  const initial = api.snapshot();
  assert.equal(api.step('faster'), true);
  assert.equal(api.snapshot().vt, initial.vt + R.config.airframe.step);
  assert(api.snapshot().h < initial.h);
  assert(api.snapshot().x > initial.x);
  api.restore({ ...initial, v: 82, vt: 80 });
  assert.equal(api.step('steeper'), true);
  const banked = api.snapshot();
  assert.equal(banked.bank, 1);
  assert.equal(banked.stalls, 0);
  assert.equal(api.step('steeper'), true);
  assert.equal(api.step('steeper'), true);
  assert.equal(api.snapshot().stalls, 1);
  assert.equal(api.snapshot().bank, 0);
  assert.deepEqual(Array.from(api.legalActions(), ({ id }) => id), ['wait']);
  assert.equal(api.step('faster'), false);
});

test('circling a live column buys altitude while its drift and fade follow authored data', () => {
  const { R, api } = setup();
  const start = api.snapshot();
  const first = start.thermals.find(({ x }) => x === start.sources[0].x);
  start.x = R.thermalX(start, first, start.t);
  const thermalAge = -first.tb;
  assert(thermalAge > 0);
  assert.equal(R.thermalX(start, first, 70) - R.thermalX(start, first, 0), start.wind * 70);
  assert.equal(R.strength(start, first, first.tb), 0);
  assert(R.strength(start, first, first.tb + first.L / 2) >= first.W - 1e-8);
  assert.equal(R.strength(start, first, first.tb + first.L + 0.5), 0);

  api.restore(start);
  assert.equal(api.step('steeper'), true);
  stepUntil(api, 17);
  const circling = api.snapshot();
  api.restore(start);
  stepUntil(api, 18);
  const straight = api.snapshot();
  assert(circling.h > straight.h + 15);
  assert(circling.x < straight.x - 200);
});

test('single-rule ablation distinguishes a ridge and an unmarked column', () => {
  const data = config();
  data.days[1].ridge = 480;
  const { R, api } = setup(data);
  const state = api.snapshot();
  const near = { ...state, x: state.goal - 3700, h: 670 };
  const flat = { ...near, terrain: { ...state.terrain, ridgeH: 0 } };
  assert(R.arrival(near) < R.arrival(flat) - 60);
  const visible = R.visibleClouds(state)[0];
  assert(visible);
  const marking = state.thermals.find((th) => th.id === visible.id);
  const x = R.thermalX(state, marking, state.t);
  const hidden = { ...state, thermals: state.thermals.map((th) => th.id === visible.id ? { ...th, blue: 1 } : th) };
  assert.equal(R.air(state, x, 0, state.h, state.t), R.air(hidden, x, 0, hidden.h, hidden.t));
  assert.equal(R.visibleClouds(hidden).some(({ id }) => visible.id === id), false);
  data.lift.visibleAge = 0.45;
  assert.throws(() => validateConfig(data), /lift envelope/);
});

test('fundamental scoring distinguishes finish, rival lead, ground contact and deadline', () => {
  const { R, api } = setup();
  const start = api.snapshot();
  const atFinish = { ...start, x: start.goal - 1, h: R.ground(start.terrain, start.goal) + 150 };
  api.restore(atFinish);
  api.step('wait');
  const ahead = R.env.verify(api.state());
  assert.equal(ahead.success, true);
  assert.equal(ahead.outcome, 'won');
  assert.equal(ahead.metrics.beatRival, 1);
  assert(api.snapshot().reward > 0);
  api.restore({ ...atFinish, rival: { ...atFinish.rival, mode: 'home' } });
  api.step('wait');
  assert.equal(ahead.score - R.env.verify(api.state()).score, 20);
  api.restore({ ...start, h: R.ground(start.terrain, start.x) });
  api.step('wait');
  assert.equal(api.snapshot().ending, 'landout');
  assert.equal(R.env.verify(api.state()).success, false);
  assert(api.snapshot().reward < 0);
  api.restore({ ...start, t: start.tEnd - R.DT });
  api.step('wait');
  assert.equal(api.snapshot().ending, 'sunset');
  assert.equal(api.legalActions().length, 0);
});

test('rules changes take effect in the real runner and keep the action contract', async () => {
  const openings = [];
  for (const dir of copies) {
    const env = await loadEnv(dir);
    try {
      const { difficulties, splits } = env.manifest.env.tasks;
      assert.deepEqual(difficulties, [0, 1, 2, 3]);
      assert(splits.train.to < splits.heldout.from && splits.heldout.to < splits.showcase.from);
      const views = difficulties.map((difficulty) => env.reset({ seed: 400105, split: 'heldout', difficulty }));
      assert.deepEqual(views.map(({ observation }) => observation.day), difficulties);
      assert.equal(new Set(views.map(({ observation }) => observation.distance)).size, 4);
      const observation = views[1].observation;
      openings.push([observation.distance, observation.wind, observation.cloudbase]);
      assert.deepEqual(Object.keys(env.manifest.env.actionSpace), ['wait', 'faster', 'slower', 'steeper', 'shallower']);
    } finally { env.close(); }
  }
  assert.equal(new Set(openings.map(JSON.stringify)).size, 3);
});

test('the standard race needs a lift decision to clear its ridge', () => {
  for (const name of themes) {
    const data = JSON.parse(read('./rules/' + name + '.json'));
    for (const seed of [1000, 1001, 1003, 1005]) {
      const { api } = setup(data, seed);
      stepUntil(api, data.days[data.browserTier].ticks);
      assert.equal(api.snapshot().ending, 'landout', name + ' seed ' + seed);
    }
  }
});

test('headless replay is exact across resets, restore and hidden-state mutations in all themes', async () => {
  for (const dir of copies) {
    const env = await loadEnv(dir);
    try {
      const { act } = await import(pathToFileURL(path.join(dir, 'agents/informed.mjs')));
      const task = { seed: 400001, split: 'heldout', difficulty: 1 };
      const initialView = env.reset(task);
      const initial = env.snapshot();
      assert.equal(env.leakCheck().pass, true);
      const replay = (first) => {
        const seen = [];
        let view = first;
        while (view.active.length && seen.length <= env.manifest.playtest.maxSteps) {
          const action = act({ observation: view.observation, legal: env.legal() });
          view = env.step({ action });
          seen.push([action, view, env.hash()]);
        }
        return { seen, verified: env.verify() };
      };
      const recorded = replay(initialView);
      assert.equal(recorded.verified.success, true);
      assert.deepEqual(replay(env.reset(task)), recorded);
      const restored = env.restore(initial);
      assert.deepEqual(replay(restored), recorded);
    } finally { env.close(); }
  }
});
