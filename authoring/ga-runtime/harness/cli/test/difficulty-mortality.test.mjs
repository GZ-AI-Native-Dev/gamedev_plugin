import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { difficulty } from '../lib/suites.mjs';

test('difficulty uses verified late-beat replays and keeps opening and rank safeguards', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-diff-mortality-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const write = (file, value) => writeFile(path.join(root, file), JSON.stringify(value));
  await mkdir(path.join(root, 'design'));
  await write('ga.json', {
    id: 'mortality', title: 'Mortality fixture', knowledgeGoal: 'Reach the summit.',
    genre: 'Expedition', version: '0.1.0', entry: 'index.html',
  });
  const beats = ['trail', 'slope', 'summit'].map((id, i) => ({ id, intendedDifficulty: i * 2 + 1 }));
  const routes = Array.from({ length: 10 }, (_, i) => ({ seed: 3000 + i, actions: ['climb', 'climb'] }));
  const plan = [{ beat: 'summit', routes }];
  const levels = (mortalityCohorts) => write('design/levels.json', {
    beats, ...(mortalityCohorts ? { mortalityCohorts } : {}),
  });
  const game = (flags = {}) => writeFile(path.join(root, 'index.html'), `<script>
    const flags = ${JSON.stringify(flags)};
    let s;
    const phases = ['trail', 'slope', 'summit'];
    window.__GA__ = {
      version: 1, reset(seed) { s = { seed, beat: 0, status: 'playing' }; },
      state: () => s, snapshot: () => ({ ...s }), restore(snapshot) { s = { ...snapshot }; },
      phase: () => phases[s.beat], status: () => s.status, progress: () => s.beat / 3, actionTags: () => [],
      legalActions: () => s.status === 'playing'
        ? [{ id: 'climb' }, { id: 'wait', idle: true }] : [],
      step({ id }) {
        if (s.beat === 0 && flags.unsafe && s.seed < 3000) s.status = 'lost';
        else if (s.beat === 1 && s.seed < 3000 && s.seed % 1000 !== 0) s.status = 'lost';
        else if (s.beat === 2 && !flags.stall) s.status = flags.easy ? 'won' : 'lost';
        else if (s.beat < 2) s.beat++;
      },
    };
    window.__GA__.reset(1);
  </script>`);
  await game();
  await levels();
  const browser = await openBrowser();
  t.after(() => browser.close());
  const server = await serve(root);
  t.after(() => server.close());
  const run = () => difficulty({ pkg: loadPackage(root), browser, base: server.base });

  const full = await run();
  assert.equal(full.status, 'FAIL');
  assert.match(full.summary, /only 2 beats/);
  assert.equal(full.details.rows[2].entered, 2);

  await levels(plan);
  const healthy = await run();
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.equal(healthy.details.rho, 1);
  assert.equal(healthy.details.need, 0.9);
  assert.equal(healthy.details.fullRun[2].entered, 2);
  assert.deepEqual(healthy.details.rows.map(({ source }) => source), ['full-run', 'full-run', 'conditional']);
  assert.deepEqual(healthy.details.conditional[0].policies, {
    random: { entered: 10, died: 10 }, noisy: { entered: 10, died: 10 },
  });
  t.diagnostic(`full-run summit entries: 2, conditional entries: 20, rank correlation: ${healthy.details.rho}`);

  await game({ easy: true });
  const inverted = await run();
  assert.equal(inverted.status, 'FAIL');
  assert.match(inverted.summary, /measured difficulty does not follow the plan/);
  await game({ unsafe: true });
  assert.match((await run()).summary, /the first beat loses 100%/);
  await game({ stall: true });
  const unfinished = await run();
  assert.equal(unfinished.status, 'FAIL');
  assert.match(unfinished.summary, /invalid or unfinished beat rollout/);

  await game();
  for (const [brokenRoutes, message] of [
    [routes.slice(1), /need ≥ 10 routes on distinct seeds/],
    [[routes[1], ...routes.slice(1)], /need ≥ 10 routes on distinct seeds/],
    [[{ seed: 3000, actions: ['climb', 'typo'] }, ...routes.slice(1)], /prefix action "typo" is not legal/],
    [[{ seed: 3000, actions: ['climb', 'climb', 'wait'] }, ...routes.slice(1)], /prefix continued beyond the first decision/],
  ]) {
    await levels([{ beat: 'summit', routes: brokenRoutes }]);
    const bad = await run();
    assert.equal(bad.status, 'FAIL');
    assert.match(bad.summary, message);
  }
});
