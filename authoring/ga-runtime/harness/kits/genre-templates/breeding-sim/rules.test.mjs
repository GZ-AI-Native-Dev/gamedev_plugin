import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { loadPackage } from '../../../cli/lib/runtime.mjs';
import { tableProblems } from '../../../cli/lib/i18n.mjs';
import { compileRules, validateRules } from './build-rules.mjs';
import { breedingFiles, materializeBreedingTemplate } from './materialize.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const config = (name = 'default') => JSON.parse(read(`rules/${name}.json`));
const domain = read('rules/domain.js');
const kernel = read('../_shared/ga-kernel.js');
const opening = ['pick-0', 'cross-1', 'pick-2', 'deliver'];
const themes = ['default', 'clockwork', 'kites'];

function instance(data = config(), seed = 1) {
  const context = vm.createContext({ window: {} });
  vm.runInContext(kernel, context);
  vm.runInContext(compileRules(data, domain), context);
  const { GAME_RULES: rules, GAKernel } = context.window;
  const api = GAKernel(rules).api;
  api.reset(seed);
  return { api, rules,
    act(...ids) { for (const id of ids) assert.equal(api.step(id), true, id); },
    view() { return rules.env.observe(api.state()); } };
}

function loadSlot(alleles, { kF, kT, ph = 0 } = {}) {
  const g = Array.from(alleles, Number);
  return { id: 100 + g.join(''), stock: true, g,
    kF: kF ?? 1 << (g[1] + g[3]), kT: kT ?? 1 << (g[4] + g[5]),
    ph, par: null, gen: 0, tF: 0, tT: 0, born: 1 };
}

function fixture(game, key, pots) {
  const saved = game.api.snapshot();
  saved.oi = saved.plan.findIndex((o) => o.id === key);
  const o = saved.plan[saved.oi];
  saved.order = { ...o, due: saved.week + o.weeks };
  saved.filled = saved.oi;
  saved.pots = [...pots, ...Array(10 - pots.length).fill(null)];
  game.api.restore(saved);
}

test('opposite pure colours give the matching intermediate batch on every theme', () => {
  for (const name of themes) {
    const data = config(name);
    for (const seed of [1, 2, 100001, 400001, 0xffffffff]) {
      const game = instance(data, seed);
      assert.equal(game.api.legalActions().filter((a) => a.idle).length, 1);
      game.act('pick-0');
      assert.ok(game.api.actionTags('cross-1').includes('K4:follow'));
      assert.ok(game.api.actionTags('self').includes('K4:violate'));
      game.act('cross-1');
      const cross = game.api.state().events[0];
      assert.equal(cross.kids.length, data.offspring);
      assert.deepEqual(cross.wanted, cross.kids);
      assert.equal(game.view().week, 2);
      game.act('pick-2', 'deliver');
      const state = game.api.state();
      assert.equal(state.reward, 0.25);
      assert.equal(state.filled, 1);
      assert.equal(game.api.phase(), 'recessive');
    }
  }
});

test('carriers can produce the hidden recessive and refine the uncertain parent label', () => {
  const game = instance();
  const traits = { kT: 6 };
  fixture(game, 'recessive', [loadSlot('111110', traits), loadSlot('111110')]);
  game.act('pick-0', 'cross-1', 'pick-0', 'cross-1');
  const seen = game.view();
  assert.ok(seen.pots.some((p) => p.occupied && p.dwarf && p.heightLabel === 1));
  assert.equal(seen.pots[0].heightLabel, 2);
  assert.equal(seen.pots[1].heightLabel, 2);
});

test('changing only recombination changes the same seeded linked-trait cross', () => {
  const first = config();
  const second = { ...structuredClone(first), recombination: .5 };
  first.recombination = 0;
  const parents = [loadSlot('110011', { ph: 1 }), loadSlot('100111', { ph: 2 })];
  // With coupling and no recombination, a 0-colour plain child is impossible
  // when selfing the first parent. With recombination, seed 1 produces one.
  const base = instance(first);
  const recombined = instance(second);
  for (const game of [base, recombined]) {
    fixture(game, 'linked', parents);
    game.act('pick-0', 'self');
  }
  const recombinant = (game) => game.view().pots.slice(2).some((p) => p.occupied && p.colour === 0 && !p.frilly);
  assert.equal(recombinant(base), false);
  assert.equal(recombinant(recombined), true);
});

test('the third trait segregates independently of which linked chromosome is chosen', () => {
  const { rules } = instance();
  const genome = [1, 1, 0, 0, 1, 0];
  for (const linked of [true, false]) {
    for (const third of [true, false]) {
      const answers = [linked, false, third];
      const result = Array.from(rules.helpers.gamete(genome, { chance: () => answers.shift() }, false));
      assert.deepEqual(result, [Number(linked), Number(linked), Number(third)]);
    }
  }
});

test('a clean tester batch marks a repeat line and its grow-out verifies the win', () => {
  const game = instance();
  fixture(game, 'line', [loadSlot('000011', { kT: 6 }), loadSlot('111100')]);
  const state = game.api.snapshot();
  state.order.want = { c: 0, f: -1, t: 1 };
  game.api.restore(state);
  game.act('pick-0');
  assert.ok(game.api.actionTags('deliver').includes('K2:violate'));
  assert.ok(game.api.actionTags('cross-1').includes('K2:follow'));
  game.act('cross-1', 'pick-0');
  assert.equal(game.view().pots[0].testedHeight, config().proofCount);
  assert.ok(game.api.actionTags('deliver').includes('K2:follow'));
  game.act('deliver');
  assert.equal(game.api.state().reward, 1);
  assert.equal(game.api.status(), 'won');
  const verdict = game.rules.env.verify(game.api.state());
  assert.equal(verdict.score, 4);
  assert.equal(verdict.success, true);
  assert.equal(game.api.state().events.find((e) => e.kind === 'accept').sown.length, config().growout);
});

