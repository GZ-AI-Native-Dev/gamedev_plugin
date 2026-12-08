import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { difficulty } from '../lib/suites.mjs';

const source = fileURLToPath(new URL('./fixtures/diff-pressure/', import.meta.url));

test('difficulty measures campaign upkeep on a matched cohort', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-diff-pressure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(source, root, { recursive: true });
  const pkg = loadPackage(root);
  const levelsPath = pkg.path('design', 'levels.json');
  const levels = JSON.parse(await readFile(levelsPath, 'utf8'));
  const browser = await openBrowser();
  t.after(() => browser.close());
  const server = await serve(root);
  t.after(() => server.close());
  const run = () => difficulty({ pkg, browser, base: server.base });
  const schedule = (name) => cp(path.join(source, 'schedules', name + '.json'), pkg.path('game', 'schedule.json'));

  const healthy = await run();
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.equal(healthy.details.rho, 1);
  assert.equal(healthy.details.need, 0.9);
  assert.equal(healthy.details.seeds.length, pkg.playtest.episodes);
  assert.deepEqual(healthy.details.rows.map(({ entered }) => entered), [12, 12, 12]);
  assert.deepEqual(healthy.details.rows.map(({ measured }) => Math.round(measured * 10)), [1, 3, 6]);

  const healthySchedule = JSON.parse(await readFile(pkg.path('game', 'schedule.json'), 'utf8'));
  await writeFile(pkg.path('game', 'schedule.json'), JSON.stringify({ ...healthySchedule, earlyWinSeed: 1000 }));
  const earlyWin = await run();
  assert.equal(earlyWin.status, 'PASS', earlyWin.summary);
  assert.deepEqual(earlyWin.details.reached, [12, 12, 11]);
  assert.deepEqual(earlyWin.details.rows.map(({ entered }) => entered), [11, 11, 11]);
  assert.ok(!earlyWin.details.seeds.includes(1000));

  for (const [name, rho] of [['flat', 0], ['inverted', -1]]) {
    await schedule(name);
    const verdict = await run();
    assert.equal(verdict.status, 'FAIL');
    assert.match(verdict.summary, /turn pressure does not follow the plan/);
    assert.equal(verdict.details.rho, rho);
    assert.equal(verdict.details.seeds.length, pkg.playtest.episodes);
  }

  await schedule('unsafe-opening');
  const unsafe = await run();
  assert.equal(unsafe.status, 'FAIL');
  assert.equal(unsafe.details.rho, 1);
  assert.match(unsafe.summary, /first beat loses/);

  await cp(path.join(source, 'game', 'schedule.json'), pkg.path('game', 'schedule.json'));
  const invalid = structuredClone(levels);
  invalid.turnPressure.checkpoints[2].turn = 7; // Terminal turn is not a playable checkpoint.
  await writeFile(levelsPath, JSON.stringify(invalid));
  const terminal = await run();
  assert.equal(terminal.status, 'FAIL');
  assert.deepEqual(terminal.details.reached, [12, 12, 0]);
  assert.match(terminal.summary, /only 0 informed runs reached all pressure checkpoints/);

  invalid.turnPressure.checkpoints[2].turn = 2;
  await writeFile(levelsPath, JSON.stringify(invalid));
  assert.match((await run()).summary, /invalid turnPressure plan/);
});
