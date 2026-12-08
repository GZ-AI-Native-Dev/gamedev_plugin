import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { loadPackage } from '../../../cli/lib/runtime.mjs';
import { tableProblems } from '../../../cli/lib/i18n.mjs';
import { buildRules, grounds } from './build-rules.mjs';
import { courtroomFiles, materializeCourtroom } from './materialize.mjs';
import { act } from './agents/informed.mjs';

const scratch = mkdtempSync(path.join(tmpdir(), 'ga-courtroom-test-'));
const names = ['default', 'funicular', 'seed-bank'];
const packages = new Map();
const cases = (scenario, difficulty = 1, seed = 400003) => ({ seed, split: 'heldout', difficulty, scenario });

before(async () => {
  for (const name of names) {
    const target = materializeCourtroom(path.join(scratch, name), { theme: name });
    packages.set(name, await loadEnv(target));
  }
});
after(() => {
  for (const env of packages.values()) env.close();
  rmSync(scratch, { recursive: true, force: true });
});

function play(env, ids) {
  let frame;
  for (const action of ids) frame = env.step({ action });
  return frame;
}

function informed(env, task) {
  let frame = env.reset(task);
  const actions = [];
  while (frame.status === 'playing') {
    assert.ok(actions.length < 120);
    assert.equal(frame.legal.filter((move) => move.idle).length, 1);
    const action = act(frame);
    actions.push(action);
    frame = env.step({ action });
  }
  return { actions, result: env.verify(), hash: env.hash() };
}

test('all themes share engine and policy, ship distinct pack pins and retain the launch splits and action IDs', () => {
  const sources = names.map((name) => courtroomFiles(name));
  const manifests = sources.map((files) => JSON.parse(files['ga.json']));
  assert.equal(new Set(manifests.map((manifest) => manifest.style.pack)).size, 3);
  for (const manifest of manifests) {
    assert.deepEqual(Object.keys(manifest.env.actionSpace), ['arm', 'wait', 'pass', ...grounds]);
    assert.deepEqual(manifest.env.tasks.splits, {
      train: { from: 1000, to: 1999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 },
    });
    assert.deepEqual(manifest.i18n.locales, ['zh-CN', 'en']);
  }
  for (const key of ['game/data/domain.source.txt', 'game/ga-kernel.js', 'game/shell.js', 'game/scene.js', 'agents/policy.mjs']) {
    assert.ok(sources.every((files) => files[key] === sources[0][key]), key);
  }
  for (const name of names) assert.deepEqual(tableProblems(loadPackage(path.join(scratch, name))), []);
  const rename = JSON.parse(courtroomFiles('funicular', { id: 'my-shift', title: 'My Shift', titleZh: '我的班次' })['ga.json']);
  assert.equal(rename.id, 'my-shift');
  assert.equal(rename.title, 'My Shift');
  assert.throws(() => materializeCourtroom(path.join(scratch, 'default')), /already exists/);
});

test('listening is neutral, correct and wrong calls preserve Objection score changes, and floor protects the first act', () => {
  const env = packages.get('default');
  env.reset(1);
  assert.deepEqual(env.legal().map(({ id }) => id), ['wait', 'pass']);
  assert.equal(play(env, ['wait']).rewards.player, 0);
  assert.equal(env.observe().claims.length, 1);
  assert.equal(env.observe().phase, 'ask');
  assert.equal(play(env, ['pass']).rewards.player, 0);
  assert.equal(env.observe().claims.length, 2);
  assert.equal(play(env, ['pass']).rewards.player, 1);
  play(env, ['pass']);
  assert.equal(play(env, ['leading']).rewards.player, 4);
  env.reset(1);
  assert.equal(play(env, ['pass', 'leading']).rewards.player, -4);
  assert.equal(play(env, ['pass', 'hearsay']).rewards.player, -5);
  for (let i = 0; i < 4; i++) play(env, ['pass', 'relevance']);
  assert.equal(env.observe().patience, 1);
  assert.equal(env.observe().phase, 'ask');
  play(env, ['pass', 'leading']);
  assert.equal(env.verify().metrics.verdict, 'contempt');
});

test('idle timeout passes a contradictory packet and clears any previous step reward', () => {
  const env = packages.get('default');
  env.reset(1);
  play(env, ['pass', 'pass', 'pass']);
  assert.equal(env.observe().secondsLeft, 3.5);
  assert.equal(play(env, ['wait']).rewards.player, 0);
  assert.equal(env.observe().secondsLeft, 1.5);
  assert.deepEqual(play(env, ['wait']).rewards, { player: -6 });
  assert.equal(env.observe().jury, 15);
  assert.equal(play(env, ['pass']).rewards.player, 0);
});

