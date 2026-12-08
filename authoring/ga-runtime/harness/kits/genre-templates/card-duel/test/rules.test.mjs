import test, { after } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { templatePackage } from '../../../../cli/test/fixtures/template-package.mjs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cardDuelFiles } from '../materialize.mjs';
import { connect, grade } from '../rules/calibration.mjs';

const dir = templatePackage('card-duel', after);
const { createDuel } = await import(pathToFileURL(path.join(dir, 'game/duel.mjs')));
const { chooseAction } = await import(pathToFileURL(path.join(dir, 'game/policy.mjs')));

const themes = ['default', 'heatline', 'spring-fair'];
const task = { seed: 400013, split: 'heldout', scenario: 'trials', difficulty: 2 };

function load(theme) {
  const files = cardDuelFiles(theme);
  const context = vm.createContext({ window: {} });
  vm.runInContext(files['game/ga-kernel.js'] + '\n' + files['game/rules.js'], context);
  const manifest = JSON.parse(files['ga.json']);
  const { window: { GAME_RULES: rules, GAKernel: factory } } = context;
  return { rules, ...createDuel(manifest, { id: manifest.id, version: manifest.version, digest: 'test' }, factory, rules) };
}

function replay(api, config) {
  const frames = [];
  for (let steps = 0; steps <= config.rounds * (config.work + 1) * 2; steps++) {
    const seat = api.env.active()[0];
    if (!seat) return frames;
    const action = chooseAction(config, { observation: api.env.observe(seat), legal: api.env.legal(seat) });
    const result = api.env.step({ seat, action });
    frames.push({ result, action, hash: api.env.hash() });
  }
  throw new Error('The duel ran beyond its theoretical action bound');
}

test('ideal reduction and inclusive precision boundaries', () => {
  assert.equal(connect(2, { value: 4, join: 'series' }), 6);
  assert.equal(connect(6, { value: 6, join: 'parallel' }), 3);
  assert.equal(connect(2, { value: 6, join: 'parallel' }), 1.5);
  assert.equal(grade(5.5, 5, [.2, .5, 1]), 2);
  assert.equal(grade(6, 5, [.2, .5, 1]), 1);
  assert.equal(grade(6.001, 5, [.2, .5, 1]), 0);
});

for (const theme of themes) {
  test(theme + ' uses the opening cards in order and spends the actual work', () => {
    const { api, rules } = load(theme);
    api.reset(17);
    const start = api.snapshot();
    const target = start.series[0].target;
    assert.ok(api.step('card-0'));
    assert.ok(api.state().benches[0].reading > target);
    assert.ok(api.step('card-1'));
    assert.equal(api.state().benches[0].reading, target);
    assert.equal(api.state().benches[0].work, 0);
    assert.deepEqual(Array.from(api.legalActions(), ({ id }) => id), ['lock']);
    assert.equal(api.step('card-2'), false);
    assert.ok(api.step('lock'));
    assert.equal(api.state().record[0].points[0], 3);
    assert.equal(api.state().active, 0);
    assert.equal(api.state().benches[0].work, rules.config.work);
    assert.equal(api.state().benches[0].hand[2], start.benches[0].hand[2]);

    api.restore(start);
    assert.ok(api.step('card-1'));
    assert.ok(api.step('card-0'));
    assert.notEqual(api.state().benches[0].reading, target);
    assert.ok(api.step('lock'));
    assert.ok(api.state().record[0].points[0] < 3);
  });

  test(theme + ' exposes only the right seat and transitions after locking', () => {
    const { api, rules } = load(theme);
    api.env.reset(task);
    assert.deepEqual(api.env.active(), ['player']);
    assert.deepEqual(api.env.legal('rival'), []);
    assert.equal(api.env.verify('rival'), null);
    assert.equal(api.env.leakCheck().pass, true);
    assert.throws(() => api.env.step({ seat: 'rival', action: 'lock' }));
    assert.throws(() => api.env.step({ seat: 'player', action: 'card-3' }));
    const view = api.env.step({ seat: 'player', action: 'lock' });
    const heat = rules.config.heats[0];
    assert.equal(view.rewards.player, grade(heat.base, heat.target, rules.config.bands) / 3);
    assert.deepEqual(view.active, ['rival']);
    assert.deepEqual(api.env.legal('player'), []);
    assert.equal(api.env.leakCheck().pass, true);
    assert.throws(() => api.env.step({ seat: 'player', action: 'lock' }));
  });

  test(theme + ' repeats a held-out trace and continues identically after restore', () => {
    const { api, rules } = load(theme);
    api.env.reset(task);
    const first = replay(api, rules.config);
    api.env.reset(task);
    const second = replay(api, rules.config);
    assert.deepEqual(first, second);
    const last = first.at(-1).result;
    assert.equal(last.terminated, true);
    assert.equal(last.truncated, false);
    assert.ok(last.outcomes.player);
    assert.ok(last.outcomes.rival);
    assert.equal(api.state().record.length, rules.config.rounds);
    const score = api.state().record.reduce((sum, heat) => sum + heat.points[0], 0);
    assert.equal(last.outcomes.player.score, score);
    const totalParts = Array.from(api.state().benches, (bench) => bench.hand.filter((id) => id >= 0).length + bench.deck.length + bench.discard.length);
    assert.deepEqual(totalParts, [rules.config.deck.length, rules.config.deck.length]);

    api.env.reset(task);
    for (const { action, result } of first.slice(0, 6)) {
      const seat = api.env.active()[0];
      assert.deepEqual(api.env.step({ seat, action }), result);
    }
    const saved = api.env.snapshot();
    const remaining = replay(api, rules.config);
    api.env.restore(saved);
    assert.deepEqual(replay(api, rules.config), remaining);
  });
}

test('equal qualifying points use total calibration error as the tiebreak', () => {
  const { api, rules } = load('default');
  api.env.reset(task);
  replay(api, rules.config);
  const tie = api.env.snapshot();
  tie.state.benches[0].score = tie.state.benches[1].score = tie.state.quota;
  tie.state.benches[0].error = 2;
  tie.state.benches[1].error = 3;
  api.env.restore(tie);
  assert.equal(api.env.verify('player').outcome, 'won');
  assert.equal(api.env.verify('rival').outcome, 'lost');
  tie.state.benches[0].error = 3;
  api.env.restore(tie);
  assert.equal(api.env.verify('player').outcome, 'draw');
  assert.equal(api.env.verify('rival').outcome, 'draw');
});
