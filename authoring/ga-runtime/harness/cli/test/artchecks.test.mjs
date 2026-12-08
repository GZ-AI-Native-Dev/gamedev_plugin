import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { artLiveChecks, artScreenshotChecks, compareArtImages, evaluateArtFrames, measureArtFrame } from '../lib/artchecks.mjs';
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

async function drawStripes(file, colors, stripeWidth) {
  const page = await browser.newPage();
  try {
    const type = file.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
    const base64 = await page.evaluate(({ colors, stripeWidth, type }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      for (let x = 0; x < canvas.width; x += stripeWidth) {
        ctx.fillStyle = colors[(x / stripeWidth) % colors.length];
        ctx.fillRect(x, 0, stripeWidth, canvas.height);
      }
      return canvas.toDataURL(type, 0.95).split(',')[1];
    }, { colors, stripeWidth, type });
    await writeFile(file, Buffer.from(base64, 'base64'));
    return file;
  } finally {
    await page.close();
  }
}

test('A13 gates colourfulness and A14 measures detail independently', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-art-comparison-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const board = await drawStripes(path.join(dir, 'board.png'), ['#f00', '#00f'], 8);
  const vivid = await drawStripes(path.join(dir, 'vivid.png'), ['#ff0', '#00f'], 8);
  const greyscale = await drawStripes(path.join(dir, 'greyscale.png'), ['#222', '#ddd'], 8);
  const muted = await drawStripes(path.join(dir, 'muted.png'), ['#805050'], 640);

  const healthy = await compareArtImages(browser, [board], [vivid]);
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.equal(healthy.details.shots[0].A13.status, 'PASS');
  assert.equal(healthy.details.shots[0].A14.meetsDetailTarget, true);

  const bad = await compareArtImages(browser, [board], [greyscale, muted]);
  assert.equal(bad.status, 'FAIL', bad.summary);
  assert.deepEqual(bad.details.failures, [greyscale, muted]);
  assert.deepEqual(bad.details.shots.map(({ A13, A14 }) =>
    [A13.status, A13.meetsChromaticShareTarget, A14.meetsDetailTarget]), [
    ['FAIL', false, true],
    ['FAIL', true, false],
  ]);
});

async function sample(mode) {
  const context = await browser.newContext({ viewport: { width: 480, height: 360 }, deviceScaleFactor: 2 });
  try {
    const page = await context.newPage();
    await page.goto(`${server.base}/game/index.html?mode=${mode}&seed=1001`);
    const frame = { id: mode, ...await measureArtFrame(page) };
    return { frame, checks: evaluateArtFrames([frame]).details.checks };
  } finally {
    await context.close();
  }
}

test('A1 rejects CSS-stretched backing pixels and passes actual device-pixel backing dimensions', async (t) => {
  const [{ frame: low, checks: thin }, { frame: full, checks: native }] = await Promise.all([sample('low'), sample('full')]);
  assert.equal(thin.A1.status, 'FAIL');
  assert.equal(thin.A1.problems[0].name, '#stage');
  assert.equal(low.canvases.find(({ name }) => name === '#stage').widthRatio, 0.25);
  assert.equal(low.canvases.find(({ name }) => name === '#stage').heightRatio, 0.25);
  assert.equal(native.A1.status, 'PASS');
  assert.deepEqual(full.canvases.map(({ name, widthRatio, heightRatio }) => [name, widthRatio, heightRatio]), [
    ['#stage', 1, 1], ['#effects', 1, 1],
  ]);
  assert.equal(native.A2.status, 'PASS');
  assert.equal(native.A8.status, 'PASS');
  assert.equal(native.A9.status, 'PASS');
  t.diagnostic(`DPR ${full.dpr}; stage backing ratios low 0.25 × 0.25, native 1 × 1`);
});

test('A2 counts fitted letterbox area, A8 rejects a static stage and A9 unions overlapping content', async (t) => {
  const [letterbox, still, empty] = await Promise.all([sample('letterbox'), sample('static'), sample('empty')]);
  assert.equal(letterbox.checks.A2.status, 'FAIL');
  assert.equal(letterbox.frame.outsideShare, 1 / 3);
  assert.equal(still.checks.A8.status, 'FAIL');
  assert.equal(still.frame.motion.movingShare, 0);
  assert.equal(still.frame.motion.movingCells, 0);
  assert.ok(still.frame.motion.intervalMs >= 500);
  assert.equal(empty.checks.A9.status, 'FAIL');
  assert.equal(empty.frame.panels.find(({ name }) => name === '#controls').contentShare, 0.4);
  t.diagnostic(`outside share ${letterbox.frame.outsideShare}; static moving share 0; overlapping panel content share 0.4`);
});

