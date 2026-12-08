import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { namedTimingArcadeFiles } from './materialize.mjs';
import { chooseAction } from './agents/policy.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));

function machine(files, seed) {
  const context = createContext({ window: {} });
  runInContext(files['game/ga-kernel.js'] + '\n' + files['game/rules.js'], context);
  const def = context.window.GAME_RULES;
  const { api } = context.window.GAKernel(def);
  api.reset(seed);
  return { api, def };
}

for (const name of ['default', 'exposure', 'zero-cross']) {
  const files = namedTimingArcadeFiles(name);
  test(name + ' grades both edges and preserves signed misses', () => {
    const { api, def } = machine(files, 7);
    assert.equal(api.step('act'), true);
    assert.equal(def.env.reward(api.state()), 1 / api.state().target);
    assert.equal(api.step('act'), false);
    assert.equal(api.step('act-return'), true);
    assert.equal(api.state().streak, 2);
    const initial = api.snapshot();
    const { lead, half } = initial.cue;
    const cases = [
      [lead - half - 1, 'early'], [lead - half, 'hit'],
      [lead, 'perfectHit'], [lead + half, 'hit'], [lead + half + 1, 'late'],
    ];
    for (const [at, notice] of cases) {
      api.restore(initial);
      for (let tick = 0; tick < at; tick++) api.step('wait');
      if (at > 0) assert.equal(def.env.reward(api.state()), 0);
      const ok = notice === 'hit' || notice === 'perfectHit';
      assert.deepEqual(plain(api.actionTags('act')), ['K1:' + (ok ? 'follow' : 'violate')]);
      api.step('act');
      const current = api.state();
      assert.equal(current.notice, notice);
      assert.equal(current.history.at(-1).delta, at - lead);
      assert.equal(current.good, ok ? 3 : 2);
      assert.equal(current.streak, ok ? 3 : 0);
    }
    api.restore(initial);
    while (api.state().round === initial.round) api.step('wait');
    assert.equal(api.state().notice, 'missed');
  });

  test(name + ' narrows the real timing band and reproduces both endings', () => {
    const { api, def } = machine(files, 17);
    const first = api.snapshot();
    const rounds = new Map();
    const run = (policy) => {
      let count = 0;
      while (api.status() === 'playing' && count++ < 600) {
        const S = api.state();
        const observation = def.observe(S);
        assert.equal(Object.hasOwn(observation, 'future'), false);
        const legal = api.legalActions();
        assert.equal(legal.filter(({ idle }) => idle).length, 1);
        rounds.set(api.phase(), [S.cue.half, S.cue.period]);
        assert.ok(api.step(policy({ observation, legal })));
      }
      return plain(def.env.verify(api.state()));
    };
    const won = run(chooseAction);
    assert.equal(won.success, true);
    assert.equal(won.score, 20);
    const [practise, finale] = [rounds.get('rhythm'), rounds.get('finale')];
    assert.ok(finale[0] < practise[0] && finale[1] < practise[1]);
    const final = api.snapshot();
    api.reset(17);
    assert.deepEqual(plain(api.snapshot()), plain(first));
    assert.deepEqual(run(chooseAction), won);
    assert.deepEqual(plain(api.snapshot()), plain(final));
    api.reset(17);
    assert.equal(run(() => 'wait').outcome, 'lost');
    assert.equal(api.legalActions().length, 0);
    assert.equal(def.env.reward(api.state()), -1);
  });
}
