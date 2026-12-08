import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import path from 'node:path';
import { templatePackage } from '../../../cli/test/fixtures/template-package.mjs';
import { createContext, runInContext } from 'node:vm';
import { simulateFlow } from './rules/flow.mjs';

const dir = templatePackage('tower-defense', after);
const read = (name) => readFileSync(path.join(dir, name), 'utf8');

function open(seed = 1) {
  const context = createContext({ window: {} });
  runInContext(read('game/ga-kernel.js') + '\n' + read('game/rules.js'), context);
  const { GAKernel, GAME_RULES } = context.window;
  const machine = GAKernel(GAME_RULES);
  machine.api.reset(seed);
  return machine;
}

test('the opening load rewards the station with route coverage', () => {
  const { api } = open();
  assert(api.step('place-0-0'));
  assert(api.step('launch'));
  assert.equal(api.state().good, 4);
  assert.equal(api.state().bad, 0);

  api.reset(1);
  assert(api.step('place-1-0'));
  assert(api.step('launch'));
  assert.equal(api.state().good, 0);
  assert.equal(api.state().bad, 4);
});

test('closely spaced loads make a shorter cycle useful', () => {
  const coverage = [[[[2, 2], [2, 2]]]];
  const wave = [[0, 0, 0], [2, 0, 0], [4, 0, 0]];
  const cycle = [[4, 2]];
  assert.equal(simulateFlow(wave, coverage, [[0, 0]], cycle, 4).caught, 2);
  assert.equal(simulateFlow(wave, coverage, [[0, 1]], cycle, 4).caught, 3);
});

test('complementary tools cover both classes at the same number of sites', () => {
  const full = [[7, 7], [7, 7]];
  const coverage = [[full, full], [full, full]];
  const work = [[0, 0, 0], [1, 1, 1], [2, 0, 0], [3, 1, 1]];
  const cycles = [[1, 1], [1, 1]];
  assert.equal(simulateFlow(work, coverage, [[0, 0], [0, 0]], cycles, 3).caught, 2);
  assert.equal(simulateFlow(work, coverage, [[0, 0], [1, 0]], cycles, 3).caught, 4);
});

test('restoring a committed state preserves the ledger and private future-wave swaps stay hidden', () => {
  const m = open(17);
  const { api, def } = m;
  assert(api.step('place-0-0'));
  const before = api.snapshot();
  assert(api.step('launch'));
  const settled = api.snapshot();
  api.restore(before);
  assert(api.step('launch'));
  assert.deepEqual(api.snapshot(), settled);
  const [alternative] = def.env.counterfactual(m.S);
  assert.notEqual(JSON.stringify(alternative.future), JSON.stringify(m.S.future));
  assert.equal(JSON.stringify(def.observe(alternative)), JSON.stringify(def.observe(m.S)));
});

test('idle play produces a terminal loss with every piece accounted for', () => {
  const m = open();
  while (m.api.status() === 'playing') {
    const legal = m.api.legalActions().filter((item) => item.idle);
    assert.equal(legal.length, 1);
    assert(m.api.step(legal[0]));
  }
  const grade = m.def.env.verify(m.S);
  assert.equal(grade.outcome, 'lost');
  assert.equal(grade.score, 0);
  assert.equal(grade.metrics.waves, m.def.config.rounds);
  assert.equal(grade.metrics.leaked, m.def.config.loads.reduce((sum, count) => sum + count, 0));
});
