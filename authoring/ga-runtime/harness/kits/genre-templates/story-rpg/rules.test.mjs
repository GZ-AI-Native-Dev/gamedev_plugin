import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileRules } from './build-rules.mjs';
import { act } from './agents/informed.mjs';

const from = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const kernel = from('../_shared/ga-kernel.js');
const common = from('./rules/environment.js');
const domain = from('./rules/domain.js');
const readConfig = (theme) => JSON.parse(from(`./rules/${theme}.json`));
const plain = (value) => JSON.parse(JSON.stringify(value));

function setup(theme = 'default', changed) {
  const config = readConfig(theme);
  changed?.(config);
  const context = { window: {} };
  runInNewContext(kernel + '\n' + compileRules(config, common, domain), context);
  const def = context.window.GAME_RULES;
  const game = context.window.GAKernel(def);
  return game;
}
const move = ({ api, def, S }) => act({ observation: def.env.observe(S), legal: api.legalActions() });
function follow(game, stop = () => false) {
  while (game.api.status() === 'playing' && !stop(game.S)) {
    assert.ok(game.api.step(move(game)));
    assert.ok(game.S.turn <= 30);
  }
}
function opening(game, promise) {
  game.api.reset(17);
  game.api.step('read');
  game.api.step(promise);
}

for (const theme of ['default', 'echo-archive', 'zenith']) {
  test(theme + ': determinism, invalid moves, restore and verifier', () => {
    const g = setup(theme);
    opening(g, 'escort');
    assert.equal(g.api.step('recall'), false);
    follow(g, (S) => S.round === 1 && S.rebuttal === 3);
    const before = g.api.snapshot();
    follow(g);
    assert.equal(g.api.status(), 'won');
    const after = g.api.snapshot();
    assert.equal(after.turn, 24);
    assert.equal(g.def.env.verify(g.S).success, true);
    assert.equal(g.def.env.reward(g.S), 1);
    assert.equal(g.api.legalActions().length, 0);
    g.api.restore(before);
    follow(g);
    assert.deepEqual(g.api.snapshot(), after);
    opening(g, 'escort');
    follow(g);
    assert.deepEqual(g.api.snapshot(), after);
  });

  test(theme + ': enough votes cannot override quorum', () => {
    const g = setup(theme);
    opening(g, 'escort');
    follow(g, (S) => S.round === 2 && S.mode === 'vote');
    const before = g.api.snapshot();
    assert.equal(g.S.present, g.S.quorum - 1);
    assert.deepEqual(plain(g.api.actionTags('vote')), ['K1:violate']);
    assert.equal(g.api.step('vote'), true);
    assert.equal(g.api.status(), 'lost');
    assert.equal(g.S.notice, 'noQuorum');
    assert.equal(g.def.env.verify(g.S).success, false);
    g.api.restore(before);
    assert.equal(g.api.step('recall'), true);
    assert.equal(g.S.present, g.S.quorum + 1);
    assert.equal(g.api.step('recall'), false);
    assert.equal(g.api.step('vote'), true);
    assert.equal(g.api.status(), 'won');
    assert.equal(g.S.yes, before.yes);
    assert.equal(g.S.no, before.no);
  });
}

test('same seed, different pledge changes later votes and attendees', () => {
  const witness = setup(), escort = setup();
  opening(witness, 'witness');
  opening(escort, 'escort');
  for (const game of [witness, escort]) follow(game, (S) => S.round === 1);
  assert.equal(witness.S.yes, escort.S.yes + 1);
  for (const game of [witness, escort]) follow(game, (S) => S.round === 2 && S.mode === 'vote');
  assert.equal(escort.S.yes, witness.S.yes + 1);
  for (const game of [witness, escort]) assert.equal(game.api.step('recall'), true);
  assert.equal(escort.S.present, witness.S.present + 1);
  const failed = setup();
  opening(failed, 'witness');
  follow(failed, (S) => S.round === 1);
  while (failed.S.round === 1) failed.api.step('wait');
  assert.equal(failed.S.record[1].passed, false);
  assert.equal(failed.S.yes, witness.S.yes - 7);
});

test('ties, exact two-thirds and attendance denominators', () => {
  function ruling(theme, yes, no, edit) {
    const g = setup(theme, edit);
    opening(g, 'escort');
    follow(g, (S) => S.round === 2 && S.mode === 'vote');
    g.api.step('recall');
    // Isolate a boundary tally independently of the dialogue model.
    g.api.restore({ ...g.api.snapshot(), yes, no, present: 11, quorum: 10 });
    g.api.step('vote');
    assert.equal(g.def.env.verify(g.S).success, g.api.status() === 'won');
    return g.api.status();
  }
  assert.equal(ruling('default', 3, 3), 'lost');
  assert.equal(ruling('default', 4, 3), 'won');
  assert.equal(ruling('echo-archive', 4, 2), 'won');
  assert.equal(ruling('echo-archive', 5, 3), 'lost');
  assert.equal(ruling('zenith', 5, 3), 'lost');
  assert.equal(ruling('zenith', 6, 3), 'won');
  assert.equal(ruling('default', 4, 3, (config) => { config.ballots[2].basis = 'present'; }), 'lost');
});

test('same seed and ordinary moves change result when only vote basis changes', () => {
  const base = setup('default');
  const changed = setup('default', (config) => { config.ballots[2].basis = 'present'; });
  for (const g of [base, changed]) {
    opening(g, 'witness');
    follow(g, (S) => S.round === 2);
    // One missed reply leaves exactly eight yes votes on this seed.
    g.api.step('wait');
    follow(g);
  }
  assert.deepEqual(plain(base.S.record.slice(0, 2)), plain(changed.S.record.slice(0, 2)));
  assert.equal(base.S.yes, changed.S.yes);
  assert.equal(base.S.no, changed.S.no);
  assert.equal(base.api.status(), 'won');
  assert.equal(changed.api.status(), 'lost');
});

test('public view and legal mask exclude future objections; one idle in every playing phase', () => {
  const g = setup();
  g.api.reset(400000);
  while (g.api.status() === 'playing') {
    const observation = g.def.env.observe(g.S);
    const legal = g.api.legalActions();
    const [counterfactual] = g.def.env.counterfactual(g.S);
    assert.notEqual(counterfactual._rng, g.S._rng);
    assert.deepEqual(plain(g.def.env.observe(counterfactual)), plain(observation));
    assert.deepEqual(plain(g.def.actions(counterfactual)), plain(legal));
    assert.equal(legal.filter((a) => a.idle).length, 1);
    assert.ok(g.api.step(move(g)));
  }
});

test('match the objection to earn yes; a mismatched reply strengthens opposition', () => {
  const g = setup();
  opening(g, 'escort');
  const before = g.api.snapshot();
  assert.deepEqual(plain(g.api.actionTags('evidence')), ['K4:follow']);
  assert.deepEqual(plain(g.api.actionTags('bargain')), ['K4:violate']);
  assert.equal(g.api.step('bargain'), true);
  assert.equal(g.S.no, before.no + 1);
  assert.equal(g.S.yes, before.yes);
  assert.equal(g.def.env.reward(g.S), -.04);
  g.api.restore(before);
  assert.equal(g.api.step('evidence'), true);
  assert.equal(g.S.yes, before.yes + 1);
  assert.equal(g.S.no, before.no);
  assert.equal(g.def.env.reward(g.S), .08);
});
