import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import path from 'node:path';
import { templatePackage } from '../../../cli/test/fixtures/template-package.mjs';
import { advice, connect, inspect, passes, planner } from './rules/solver.mjs';
import { expectedRules } from './build-rules.mjs';

const dir = templatePackage('logic-puzzle', after);
const read = (file) => readFileSync(path.join(dir, file), 'utf8');
const run = (arrangement) => {
  const window = {};
  const VM = createContext({ window });
  const config = JSON.parse(read('./game/data/rules.json'));
  runInContext(read('./game/ga-kernel.js') + expectedRules(config), VM);
  const def = window.GAME_RULES;
  const G = window.GAKernel(def).api;
  G.reset(1);
  for (const id of arrangement) assert.ok(G.step(id), id);
  return { G, def };
};

test('wire order is causal and adjacent swaps do not commute', () => {
  assert.deepEqual(connect(connect([0, 1, 2], 1), 2), [1, 2, 0]);
  assert.deepEqual(connect(connect([0, 1, 2], 2), 1), [2, 0, 1]);
  const board = { source: [0, 1, 2], slots: [7, 7], checks: [[1, 0, 1], [2, 0, 1]] };
  assert.equal(inspect(board, []).length, 0);
  assert.deepEqual(inspect(board, [0, 1]).map(({ ok }) => ok), [false, true]);
  assert.equal(passes(board, [0, 1]), false);
  assert.equal(passes(board, [1, 0]), true);
  assert.equal(passes(board, [1, 2]), true);
  assert.equal(planner(board)([]), 2);
  assert.equal(advice(board, [0]).move, 'undo');
});

test('one changed probe rejects the same installed wire order', () => {
  const config = JSON.parse(read('./game/data/rules.json'));
  const opening = config.handmade[0];
  const count = planner(opening);
  const pieces = [];
  while (pieces.length < opening.slots.length) {
    const piece = [0, 1, 2].find((candidate) =>
      (opening.slots[pieces.length] & (1 << candidate)) && count([...pieces, candidate]));
    pieces.push(piece);
  }
  const moves = [...pieces.map((piece) => ['straight', 'cross-top', 'cross-bottom'][piece]), 'test'];
  const normal = run(moves).G.state();
  const changed = structuredClone(opening);
  const final = changed.checks.find(([socket, lane]) => lane === 0 && socket === changed.slots.length);
  final[2] = (final[2] + 1) % 3;
  // Mutate this one printed requirement in a host snapshot. Authored build validation
  // correctly refuses to certify a changed fixture when the new reading is impossible.
  const { G } = run([]);
  const altered = G.snapshot();
  altered.boards[0] = changed;
  G.restore(altered);
  for (const action of moves) assert.equal(G.step(action), true);
  assert.equal(normal.good, 1);
  assert.equal(G.state().good, 0);
  assert.equal(G.state().lastFailure, 'paperFail');
  assert.deepEqual(Array.from(G.state().receipts[0]), Array.from(normal.receipts[0]));
});

test('placement, undo and reset preserve the physical board and private RNG', () => {
  const { G, def } = run([]);
  const before = G.snapshot();
  G.step('cross-top');
  G.step('undo');
  const after = G.state();
  assert.deepEqual(after.pieces, before.pieces);
  assert.deepEqual(after.boards, before.boards);
  assert.equal(after._rng, before._rng);
  assert.equal(after.spent - before.spent, 2);
  G.reset(1);
  assert.deepEqual(G.snapshot(), before);
  for (const state of def.env.counterfactual(before)) {
    assert.deepEqual(def.env.observe(state), def.env.observe(before));
    assert.notDeepEqual(state.boards.at(-1), before.boards.at(-1));
  }
});

test('generated train and held-out fixtures have valid reachable terminals', () => {
  const { G, def } = run([]);
  let checked = 0;
  for (const from of [100000, 400000]) {
    for (let seed = from; seed < from + 32; seed++) {
      for (let difficulty = 0; difficulty < 3; difficulty++) {
        let word = seed;
        const random = () => {
          word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
          return word / 4294967296;
        };
        G.reset(seed);
        const state = G.snapshot();
        def.env.setup(state, { spec: def.env.task({ difficulty }, random) });
        G.restore(state);
        const { board } = def.env.observe(state);
        assert.ok(planner(board)([]) > 0);
        for (let n = 0; n <= board.slots.length; n++) {
          const { move } = advice(board, G.state().pieces);
          assert.equal(G.step(move), true);
        }
        assert.equal(G.status(), 'won');
        assert.equal(def.env.verify(G.state()).success, true);
        checked++;
      }
    }
  }
  assert.equal(checked, 192);
});
