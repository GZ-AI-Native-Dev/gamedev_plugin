import assert from 'node:assert/strict';
import { appendFile, cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { a11ySuite, contrastByVision, contrastRatio, simulateRgb } from '../lib/a11y.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

test('a11y uses the web accessibility contrast ratio and linear sRGB color vision projections', () => {
  assert.equal(contrastRatio([255, 255, 255], [0, 0, 0]), 21);
  assert.deepEqual(simulateRgb([255, 0, 0], 'protan'), [109, 95, 0]);
  assert.deepEqual(simulateRgb([255, 0, 0], 'deutan'), [163, 144, 0]);
  assert.deepEqual(simulateRgb([255, 0, 0], 'tritan'), [255, 0, 15]);
  const ratios = contrastByVision([215, 0, 0], [255, 255, 255]);
  assert.ok(ratios.normal > 4.5);
  assert.ok(ratios.deutan < 4.5);
});

test('a11y passes the playable fixture and detects a phone-only regression in both locales', async (t) => {
  const browser = await openBrowser();
  t.after(() => browser.close());
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ga-a11y-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const good = path.join(fixtures, 'a11y-good');
  const mutated = path.join(tmp, 'a11y-mutated');
  await cp(good, mutated, { recursive: true });
  await appendFile(path.join(mutated, 'game', 'style.css'),
    await readFile(path.join(fixtures, 'a11y-mutated', 'mutation.css')));

  async function run(dir) {
    const pkg = loadPackage(dir);
    const server = await serve(pkg.root);
    try {
      return await a11ySuite({ browser, pkg, base: server.base });
    } finally {
      await server.close();
    }
  }

  const baseline = await run(good);
  assert.equal(baseline.status, 'PASS', JSON.stringify(baseline));
  assert.equal(baseline.details.rows.length, 12);
  assert.ok(baseline.details.rows.every((row) => row.manualContrast.length === 1));
  t.diagnostic(baseline.summary);

  const regression = await run(mutated);
  assert.equal(regression.status, 'FAIL', JSON.stringify(regression));
  const { findings } = regression.details;
  assert.equal(findings.length, 12);
  assert.ok(findings.every(({ view }) => view === 'phone'));
  for (const lang of ['en', 'zh-CN']) {
    for (const phase of ['opening', 'after-action']) {
      const group = findings.filter((f) => f.lang === lang && f.phase === phase);
      assert.deepEqual(group.map(({ kind }) => kind).sort(), ['contrast', 'text-size', 'touch-target']);
    }
  }
  t.diagnostic(regression.summary);
});
