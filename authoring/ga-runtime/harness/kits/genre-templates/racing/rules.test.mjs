import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import vm from 'node:vm';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';
import { templatePackage } from '../../../cli/test/fixtures/template-package.mjs';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { racingFiles } from './materialize.mjs';
import { predict, speedLimit } from './rules/model.mjs';

const dir = templatePackage('racing', after);
const { act } = await import(pathToFileURL(path.join(dir, 'agents/informed.mjs')));
const strip = { length: 74, radius: 55, wideLength: 12, wideRadius: 17, grip: 74, wet: 0 };
const fixed = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

function race(theme = 'default') {
  const files = racingFiles(theme);
  const context = vm.createContext({ window: {} });
  vm.runInContext(files['game/ga-kernel.js'] + files['game/rules.js'], context);
  const { GAKernel, GAME_RULES: rules } = context.window;
  return { ...GAKernel(rules), rules };
}

test('a wider turn can support a speed that makes the inside line slide', () => {
  const speed = 18;
  assert.ok(speed + 4 > speedLimit(strip, 0));
  assert.ok(speed + 4 < speedLimit(strip, 1));
  const inside = predict(strip, speed, 0, 'drive-inside');
  const wide = predict(strip, speed, 0, 'drive-wide');
  assert.equal(inside.slide, true);
  assert.equal(wide.slide, false);
  assert.ok(inside.cost > wide.cost);
});

test('the same seed and action slide if grip falls, with the time penalty on the clock', () => {
  const { api } = race();
  api.reset(1);
  const dry = api.snapshot();
  api.step('brake-inside');
  const clean = api.state();
  api.restore({ ...dry, sector: { ...dry.sector, grip: 49, wet: 1 } });
  api.step('brake-inside');
  const wet = api.state();
  assert.equal(clean.bad, 0);
  assert.equal(clean.charge, 1);
  assert.equal(wet.bad, 1);
  assert.equal(wet.charge, 0);
  assert.ok(wet.penalty > 0);
  assert.ok(wet.elapsed > clean.elapsed);
});

test('regeneration respects the speed drop and boost reserve limits', () => {
  const straight = { ...strip, radius: 0 };
  assert.equal(predict(straight, 25, 3, 'brake-inside').charge, 3);
  assert.equal(predict(straight, 9, 0, 'brake-inside').charge, 0);
  assert.equal(predict(straight, 22, 1, 'boost-inside').charge, 0);
});

for (const theme of ['default', 'kiln', 'night']) {
  test(theme + ' starts with a real choice and both tutorial transitions', () => {
    const { api, rules } = race(theme);
    api.reset(1);
    assert.equal(api.legalActions().length, 4);
    assert.equal(api.legalActions().filter(({ idle }) => idle).length, 1);
    assert.equal(api.step('boost-inside'), false);
    assert.equal(api.step('brake-inside'), true);
    assert.equal(api.state().charge, 1);
    assert.equal(api.state().notice, 'charged');
    assert.equal(api.step('boost-inside'), true);
    assert.equal(api.state().charge, 0);
    assert.equal(api.state().notice, 'surged');
    assert.equal(rules.env.verify(api.state()).success, false);
  });

  test(theme + ' completes exactly two laps, adjudicates the cutoff and supports retry', () => {
    const { api, rules } = race(theme);
    api.reset(1);
    const opening = api.snapshot();
    while (api.status() === 'playing') {
      assert.equal(api.step(act({ observation: rules.observe(api.state()), legal: api.legalActions() })), true);
    }
    const finish = api.snapshot();
    const result = rules.env.verify(finish);
    assert.equal(result.metrics.gates, 20);
    assert.equal(result.outcome, 'won');
    assert.ok(result.metrics.firstLapMs > 0 && result.metrics.firstLapMs < result.metrics.timeMs);
    assert.deepEqual(Array.from(api.legalActions()), []);
    assert.equal(api.step('coast'), false);
    assert.equal(rules.env.verify({ ...finish, limit: finish.elapsed }).outcome, 'won');
    assert.equal(rules.env.verify({ ...finish, limit: finish.elapsed - 1 }).outcome, 'lost');
    api.reset(1);
    assert.deepEqual(api.snapshot(), opening);
  });
}

test('the materialized default uses the authored rules and shared kernel', () => {
  const read = (file) => readFileSync(path.join(dir, file), 'utf8');
  const config = JSON.parse(read('game/data/rules.json'));
  assert.equal(read('game/rules.js'), compileRules(config,
    read('game/data/environment.source.txt'), read('game/data/domain.source.txt')));
  assert.equal(read('game/ga-kernel.js'), fixed('../_shared/ga-kernel.js'));
});

test('actual headless environments replay a seeded trace exactly and hide future forecasts', async () => {
  const env = await loadEnv(dir);
  try {
    const cases = [
      { seed: 100021, split: 'train', difficulty: 0, scenario: 'solo' },
      { seed: 421337, split: 'heldout', difficulty: 2, scenario: 'solo' },
    ];
    for (const task of cases) {
      let view = env.reset(task);
      assert.equal(env.leakCheck().pass, true);
      assert.equal('future' in view.observation, false);
      const states = [env.hash()];
      const ids = [];
      let checkpoint;
      while (view.status === 'playing') {
        const action = act(view);
        ids.push(action);
        view = env.step({ action });
        assert.ok(Number.isFinite(view.rewards.player));
        states.push(env.hash());
        if (ids.length === 6) {
          checkpoint = env.snapshot();
          assert.equal(env.leakCheck().pass, true);
        }
      }
      assert.equal(ids.length, 20);
      assert.equal(view.outcomes.player.success, true);
      env.reset(task);
      assert.equal(env.hash(), states[0]);
      for (const [index, action] of ids.entries()) {
        env.step({ action });
        assert.equal(env.hash(), states[index + 1]);
      }
      env.restore(checkpoint);
      assert.equal(env.hash(), states[6]);
      for (const action of ids.slice(6)) env.step({ action });
      assert.equal(env.hash(), states.at(-1));
    }
  } finally { env.close(); }
});
