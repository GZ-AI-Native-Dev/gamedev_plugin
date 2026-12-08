import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { templatePackage } from '../../../../cli/test/fixtures/template-package.mjs';
import test, { after } from 'node:test';
import vm from 'node:vm';
import { loadEnv } from '../../../../cli/lib/env.mjs';
import { compileRules } from '../../_shared/build-rules.mjs';

const template = templatePackage('survival-crafting', after);
const packages = process.env.SURVIVAL_PACKAGES?.split(path.delimiter) ?? [template];
const read = (root, file) => readFileSync(path.resolve(root, file), 'utf8');
const heldout = { seed: 400111, split: 'heldout', difficulty: 2, scenario: 'solo' };

test('the same opening route loses its protection when the windbreak effect is removed', () => {
  const config = JSON.parse(read(template, 'game/data/rules.json'));
  function night(shield) {
    const window = {};
    vm.runInNewContext(read(template, 'game/ga-kernel.js') + compileRules({ ...config, shield },
      read(template, 'game/data/environment.source.txt'), read(template, 'game/data/domain.source.txt')), { window });
    const game = window.GAKernel(window.GAME_RULES).api;
    game.reset(1);
    for (const action of ['wood', 'screen', 'wait', 'wait', 'wait']) assert(game.step(action));
    return game.state().nights[0];
  }
  const sheltered = night(config.shield);
  const exposed = night(0);
  assert.equal(sheltered.floor, exposed.floor);
  assert(sheltered.draft < exposed.draft);
  assert(sheltered.margin >= 0);
  assert(exposed.margin < 0);
});

for (const root of packages) {
  const config = JSON.parse(read(root, 'game/data/rules.json'));
  const { id, anim, art } = JSON.parse(read(root, 'ga.json'));
  const prefix = id + ' ';
  test(prefix + 'generated browser and headless rules match the active inputs', () => {
    assert.equal(read(root, 'game/rules.js'), compileRules(config,
      read(root, 'game/data/environment.source.txt'), read(root, 'game/data/domain.source.txt')));
  });

  test(prefix + 'moving the windbreak only reduces draft and the mat only reduces ground loss', async () => {
    const env = await loadEnv(root);
    try {
      env.reset(1);
      const first = env.snapshot();
      const initial = env.observe();
      assert.equal(env.step({ action: 'wood' }).observation.wood, config.yield[0][0]);
      const sheltered = env.step({ action: 'screen' }).observation;
      assert.equal(sheltered.draft, Math.max(1, initial.wind - config.shield));
      assert.equal(sheltered.floor, initial.floor);
      assert.equal(sheltered.heat, initial.heat);
      env.restore(first);
      env.step({ action: 'fiber' });
      env.step({ action: 'fiber' });
      const padded = env.step({ action: 'mat' }).observation;
      assert.equal(padded.floor, Math.max(1, initial.ground - config.insulation));
      assert.equal(padded.draft, initial.draft);
      assert.equal(padded.heat, initial.heat);
      const crosswind = env.snapshot();
      crosswind.state.screen = 0;
      crosswind.state.weather.side = 1;
      env.restore(crosswind);
      assert.equal(env.observe().draft, initial.wind);
      const turned = env.step({ action: 'screen' }).observation;
      assert.equal(turned.screen, 1);
      assert.equal(turned.wood, padded.wood);
      assert(turned.draft < initial.wind);
    } finally { env.close(); }
  });

  test(prefix + 'a zero margin holds and a one-unit deficit fails', async () => {
    const env = await loadEnv(root);
    try {
      env.reset(1);
      const pitch = env.snapshot();
      pitch.state.time = 1;
      const { wind, ground } = pitch.state.weather;
      pitch.state.reserve = wind + ground;
      env.restore(pitch);
      assert.equal(env.observe().margin, 0);
      const exact = env.step({ action: 'wait' });
      assert.equal(exact.observation.good, 1);
      assert.equal(exact.observation.bad, 0);
      pitch.state.reserve--;
      env.restore(pitch);
      assert.equal(env.observe().margin, -1);
      const failed = env.step({ action: 'wait' });
      assert.equal(failed.observation.good, 0);
      assert.equal(failed.observation.bad, 1);
    } finally { env.close(); }
  });

  test(prefix + 'action cases use legal moves and reset reproduces the public opening', async () => {
    const env = await loadEnv(root);
    try {
      const start = env.reset(1);
      assert.equal(start.legal.filter((action) => action.idle).length, 1);
      assert.equal(start.legal.some((action) => action.id === 'screen'), false);
      assert.throws(() => env.step({ action: 'screen' }), /legal|available/i);
      assert.deepEqual(env.reset(1), start);
      for (const { seed, action, prefix } of [...anim.cases, ...art.staging.cases]) {
        let view = env.reset(seed);
        for (const move of [...prefix, action]) {
          assert(view.legal.some(({ id }) => id === move), move + ' unavailable in ' + action + ' case');
          view = env.step({ action: move });
        }
      }
    } finally { env.close(); }
  });

  test(prefix + 'wind plus ground pressure rises on consecutive days with forecast jitter', async () => {
    const env = await loadEnv(root);
    try {
      for (const seed of [1, 3, 7, 11, 19, 23, 29, 47]) {
        let view = env.reset(seed);
        let pressure = 0;
        let day = -1;
        while (view.status === 'playing') {
          const { round, wind, ground } = view.observation;
          if (round !== day) {
            assert(wind + ground > pressure, `seed ${seed}, day ${round + 1}`);
            day = round;
            pressure = wind + ground;
          }
          view = env.step({ action: 'wait' });
        }
        assert.equal(day, 5);
      }
    } finally { env.close(); }
  });

  test(prefix + 'held-out trace, verifier, split and leak check use the headless environment', async () => {
    const env = await loadEnv(root);
    try {
      const policy = await import(pathToFileURL(path.resolve(root, 'agents/informed.mjs')));
      const start = env.reset(heldout);
      assert.deepEqual(env.reset(heldout), start);
      assert(!Object.hasOwn(start.observation, 'future'));
      assert(env.leakCheck().pass);
      assert.throws(() => env.reset({ ...heldout, split: 'train' }), /outside split/);
      function play(saved, idle = false) {
        let view = env.restore(saved);
        const trace = [];
        while (view.status === 'playing') {
          assert(trace.length < 48, 'run did not end');
          assert.equal(view.legal.filter((a) => a.idle).length, 1);
          const action = idle ? 'wait' : policy.act(view);
          view = env.step({ action });
          trace.push({ action, view, state: env.snapshot().state });
        }
        return trace;
      }
      const saved = env.snapshot();
      const first = play(saved);
      assert(first.length >= 20);
      assert.equal(first.at(-1).view.rewards.player, 1);
      assert.equal(env.verify().outcome, 'won');
      assert.deepEqual(play(saved), first);
      assert.equal(play(saved, true).at(-1).view.rewards.player, -1);
      assert.equal(env.verify().outcome, 'lost');
    } finally { env.close(); }
  });
}
