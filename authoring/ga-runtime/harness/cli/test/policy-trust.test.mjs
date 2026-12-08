import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { makeProbePackage } from './fixtures/mastery-improves/package.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const run = promisify(execFile);
const sha256 = (source) => createHash('sha256').update(source).digest('hex');

async function setup(t, pkg) {
  await writeFile(pkg.path('game/index.html'), '<!doctype html><title>Policy test</title>');
  const directory = await mkdtemp(path.join(tmpdir(), 'ga-trust-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = path.join(directory, 'trust.json');
  const command = async (args, expected = 0, env = {}) => {
    try {
      const { stdout, stderr } = await run(process.execPath, [cli, args[0], pkg.root, ...args.slice(1)], {
        env: { ...process.env, GA_TRUST_STORE: store, GA_DISABLE_POLICY_TRUST: '0', ...env },
      });
      assert.equal(expected, 0, stdout + stderr);
      return stdout;
    } catch (error) {
      assert.equal(error.code, expected, error.stderr || error.message);
      return error.stdout || error.stderr;
    }
  };
  const verify = async (status, { suites = 'mastery,coverage', flags = [], env } = {}) => {
    const output = await command(['verify', '--only', suites, '--json', ...flags], status === 'PASS' ? 0 : 1, env);
    const report = JSON.parse(output);
    assert.equal(report.status, status);
    return report.suites;
  };
  return { directory, store, command, verify };
}

test('reviewed policies run through default verify until their entry or a transitive import changes', async (t) => {
  const pkg = await makeProbePackage(t, { map: 'coverage-all', manifest: {
    mastery: { checkpoints: ['random', 'informed'] }, coverage: { policies: ['informed'] },
  } });
  const { directory, store, command, verify } = await setup(t, pkg);
  const entry = "export { act } from './helper.mjs';\n";
  const helper = "export async function act(input) { return (await import('./gauge-logic.mjs')).choose(input); }\n";
  const logic = 'export function choose({ observation }) { return observation.gauge; }\n';
  const inputs = { 'agents/gauge.mjs': entry, 'agents/helper.mjs': helper, 'agents/gauge-logic.mjs': logic };
  for (const [file, source] of Object.entries(inputs)) await writeFile(pkg.path(file), source);

  const deferred = await verify('NOT_RUN');
  for (const suite of Object.values(deferred)) {
    assert.equal(suite.status, 'NOT_RUN', suite.summary);
    assert.match(suite.summary, /run ga trust .* after reviewing .*agents\/gauge-logic.mjs/);
  }
  const before = JSON.parse(await command(['trust', '--list']));
  assert.equal(before.policies[0].trusted, false);
  const record = JSON.parse(await command(['trust', '--policy', 'informed']));
  const hashes = Object.fromEntries(Object.entries(inputs).map(([file, source]) => [file, sha256(source)]));
  assert.deepEqual(record.trusted, [{ policy: 'informed', file: 'agents/gauge.mjs', hashes }]);
  const after = JSON.parse(await command(['trust', '--list']));
  assert.equal(after.policies[0].trusted, true);

  const approved = await verify('PASS');
  for (const suite of Object.values(approved)) {
    assert.equal(suite.status, 'PASS', suite.summary);
    assert.deepEqual(suite.details.trustedPolicies, [{ ...record.trusted[0], via: 'ga trust' }]);
  }
  assert.equal(approved.mastery.details.stages.at(-1).successRate, 1);
  assert.ok(approved.mastery.details.comparison.interval[0] > 0);
  t.diagnostic(`${approved.mastery.summary} · ${approved.coverage.summary}`);

  for (const [file, source] of [['agents/gauge.mjs', entry], ['agents/gauge-logic.mjs', logic]]) {
    await writeFile(pkg.path(file), source + '// changed after approval\n');
    await verify('NOT_RUN');
    await writeFile(pkg.path(file), source);
  }
  await verify('NOT_RUN', { env: { GA_DISABLE_POLICY_TRUST: '1' } });
  const inside = pkg.path('trust.json');
  await copyFile(store, inside);
  await verify('NOT_RUN', { env: { GA_TRUST_STORE: inside } });
  assert.match(await command(['trust'], 2, { GA_TRUST_STORE: inside }), /trust store must be outside/);
  const link = path.join(directory, 'linked-store.json');
  await symlink(inside, link);
  await verify('NOT_RUN', { env: { GA_TRUST_STORE: link } });

  await command(['trust', '--revoke']);
  await verify('NOT_RUN');
  const override = await verify('PASS', { flags: ['--trusted-package'] });
  assert.equal(override.mastery.details.trustedPolicies[0].via, '--trusted-package');
  await verify('NOT_RUN');
});

test('selective trust covers local checkpoint and coverage paths independently', async (t) => {
  const extra = 'agents/alternate.cjs';
  const pkg = await makeProbePackage(t, { map: 'coverage-all', manifest: {
    mastery: { checkpoints: ['random', 'agents/gauge.mjs'] }, coverage: { policies: [extra] },
  } });
  const { command, verify } = await setup(t, pkg);
  const helper = 'exports.choose = ({ observation }) => observation.gauge;\n';
  await writeFile(pkg.path(extra), 'exports.act = require("./alternate-helper.cjs").choose;\n');
  await writeFile(pkg.path('agents/alternate-helper.cjs'), helper);

  await command(['trust', '--policy', 'agents/gauge.mjs']);
  const partial = await verify('NOT_RUN');
  assert.equal(partial.mastery.status, 'PASS');
  assert.equal(partial.coverage.status, 'NOT_RUN');
  assert.deepEqual(partial.coverage.details.deferredPolicies, ['informed', extra]);
  await command(['trust', '--policy', extra]);
  const approved = await verify('PASS');
  assert.deepEqual(approved.coverage.details.trustedPolicies.map(({ policy }) => policy), [extra]);
  assert.equal(approved.coverage.details.trustedPolicies[0].hashes['agents/alternate-helper.cjs'], sha256(helper));
  await writeFile(pkg.path('agents/alternate-helper.cjs'), helper + '// changed after approval\n');
  const stale = await verify('NOT_RUN');
  assert.equal(stale.mastery.status, 'PASS');
  await writeFile(pkg.path('agents/alternate-helper.cjs'), helper);
  await command(['trust', '--revoke', '--policy', extra]);
  const listed = JSON.parse(await command(['trust', '--list']));
  assert.deepEqual(listed.policies.map(({ policy, trusted }) => [policy, trusted]),
    [['informed', false], ['agents/gauge.mjs', true], [extra, false]]);
});
