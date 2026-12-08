import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { notext } from '../lib/notext.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const good = path.join(fixtures, 'nt-good');
let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser?.close(); });

async function run(t, variant = 'good', singleEnding) {
  let dir = good;
  if (variant !== 'good' || singleEnding) {
    dir = mkdtempSync(path.join(os.tmpdir(), `ga-nt-${variant}-`));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    cpSync(good, dir, { recursive: true });
  }
  if (variant !== 'good') {
    const { original, replacement } = variant === 'icon-only' ? {
      original: 'content: \'Launch\'',
      replacement: 'content: \'\'',
    } : JSON.parse(readFileSync(path.join(fixtures, `nt-${variant}`, 'mutation.json'), 'utf8'));
    const entry = path.join(dir, 'game', 'index.html');
    const source = readFileSync(entry, 'utf8');
    assert.equal(source.split(original).length, 2, 'mutant changes one place');
    writeFileSync(entry, source.replace(original, () => replacement));
  }
  if (singleEnding) {
    const file = path.join(dir, 'ga.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...manifest, notext: { endings: 'single' } }));
    if (singleEnding === 'valid') {
      const entry = path.join(dir, manifest.entry);
      const source = readFileSync(entry, 'utf8');
      const edited = source.replace("else state.outcome = id === 'launch' ? 'won' : 'lost';",
        "else if (id === 'launch') state.outcome = 'won';");
      assert.notEqual(edited, source);
      writeFileSync(entry, edited);
    }
  }
  const pkg = loadPackage(dir);
  const server = await serve(pkg.root);
  try {
    const result = await notext({ pkg, browser, base: server.base, thresholds: pkg.thresholds });
    t.diagnostic(`${result.status} ${result.summary}`);
    const timings = result.details.states?.flatMap(({ responses }) => responses).find(({ incomplete, times }) => incomplete && times);
    if (timings) t.diagnostic(JSON.stringify(timings.times));
    return result;
  } finally {
    await server.close();
  }
}

const statuses = ({ details }) => Object.fromEntries(Object.entries(details.checks)
  .map(([key, { status }]) => [key, status]));

test('world objects, rendered control marks, world response and distinct endings pass', async (t) => {
  const r = await run(t);
  assert.equal(r.status, 'PASS');
  assert.deepEqual(statuses(r), { labels: 'PASS', marks: 'PASS', response: 'PASS', endings: 'PASS' });
  const marks = r.details.states.flatMap(({ marks }) => marks);
  const responses = r.details.states.flatMap(({ responses }) => responses);
  assert.ok(marks.some(({ id, method }) => id === 'raise' && method === 'world object pixels'));
  assert.ok(marks.some(({ id, method }) => id === 'launch' && method === 'action pixels'));
  assert.ok(responses.every(({ ms, changed, minimum }) => ms <= 300 && changed >= minimum));
  for (const { times } of responses) {
    assert.deepEqual(...times.baseline);
    for (const { pair } of times.frames) assert.deepEqual(...pair);
  }
  assert.deepEqual(r.details.ending.replay.map(({ agent, seed, status }) => ({ agent, seed, status })),
    [{ agent: 'informed', seed: 1000, status: 'won' }, { agent: 'idle', seed: 1000, status: 'lost' }]);
  t.diagnostic(`Responses: ${responses.map(({ id, ms, changed }) => `${id} ${ms} ms/${changed} px`).join(', ')}`);
  t.diagnostic(`Ending: ${r.details.ending.changed}/${r.details.ending.pixels} changed pixels`);
});

test('a later control with just pseudo-element text fails the mark check', async (t) => {
  const r = await run(t, 'text-only');
  assert.equal(r.status, 'FAIL');
  assert.deepEqual(statuses(r), { labels: 'PASS', marks: 'FAIL', response: 'PASS', endings: 'PASS' });
  assert.match(r.details.checks.marks.summary, /step 1: "launch" lacks a visible non-text mark/);
});

test('a visible icon with only an accessible name fails the normal-mode label check', async (t) => {
  const r = await run(t, 'icon-only');
  assert.equal(r.status, 'FAIL');
  assert.deepEqual(statuses(r), { labels: 'FAIL', marks: 'PASS', response: 'PASS', endings: 'PASS' });
  assert.match(r.details.checks.labels.summary, /step 1: "launch" lacks a readable label in normal play/);
});

for (const variant of ['number-only', 'hud-only', 'late-response', 'idle-animation']) {
  test(`${variant} fails the world response check`, async (t) => {
    const r = await run(t, variant);
    assert.equal(r.status, 'FAIL');
    assert.deepEqual(statuses(r), { labels: 'PASS', marks: 'PASS', response: 'FAIL', endings: 'PASS' });
    const misses = r.details.states.flatMap(({ responses }) => responses).filter(({ ms }) => ms === null);
    assert.ok(misses.some(({ id, changed }) => id === 'raise' && changed === 0));
  });
}

test('the same ending art with different text fails the ending check', async (t) => {
  const r = await run(t, 'same-ending');
  assert.equal(r.status, 'FAIL');
  assert.deepEqual(statuses(r), { labels: 'PASS', marks: 'PASS', response: 'PASS', endings: 'FAIL' });
  assert.ok(r.details.ending.changed < r.details.ending.minimum);
});

test('a declared single ending exempts the comparison while two observed outcomes contradict it', async (t) => {
  const single = await run(t, 'good', 'valid');
  assert.equal(single.status, 'PASS', single.summary);
  assert.deepEqual(statuses(single), { labels: 'PASS', marks: 'PASS', response: 'PASS', endings: 'NOT_APPLICABLE' });
  const falseDeclaration = await run(t, 'good', 'invalid');
  assert.equal(falseDeclaration.status, 'FAIL', falseDeclaration.summary);
  assert.match(falseDeclaration.details.checks.endings.summary, /both a win and a loss/);
});
