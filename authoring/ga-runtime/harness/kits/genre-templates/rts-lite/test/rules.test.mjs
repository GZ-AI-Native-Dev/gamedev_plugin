import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { rtsFiles } from '../materialize.mjs';
import { chooseAction } from '../agents/policy.mjs';

const kernel = readFileSync(new URL('../../_shared/ga-kernel.js', import.meta.url), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));

function play(theme = 'default', seed = 1) {
  const window = {};
  const sandbox = { window };
  runInNewContext(kernel, sandbox);
  runInNewContext(rtsFiles(theme)['game/rules.js'], sandbox);
  const rules = window.GAME_RULES;
  const api = window.GAKernel(rules).api;
  api.reset(seed);
  const step = (id) => assert.equal(api.step(id), true, id);
  const tick = (count) => { for (let i = 0; i < count; i++) step('wait'); };
  return { rules, api, step, tick };
}

test('arrivals, construction and gathering resolve on their own ticks', () => {
  const { api, step, tick, rules } = play();
  assert.equal(api.step('build-1'), false);
  assert.deepEqual(plain(api.legalActions()).map(({ id }) => id), ['gather-0', 'gather-1', 'wait']);
  step('gather-0');
  assert.equal(api.state().stock, 3);
  step('build-0');
  assert.equal(api.state().stock, 0);
  assert.equal(api.state().built[0], false);
  tick(1);
  assert.equal(api.state().built[0], true);
  step('gather-0');
  step('send-1-1');
  assert.equal(api.state().units[1].eta, 2);
  assert.equal(rules.env.observe(api.state()).capacity[1], 1);
  tick(2);
  assert.equal(rules.env.observe(api.state()).capacity[1], 5);
  assert.ok(api.state().stock > 0);
  step('send-1-0');
  assert.equal(rules.env.observe(api.state()).capacity[1], 1);
  assert.equal(api.state().units[1].eta, 2);
});

test('same seed and plan, changing pump destination changes local overtopping', () => {
  const { api, step, tick } = play();
  step('gather-0');
  step('build-0');
  tick(1);
  step('gather-0');
  const prefix = api.snapshot();
  assert.deepEqual(plain(api.actionTags('send-1-1')), ['K1:follow']);
  assert.deepEqual(plain(api.actionTags('send-1-0')), ['K1:violate']);
  step('send-1-1');
  tick(api.state().time);
  const good = plain(api.state().report[0]);
  assert.deepEqual(good.map(({ spill }) => spill), [0, 0]);
  assert.equal(good[0].limit, good[0].flow);
  api.restore(prefix);
  step('send-1-0');
  tick(api.state().time);
  assert.deepEqual(plain(api.state().report[0]).map(({ spill }) => spill), [0, 3]);
});

for (const theme of ['default', 'orchard', 'mill']) {
  test(theme + ' repeats identical seeds through a win and exact restore', () => {
    const { api, rules } = play(theme, 37);
    const record = () => {
      const trace = [];
      while (api.status() === 'playing') {
        const legal = api.legalActions();
        assert.equal(legal.filter(({ idle }) => idle).length, 1);
        const action = chooseAction(rules, { observation: rules.env.observe(api.state()), legal });
        assert.ok(api.step(action));
        trace.push({ action, state: api.snapshot() });
      }
      return trace;
    };
    const trace = record();
    assert.equal(api.status(), 'won');
    assert.equal(api.legalActions().length, 0);
    assert.equal(rules.env.reward(api.state()), 1);
    api.reset(37);
    assert.equal(JSON.stringify(record()), JSON.stringify(trace));
    api.restore(trace[9].state);
    for (const { action, state } of trace.slice(10)) {
      assert.ok(api.step(action));
      assert.equal(JSON.stringify(api.snapshot()), JSON.stringify(state));
    }
    assert.ok(rules.env.verify(api.state()).score >= 5);
  });
}

test('idle shift reaches a verifiable loss and no legal actions remain', () => {
  const { api, rules, tick } = play();
  tick(rules.config.windows.reduce((a, b) => a + b));
  assert.equal(api.status(), 'lost');
  assert.equal(api.step('wait'), false);
  assert.equal(rules.env.reward(api.state()), -1);
  assert.equal(rules.env.verify(api.state()).metrics.spills, 6);
});
