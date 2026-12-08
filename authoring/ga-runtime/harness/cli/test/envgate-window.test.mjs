import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { envSuite } from '../lib/envgate.mjs';
import { loadPackage } from '../lib/runtime.mjs';

const shape = new URL('fixtures/envw-shape/', import.meta.url);

async function measure(t, thresholds, { multiplayer = false, secondScenario, ...manifestOverrides } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-envw-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const game = path.join(dir, 'game');
  await mkdir(game);
  const [manifest, source] = await Promise.all([
    readFile(new URL('ga.json', shape), 'utf8').then(JSON.parse),
    readFile(new URL('rules.js', shape), 'utf8'),
  ]);
  let rules = source.replace('[0.65, 0.35, 0]', JSON.stringify(thresholds));
  if (secondScenario) {
    manifest.env.tasks.scenarios = ['normal', 'variant'];
    rules = rules.replace('task({ difficulty }, random)', 'task({ difficulty, scenario }, random)')
      .replace('return { tier: difficulty, draw: random() };', 'return { tier: difficulty, scenario, draw: random() };')
      .replace('threshold: thresholds[spec.tier]', `threshold: (spec.scenario === 'variant' ? ${JSON.stringify(secondScenario)} : thresholds)[spec.tier]`);
  }
  if (multiplayer) {
    manifest.env.seats = { mode: 'simultaneous', ids: ['left', 'right'] };
    rules = rules.replace('env: {', `env: {
      apply(s, moves) {
        if (Object.values(moves).some((a) => a.params.latch !== 'flush')) throw new Error('Missing move');
        window.GAME_RULES.apply(s, moves.left);
      },`);
  }
  await Promise.all([
    writeFile(path.join(dir, 'ga.json'), JSON.stringify({ ...manifest, ...manifestOverrides })),
    writeFile(path.join(game, 'rules.js'), rules),
    copyFile(new URL('../../kits/engine-templates/browser/game/ga-kernel.js', import.meta.url), path.join(game, 'ga-kernel.js')),
  ]);
  return envSuite({ pkg: loadPackage(dir) });
}

for (const rate of [0, 1]) {
  test(`rejects a flat ${rate * 100}% window even with effective task input changes`, async (t) => {
    const { status, details } = await measure(t, [rate, rate, rate]);
    assert.equal(status, 'FAIL');
    assert.equal(details.problems.length, 1);
    assert.match(details.problems[0], /20–80% win tier/);
    assert.equal(details.tasks.length, 12);
    assert.deepEqual(details.window.witnesses, []);
    for (const curve of Object.values(details.window.curves)) {
      assert.deepEqual(curve.map(({ rate }) => rate), [rate, rate, rate]);
    }
  });
}

test('rejects a backwards curve even when a tier lands in the middle band', async (t) => {
  const { status, details } = await measure(t, [0, 0.5, 1]);
  assert.equal(status, 'FAIL');
  assert.match(details.problems.join('\n'), /random wins more at difficulty \d than 0/);
  assert.ok(details.window.curves.random[1].rate >= 0.2 && details.window.curves.random[1].rate <= 0.8);
});

test('rejects an intermediate rate with no measurable difficulty gradient', async (t) => {
  const { status, details } = await measure(t, [0.5, 0.5, 0.5]);
  assert.equal(status, 'FAIL');
  assert.match(details.problems.join('\n'), /measurable decline/);
  assert.equal(new Set(details.window.curves.random.map(({ wins }) => wins)).size, 1);
});

test('accepts overlapping noise and simultaneous structured moves without loading a package baseline', async (t) => {
  const { status, summary, details } = await measure(t, [0.6, 0.7, 0], {
    multiplayer: true,
    baselines: { informed: 'absent.mjs' },
  });
  assert.equal(status, 'PASS', summary);
  assert.deepEqual(details.window.seats, ['left', 'right']);
  assert.deepEqual(details.window.curves.random[0].bySeat.left.n, 8);
  assert.deepEqual(details.window.curves.random[0].bySeat.right.n, 8);
  assert.deepEqual(Object.keys(details.window.curves), ['random', 'greedy', 'informed']);
  assert.deepEqual(details.window.curves.random.map(({ difficulty }) => difficulty), [0, 1, 2]);
  assert.ok(details.window.witnesses.some(({ policy }) => policy === 'random'));
  const [easy, medium, hard] = details.window.curves.random;
  assert.ok(medium.wins > easy.wins);
  assert.ok(easy.interval[1] >= medium.interval[0]);
  assert.equal(hard.wins, 0);
});

test('samples each declared scenario and rejects a flat second curve', async (t) => {
  const good = await measure(t, [0.65, 0.35, 0], { secondScenario: [0.6, 0.7, 0], multiplayer: true });
  assert.equal(good.status, 'PASS', good.summary);
  assert.deepEqual(good.details.windows.map(({ scenario }) => scenario), ['normal', 'variant']);
  for (const { curves } of good.details.windows) {
    assert.deepEqual(curves.random[0].bySeat.left.n, 8);
    assert.deepEqual(curves.random[0].bySeat.right.n, 8);
  }
  const bad = await measure(t, [0.65, 0.35, 0], { secondScenario: [1, 1, 1], multiplayer: true });
  assert.equal(bad.status, 'FAIL', bad.summary);
  assert.equal(bad.details.windows[0].pass, true);
  assert.equal(bad.details.windows[1].pass, false);
  assert.match(bad.summary, /scenario variant: .*20–80% win tier/);
});