test('a dominant-looking heterozygote can fail the actual grow-out', () => {
  const game = instance();
  fixture(game, 'line', [loadSlot('000010', { kT: 6 }), loadSlot('111100')]);
  const saved = game.api.snapshot();
  saved.order.want = { c: 0, f: -1, t: 1 };
  game.api.restore(saved);
  game.act('pick-0', 'deliver');
  assert.equal(game.api.status(), 'lost');
  assert.equal(game.api.state().lost, 'line');
  assert.equal(game.api.state().reward, -1);
  assert.equal(game.rules.env.verify(game.api.state()).score, 3);
});

test('late delivery and repeat order strikes retain their own failure and reward', () => {
  const late = instance();
  for (let i = 0; i <= config().orders[0].weeks; i++) late.act('wait');
  assert.equal(late.api.state().lost, 'late');
  assert.equal(late.api.state().reward, -1);
  assert.deepEqual(Array.from(late.api.legalActions()), []);

  const strikes = instance();
  fixture(strikes, 'linked', [loadSlot('110011', { ph: 1 }), loadSlot('100111', { ph: 2 })]);
  for (let n = 1; n <= config().maxStrikes; n++) {
    strikes.act('pick-0', 'deliver');
    assert.equal(strikes.api.state().strikes, n);
    assert.equal(strikes.api.state().reward, n === config().maxStrikes ? -1 : -0.1);
  }
  assert.equal(strikes.api.state().lost, 'strikes');
  assert.equal(strikes.rules.env.verify(strikes.api.state()).score, 2 - 0.25 * config().maxStrikes);
});

test('a full bench blocks breeding until a slot is cleared', () => {
  const game = instance();
  game.act('pick-0', 'cross-1', 'pick-0', 'cross-1', 'pick-1');
  assert.equal(game.api.state().pots.filter(Boolean).length, 10);
  assert.equal(game.api.step('self'), false);
  assert.equal(game.api.step('cross-0'), false);
  game.act('compost', 'pick-0', 'self');
  assert.equal(game.api.state().events[0].kids.length, 1);
});

test('invalid stock labels and a broken opening are rejected at compile time', () => {
  const labels = config();
  labels.orders[0].variants[0].stock[0].labels = [1, 1];
  assert.throws(() => validateRules(labels), /Invalid target or starting stock/);
  const opening = config();
  opening.orders[0].variants[0].stock[0] = opening.orders[0].variants[0].stock[1];
  assert.throws(() => validateRules(opening), /tutorial needs two opposite/);
});

test('the three settings share the renderer, shell, kernel and tutorial', () => {
  const [base, mechanical, flying] = themes.map((name) => breedingFiles(name));
  for (const file of ['game/scene.js', 'game/scene.css', 'game/shell.js', 'game/ga-kernel.js', 'game/tutorial.mjs']) {
    assert.equal(base[file], mechanical[file]);
    assert.equal(base[file], flying[file]);
  }
  assert.equal(new Set(themes.map((name) => JSON.parse(breedingFiles(name)['ga.json']).templateStyle.pack)).size, 3);
});

test('the real headless runner reproduces both splits, restores and verifies for all themes', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ga-breeding-test-'));
  try {
    for (const theme of themes) {
      const pkg = materializeBreedingTemplate(path.join(root, theme), { theme });
      const livePackage = loadPackage(pkg);
      assert.deepEqual(tableProblems(livePackage), []);
      const env = await loadEnv(pkg);
      try {
        for (const { id, seed, prefix, action } of livePackage.manifest.anim.cases) {
          let view = env.reset({ seed });
          for (const move of [...prefix, action]) {
            assert.ok(view.legal.some((item) => item.id === move), theme + '/' + id + '/' + move);
            view = env.step({ action: move });
          }
        }
        for (const [split, seed] of [['train', 100017], ['heldout', 400017]]) {
          const task = { seed, split, difficulty: 1, scenario: 'season' };
          const run = () => {
            const initial = env.reset(task);
            assert.equal(initial.observation.orders, 1);
            assert.equal(env.verify(), null);
            const hashes = [env.hash()];
            const replies = opening.map((action) => {
              const next = env.step({ action });
              hashes.push(env.hash());
              return next;
            });
            return { initial, replies, hashes, end: env.snapshot() };
          };
          const first = run();
          assert.deepEqual(run(), first, theme + ' ' + split);
          assert.equal(first.replies.at(-1).rewards.player, 1);
          const end = env.verify();
          assert.deepEqual(end, { success: true, outcome: 'won', score: 1,
            metrics: { filled: 1, strikes: 0, week: 2 } });

          env.reset(task);
          env.step({ action: 'pick-0' });
          const midway = env.snapshot();
          const sample = env.step({ action: 'cross-1' });
          env.restore(midway);
          assert.deepEqual(env.step({ action: 'cross-1' }), sample);
          assert.equal(env.leakCheck().pass, true);
        }
        assert.throws(() => env.reset({ seed: 100017, split: 'heldout' }), /seed/i);
        for (const n of [1, 2, 3, 4]) {
          const { observation } = env.reset({ seed: 400017, split: 'heldout', difficulty: n });
          assert.equal(observation.orders, n);
          assert.equal(env.leakCheck().pass, true);
        }
      } finally {
        env.close();
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
