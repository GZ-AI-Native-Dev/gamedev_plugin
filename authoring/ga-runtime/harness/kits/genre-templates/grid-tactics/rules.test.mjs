import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext, runInContext } from 'node:vm';
import { gridTacticsFiles } from './materialize.mjs';
import { compileRules } from './build-rules.mjs';
import { destinations, firstObstruction, grade, index, spread } from './rules/geometry.mjs';

const files = gridTacticsFiles('default');
const config = JSON.parse(files['game/data/rules.json']);
const kernelSource = files['game/ga-kernel.js'];
const compiled = files['game/rules.js'];
function game(overrides) {
  const rules = overrides ? compileRules({ ...config, ...overrides },
    files['game/data/environment.source.txt'], files['game/data/domain.source.txt']) : compiled;
  const context = createContext({ window: {} });
  runInContext(kernelSource + '\n' + rules, context);
  const definition = context.window.GAME_RULES;
  const kernel = context.window.GAKernel(definition);
  kernel.api.reset(1);
  return kernel;
}
const move = (kernel, actions) => {
  for (const action of actions) assert.equal(kernel.api.step(action), true, action);
  return kernel.S.notice;
};

test('same seed and commands diverge only when the wall-height or angle rule changes', () => {
  assert.equal(move(game(), ['south', 'wait', 'record']), 'recorded');
  assert.equal(move(game({ clearance: 3 }), ['south', 'wait', 'record']), 'occluded');
  assert.equal(move(game(), ['south', 'west', 'record']), 'narrow');
  assert.equal(move(game({ minAngles: [7, 8, 9] }), ['south', 'west', 'record']), 'recorded');
  assert.equal(move(game(), ['north', 'wait', 'record']), 'swept');
});

test('corner contact obstructs, raised clearance works and collinear bearings are rejected', () => {
  const board = { terrain: Array(42).fill(0), marker: index(4, 4), sweep: [40, 41] };
  const from = index(0, 0);
  board.terrain[index(1, 0)] = 2;
  assert.equal(firstObstruction(board, from, 2).cell, index(1, 0));
  board.terrain[from] = 1;
  assert.equal(firstObstruction(board, from, 3).cell, -1);
  board.terrain[index(1, 0)] = 3;
  assert.equal(firstObstruction(board, from, 2).cell, index(1, 0));
  board.terrain[index(1, 0)] = 0;
  assert.equal(grade(board, [from, index(2, 2)], 2, 11), 'narrow');
  const pair = [from, index(4, 5)];
  assert.equal(grade(board, pair, 2, spread(pair, board.marker)), 'recorded');
});

test('a rover can enter a square after the first rover vacates it', () => {
  const board = { terrain: Array(42).fill(0), marker: 34, sweep: [36, 37] };
  assert.equal(destinations(board, [7, 8], 1).west, undefined);
  assert.equal(destinations(board, [0, 8], 1).west, 7);
});

test('retry, hidden perturbation, rewards and the terminal verifier agree', () => {
  const kernel = game();
  const { api: G, def } = kernel;
  const opening = JSON.stringify(G.snapshot());
  const observed = JSON.stringify(def.env.observe(kernel.S));
  for (const variant of def.env.counterfactual(kernel.S)) {
    assert.equal(JSON.stringify(def.env.observe(variant)), observed);
    assert.equal(JSON.stringify(def.actions(variant)), JSON.stringify(G.legalActions()));
  }
  assert.equal(move(kernel, ['east', 'south', 'record']), 'recorded');
  assert.equal(def.env.reward(kernel.S), 1);
  assert.equal(G.legalActions().filter(({idle}) => idle).length, 1);
  assert.equal(G.step('record'), false);
  while (G.status() === 'playing') assert.equal(G.step('wait'), true);
  assert.equal(def.env.verify(kernel.S).outcome, 'lost');
  assert.equal(def.env.verify(kernel.S).score, 1);
  assert.equal(def.env.reward(kernel.S), -1);
  assert.equal(G.legalActions().length, 0);
  G.reset(1);
  assert.equal(JSON.stringify(G.snapshot()), opening);
});
