import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { buildBrowserKernel } from '../../agent-api/js/build-browser-kernel.mjs';
import { loadEnv } from '../lib/env.mjs';
import { envSuite } from '../lib/envgate.mjs';
import { policyTrustCommand } from '../lib/policy-trust.mjs';
import { AGENT_SCRIPT, loadPackage } from '../lib/runtime.mjs';

const shape = new URL('fixtures/envw-shape/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('ga.json', shape), 'utf8'));
const rules = await readFile(new URL('rules.js', shape), 'utf8');

async function fixture(t, declaration, source) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ga-environment-runtime-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'game'));
  await Promise.all([
    writeFile(path.join(dir, 'ga.json'), JSON.stringify(declaration)),
    writeFile(path.join(dir, 'game/ga-kernel.js'), await buildBrowserKernel(declaration)),
    writeFile(path.join(dir, 'game/rules.js'), source),
  ]);
  return dir;
}

test('browser informed rollout stays quiet for both generated kernel forms', async (t) => {
  for (const declaration of [{}, manifest]) {
    const context = vm.createContext({ window: {}, document: {} });
    vm.runInContext(await buildBrowserKernel(declaration), context);
    vm.runInContext(AGENT_SCRIPT, context);
    const { window } = context;
    const kernel = window.GAKernel({
      init: () => ({ outcome: 'playing' }),
      actions: () => [{ id: 'win' }, { id: 'idle', idle: true }],
      apply: (state, action) => { state.outcome = action.id === 'win' ? 'won' : 'lost'; },
      status: (state) => state.outcome,
      progress: () => 0,
      env: { task: () => ({}), setup() {} },
    });
    window.__GA__ = kernel.api;
    const events = [];
    kernel.on((event) => events.push(event));
    const run = () => window.__GA_AGENTS__.episode('informed', 7, { rollouts: 2, rolloutDepth: 1, maxSteps: 1 });
    const quiet = run();
    assert.equal(quiet.error, null);
    assert.equal(quiet.status, 'won');
    assert.deepEqual(events, ['reset', 'step']);
    delete kernel.api.withoutNotifications;
    events.length = 0;
    assert.equal(run().status, quiet.status);
    assert.ok(events.includes('restore') && events.length > 2);
    t.diagnostic(`${declaration.env ? 'task-aware' : 'plain'}: 2 committed notifications vs ${events.length} with legacy fallback`);
  }
});

test('trusted env window measures the declared policy and retains the independent probe', async (t) => {
  const declaration = structuredClone(manifest);
  declaration.baselines = { informed: 'informed-policy.mjs' };
  declaration.env.actionSpace.forfeit = {};
  const source = rules
    .replace("actions: () => [{ id: 'close' }]", "actions: () => [{ id: 'close' }, { id: 'forfeit' }]")
    .replace('    if (action.params.latch', "    if (action.id === 'forfeit') { s.outcome = 'lost'; return; }\n    if (action.params.latch");
  const dir = await fixture(t, declaration, source);
  const ctx = { pkg: loadPackage(dir) };
  const trustDir = await mkdtemp(path.join(tmpdir(), 'ga-env-policy-trust-'));
  const previousStore = process.env.GA_TRUST_STORE;
  process.env.GA_TRUST_STORE = path.join(trustDir, 'trust.json');
  t.after(async () => {
    if (previousStore === undefined) delete process.env.GA_TRUST_STORE;
    else process.env.GA_TRUST_STORE = previousStore;
    await rm(trustDir, { recursive: true, force: true });
  });
  const run = () => envSuite({ ...ctx, trustedPackage: true });
  const file = path.join(dir, declaration.baselines.informed);
  // An untrusted gate must never start the package policy.
  const independent = await envSuite(ctx);
  assert.match(independent.details.window.policySources.informed, /train-only/);
  await writeFile(file, `
    export function act(input) {
      if (Object.keys(input).sort().join() !== 'legal,observation' ||
          Object.keys(input.observation).sort().join() !== 'remaining,threshold') throw new Error('Private policy input');
      return { id: 'close', params: { latch: 'flush' } };
    }
  `);
  const good = await run();
  const wins = (report) => report.details.window.curves.informed.map((row) => row.wins);
  assert.equal(good.status, 'PASS', good.details.problems.join('\n'));
  assert.equal(good.details.window.policySources.informed, declaration.baselines.informed);
  assert.deepEqual(good.details.window.curves.trainedInformed, independent.details.window.curves.informed);
  assert.ok(wins(good)[0] > 0);
  await policyTrustCommand(ctx.pkg, {});
  const reviewed = await envSuite(ctx);
  assert.equal(reviewed.status, 'PASS', reviewed.summary);
  assert.deepEqual(wins(reviewed), wins(good));
  assert.equal(reviewed.details.trustedPolicies[0].via, 'ga trust');
  await writeFile(file, "export function act() { return 'forfeit'; }");
  const changed = await envSuite(ctx);
  assert.deepEqual(wins(changed), wins(independent));
  assert.deepEqual(changed.details.trustedPolicies, []);
  const bad = await run();
  assert.deepEqual(wins(bad), [0, 0, 0]);
  assert.deepEqual(bad.details.window.curves.random, good.details.window.curves.random);
  await writeFile(file, "export function act() { return 'illegal'; }");
  const illegal = await run();
  assert.equal(illegal.status, 'FAIL');
  assert.match(illegal.details.problems.join('\n'), /Illegal action/i);
  t.diagnostic(`declared policy wins by tier: ${wins(good)} (solve), ${wins(bad)} (forfeit)`);
});

test('headless environment completes legal work and permanently closes a hung worker', async (t) => {
  const dir = await fixture(t, manifest, rules.replace('    if (action.params.latch', `
    if (s.seed === 18) for (;;) {}
    if (action.params.latch`));
  const env = await loadEnv(dir);
  t.after(() => env.close());
  const action = { action: { id: 'close', params: { latch: 'flush' } } };
  env.reset(17);
  assert.equal(env.step(action).status, 'won');
  env.reset(18);
  const start = performance.now();
  assert.throws(() => env.step(action), /timed out or could not complete/);
  assert.throws(() => env.reset(17), /timed out or could not complete/);
  t.diagnostic(`hung step rejected after ${Math.round(performance.now() - start)} ms`);
});
