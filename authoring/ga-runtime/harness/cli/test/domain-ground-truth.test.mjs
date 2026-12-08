import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkParallelRule, replayBenchJob } from '../../skills/ga-domain/examples/electronics/checks.mjs';
import { loadEnv } from '../lib/env.mjs';
import { loadPackage } from '../lib/runtime.mjs';
import { playableIdentity } from '../lib/blind.mjs';
import { reviewedLearning } from '../lib/suites.mjs';

const example = new URL('../../skills/ga-domain/examples/electronics/', import.meta.url);
const kernel = new URL('../../kits/engine-templates/browser/game/ga-kernel.js', import.meta.url);
const rules = readFileSync(new URL('rules.js', example), 'utf8');

async function bench(t, source = rules) {
  const dir = mkdtempSync(join(tmpdir(), 'ga-domain-'));
  mkdirSync(join(dir, 'game'));
  mkdirSync(join(dir, 'design'));
  cpSync(kernel, join(dir, 'game/ga-kernel.js'));
  cpSync(new URL('knowledge.json', example), join(dir, 'design/knowledge.json'));
  writeFileSync(join(dir, 'game/rules.js'), source);
  writeFileSync(join(dir, 'ga.json'), JSON.stringify({
    id: 'bench', title: 'Bench', version: '1', genre: 'sandbox',
    entry: 'game/index.html', knowledgeGoal: 'Wire to the job range.',
  }));
  let env;
  t.after(() => {
    env?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const pkg = loadPackage(dir);
  env = await loadEnv(pkg.root);
  return { env, pkg, knowledge: pkg.knowledge };
}

test('reviewed learning requires a current human record and the underlying evidence', async (t) => {
  const { pkg } = await bench(t);
  writeFileSync(pkg.path('game/index.html'), '<!doctype html>');
  mkdirSync(pkg.path('qa'));
  assert.equal((await reviewedLearning(pkg)).status, 'NOT_RUN');
  const evidence = 'qa/test-evidence.md';
  const report = {
    version: 1, buildDigest: playableIdentity(pkg.root, pkg.manifest).digest,
    player: 'test-player', domainReviewer: 'test-reviewer',
    run1: { score: 0, mistakes: 2, evidence },
    run5: { score: 1, mistakes: 1, evidence },
    ablation: { normalGap: 0.5, randomizedGap: 0, evidence },
    transfer: { owner: 'test-owner', first: true, evidence },
  };
  const check = () => {
    writeFileSync(pkg.path('qa/ground-truth.json'), JSON.stringify(report));
    return reviewedLearning(pkg);
  };
  assert.match((await check()).summary, /Cannot read ground-truth evidence/);
  writeFileSync(pkg.path(evidence), 'Evidence placeholder for this unit test only.');
  assert.equal((await check()).status, 'PASS');
  report.ablation.randomizedGap = 0.1;
  assert.equal((await check()).status, 'FAIL');
  report.buildDigest = 'stale';
  assert.equal((await check()).status, 'NOT_RUN');
});

test('the domain table reaches the real loader and K1 governs current and the job result', async (t) => {
  const { env, knowledge } = await bench(t);
  assert.equal(knowledge.rules[0].id, 'K1');
  assert.ok(knowledge.player);
  env.reset({ seed: 1 });
  const idle = env.step({ action: 'wait' });
  assert.equal(idle.terminated, false);
  assert.deepEqual(idle.tags.player, []);
  checkParallelRule(env);
});

test('the same legal action and seed lose when the simulation ignores K1', async (t) => {
  const { env: original } = await bench(t);
  const mutatedRules = rules.replace('return 1 / (1 / first + 1 / second);', 'return first + second;');
  assert.notEqual(mutatedRules, rules, 'the test must change the parallel calculation');
  const { env: mutated } = await bench(t, mutatedRules);
  assert.deepEqual(replayBenchJob(original, 1, 'parallel'), {
    currentMa: 200, outcome: 'won', tags: ['K1:follow'],
  });
  assert.deepEqual(replayBenchJob(mutated, 1, 'parallel'), {
    currentMa: 50, outcome: 'lost', tags: ['K1:violate'],
  });
  assert.throws(() => checkParallelRule(mutated), /K1, seed 1, parallel: expected 200 mA/);
});
