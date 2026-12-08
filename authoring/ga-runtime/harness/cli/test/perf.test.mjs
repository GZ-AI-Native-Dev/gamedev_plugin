import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { test } from 'node:test';
import { perfSuite, performanceBudget, performanceTemplate } from '../lib/perf.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { materializeOverBudgetFixture } from './fixtures/perf-over/materialize.mjs';
import { materializeTemplate } from '../../kits/genre-templates/build.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/perf-${name}/`, import.meta.url));
const toMetrics = (row) => Object.fromEntries(row.metrics.map((metric) => [metric.metric, metric]));

async function profile(browser, dir, fields) {
  const pkg = loadPackage(dir);
  Object.assign(pkg.manifest, fields);
  const server = await serve(pkg.root);
  try {
    return await perfSuite({ pkg, browser, base: server.base });
  } finally {
    await server.close();
  }
}

test('budget selection uses the tighter template and dimension targets', () => {
  const ordinary = performanceBudget({ look: { dimension: '3d' } }, 'phone');
  const builder = performanceBudget({ template: 'builder-sandbox', workflow: 'not-builder-route', look: { dimension: '3d' } }, 'phone');
  const room = performanceBudget({ template: 'room-management', look: { dimension: '2.5d' } }, 'laptop');
  const cards = performanceBudget({ template: 'card-roguelite' }, 'phone');
  assert.equal(builder.template, 'builder-sandbox');
  assert.equal(builder.limits.drawCalls, ordinary.limits.drawCalls);
  assert.equal(builder.limits.textureBytes, ordinary.limits.textureBytes);
  assert.ok(builder.limits.gzipBytes < ordinary.limits.gzipBytes);
  assert.equal(room.template, 'room-management');
  assert.equal(room.dimension, '2.5d');
  assert.equal(room.expectRenderer, false);
  assert.equal(cards.template, 'card-roguelite');
  assert.equal(cards.dimension, '2d');
  assert.equal(performanceBudget({ workflow: 'builder-route' }, 'phone').template, null);
  assert.equal(performanceBudget({ engine: '3d' }, 'laptop').expectRenderer, true);
});

test('materialized template rule data selects its budget without a workflow guess', async (t) => {
  const work = await mkdtemp(path.join(os.tmpdir(), 'ga-perf-template-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const pkg = loadPackage(materializeTemplate('room-management', path.join(work, 'room-management')));
  const id = await performanceTemplate(pkg);
  assert.equal(id, 'room-management');
  assert.equal(performanceBudget({ ...pkg.manifest, workflow: 'builder-route' }, 'phone', id).template, id);
  assert.equal(await performanceTemplate(loadPackage(fixture('fast'))), undefined);
});

test('profiles a cold opening and trusted play on laptop and phone', { timeout: 120_000 }, async (t) => {
  const browser = await openBrowser();
  function report(t, result) {
    for (const [name, row] of Object.entries(result.details.profiles)) {
      const measurements = row.metrics.map(({ metric, value }) =>
        `${metric}=${value === null ? 'pending' : Math.round(value * 10) / 10}`).join(' ');
      t.diagnostic(`${name} ${row.status} ${measurements}`);
    }
  }
  t.after(() => browser.close());

  await t.test('small canvas fixture meets both profiles and counts actual opening responses', async () => {
    const result = await profile(browser, fixture('fast'));
    report(t, result);
    assert.equal(result.status, 'PASS', result.summary);
    const { laptop, phone } = result.details.profiles;
    assert.equal(laptop.profile.cpuRate, 1);
    assert.equal(phone.profile.cpuRate, 4);
    assert.equal(phone.profile.viewport.width, 390);
    for (const row of [laptop, phone]) {
      const metrics = toMetrics(row);
      assert.deepEqual(row.inputs, ['signal']);
      assert.equal(row.evidence.inputChangedState, true);
      assert.ok(row.evidence.opening.firstFrameMs >= row.evidence.opening.playMarkMs);
      assert.ok(row.evidence.idle.samples >= 72);
      assert.ok(row.evidence.play.samples >= 72);
      assert.equal(metrics.drawCalls, undefined);
      assert.equal(row.evidence.openingBytes.resourceCount, 3);
      assert.deepEqual(row.evidence.openingBytes.missing, []);
      assert.ok(row.evidence.openingBytes.heaviest.every(({ file }) => !file.endsWith('later.txt')));
      const js = await readFile(path.join(fixture('fast'), 'game/play.js'));
      const actual = row.evidence.openingBytes.heaviest.find(({ file }) => file.endsWith('/play.js'));
      assert.equal(metrics.jsBytes.value, js.length);
      assert.equal(actual.deliveredBytes, js.length);
      assert.equal(actual.gzipBytes, gzipSync(js, { level: 6 }).length);
      assert.equal(actual.brotliBytes, brotliCompressSync(js, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length);
      const image = await readFile(path.join(fixture('fast'), 'game/buoy.svg'));
      assert.equal(metrics.assetBytes.value, image.length);
      assert.ok(metrics.brotliBytes.value < row.evidence.openingBytes.totals.rawBytes);
    }
  });

  await t.test('a missing live route and 3D counters yield pending evidence', async (t) => {
    const result = await profile(browser, fixture('fast'), {
      look: { dimension: '3d' }, perf: { actions: ['unavailable'] },
    });
    report(t, result);
    assert.equal(result.status, 'NOT_RUN', result.summary);
    for (const row of Object.values(result.details.profiles)) {
      const metrics = toMetrics(row);
      assert.equal(metrics.idleP95Ms.status, 'PASS');
      assert.equal(metrics.playP95Ms.status, 'NOT_RUN');
      assert.equal(metrics.drawCalls.status, 'NOT_RUN');
      assert.deepEqual(row.inputs, []);
      assert.match(row.errors[0], /live control/);
    }
  });

  await t.test('slow WebGL fixture breaches download, play and real renderer budgets', async (t) => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), 'ga-perf-over-'));
    t.after(() => rm(scratch, { recursive: true, force: true }));
    await materializeOverBudgetFixture(scratch);
    const MiB = 1024 ** 2;
    const result = await profile(browser, scratch);
    report(t, result);
    assert.equal(result.status, 'FAIL', result.summary);
    assert.match(result.summary, /opening download/);
    const { laptop, phone } = result.details.profiles;
    assert.equal(toMetrics(laptop).firstFrameMs.status, 'FAIL');
    for (const row of [laptop, phone]) {
      assert.deepEqual(row.inputs, ['storm'], JSON.stringify(row));
      assert.equal(row.evidence.inputChangedState, true);
      assert.deepEqual(row.evidence.openingBytes.missing, []);
      assert.ok(row.evidence.opening.playMarkMs > row.evidence.opening.paintMs);
      const metrics = toMetrics(row);
      for (const name of ['gzipBytes', 'brotliBytes', 'jsBytes', 'playP95Ms', 'drawCalls', 'instances']) {
        assert.equal(metrics[name].status, 'FAIL', `${name}: ${JSON.stringify(row)}`);
        assert.ok(metrics[name].fix);
      }
      assert.equal(metrics.drawCalls.value, 420);
      assert.equal(metrics.instances.value, 10_500);
      assert.equal(metrics.textureBytes.value, 80 * MiB);
    }
    assert.equal(toMetrics(laptop).textureBytes.status, 'PASS');
    assert.equal(toMetrics(phone).textureBytes.status, 'FAIL');
    assert.equal(toMetrics(phone).assetBytes.status, 'FAIL');
  });
});
