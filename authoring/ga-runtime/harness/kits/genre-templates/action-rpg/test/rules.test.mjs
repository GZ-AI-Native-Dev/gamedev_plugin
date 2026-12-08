import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { actionRpgFiles } from '../materialize.mjs';
import { loadEnv } from '../../../../cli/lib/env.mjs';
import { chooseAction } from '../agents/policy.mjs';
import { templatePackage } from '../../../../cli/test/fixtures/template-package.mjs';

const sampleThemes = ['default', 'kiln', 'clocktower'];

function runtime(theme = 'default') {
  const files = actionRpgFiles(theme);
  const ctx = createContext({ window: {} });
  for (const name of ['game/ga-kernel.js', 'game/rules.js']) runInContext(files[name], ctx);
  const rules = ctx.window.GAME_RULES;
  const api = ctx.window.GAKernel(rules).api;
  api.reset(1);
  return { api, rules };
}

function play(api, ...moves) {
  for (const move of moves) assert.equal(api.step(move), true, move);
  return api.state();
}

test('same fixture and bar distinguish square, glancing and parallel pushes', () => {
  const { api } = runtime();
  const start = api.snapshot();
  const square = play(api, 'strike');
  assert.equal(square.torque, 18);
  assert.equal(square.enemy.left, 1);
  api.restore(start);
  const diagonal = play(api, 'move-e', 'strike');
  assert.equal(diagonal.torque, 12);
  assert.equal(diagonal.enemy.left, 2);
  assert.equal(diagonal.notice, 'glanced');
  api.restore({ ...start, guide: 2, bay: 1, x: 1, y: 0 });
  const parallel = play(api, 'strike');
  assert.equal(parallel.torque, 0);
  assert.equal(parallel.enemy.left, 2);
});

test('one unit of latch load changes the identical seeded contact', () => {
  const { api } = runtime();
  const orig = api.snapshot();
  api.restore({ ...orig, enemy: { ...orig.enemy, threshold: 18 } });
  assert.equal(play(api, 'strike').enemy.left, 1);
  api.restore({ ...orig, enemy: { ...orig.enemy, threshold: 19 } });
  assert.equal(play(api, 'strike').enemy.left, 2);
});

test('guard rejects contact, dodge avoids the same marked attack, wrapping spends one charge', () => {
  const { api } = runtime();
  const warning = play(api, 'strike');
  assert.equal(warning.enemy.clock, 1);
  const defended = play(api, 'strike');
  assert.equal(defended.enemy.left, 1);
  assert.ok(defended.events.includes('shuttered'));
  assert.equal(defended.hp, warning.hp - warning.enemy.damage);
  const patched = play(api, 'patch');
  assert.equal(patched.supplies, defended.supplies - 1);
  assert.equal(patched.hp, Math.min(defended.hpMax, defended.hp + 4));
  api.restore(warning);
  const safe = play(api, 'dodge');
  assert.equal(safe.hp, warning.hp);
  assert.ok(safe.x !== warning.x || safe.y !== warning.y);
  assert.equal(api.legalActions().some(({ id }) => id === 'dodge'), false);
});

test('fittings change leverage and recovery on an unchanged second-bay fixture', () => {
  const { api } = runtime();
  const bench = play(api, 'strike', 'dodge', 'move-n', 'strike');
  assert.equal(bench.mode, 'bench');
  const contact = (gear) => {
    api.restore(bench);
    const fitted = play(api, 'fit-' + gear);
    api.restore({ ...fitted, x: fitted.enemy.axis === 'x' ? 0 : 1, y: fitted.enemy.axis === 'x' ? 1 : 0 });
    return play(api, 'strike');
  };
  const short = contact('quick');
  const long = contact('long');
  assert.equal(short.torque, 18);
  assert.equal(long.torque, 27);
  assert.equal(long.enemy.left, short.enemy.left - 1);
  assert.equal(api.legalActions().some(({ id }) => id === 'strike'), false);
  assert.ok(short.enemy.threshold > short.torque);
});

test('cross-cut angle works from the perpendicular approach to a straight strike', () => {
  const { api } = runtime();
  const start = api.snapshot();
  const square = { ...start, guide: 2, bay: 1, x: 1, y: 0 };
  api.restore(square);
  assert.equal(play(api, 'cross-strike').torque, 16);
  api.restore(square);
  assert.equal(play(api, 'strike').torque, 0);
});

for (const theme of sampleThemes) {
  test(theme + ' runs a win, a loss, and an exact retry', () => {
    const { api, rules } = runtime(theme);
    const initial = api.snapshot();
    let steps = 0;
    while (api.status() === 'playing' && steps++ < 180) {
      const legal = api.legalActions();
      assert.equal(legal.filter(({ idle }) => idle).length, 1);
      play(api, chooseAction(rules.config, { observation: rules.env.observe(api.state()), legal }));
    }
    assert.equal(api.status(), 'won');
    assert.ok(steps >= 20);
    assert.equal(api.legalActions().length, 0);
    assert.equal(rules.env.verify(api.state()).score, 4);
    assert.equal(api.step('wait'), false);
    api.reset(1);
    assert.deepEqual(api.snapshot(), initial);
    while (api.status() === 'playing') play(api, 'wait');
    assert.equal(api.status(), 'lost');
    assert.equal(api.state().loss, 'timeOut');
  });
}

test('headless reset and snapshot continuation reproduce hashes and terminal outcomes', async (t) => {
  const template = templatePackage('action-rpg', (fn) => t.after(fn));
  const a = await loadEnv(template);
  const b = await loadEnv(template);
  const { rules } = runtime();
  const descriptor = { seed: 401821, split: 'heldout', difficulty: 2, scenario: 'solo' };
  try {
    let view = a.reset(descriptor);
    assert.deepEqual(b.reset(descriptor), view);
    assert.equal(a.hash(), b.hash());
    assert.equal(a.leakCheck().pass, true);
    assert.equal(a.snapshot().state.route.at(-1).axis, 'y');
    b.reset({ ...descriptor, seed: 100001, split: 'train' });
    assert.equal(b.snapshot().state.route.at(-1).axis, 'x');
    b.reset(descriptor);
    const hashes = [a.hash()];
    while (view.status === 'playing') {
      const action = chooseAction(rules.config, view);
      const snapshot = b.snapshot();
      view = a.step({ action });
      assert.deepEqual(b.step({ action }), view);
      assert.equal(a.hash(), b.hash());
      b.restore(snapshot);
      assert.equal(b.hash(), hashes.at(-1));
      assert.deepEqual(b.step({ action }), view);
      assert.equal(a.hash(), b.hash());
      hashes.push(a.hash());
    }
    assert.equal(view.status, 'won');
    assert.equal(view.outcomes.player.score, 4);
    assert.throws(() => a.reset({ ...descriptor, split: 'train' }), /outside split/);
    console.log(`Seed ${descriptor.seed}, ${hashes.length - 1} actions, final hash ${hashes.at(-1)}`);
  } finally {
    a.close();
    b.close();
  }
});
