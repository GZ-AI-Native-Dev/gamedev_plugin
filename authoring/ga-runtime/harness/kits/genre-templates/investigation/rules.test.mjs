import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { chooseAction } from './agents/policy.mjs';
import { compileRules } from '../_shared/build-rules.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const kernel = read('../_shared/ga-kernel.js');
const env = read('../_shared/environment.js');
const domain = read('./rules/domain.js');
const open = ['inspect-0', 'inspect-1', 'inspect-3'];
const apply = (api, moves) => moves.forEach((id) => assert.equal(api.step(id), true, id));
const plain = (value) => JSON.parse(JSON.stringify(value));

function createGame(config) {
  const context = createContext({ window: {} });
  runInContext(kernel + '\n' + compileRules(config, env, domain), context);
  const rules = context.window.GAME_RULES;
  const { api } = context.window.GAKernel(rules);
  api.reset(1);
  return { api, rules };
}

for (const slug of ['default', 'glasshouse', 'cold-shelf']) {
  const config = JSON.parse(read('./rules/' + slug + '.json'));
  const verdict = 'accuse-' + config.openingCause;

  test(slug + ' requires independent evidence and charges a rejected accusation', () => {
    const { api, rules } = createGame(config);
    const first = api.snapshot();
    const obs = (state) => plain(rules.env.observe(state));
    assert.deepEqual(obs(first).stamps, [[], []]);
    assert.deepEqual(obs(first), obs(rules.env.counterfactual(first)[0]));

    apply(api, [...open, 'inspect-2', 'link-2']);
    const before = api.state().time;
    apply(api, [verdict]);
    const rejected = api.state();
    assert.equal(rejected.time, before - config.wrongCost);
    assert.equal(rejected.notice, 'echoRejected');
    assert.equal(rejected.good, 0);
    assert.equal(rejected.gain, -.25);
    assert.ok(!api.legalActions().some(({ id }) => id === 'link-2'));

    api.restore(first);
    apply(api, [...open, 'link-1', verdict]);
    assert.equal(api.state().ruling, 'caseSolved');
    assert.equal(api.state().good, 1);
    assert.equal(api.state().gain, 1);
    const result = api.snapshot();
    api.reset(1);
    apply(api, [...open, 'link-1', verdict]);
    assert.deepEqual(api.snapshot(), result);
  });

  test(slug + ' uses both inclusive window edges and the signed clock offset', () => {
    const { api } = createGame(config);
    const initial = api.snapshot();
    const [min, max] = config.window;
    const proof = [...open, 'link-1', verdict];
    for (const offset of [-8, 8]) {
      for (const [delay, accepted] of [[min - 1, false], [min, true], [max, true], [max + 1, false], [0, false]]) {
        const state = plain(initial);
        state.record.offset = offset;
        state.record.field[config.openingCause] = state.record.event - delay + offset;
        api.restore(state);
        apply(api, proof);
        assert.equal(api.state().ruling === 'caseSolved', accepted, 'offset ' + offset + ', delay ' + delay);
      }
    }
    const correct = plain(initial);
    correct.record.field[config.openingCause] = correct.record.event - min + correct.record.offset;
    api.restore(correct);
    apply(api, proof);
    assert.equal(api.state().good, 1);
    api.restore({ ...correct, record: { ...correct.record, offset: 0 } });
    apply(api, proof);
    assert.equal(api.state().good, 0);

    const changed = createGame({ ...config, window: [min + 1, max] }).api;
    changed.restore(correct);
    apply(changed, proof);
    assert.equal(changed.state().notice, 'timingRejected');
    assert.equal(changed.state().good, 0);
  });

  test(slug + ' generates one admissible field trigger per file and verifies both endings', () => {
    const { api, rules } = createGame(config);
    for (const seed of [7, 11, 23, 100123, 400079]) {
      api.reset(seed);
      const opening = api.state();
      const [min, max] = config.window;
      for (const file of [opening.record, ...opening.future]) {
        const eligible = file.field.filter((stamp) => {
          const lead = file.event - (stamp - file.offset);
          return lead >= min && lead <= max;
        });
        assert.equal(eligible.length, 1);
      }
      let turns = 0;
      while (api.status() === 'playing' && turns++ < 100) {
        apply(api, [chooseAction({ observation: rules.env.observe(api.state()), legal: api.legalActions() })]);
      }
      assert.equal(api.status(), 'won');
      assert.equal(rules.env.verify(api.state()).score, config.rounds);
      assert.equal(api.legalActions().length, 0);
    }
    api.reset(1);
    for (let turns = 0; turns < 130 && api.status() === 'playing'; turns++) apply(api, ['wait']);
    assert.equal(api.status(), 'lost');
    assert.equal(rules.env.verify(api.state()).metrics.failed, config.rounds);
  });
}
