import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { mastery } from '../lib/mastery.mjs';
import { makeProbePackage } from './fixtures/mastery-improves/package.mjs';

test('mastery passes a reliable improvement on paired and disjoint held-out tasks', async (t) => {
  const pkg = await makeProbePackage(t);
  const result = await mastery({ pkg, trustedPackage: true });
  assert.equal(result.status, 'PASS', result.summary);
  const { stages: [early, late], comparison } = result.details;
  assert.equal(comparison.n, 64);
  assert.ok(comparison.interval[0] > 0);
  assert.equal(late.successRate, 1);
  const seeds = early.runs.map(({ seed }) => seed);
  assert.deepEqual(seeds, late.runs.map(({ seed }) => seed));
  assert.equal(new Set(seeds).size, 64);
  assert.ok(early.runs.every(({ seed, split, difficulty, scenario }) =>
    split === 'heldout' && seed >= 2000 && seed <= 2099 && difficulty === 2 && scenario === 'solo'));
  assert.ok(late.runs.every(({ outcomes }) => outcomes[0].score === 3));
  t.diagnostic(result.summary);
});

test('mastery rejects a flat policy despite perfect success in both checkpoints and every seat', async (t) => {
  const manifest = JSON.parse(await readFile(new URL('./fixtures/mastery-flat/manifest.json', import.meta.url)));
  const pkg = await makeProbePackage(t, { manifest });
  const result = await mastery({ pkg, trustedPackage: true });
  assert.equal(result.status, 'FAIL', result.summary);
  assert.equal(result.details.comparison.delta, 0);
  assert.ok(result.details.comparison.interval[0] < 0);
  for (const stage of result.details.stages) {
    assert.equal(stage.successRate, 1);
    for (const run of stage.runs) {
      assert.deepEqual(run.outcomes.map(({ seat }) => seat), ['north', 'south']);
      assert.equal(run.difficulty, 3);
      assert.equal(run.scenario, 'paired');
    }
  }
  t.diagnostic(result.summary);
});

test('mastery rejects a missing informed checkpoint and reports a truncated episode', async (t) => {
  const unconfigured = await makeProbePackage(t, { manifest: {
    baselines: {}, mastery: { checkpoints: ['random', 'informed'] },
  } });
  const missing = await mastery({ pkg: unconfigured });
  assert.equal(missing.status, 'FAIL');
  assert.match(missing.summary, /local policy file for informed/);

  const tooShort = await makeProbePackage(t, { manifest: { playtest: { maxSteps: 1 } } });
  const truncated = await mastery({ pkg: tooShort, trustedPackage: true });
  assert.equal(truncated.status, 'FAIL');
  assert.match(truncated.summary, /Episode truncated at seed 20\d\d, difficulty 2, scenario solo/);
});

test('mastery can measure a built-in trained checkpoint without executing a package baseline', async (t) => {
  const pkg = await makeProbePackage(t, { manifest: { baselines: { informed: 'agents/never-run.mjs' } } });
  const rules = pkg.path('game/rules.js');
  const original = await readFile(rules, 'utf8');
  await writeFile(rules, original.replace('move.id === state.gauges[state.turn]', "move.id === 'a'"));
  const result = await mastery({ pkg });
  assert.equal(result.status, 'PASS', result.summary);
  assert.equal(result.details.stages.at(-1).policy, 'trained');
  assert.equal(result.details.stages.at(-1).successRate, 1);

  const declared = await makeProbePackage(t, { manifest: { mastery: { checkpoints: ['random', 'informed'] } } });
  const pending = await mastery({ pkg: declared });
  assert.equal(pending.status, 'NOT_RUN', pending.summary);
  assert.match(pending.summary, /run ga trust .* after reviewing 'agents\/gauge.mjs'/);
});
