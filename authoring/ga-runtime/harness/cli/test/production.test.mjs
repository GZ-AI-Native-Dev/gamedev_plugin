import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { production } from '../lib/production.mjs';
import { loadPackage } from '../lib/runtime.mjs';

const fixtures = fileURLToPath(new URL('fixtures/', import.meta.url));
const good = path.join(fixtures, 'prod-good');
const workflows = new URL('../../skills/ga-production/workflows/', import.meta.url);
const check = (dir) => production({ pkg: loadPackage(dir) });
const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));

function copyFixture(t, overlay) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-production-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(good, root, { recursive: true });
  if (!overlay) return root;

  const edits = path.join(fixtures, overlay);
  for (const item of readdirSync(edits)) {
    if (item === 'remove.json') {
      for (const relative of JSON.parse(readFileSync(path.join(edits, item), 'utf8'))) {
        rmSync(path.join(root, relative));
      }
    } else {
      cpSync(path.join(edits, item), path.join(root, item), { recursive: true });
    }
  }
  return root;
}

function updateJson(root, relative, edit) {
  const file = path.join(root, relative);
  const value = JSON.parse(readFileSync(file, 'utf8'));
  edit(value);
  writeFileSync(file, JSON.stringify(value));
}

function assertFailure(result, expected) {
  assert.equal(result.status, 'FAIL', JSON.stringify(result));
  assert.match(result.details.problems.join('\n'), expected);
}

test('complete 4X production artifacts pass', () => {
  const result = check(good);
  assert.equal(result.status, 'PASS', JSON.stringify(result));
  assert.deepEqual(result.details, { workflow: 'strategy-4x', problems: [] });
});

test('the CLI runs production only for an opted-in package under portfolio', (t) => {
  const root = copyFixture(t);
  writeFileSync(path.join(root, 'game/index.html'), '<!doctype html><html lang="en"><title>River Crown</title></html>');
  const run = (...args) => {
    const command = spawnSync(process.execPath, [cli, 'verify', root, '--only', 'production', '--json', ...args],
      { encoding: 'utf8' });
    assert.notEqual(command.status, 2, command.stderr);
    return JSON.parse(command.stdout).suites.production;
  };
  assert.equal(run().status, 'NOT_APPLICABLE');
  assert.equal(run('--profile', 'portfolio').status, 'PASS');
  updateJson(root, 'ga.json', (manifest) => { delete manifest.workflow; });
  assertFailure(run('--profile', 'portfolio'), /ga\.json: missing workflow/);
  rmSync(path.join(root, 'production'), { recursive: true });
  const noContract = run('--profile', 'portfolio');
  assert.equal(noContract.status, 'NOT_APPLICABLE');
  assert.match(noContract.summary, /no ga-production workflow or milestone contract/);
});

test('production requires a visible Open work heading in the handoff', (t) => {
  const root = copyFixture(t);
  const file = path.join(root, 'production/STATE.md');
  const state = readFileSync(file, 'utf8');
  assert.equal(check(root).status, 'PASS');
  assert.match(state, /^## Open work$/m);
  writeFileSync(file, state.replace('## Open work', '<!-- ## Open work -->'));
  assertFailure(check(root), /production\/STATE\.md: missing heading "Open work"/);
});

const mutants = {
  'prod-missing-doc': /design\/prd\.md: missing file/,
  'prod-thin-doc': /design\/flow\.md: "Screens and states" too thin/,
  'prod-missing-level': /design\/levels\/storm\.md: missing file/,
  'prod-placeholder': /design\/art\.md: contains placeholder text/,
};
for (const [mutant, expected] of Object.entries(mutants)) {
  test(`${mutant} fails on its own mutation`, (t) => {
    const result = check(copyFixture(t, mutant));
    assertFailure(result, expected);
    assert.equal(result.details.problems.length, 1, JSON.stringify(result.details.problems));
  });
}

test('missing, path-shaped and unknown workflow IDs fail', () => {
  const pkg = loadPackage(good);
  delete pkg.manifest.workflow;
  assertFailure(production({ pkg }), /ga\.json: missing workflow/);
  pkg.manifest.workflow = '../_base';
  assertFailure(production({ pkg }), /ga\.json: workflow must be a lower-case workflow id/);
  pkg.manifest.workflow = 'missing-genre';
  assertFailure(production({ pkg }), /unknown workflow/);
});

test('every documented workflow selects its own artifact contract', () => {
  const base = JSON.parse(readFileSync(new URL('_base.json', workflows), 'utf8'));
  const workflowFiles = readdirSync(workflows).filter((file) => file.endsWith('.json') && file !== '_base.json');
  assert.ok(workflowFiles.length >= 10);
  for (const file of workflowFiles) {
    const workflow = file.slice(0, -5);
    const spec = JSON.parse(readFileSync(new URL(file, workflows), 'utf8'));
    assert.ok(readFileSync(new URL(`${workflow}.md`, workflows), 'utf8').trim());
    assert.ok(spec.data.length, workflow);
    const pkg = loadPackage(good);
    pkg.manifest.workflow = workflow;
    const uniqueDoc = Object.keys(spec.documents).find((relative) => !Object.hasOwn(base.documents, relative));
    assert.ok(uniqueDoc, workflow);
    const result = production({ pkg });
    if (workflow === 'strategy-4x') assert.equal(result.status, 'PASS', JSON.stringify(result));
    else {
      assert.equal(result.status, 'FAIL', workflow);
      assert.ok(result.details.problems.includes(`${uniqueDoc}: missing file`), workflow);
    }
  }
});

test('numbered discipline headings count while fenced example headings do not', (t) => {
  const root = copyFixture(t);
  const file = path.join(root, 'design/flow.md');
  const flow = readFileSync(file, 'utf8');
  writeFileSync(file, flow.replace('## Screens and states', '## 1. Screens and states'));
  assert.equal(check(root).status, 'PASS');
  writeFileSync(file, `\`\`\`markdown\n${flow}\n\`\`\`\n`);
  assertFailure(check(root), /design\/flow\.md: missing heading "Screens and states"/);
});

test('malformed JSON and invalid optional beat values fail as data errors', (t) => {
  const root = copyFixture(t);
  updateJson(root, 'design/levels.json', (table) => { table.beats[0].minutes = 'two'; });
  writeFileSync(path.join(root, 'design/balance.json'), '{');
  const result = check(root);
  assertFailure(result, /design\/levels\.json row 1: minutes must be number/);
  assertFailure(result, /design\/balance\.json: invalid JSON/);
});

test('missing planned gate and broken 4X cross-references fail', (t) => {
  const root = copyFixture(t);
  updateJson(root, 'production/milestones.json', (milestones) => { milestones[0].gates.pop(); });
  updateJson(root, 'game/data/factions.json', (factions) => { factions[0].startRegion = 'nonexistent'; });
  const result = check(root);
  assertFailure(result, /milestones\.json: "first-crossing" is missing exit gate "coreLoop"/);
  assertFailure(result, /factions\.json: startRegion "nonexistent" is absent from game\/data\/regions\.json/);
});
