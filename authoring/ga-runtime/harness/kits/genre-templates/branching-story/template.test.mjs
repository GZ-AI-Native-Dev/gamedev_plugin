import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { compileRules } from './build-rules.mjs';
import { chooseAction } from './agents/policy.mjs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const domain = read('./rules/domain.js');
const kernelCode = read('./game/ga-kernel.js');
const graph = JSON.parse(read('./design/branch-graph.json'));

function game(theme, seed = 1) {
  const config = JSON.parse(read('./rules/' + theme + '.json'));
  const window = {};
  const context = vm.createContext({ window });
  vm.runInContext(kernelCode, context);
  vm.runInContext(compileRules(config, domain), context);
  const rules = window.GAME_RULES;
  const api = window.GAKernel(rules).api;
  api.reset(seed);
  return { api, rules };
}

function replay(theme, overrides = {}, stop = 21, seed = 1) {
  const { api, rules } = game(theme, seed);
  for (let i = 0; i < stop; i++) {
    assert.equal(api.status(), 'playing');
    const state = api.state();
    const legal = api.legalActions();
    assert.equal(legal.filter(({ idle }) => idle).length, 1);
    const move = overrides[i] ?? chooseAction({ observation: rules.env.observe(state), legal });
    assert(api.step(move), 'legal move at decision ' + i + ': ' + move);
  }
  return { state: api.state(), status: api.status(), decision: rules.decision(api.state()) };
}

test('every documented scene is reachable from intake and leads to an ending', () => {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const seen = new Set(), active = new Set();
  function visit(id) {
    assert(byId.has(id), 'known scene ' + id);
    assert(!active.has(id), 'acyclic route at ' + id);
    if (seen.has(id)) return;
    seen.add(id);
    const node = byId.get(id);
    if (node.terminal) {
      assert(!node.next?.length);
      return;
    }
    assert(node.next?.length, 'an exit from ' + id);
    active.add(id);
    for (const child of node.next) visit(child);
    active.delete(id);
  }
  visit(graph.nodes[0].id);
  assert.equal(seen.size, byId.size);
});

test('the same follow-through pays off only when the creator saw a promise', () => {
  for (const [theme, draft] of [['default', { 7: 'right' }], ['radio', { 7: 'right', 9: 'right' }], ['cinema', { 10: 'right' }]]) {
    const route = { ...draft, 3: 'left', 6: 'left', 11: 'left' };
    const creator = replay(theme, { ...route, 2: 'left' }, 12);
    const editor = replay(theme, { ...route, 2: 'right' }, 12);
    assert.equal(creator.decision, 'side-room', theme);
    assert.equal(editor.decision, 'front-desk', theme);
    assert.equal(replay(theme, { ...route, 2: 'left', 12: 'left' }, 13).state.permission, true);
    assert.equal(replay(theme, { ...route, 2: 'right', 12: 'left' }, 13).state.permission, false);
  }
});

test('holding the seed and delivery fixed isolates each restriction and attribution', () => {
  for (const [theme, draft] of [['default', { 7: 'right' }], ['radio', { 7: 'right', 9: 'right' }], ['cinema', { 10: 'right' }]]) {
    const base = { 2: 'right', 12: 'right', 13: 'right', 19: 'right', 20: 'left' };
    assert.equal(replay(theme, { ...base, 18: 'left' }).state.ending, 'feature', theme);
    assert.equal(replay(theme, { ...base, 18: 'right' }).state.ending, 'rights', theme);
    assert.equal(replay(theme, { ...base, 20: 'right' }).state.ending, 'attribution', theme);
    const cleared = { ...base, ...draft, 2: 'left', 3: 'left', 6: 'left', 11: 'left',
      12: 'left', 15: 'left', 18: 'right' };
    assert.equal(replay(theme, cleared).state.ending, 'feature', theme + ' separate permission');
  }
});

test('a verified shift can publish either substitute or hold the work', () => {
  for (const theme of ['default', 'radio', 'cinema']) {
    const promote = { 2: 'right', 5: 'right', 6: 'right', 7: 'right', 10: 'right',
      12: 'right', 15: 'right', 17: 'right' };
    assert.equal(replay(theme, { ...promote, 4: 'right' }).state.ending, 'alternate', theme);
    assert.equal(replay(theme, { ...promote, 14: 'right' }).state.ending, 'house', theme);
    assert.equal(replay(theme, { 20: 'wait' }).state.ending, 'hold', theme);
    const late = replay(theme, { 2: 'right', 3: 'left', 12: 'right', 15: 'right', 18: 'left', 19: 'right' });
    assert.equal(late.state.ending, 'late', theme);
    const missedAudience = {
      0: 'wait', 1: 'wait', 2: 'wait', 3: 'wait', 4: 'wait', 5: 'wait', 6: 'wait',
      7: 'left', 8: 'left', 9: 'left', 10: 'left', 11: 'right', 12: 'left', 13: 'right',
      14: 'left', 15: 'left', 16: 'left', 17: 'left', 18: 'left', 19: 'right', 20: 'left',
    };
    assert.equal(replay(theme, missedAudience).state.ending, 'quiet', theme);
  }
});

test('a snapshot resumes exactly and an unopened travel delay is private', () => {
  const { api, rules } = game('default', 703);
  const start = api.snapshot();
  const [alternate] = rules.env.counterfactual(start);
  assert.notEqual(start._rush, alternate._rush);
  assert.deepEqual(rules.env.observe(start), rules.env.observe(alternate));
  api.step('open');
  const opened = api.snapshot();
  api.step('read');
  api.restore(opened);
  api.step('read');
  const read = api.snapshot();
  api.reset(703);
  api.step('open');
  api.step('read');
  assert.deepEqual(api.snapshot(), read);
});
