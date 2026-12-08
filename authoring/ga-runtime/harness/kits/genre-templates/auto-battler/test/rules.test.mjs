import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';
import { isPackageBodyPath } from '../../../../cli/lib/package-layout.mjs';
import { templatePackage } from '../../../../cli/test/fixtures/template-package.mjs';
import { runInNewContext } from 'node:vm';
import { autoBattlerFiles } from '../materialize.mjs';

const themes = ['default', 'mill', 'press'];
const normalize = (value) => JSON.parse(JSON.stringify(value));
const opening = ['hire-1', 'place-1', 'hire-2', 'place-2', 'hire-3', 'place-0', 'release'];
function start(theme, seed = 1) {
  const files = autoBattlerFiles(theme);
  const window = {};
  runInNewContext(files['game/ga-kernel.js'] + '\n' + files['game/rules.js'], { window });
  const def = window.GAME_RULES;
  const kernel = window.GAKernel(def);
  kernel.api.reset(seed);
  return { G: kernel.api, def, kernel, files };
}

test('exact bay-capacity change causes upstream blocking without dropping jobs', () => {
  const { def } = start('default');
  const card = { jobs: [[1, 6, 1], [1, 6, 1], [1, 6, 1]], bays: [1, 2], ticks: 12 };
  const run = def.simulate(card, [0, 3, 2], 0, true);
  const wider = def.simulate({ ...card, bays: [2, 2] }, [0, 3, 2], 0, true);
  assert.equal(run.frames[0].queue[1][0], 0);
  assert.equal(run.frames[0].moved[1], -1, 'an arrival cannot work until a later beat');
  assert.equal(run.frames[1].blocked[0], true);
  assert.equal(wider.frames[1].blocked[0], false);
  assert.ok(run.blockedTicks[0] > wider.blockedTicks[0]);
  for (const { queue, count } of run.frames) {
    assert.equal(queue.flat().length + count, card.jobs.length);
    assert.ok(queue[1].length <= 1 && queue[2].length <= 2);
  }
});

test('with the same seed and actions, closing one bay slot lowers deliveries at the bell', () => {
  const { G } = start('default');
  const trace = ['hire-1', 'place-0', 'hire-2', 'place-2', 'hire-3', 'place-1', 'release'];
  const openingState = G.snapshot();
  for (const id of trace) assert.equal(G.step(id), true, id);
  const normal = G.state().race.player;
  openingState.card.bays[0] = 1;
  G.restore(openingState);
  for (const id of trace) assert.equal(G.step(id), true, id);
  const restricted = G.state().race.player;
  assert.equal(normal.count, 6);
  assert.equal(restricted.count, 5);
  assert.ok(restricted.blockedTicks[0] > normal.blockedTicks[0]);
});

for (const name of themes) {
  test(name + ': swapping two posts changes the outcome with the same roster and seed', () => {
    const { G } = start(name);
    const swap = ['hire-1', 'place-0', 'hire-2', 'place-2', 'hire-3', 'place-1', 'release'];
    for (const id of opening) assert.equal(G.step(id), true, id);
    const planned = G.state();
    G.reset(1);
    for (const id of swap) assert.equal(G.step(id), true, id);
    const misplaced = G.state();
    assert.deepEqual([...planned.line].sort(), [...misplaced.line].sort());
    assert.deepEqual(planned.card, misplaced.card);
    assert.equal(planned.good, 1);
    assert.equal(misplaced.good, 0);
    const a = planned.race.player;
    const b = misplaced.race.player;
    assert.ok(a.count > b.count || a.count === b.count && a.time < b.time);
  });

  test(name + ': public informed replay, exact restore, terminal verifier and retry', () => {
    const { G, def, kernel } = start(name);
    const initial = G.snapshot();
    assert.equal(G.step('release'), false);
    assert.equal(G.step('hire-0'), false);
    assert.deepEqual(G.state(), initial);
    const trace = [];
    while (G.status() === 'playing') {
      const publicView = def.observe(kernel.S);
      const legal = G.legalActions();
      assert.equal(legal.filter(({ idle }) => idle).length, 1);
      assert.equal(Object.hasOwn(publicView, 'future'), false);
      assert.equal(Object.hasOwn(publicView, '_rng'), false);
      assert.deepEqual(normalize(def.observe(def.env.counterfactual(kernel.S)[0])), normalize(publicView));
      const arenaActions = legal.map(({ id, idle }) => ({ id, ...(idle && { idle }) }));
      const id = def.informed({ observation: publicView, legal: arenaActions });
      assert.ok(legal.some((action) => action.id === id));
      assert.equal(G.step(id), true);
      const state = G.snapshot();
      assert.ok(state.cash >= 0);
      trace.push({ id, state, reward: def.env.reward(kernel.S) });
    }
    assert.equal(trace.length, 48);
    assert.equal(G.status(), 'won');
    assert.equal(def.env.verify(kernel.S).success, true);
    assert.equal(def.env.verify(kernel.S).metrics.heats, 6);
    assert.equal(def.env.reward(kernel.S), 1);
    assert.equal(G.legalActions().length, 0);
    G.reset(1);
    assert.deepEqual(G.state(), initial);
    for (const { id, state, reward } of trace) {
      const before = G.snapshot();
      for (let retry = 0; retry < 2; retry++) {
        G.restore(before);
        assert.equal(G.step(id), true);
        assert.deepEqual(G.state(), state);
        assert.equal(def.env.reward(kernel.S), reward);
      }
    }
  });

  test(name + ': passes are bounded and lead to a loss with score and negative reward', () => {
    const { G, def, kernel } = start(name, 17);
    for (let i = 0; i < 48; i++) assert.equal(G.step('wait'), true);
    assert.equal(G.status(), 'lost');
    assert.equal(def.env.verify(kernel.S).success, false);
    assert.equal(def.env.verify(kernel.S).metrics.heats, 6);
    assert.equal(def.env.reward(kernel.S), -1);
    assert.equal(G.step('wait'), false);
  });
}

test('the materialized package contains all generated runtime files', (t) => {
  const root = templatePackage('auto-battler', (fn) => t.after(fn));
  const files = autoBattlerFiles();
  const manifest = JSON.parse(files['ga.json']);
  for (const [relative, expected] of Object.entries(files)) {
    if (isPackageBodyPath(relative, manifest)) {
      assert.equal(readFileSync(path.join(root, relative), 'utf8'), expected, relative);
    }
  }
});
