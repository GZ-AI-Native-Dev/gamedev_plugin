import assert from 'node:assert/strict';
import test from 'node:test';
import { communityChecks, communitySummary, machinePortions } from '../../../.github/verify-games.mjs';

const pass = { status: 'PASS' };
const fail = { status: 'FAIL' };
const complete = () => ({
  suites: Object.fromEntries([
    'launch', 'render', 'input', 'restart', 'coreLoop', 'i18n', 'feel',
    'onboarding', 'readability', 'copy', 'firstlook', 'blind', 'ux', 'notext',
    'assets', 'anim', 'art', 'world', 'life', 'outcome', 'difficulty', 'dominance', 'coverage',
    'groundTruth', 'determinism', 'env', 'mastery',
  ].map((name) => [name, pass])),
  community: { art: 'PASS', spec: 'PASS' },
});

test('automatic evidence leaves first play, visuals and fun for human review', () => {
  assert.deepEqual(communityChecks(complete(), 'auto'), {
    plays: 'PASS', newcomer: 'REVIEW', style: 'REVIEW', fair: 'REVIEW', rules: 'PASS', replay: 'PASS',
  });
  assert.deepEqual(communityChecks(complete(), 'reviewed'), {
    plays: 'PASS', newcomer: 'PASS', style: 'PASS', fair: 'PASS', rules: 'PASS', replay: 'PASS',
  });
});

test('a skipped suite is incomplete and a failing suite takes precedence', () => {
  const report = complete();
  delete report.suites.i18n;
  delete report.suites.anim;
  report.suites.env = fail;
  report.suites.blind = fail;
  report.community.art = 'FAIL';
  assert.deepEqual(communityChecks(report, 'reviewed'), {
    plays: 'NOT_RUN', newcomer: 'FAIL', style: 'FAIL', fair: 'FAIL', rules: 'PASS', replay: 'FAIL',
  });
});

test('a failed style pack cannot count as a passing automated art check', () => {
  const requirements = { requirements: [{ id: 'R1', check: { kind: 'state' } }] };
  const suites = {
    art: { details: { live: pass, shots: pass, record: { details: { problems: [] } }, style: fail } },
    spec: { details: { rows: [{ id: 'R1', kind: 'state', status: 'built' }] } },
  };
  assert.deepEqual(machinePortions(suites, requirements), { art: 'FAIL', spec: 'PASS' });
});

test('a failed job summary shows the six results and keeps raw diagnostics in the artifact', () => {
  const result = {
    status: 'FAIL', packages: 1, error: 'private runner path',
    games: [{ id: 'fixture', status: 'FAIL', checks: communityChecks(null, 'auto') }],
  };
  const summary = communitySummary(result);
  assert.match(summary, /Failed \/ 未通过/);
  assert.match(summary, /game-verification/);
  assert.equal(summary.match(/Incomplete \/ 未测全/g).length, 6);
  assert.doesNotMatch(summary, /private runner path/);
});