test('fixed renderer needs a visible shared world and art-stage wrapper', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 200 } });
  try {
    const page = await context.newPage();
    await page.setContent(`<style>
      body { margin: 0; }
      canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; }
    </style>
    <main id="world" data-ga-world data-ga-art-stage>
      <canvas id="stage" width="320" height="200"></canvas>
    </main>`);
    const wrapper = page.locator('[data-ga-world][data-ga-art-stage]');
    assert.equal(await wrapper.evaluate((el) => el.getBoundingClientRect().height), 0);
    assert.equal((await measureArtFrame(page)).stage, '#stage');

    await page.addStyleTag({ content: 'html,body{min-height:100dvh} main{position:fixed;inset:0}' });
    assert.deepEqual(await wrapper.boundingBox(), { x: 0, y: 0, width: 320, height: 200 });
    assert.equal((await measureArtFrame(page)).stage, '#world');
  } finally {
    await context.close();
  }
});

test('artLiveChecks replays lighting phases and includes the staging gates', async (t) => {
  const ctx = { browser, pkg: loadPackage(fixture), base: server.base };
  const report = await artLiveChecks(ctx);
  assert.equal(report.status, 'PASS', report.summary);
  assert.deepEqual(report.details.frames.map(({ phase }) => phase), ['lit', 'dim']);
  assert.deepEqual(Object.values(report.details.staging.details.checks).map(({ status }) => status), ['PASS', 'PASS', 'PASS']);
  const [pair] = report.details.A7.pairs;
  assert.equal(report.details.A7.pairs.length, 1);
  assert.equal(pair.ratio, 0);
  assert.equal(pair.meetsRetentionTarget, false);
  assert.equal(pair.meetsLightTarget, false);
  t.diagnostic(`phase retention ${pair.ratio}; dark perceptual lightness L p98 ${pair.darkLightP98}`);
  const screenshots = await artScreenshotChecks(ctx);
  assert.equal(screenshots.status, 'NOT_RUN');
  assert.match(screenshots.details.referenceSelection, /PNG and JPEG files directly under design\/refs/);
  assert.deepEqual(screenshots.details.board, []);
});

test('artScreenshotChecks reads the package board, palette and latest round; A5 and A14 remain diagnostic', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-art-checks-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const pkg = { path: (...segments) => path.join(dir, ...segments) };
  await Promise.all([mkdir(pkg.path('design/refs'), { recursive: true }), mkdir(pkg.path('qa/art/r02'), { recursive: true })]);
  const board = pkg.path('design/refs/board.jpg');
  const file = 'qa/art/r02/bicolor.png';
  await drawStripes(board, ['#f00', '#00f'], 16);
  await drawStripes(pkg.path(file), ['#f00', '#00f'], 320);
  await Promise.all([
    writeFile(pkg.path('design/art.md'), '# Art\n\n- **Palette:** scarlet `#F00`,\n  gray `#aaa`.\n- Border: `#0f0`.'),
    writeFile(pkg.path('qa/art/ROUND_01.md'), 'Older round'),
    writeFile(pkg.path('qa/art/ROUND_02.md'), 'Latest round'),
    writeFile(pkg.path('qa/art/r02/metrics.json'), JSON.stringify({ shots: [{ file }] })),
  ]);
  const report = await artScreenshotChecks({ browser, pkg });
  assert.equal(report.status, 'PASS', report.summary);
  const [shot] = report.details.shots;
  assert.deepEqual(report.details.board.map(({ file }) => file), [board]);
  assert.equal(shot.file, pkg.path(file));
  assert.deepEqual(report.details.palette, ['f00', 'aaa']);
  assert.equal(shot.offPaletteShare, 0.5);
  assert.equal(shot.A5.meetsOffPaletteTarget, false);
  assert.equal(shot.A14.meetsDetailTarget, false);
});
