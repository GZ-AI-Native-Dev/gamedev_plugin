import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { anim } from '../lib/anim.mjs';
import { notext } from '../lib/notext.mjs';
import { record } from '../lib/record.mjs';
import { BROWSER_READY_MS, launchBrowser, loadPackage, serve } from '../lib/runtime.mjs';
import { workerBrowser } from './worker-browser.mjs';

const getBrowser = workerBrowser();

async function fixture(t, name, edit) {
  const root = await mkdtemp(path.join(tmpdir(), 'ga-browser-readiness-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL(`fixtures/${name}/`, import.meta.url), root, { recursive: true });
  const entry = path.join(root, 'game/index.html');
  if (edit) await writeFile(entry, edit(await readFile(entry, 'utf8')));
  const server = await serve(root);
  t.after(() => server.close());
  return { pkg: loadPackage(root), base: server.base };
}

test('WebGL declarations select the full desktop browser and an unavailable channel never produces browser evidence', async (t) => {
  const manifest = { look: { dimension: '3d' } };
  const launch = await launchBrowser(undefined, { manifest });
  assert.equal(launch.channel, 'chrome');
  if (launch.browser) {
    try {
      const page = await launch.browser.newPage();
      const rendered = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return null;
        gl.clearColor(1, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const pixel = new Uint8Array(4);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        return { pixel: Array.from(pixel), renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) };
      });
      assert.deepEqual(rendered?.pixel, [255, 0, 0, 255]);
      t.diagnostic(`chrome ${launch.browser.version()} WebGL2 RGBA: ${rendered.pixel.join(', ')} (${rendered.renderer})`);
    } finally {
      await launch.browser.close();
    }
  } else {
    assert.equal(launch.gateStatus, 'NOT_RUN');
    assert.match(launch.message, /Install Google Chrome/);
    t.diagnostic(launch.message);
  }
  const missingChannel = 'ga-test-unavailable-chrome-channel';
  await assert.rejects(record({ pkg: { manifest } }, { channel: missingChannel }),
    { name: 'Error', gateStatus: 'NOT_RUN', channel: missingChannel, message: /Install Google Chrome/ });
});

test('virtual animation excludes CSS transitions and live timing rejects sustained slow frames', async (t) => {
  const browser = await getBrowser();
  const ctx = await fixture(t, 'anim-good', (html) => html
    .replace('data-variant="good"', 'data-variant="timing-fixture"')
    .replace('button:focus-visible', 'canvas { transition: opacity 2s; }\n  button:focus-visible'));
  await cp(new URL('../../skills/ga-animation/kit/', import.meta.url), ctx.pkg.path('game/animation'), { recursive: true });
  await cp(new URL('../../skills/ga-build/kit/life/', import.meta.url), ctx.pkg.path('game/life'), { recursive: true });
  ctx.pkg.manifest.anim.cases.length = 1;
  const virtualDurations = [];
  for (const slowFrames of [false, true]) {
    ctx.browser = { async newContext(options) {
      const context = await browser.newContext(options);
      if (options?.deviceScaleFactor === 1) {
        context.on('page', (page) => {
          const screenshot = page.screenshot.bind(page);
          let measuredDuration = false;
          page.screenshot = async (options) => {
            if (!measuredDuration) {
              measuredDuration = true;
              virtualDurations.push(await page.locator('canvas').evaluate((el) => getComputedStyle(el).transitionDuration));
            }
            return screenshot(options);
          };
        });
      } else if (options?.reducedMotion === 'no-preference') {
        await context.addInitScript((slowFrames) => {
          function burn(ms) {
            const end = performance.now() + ms;
            while (performance.now() < end) { /* simulate presentation work */ }
          }
          window.addEventListener('pointerdown', (event) => {
            if (event.isTrusted) burn(180);
          }, { once: true });
          if (slowFrames) window.addEventListener('pointerdown', () => {
            const stop = performance.now() + 900;
            function loop() {
              burn(42);
              if (performance.now() < stop) requestAnimationFrame(loop);
            }
            requestAnimationFrame(loop);
          });
        }, slowFrames);
      }
      return context;
    } };
    const report = await anim(ctx);
    const evidence = report.details.evidence[0];
    assert.equal(report.details.timingWarmupGestures, 1);
    assert.equal(report.details.timingMs, 900);
    assert.deepEqual(report.details.budget, { p95Ms: 22, maxGapMs: 100, minFrames: 24 });
    assert.equal(report.status, slowFrames ? 'FAIL' : 'PASS', report.summary);
    assert.deepEqual(evidence.problems, slowFrames ? ['live frame-time budget exceeded'] : []);
    if (slowFrames) assert.ok(evidence.perf.p95Ms >= 42);
    t.diagnostic(`${slowFrames ? 'sustained rendering stalls' : 'one-time gesture stall'}: ${report.status} ${JSON.stringify(evidence.perf)}`);
  }
  // Both pages in both motion settings must suppress CSS transitions in each run.
  assert.deepEqual(virtualDurations, Array(8).fill('0s'));
});

test('no-text captures share the readiness deadline and missing screenshot evidence fails', async (t) => {
  const browser = await getBrowser();
  const ctx = await fixture(t, 'nt-good');
  for (const captureTimesOut of [false, true]) {
    let clipped = 0;
    ctx.browser = {
      newPage: (...args) => browser.newPage(...args),
      async newContext(options) {
        const context = await browser.newContext(options);
        context.on('page', (page) => {
          const screenshot = page.screenshot.bind(page);
          page.screenshot = (opts) => {
            assert.equal(opts.timeout, BROWSER_READY_MS);
            if (!opts.clip) return screenshot(opts);
            clipped++;
            if (!captureTimesOut) return screenshot(opts);
            // Exercise the clipped capture's timeout result without sleeping through the deadline.
            return Promise.reject(Object.assign(new Error('test screenshot timeout'), { name: 'TimeoutError' }));
          };
        });
        return context;
      },
    };
    const report = await notext(ctx);
    assert.ok(clipped > 0, report.summary);
    assert.equal(report.status, captureTimesOut ? 'FAIL' : 'PASS', report.summary);
    if (captureTimesOut) assert.equal(report.details.screenshotTimeoutMs, BROWSER_READY_MS);
    t.diagnostic(`${captureTimesOut ? 'missing capture' : 'rendered frames'}: ${report.status} ${report.summary}`);
  }
  const blank = await fixture(t, 'nt-good', (html) => html.replace('</style>', 'body > * { opacity: 0 !important; }</style>'));
  const report = await notext({ ...blank, browser });
  assert.equal(report.status, 'FAIL', report.summary);
  assert.equal(report.details.checks.response.status, 'FAIL');
  assert.equal(report.details.checks.endings.status, 'FAIL');
  t.diagnostic(`blank render with a working rules API: ${report.status} ${report.summary}`);
});
