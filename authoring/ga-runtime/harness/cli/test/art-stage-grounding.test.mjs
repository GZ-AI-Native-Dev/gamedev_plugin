import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { evaluateArtFrames, measureArtFrame } from '../lib/artchecks.mjs';
import { artStagingChecks } from '../lib/artstaging.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixture = fileURLToPath(new URL('./fixtures/art-checks/', import.meta.url));
const abstractBoard = `<!doctype html>
  <div data-ga-world><canvas width="320" height="160"></canvas></div>
  <button data-ga-action="advance">Move marker</button>
  <button data-ga-action="idle">Wait</button>
  <script>
    const paint = document.querySelector('canvas').getContext('2d');
    let step = 0;
    function draw() {
      paint.fillStyle = '#202833';
      paint.fillRect(0, 0, 320, 160);
      paint.fillStyle = '#fcd66f';
      paint.fillRect(step ? 160 : 80, 48, 24, 24);
    }
    window.__GA__ = {
      version: 1,
      reset() { step = 0; draw(); },
      state: () => ({ step }),
      status: () => step ? 'won' : 'playing',
      progress: () => step,
      legalActions: () => step ? [] : [{ id: 'advance' }, { id: 'idle', idle: true }],
      step(action) {
        if ((action.id || action) !== 'advance') return;
        step = 1;
        draw();
      },
      snapshot: () => ({ step }),
      restore(snapshot) { step = snapshot.step; draw(); },
      actionTags: () => [],
    };
    window.__GA_LIFE__ = () => ({ actors: [{
      id: 'marker', x: (step ? 160 : 80) + 12, y: 48, height: 24,
      revision: step, action: step ? 'advance' : null, state: step ? 'react' : 'idle',
    }] });
    document.querySelector('[data-ga-action="advance"]').onclick = () => window.__GA__.step('advance');
    draw();
  </script>`;
let browser, server;

before(async () => {
  browser = await openBrowser();
  server = await serve(fixture);
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function staging(declaration, mutation) {
  const pkg = loadPackage(fixture);
  pkg.manifest.platforms = ['desktop'];
  if (declaration === undefined) delete pkg.manifest.art.staging;
  else pkg.manifest.art.staging = declaration;
  return artStagingChecks({
    pkg,
    base: server.base,
    browser: { async newContext(options) {
      const context = await browser.newContext(options);
      if (mutation === 'abstract') {
        await context.route('**/game/index.html*', (route) =>
          route.fulfill({ contentType: 'text/html', body: abstractBoard }));
      } else {
        await context.addInitScript((mode) => { window.fixtureStaging = mode; }, mutation);
      }
      return context;
    } },
  });
}

test('A16 requires either staging cases or an explicit inapplicability reason', async () => {
  const missing = await staging();
  assert.equal(missing.status, 'NOT_RUN');
  const { A16 } = missing.details.checks;
  assert.equal(A16.status, 'NOT_RUN');
  assert.match(A16.unavailable[0].reason, /art\.staging\.cases.*art\.staging\.grounding.*not-applicable/);
  assert.ok(missing.summary.includes(A16.unavailable[0].reason));

  const reason = 'The board moves a square marker and has no actors standing on a surface.';
  const optedOut = await staging({ grounding: 'not-applicable', reason }, 'abstract');
  assert.equal(optedOut.status, 'PASS', optedOut.summary);
  assert.equal(optedOut.details.checks.A16.status, 'NOT_APPLICABLE');
  assert.equal(optedOut.details.checks.A16.reason, reason);
  assert.equal(optedOut.details.checks.A15.status, 'PASS');
  assert.equal(optedOut.details.checks.A17.status, 'PASS');

  const bad = await staging({ grounding: 'not-applicable', reason, cases: [] });
  assert.equal(bad.status, 'FAIL');
  assert.match(bad.summary, /one-line reason and no cases/);
  assert.equal((await staging({ grounding: 'not-applicable', reason: '   ' })).status, 'FAIL');
  assert.equal((await staging({ grounding: 'not-applicable', reason: 'Two\nlines' })).status, 'FAIL');
});

test('A16 still fails a declared actor floating off its supporting surface', async (t) => {
  const bad = await staging(loadPackage(fixture).manifest.art.staging, 'float');
  const { A16 } = bad.details.checks;
  assert.equal(bad.status, 'FAIL');
  assert.equal(A16.status, 'FAIL');
  assert.ok(A16.problems.some(({ issue, distance, threshold }) =>
    issue.includes('contact separates') && distance > threshold));
  t.diagnostic(`contact gap ${A16.problems[0].distance}px, limit ${A16.problems[0].threshold}px`);
});

test('A1 samples stage canvases and still catches blurry stage backing pixels', async (t) => {
  const context = await browser.newContext({ viewport: { width: 480, height: 360 }, deviceScaleFactor: 2 });
  try {
    const page = await context.newPage();
    await page.setContent(`<style>
      body { margin: 0; }
      main, #world, #effects { position: absolute; inset: 0; width: 480px; height: 360px; }
      #portrait { position: absolute; width: 24px; height: 24px; }
    </style>
    <main data-ga-art-stage>
      <canvas id="world" width="960" height="720"></canvas>
      <canvas id="effects" width="960" height="720"></canvas>
      <canvas id="portrait" width="24" height="24"></canvas>
    </main>`);
    await page.evaluate(() => {
      for (const canvas of document.querySelectorAll('canvas')) {
        const ctx = canvas.getContext('2d');
        ctx.fillRect(0, 0, canvas.width / 2, canvas.height / 2);
      }
    });
    const check = (frame) => evaluateArtFrames([{ id: 'dpr2', ...frame }]).details.checks.A1;
    const crisp = await measureArtFrame(page);
    assert.equal(crisp.canvases.find(({ name }) => name === '#portrait').widthRatio, 0.5);
    assert.deepEqual(crisp.stageCanvases.map(({ name }) => name), ['#world', '#effects']);
    assert.equal(check(crisp).status, 'PASS');

    await page.locator('#world').evaluate((canvas) => {
      canvas.width = 240;
      canvas.height = 180;
      canvas.getContext('2d').fillRect(0, 0, 120, 90);
    });
    await page.locator('main').evaluate((wrapper) => wrapper.removeAttribute('data-ga-art-stage'));
    const blurry = check(await measureArtFrame(page));
    assert.equal(blurry.status, 'FAIL');
    assert.deepEqual(blurry.problems.map(({ name, widthRatio, heightRatio }) => [name, widthRatio, heightRatio]),
      [['#world', 0.25, 0.25]]);

    await page.locator('#effects').evaluate((canvas) => { canvas.dataset.gaArtStage = ''; });
    const declared = await measureArtFrame(page);
    assert.deepEqual(declared.stageCanvases.map(({ name }) => name), ['#effects']);
    assert.equal(check(declared).status, 'PASS');
    t.diagnostic('DPR 2: portrait 0.5 accepted beside a native stage, stage 0.25 rejected');
  } finally {
    await context.close();
  }
});