test('advanced calls cannot use hidden clauses, arm pauses the actual prefix, and timed objections earn a bonus', () => {
  const env = packages.get('default');
  const task = cases('market-run', 2);
  env.reset(task);
  assert.deepEqual(env.legal().map(({ id }) => id), ['wait']);
  play(env, ['wait', 'wait', 'wait', 'pass']);
  play(env, ['wait']);
  assert.equal(env.observe().claims.length, 1);
  const snapshot = env.snapshot();
  assert.equal(play(env, ['leading']).rewards.player, -4);
  assert.equal(env.snapshot().state.calls.at(-1).kind, 'early');
  env.restore(snapshot);
  play(env, ['wait', 'arm']);
  assert.equal(env.observe().phase, 'armedWait');
  assert.equal(env.observe().secondsLeft, 1.5);
  assert.equal(env.observe().claims.length, 2);
  assert.equal(play(env, ['leading']).rewards.player, 5);
  env.restore(snapshot);
  assert.equal(play(env, ['arm', 'wait']).rewards.player, -4);
  assert.equal(env.snapshot().state.calls.at(-1).action, 'noground');
});

test('late archive correction affects the following record and the terminal verdict uses the published lines', () => {
  const env = packages.get('default');
  const task = cases('market-run');
  let frame = env.reset(task);
  while (env.snapshot().state.orders[env.snapshot().state.a][env.snapshot().state.i].id !== 'restore-sheet') {
    frame = env.step({ action: act(frame) });
  }
  frame = play(env, ['pass']);
  const fork = env.snapshot();
  assert.equal(act(frame), 'authentication');
  play(env, ['authentication', 'pass']);
  assert.equal(env.observe().record, 'full');
  assert.equal(play(env, ['pass']).rewards.player, 4);
  const win = env.verify();
  assert.equal(win.outcome, 'won');
  env.restore(fork);
  play(env, ['pass', 'pass']);
  assert.equal(env.observe().record, 'crop');
  assert.equal(play(env, ['pass']).rewards.player, 1);
  assert.equal(win.score - env.verify().score, 13);
  for (const [start, outcome] of [[48, 'won'], [37, 'draw'], [36, 'lost']]) {
    env.restore(fork);
    play(env, ['pass', 'pass']);
    const before = env.snapshot();
    before.state.jury = start;
    env.restore(before);
    play(env, ['pass']);
    assert.equal(env.verify().outcome, outcome);
  }
});

test('a numeric specification change flips the same audible claim at the inclusive boundary', () => {
  const base = JSON.parse(readFileSync(new URL('./rules/default.json', import.meta.url)));
  const domain = readFileSync(new URL('./rules/domain.js', import.meta.url), 'utf8');
  const kernel = readFileSync(new URL('../_shared/ga-kernel.js', import.meta.url), 'utf8');
  function run(config) {
    const context = vm.createContext({ window: {} });
    vm.runInContext(kernel + '\n' + buildRules(config, domain), context);
    const rules = context.window.GAME_RULES;
    const { api } = context.window.GAKernel(rules);
    api.reset(17);
    while (api.state().orders[api.state().a][api.state().i].id !== 'bad-count') {
      api.step(act({ observation: rules.observe(api.state()), legal: api.legalActions() }));
    }
    api.step('pass');
    const heard = rules.observe(api.state()).claims.at(-1);
    api.step('speculation');
    return { heard: { ...heard }, reward: api.state().reward };
  }
  const widened = structuredClone(base);
  widened.fields.speculation.tolerance = 3;
  assert.deepEqual(run(base).heard, run(widened).heard);
  assert.equal(run(base).reward, 4);
  assert.equal(run(widened).reward, -4);
});

test('real headless traces reproduce hashes, hide future clauses and reach a terminal verifier on all scenarios and tiers', () => {
  for (const env of packages.values()) {
    for (const scenario of env.manifest.env.tasks.scenarios) {
      for (const difficulty of [0, 1, 2]) {
        for (const [seed, split] of [[1003, 'train'], [400003, 'heldout']]) {
          const task = { seed, split, difficulty, scenario };
          env.reset(task);
          assert.equal(env.observe().question, '');
          assert.equal(env.leakCheck().variants, 2);
          assert.ok(env.leakCheck().pass);
          const first = informed(env, task);
          assert.equal(first.result.outcome, 'won');
          assert.deepEqual(informed(env, task), first);
        }
      }
    }
  }
});
