// Two-sided gate tests: the good fixture must pass, each mutant must fail the gate it targets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { materializeFixture } from './fixtures/materialize.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GA = path.join(HERE, '..', 'ga.mjs');
const scratch = (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-cli-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};
const run = (t, cmd, fixture, only) => {
  const dir = path.join(scratch(t), fixture);
  if (fixture.startsWith('mut-')) materializeFixture(fixture, dir);
  else cpSync(path.join(HERE, 'fixtures', fixture), dir, { recursive: true });
  const args = [GA, cmd, dir, '--json', ...(only ? ['--only', only] : [])];
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.ok(result.status === 0 || result.status === 1, result.error?.message || result.stderr);
  assert.ok(result.stdout.trim(), result.stderr);
  return { code: result.status, out: JSON.parse(result.stdout) };
};

test('good toy passes validate and playtest', (t) => {
  const v = run(t, 'validate', 'toy'); assert.equal(v.code, 0, JSON.stringify(v.out.suites));
  const p = run(t, 'playtest', 'toy'); assert.equal(p.code, 0, JSON.stringify(p.out.suites));
  assert.equal(p.out.suites.outcome.details.contract.kind, 'default-browser-episode');
});
const status = (t, cmd, fixture, suite) => {
  const { out } = run(t, cmd, fixture, suite);
  assert.notEqual(out.suites[suite].status, 'NOT_RUN', out.suites[suite].summary);
  assert.doesNotMatch(out.suites[suite].summary, /^suite crashed:/);
  return out.suites[suite].status;
};
test('too easy → outcome fails and reports the same measured sample and settings', (t) => {
  const { code, out } = run(t, 'playtest', 'mut-easy', 'outcome');
  assert.equal(code, 1);
  const { details, summary, status } = out.suites.outcome;
  assert.equal(status, 'FAIL');
  assert.match(summary, /Default browser episode.*random 30\/30, seeds 1000–1029/);
  assert.equal(details.contract.thresholds.randomWin, 0.05);
  assert.equal(details.contract.minWinSteps, 15);
});
test('knowledge not tagged → groundTruth fails', (t) => assert.equal(status(t, 'playtest', 'mut-notags', 'groundTruth'), 'FAIL'));
test('knowledge irrelevant → groundTruth fails', (t) => assert.equal(status(t, 'playtest', 'mut-nowinter', 'groundTruth'), 'FAIL'));
test('Math.random in rules → determinism fails', (t) => assert.equal(status(t, 'validate', 'mut-random', 'determinism'), 'FAIL'));
test('actions not clickable → input fails', (t) => assert.equal(status(t, 'validate', 'mut-noclick', 'input'), 'FAIL'));
test('spec: state requirement is checked', (t) => assert.equal(status(t, 'spec-check', 'toy', 'spec'), 'PASS'));
test('difficulty plan contradicts measured difficulty → difficulty fails', (t) => assert.equal(status(t, 'playtest', 'mut-revplan', 'difficulty'), 'FAIL'));
test('good toy: onboarding passes', (t) => assert.equal(status(t, 'validate', 'toy', 'onboarding'), 'PASS'));
test('a timer advancing the game in test mode → determinism fails', (t) => assert.equal(status(t, 'validate', 'mut-timer', 'determinism'), 'FAIL'));
test('world fails when a text column crowds the playable scene', (t) =>
  assert.equal(status(t, 'validate', 'mut-reader', 'world'), 'FAIL'));
test('ga init --realtime / --engine realtime copies the realtime starter; unknown engine is a usage error', (t) => {
  const rt = readFileSync(path.join(HERE, '..', '..', 'kits/engine-templates/realtime/game/rules.js'), 'utf8');
  for (const flags of [['--realtime'], ['--engine', 'realtime']]) {
    const d = path.join(scratch(t), 'g');
    const r = spawnSync(process.execPath, [GA, 'init', d, ...flags, '--id', 'g', '--title', 'G'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(path.join(d, 'game/rules.js'), 'utf8'), rt);
    const manifest = JSON.parse(readFileSync(path.join(d, 'ga.json'), 'utf8'));
    assert.ok(manifest.knowledgeGoal?.trim());
    assert.ok(!Object.hasOwn(manifest, 'learningGoal'));
    assert.ok(!Object.hasOwn(manifest, 'playerCapability'));
  }
  const bad = spawnSync(process.execPath, [GA, 'init', path.join(scratch(t), 'g'), '--engine', 'nope', '--id', 'g', '--title', 'G'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
});
test('ga requires knowledgeGoal in a game manifest', (t) => {
  const dir = scratch(t);
  cpSync(path.join(HERE, 'fixtures', 'toy'), dir, { recursive: true });
  const file = path.join(dir, 'ga.json');
  const { knowledgeGoal, ...manifest } = JSON.parse(readFileSync(file, 'utf8'));
  const run = (goal) => {
    writeFileSync(file, JSON.stringify({ ...manifest, ...goal }));
    return spawnSync(process.execPath, [GA, 'build-id', dir], { encoding: 'utf8' });
  };
  const valid = run({ knowledgeGoal });
  assert.equal(valid.status, 0, valid.stderr);
  for (const goal of [{ learningGoal: knowledgeGoal }, { playerCapability: knowledgeGoal }, { knowledgeGoal: ' ' }]) {
    const invalid = run(goal);
    assert.equal(invalid.status, 2, invalid.stderr);
    assert.match(invalid.stderr, /ga\.json is missing "knowledgeGoal"/);
  }
});
test('blind pack never reveals the knowledge goal or genre', (t) => {
  const src = path.join(HERE, 'fixtures', 'i18n-good');
  const dir = path.join(scratch(t), 'pack');
  execFileSync(process.execPath, [GA, 'blind-pack', src, '--out', dir], { encoding: 'utf8' });
  const m = JSON.parse(readFileSync(path.join(dir, 'ga.json'), 'utf8'));
  const real = JSON.parse(readFileSync(path.join(src, 'ga.json'), 'utf8'));
  assert.ok(!JSON.stringify(m).includes(real.knowledgeGoal));
  assert.ok(!JSON.stringify(m).includes(real.genre));
});
