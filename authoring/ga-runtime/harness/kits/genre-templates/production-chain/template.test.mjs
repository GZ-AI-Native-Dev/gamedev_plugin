import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { compileRules } from '../_shared/build-rules.mjs';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { loadPackage } from '../../../cli/lib/runtime.mjs';
import { tableProblems } from '../../../cli/lib/i18n.mjs';
import { templatePackage } from '../../../cli/test/fixtures/template-package.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const read = (file) => readFileSync(path.join(here, file), 'utf8');
const ids = ['default', 'alder-press', 'night-edition'];
const parse = (file) => JSON.parse(read(file));

function fixture(theme, edit) {
  const config = { ...parse('rules/' + theme + '.json'), family: 'production-chain' };
  edit?.(config);
  const window = {};
  const source = compileRules(config, read('../_shared/environment.js'), read('rules/domain.js'));
  runInNewContext(read('../_shared/ga-kernel.js') + source, { window });
  const api = window.GAKernel(window.GAME_RULES).api;
  api.reset(1);
  return { api, config, rules: window.GAME_RULES };
}

function play(api, ...moves) {
  for (const id of moves) assert(api.step(id), 'illegal ' + id);
  return api.state();
}

for (const theme of ids) {
  test(theme + ' · connect feed, line and dock before a lot can sell', () => {
    const { api, config } = fixture(theme);
    assert.equal(api.legalActions().filter((a) => a.idle).length, 1);
    assert.equal(api.step('ship-0'), false);
    const A = play(api, 'feed');
    assert.equal(A.raw, config.feedRate);
    assert.equal(A.made[0], 0);
    const B = play(api, 'process-0');
    assert.equal(B.stock[0], config.orders[0].rate[0]);
    assert.equal(B.shipped[0], 0);
    const C = play(api, 'ship-0');
    assert.equal(C.shipped[0], 1);
    assert.equal(C.revenue, config.orders[0].price[0]);
  });

  test(theme + ' · adding capacity helps the active bottleneck', () => {
    const { api, config } = fixture(theme);
    play(api, 'feed', 'process-0', 'ship-0');
    const snap = api.snapshot();
    const shipping = play(api, 'dock-boost');
    api.restore(snap);
    const processing = play(api, 'press-boost');
    assert.equal(shipping.flow.send, processing.flow.send);
    assert(processing.flow.make > shipping.flow.make);
    assert(processing.stock[0] > shipping.stock[0]);
    assert(processing.stock[0] + processing.stock[1] <= config.stockCapacity);
  });

  test(theme + ' · no stock accepted by a mismatched buyer; queues block', () => {
    const { api, config } = fixture(theme);
    play(api, 'feed', 'process-0', 'ship-0', ...Array(config.shifts[0] - 3).fill('wait'));
    const before = api.state();
    const moved = play(api, 'ship-1');
    assert.equal(moved.flow.send, 0);
    assert.equal(moved.shipped[1], 0);
    assert.equal(moved.remaining[1], before.remaining[1]);
    let S = moved;
    for (let i = 0; i < 4 && S.flow.press !== 'full'; i++) S = play(api, 'wait');
    assert.equal(S.stock[0] + S.stock[1], config.stockCapacity);
    if (S.flow.press !== 'full') S = play(api, 'wait');
    assert.equal(S.flow.press, 'full');
    assert(S.raw <= config.rawCapacity);
  });

  test(theme + ' · lot and accounting balances hold through all pickups', () => {
    const { api, config, rules } = fixture(theme);
    let rewards = 0;
    while (api.status() === 'playing') {
      const id = rules.recommend({ observation: rules.env.observe(api.state()), legal: api.legalActions() });
      const S = play(api, id);
      assert.equal(S.extracted, S.raw + S.made[0] + S.made[1]);
      assert.equal(S.made[0], S.stock[0] + S.shipped[0]);
      assert.equal(S.made[1], S.stock[1] + S.shipped[1]);
      assert.equal(S.good, S.revenue - S.spent - S.fees);
      assert(S.raw <= config.rawCapacity);
      assert(S.stock[0] + S.stock[1] <= config.stockCapacity);
      rewards += rules.env.reward(S);
    }
    const S = api.state();
    assert.equal(api.status(), 'won');
    assert.equal(rewards, S.good);
    assert.equal(S.round, config.rounds);
    assert.equal(S.fees, S.bad * config.cost.miss[config.browserTier]);
    assert.equal(api.legalActions().length, 0);
  });
}

test('the same feasible route benefits from more screening capacity before more dock capacity', () => {
  const moves = ['feed', 'process-0', 'ship-0'];
  for (const theme of ids) {
    const baseline = play(fixture(theme).api, ...moves);
    const fasterDock = play(fixture(theme, (cfg) => { cfg.orders[0].truck[0]++; }).api, ...moves);
    const fasterLine = play(fixture(theme, (cfg) => { cfg.orders[0].rate[0]++; }).api, ...moves);
    assert.equal(fasterDock.revenue, baseline.revenue);
    assert.equal(fasterDock.good, baseline.good);
    assert.equal(fasterLine.shipped[0], baseline.shipped[0] + 1);
    assert(fasterLine.good > baseline.good);
  }
});

test('the materialized rules match the authored rules', (t) => {
  const root = templatePackage('production-chain', (fn) => t.after(fn));
  const config = { ...parse('rules/default.json'), family: 'production-chain' };
  const expected = compileRules(config, read('../_shared/environment.js'), read('rules/domain.js'));
  assert.equal(readFileSync(path.join(root, 'game/rules.js'), 'utf8'), expected);
  assert.deepEqual(JSON.parse(readFileSync(path.join(root, 'game/data/rules.json'))), config);
});

test('headless tasks replay and restore exactly without exposing future orders', async (t) => {
  const root = process.env.PRODUCTION_CHAIN_PACKAGE ? path.resolve(process.env.PRODUCTION_CHAIN_PACKAGE)
    : templatePackage('production-chain', (fn) => t.after(fn));
  assert.deepEqual(tableProblems(loadPackage(root)), []);
  const { act } = await import(pathToFileURL(path.join(root, 'agents/informed.mjs')));
  const env = await loadEnv(root);
  try {
    const task = { seed: 400017, split: 'heldout', difficulty: 1, scenario: 'solo' };
    let view = env.reset(task);
    assert(env.leakCheck().pass);
    assert(!Object.hasOwn(view.observation, 'future'));
    assert(!Object.hasOwn(view.observation, '_rng'));
    const initial = env.snapshot();
    const history = [];
    let reward = 0;
    while (view.status === 'playing') {
      const action = act({ observation: view.observation, legal: view.legal });
      view = env.step({ action });
      reward += view.rewards.player;
      history.push([action, env.hash()]);
    }
    assert.equal(env.verify().score, reward);
    assert(env.verify().success);
    env.restore(initial);
    for (const [action, hash] of history) {
      view = env.step({ action });
      assert.equal(env.hash(), hash);
    }
    assert.equal(view.status, 'won');
    assert.throws(() => env.reset({ ...task, split: 'train' }));
    assert(env.reset({ ...task, seed: 100017, split: 'train' }).legal.length);
    assert(env.leakCheck().pass);
  } finally { env.close(); }
});
