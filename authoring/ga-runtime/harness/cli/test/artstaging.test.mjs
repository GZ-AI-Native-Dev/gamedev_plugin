import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { artStagingChecks } from '../lib/artstaging.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixture = fileURLToPath(new URL('./fixtures/art-checks/', import.meta.url));
let browser, server;

before(async () => {
  browser = await openBrowser();
  server = await serve(fixture);
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function run(mode, pkg = loadPackage(fixture)) {
  return artStagingChecks({
    pkg, base: server.base,
    browser: { async newContext(options) {
      const context = await browser.newContext(options);
      await context.addInitScript((mutation) => { window.fixtureStaging = mutation; }, mode);
      return context;
    } },
  });
}

test('A15 sees a pointer-transparent foreground plate at 320 px', async (t) => {
  const pkg = loadPackage(fixture);
  pkg.manifest.i18n = { locales: ['zh-CN', 'en'], viewports: { landscape: true } };
  const report = await run('cover', pkg);
  const { A15, A16, A17 } = report.details.checks;
  assert.equal(report.status, 'FAIL');
  assert.equal(A15.status, 'FAIL');
  assert.equal(A16.status, 'PASS');
  assert.equal(report.details.cases.length, 8);
  assert.deepEqual(new Set(A15.problems.map(({ locale }) => locale)), new Set(['zh-CN', 'en']));
  assert.ok(A15.problems.every(({ width, covering }) => width === 320 && covering.includes('#actor-cover')));
  assert.ok(A15.problems.some(({ part, share }) => part === 'face' && share === 1));
  assert.equal(A17.status, 'FAIL', 'a hidden pose does not count as a visible reaction');
  t.diagnostic('320 px actor face obstruction: 100%');
});

test('A15 allows transparent hotspots and plates behind the actor', async () => {
  for (const mode of ['clear', 'behind']) {
    const report = await run(mode);
    assert.equal(report.status, 'PASS', report.summary);
  }
});

test('A15 measures the active object independently of an unobstructed actor', async () => {
  const { details: { checks: { A15, A16, A17 } } } = await run('target');
  assert.equal(A15.status, 'FAIL');
  assert.ok(A15.problems.every(({ subject, part, share }) => subject === 'socket' && part === 'target' && share === 1));
  assert.equal(A16.status, 'PASS');
  assert.equal(A17.status, 'PASS');
});

test('A16 distinguishes a bad contact and a root snap from a camera move', async (t) => {
  for (const [mode, issue] of [['float', /contact separates/], ['jump', /root jumps/]]) {
    const report = await run(mode);
    const { A15, A16, A17 } = report.details.checks;
    assert.equal(report.status, 'FAIL');
    assert.equal(A15.status, 'PASS');
    assert.equal(A16.status, 'FAIL');
    assert.equal(A17.status, 'PASS');
    assert.ok(A16.problems.every((row) => issue.test(row.issue)));
    t.diagnostic(`${mode}: ${A16.problems[0].distance} vs threshold ${A16.problems[0].threshold}`);
  }
  const camera = await run('camera');
  assert.equal(camera.status, 'PASS', camera.summary);
});

test('A17 measures a late pose after trusted input', async (t) => {
  const report = await run('slow');
  const { A15, A16, A17 } = report.details.checks;
  assert.equal(A15.status, 'PASS');
  assert.equal(A16.status, 'PASS');
  assert.equal(A17.status, 'FAIL');
  assert.ok(A17.problems.length && A17.problems.every(({ firstReaction }) => firstReaction.ms >= 400));
  t.diagnostic(`first visible response: ${Math.round(A17.problems[0].firstReaction.ms)} ms (limit 300 ms)`);
});

test('legacy pose evidence cannot stand in for ground contact', async () => {
  const pkg = loadPackage(fixture);
  delete pkg.manifest.art.staging;
  const report = await run('good', pkg);
  assert.equal(report.details.checks.A16.status, 'NOT_RUN');
  assert.equal(report.details.checks.A17.status, 'PASS');
  assert.equal(report.status, 'NOT_RUN');
});
