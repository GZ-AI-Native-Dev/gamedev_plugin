import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { compileRules, validateRules } from '../build-rules.mjs';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
const open = (name, overrides = {}) => {
  const cfg = { ...JSON.parse(read('rules/' + name + '.json')), ...overrides };
  const context = createContext({ window: {} });
  runInContext(read('game/ga-kernel.js') + '\n' + compileRules(cfg, '', read('rules/domain.js')), context);
  const { GAME_RULES: rules, GAKernel } = context.window;
  return { cfg, rules, kernel: GAKernel(rules) };
};
const rock = (id, team, x, y) => ({ id, team, x, y });

test('a touching stone can count, a centimetre beyond cannot, and equal distance blanks', () => {
  const { rules } = open('default');
  assert.deepEqual(plain(rules.score([rock(1, 0, 198, 0), rock(2, 1, -199, 0)])),
    { player: 1, rival: 0, counting: [1] });
  const board = [rock(1, 0, 30, 0), rock(2, 0, -74, 0), rock(3, 1, 50, 0)];
  assert.deepEqual(plain(rules.score(board)), { player: 1, rival: 0, counting: [1] });
  board[2].x = -30;
  assert.deepEqual(plain(rules.score(board)), { player: 0, rival: 0, counting: [] });
  board[2].x = 74;
  assert.deepEqual(plain(rules.score(board)), { player: 1, rival: 0, counting: [1] });
});

test('hog, back and side lines apply distinct whole-rock and touching conditions', () => {
  const { rules } = open('default');
  assert.equal(rules.ruling(rock(1, 0, 0, -625), false), 'short');
  assert.equal(rules.ruling(rock(1, 0, 0, -625), true), 'guard');
  assert.equal(rules.ruling(rock(1, 0, 0, -624), false), 'guard');
  assert.equal(rules.ruling(rock(1, 0, 0, 198), false), 'inHouse');
  assert.equal(rules.ruling(rock(1, 0, 0, 199), false), 'deep');
  assert.equal(rules.ruling(rock(1, 0, 221, 0), false), 'guard');
  assert.equal(rules.ruling(rock(1, 0, 222, 0), false), 'side');
});

test('an empty takeout lane runs out while a takeout of the scoring rock changes the count', () => {
  const { rules } = open('default');
  const ice = { speed: 0, curl: 24, turn: 1 };
  const stroke = { id: 'take-center', type: 'takeout', x: -24, lane: 0 };
  const clear = rules.delivery([], ice, stroke, 0, 100, 0);
  assert.equal(clear.call, 'deep');
  assert.equal(clear.stones.length, 0);
  const stones = [rock(1, 1, 0, 8), rock(2, 0, 110, 0)];
  const hit = rules.delivery(stones, ice, stroke, 0, 100, 0);
  assert.ok(hit.hit);
  assert.equal(rules.score(stones).rival, 1);
  assert.ok(rules.score(hit.stones).player > 0);
  assert.equal(rules.score(hit.stones).rival, 0);
});

for (const name of ['default', 'glasshouse', 'cedar']) {
  test(name + ' opening: the same delivery reaches the button with sweeping, spends energy, and replays exactly', () => {
    const { cfg, rules, kernel } = open(name);
    const G = kernel.api;
    G.reset(1);
    const initial = G.snapshot();
    assert.deepEqual(plain(G.legalActions().map(({ id }) => id)), ['draw-center', 'draw-left', 'draw-right', 'wait']);
    assert.ok(G.step('draw-center'));
    const flight = G.snapshot();
    assert.equal(G.step('draw-right'), false);
    assert.ok(G.step('wait'));
    assert.ok(G.state().lastShots[0].rock.y < -110);
    assert.equal(G.state().energy, cfg.stamina);
    G.restore(flight);
    assert.ok(G.step('sweep-hard'));
    const brush = G.snapshot();
    assert.equal(brush.energy, cfg.stamina - 2);
    assert.ok(Math.abs(brush.lastShots[0].rock.y) < 20);
    assert.ok(Math.abs(brush.lastShots[0].rock.x) < rules.sheet.rock + 22);
    G.reset(1);
    assert.deepEqual(G.snapshot(), initial);
    G.step('draw-center');
    G.step('sweep-hard');
    assert.deepEqual(G.snapshot(), brush);
  });

  test(name + ' match: hammer rotates, legal masks track energy, and measured score verifies', () => {
    const { cfg, rules, kernel } = open(name);
    const G = kernel.api;
    G.reset(1);
    const hammers = [];
    let last = null, previousEnd = -1;
    while (G.status() === 'playing') {
      const state = G.state();
      if (state.round !== previousEnd) {
        hammers.push(state.hammer);
        if (last) assert.equal(state.hammer, last.player ? 1 : last.rival ? 0 : last.hammer);
        previousEnd = state.round;
      }
      const legal = G.legalActions();
      assert.equal(legal.filter(({ idle }) => idle).length, 1);
      if (state.mode === 'brush') {
        assert.equal(legal.some(({ id }) => id === 'sweep-hard'), state.energy >= 2);
      }
      if (state.mode === 'measure') {
        last = state.ends.at(-1);
        assert.equal(state.throws, cfg.stones);
        assert.equal(state.rivalThrows, cfg.stones);
      }
      assert.ok(G.step(rules.bestMove({ observation: rules.env.observe(state), legal })));
      assert.ok(G.state().turn <= (cfg.ends + cfg.extraEnds) * (cfg.stones * 2 + 1));
    }
    const state = G.state();
    assert.ok(hammers.length >= cfg.ends);
    assert.ok(!G.legalActions().length);
    assert.equal(rules.env.verify(state).outcome, G.status());
    assert.equal(rules.env.verify(state).score, state.good - state.bad);
    assert.ok(!('fixture' in rules.env.observe(state)) && !('future' in rules.env.observe(state)));
  });
}

test('rules compilation rejects overlapping stones and an incompatible opening sweep', () => {
  const { cfg } = open('default');
  assert.throws(() => validateRules({ ...cfg, sets: [ ...cfg.sets, [[0,0,0],[1,1,1]] ] }), /Set plays/);
  assert.throws(() => validateRules({ ...cfg, openingIce: -120 }), /opening draw/);
});

test('blank ends retain the hammer and the club draw cap keeps a tied match finite', () => {
  const guard = [[0, -160, -300], [1, 140, -390]];
  const profile = { aim: 0, bias: -310, spread: 0, hits: 0 };
  const { cfg, rules, kernel } = open('default', {
    sets: [guard, guard, guard],
    rivals: Array.from({ length: 3 }, () => [profile, profile, profile]),
  });
  const G = kernel.api;
  G.reset(1);
  while (G.status() === 'playing') {
    assert.equal(G.state().hammer, 0);
    assert.ok(G.step('wait'));
    assert.ok(G.state().turn <= (cfg.ends + cfg.extraEnds) * (cfg.stones + 1));
  }
  const state = G.state();
  assert.equal(state.ends.length, cfg.ends + cfg.extraEnds);
  assert.equal(state.good, 0);
  assert.equal(state.bad, 0);
  assert.equal(G.status(), 'draw');
  assert.equal(rules.env.verify(state).outcome, 'draw');
});
