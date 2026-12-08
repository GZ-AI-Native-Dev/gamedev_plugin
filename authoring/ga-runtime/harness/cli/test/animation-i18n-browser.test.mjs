import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { anim } from '../lib/anim.mjs';
import { i18nSuite } from '../lib/i18n.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser?.close(); });

async function fixture(t, name, edit) {
  const root = await mkdtemp(path.join(tmpdir(), 'ga-browser-diagnostics-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL(`fixtures/${name}/`, import.meta.url), root, { recursive: true });
  const entry = path.join(root, 'game/index.html');
  await writeFile(entry, await edit(await readFile(entry, 'utf8'), root));
  const server = await serve(root);
  t.after(() => server.close());
  return { pkg: loadPackage(root), browser, base: server.base };
}

test('animation passes a one-time first-click stall and catches a recurring stall', async (t) => {
  for (const once of [true, false]) {
    const ctx = await fixture(t, 'anim-good', async (html, root) => {
      await cp(new URL('../../skills/ga-animation/kit/', import.meta.url), path.join(root, 'game/animation'), { recursive: true });
      await cp(new URL('../../skills/ga-build/kit/life/', import.meta.url), path.join(root, 'game/life'), { recursive: true });
      return html.replace('data-variant="good"', 'data-variant="timing-fixture"');
    });
    ctx.pkg.manifest.anim.cases.length = 1;
    ctx.browser = { async newContext(options) {
      const context = await browser.newContext(options);
      if (options?.reducedMotion === 'no-preference' && options.deviceScaleFactor === undefined) {
        await context.addInitScript((once) => {
          document.addEventListener('click', () => {
            const end = performance.now() + 400;
            while (performance.now() < end) { /* simulate a main-thread initialization cost */ }
          }, { capture: true, once });
        }, once);
      }
      return context;
    } };
    const report = await anim(ctx);
    const row = report.details.evidence[0];
    t.diagnostic(`${once ? 'first click' : 'every click'}: ${report.status} ${JSON.stringify(row.timingTrials)}`);
    assert.deepEqual(report.details.budget, { p95Ms: 22, maxGapMs: 100, minFrames: 24 });
    assert.equal(report.status, once ? 'PASS' : 'FAIL', report.summary);
    assert.deepEqual(row.problems, once ? [] : ['live frame-time budget exceeded']);
    if (once) assert.ok(row.perf.maxGapMs <= 100);
    else assert.ok(row.timingTrials.every(({ maxGapMs }) => maxGapMs >= 400));
  }
});

test('i18n counts pointer-transparent labels and diagnoses cover and blocked controls', async (t) => {
  for (const cover of [false, true]) {
    const ctx = await fixture(t, 'i18n-good', () => `<!doctype html><meta charset="utf-8">
      <style>
        canvas { position: fixed; inset: 0; width: 100%; height: 100%; background: ivory; }
        #label, #panel, #shield, button { position: fixed; }
        #label { top: 32px; left: 16px; font: 24px monospace; pointer-events: none; }
        #panel { top: 32px; left: 16px; width: 55px; height: 32px; background: tan; pointer-events: none; }
        button, #shield { top: 120px; left: 16px; width: 80px; height: 40px; }
      </style>
      <canvas></canvas><span id="label"></span><button data-ga-action="finish" aria-label="Finish"></button>
      ${cover ? '<div id="panel"></div><div id="shield"></div>' : ''}
      <script>
        const lang = new URLSearchParams(location.search).get('lang') ?? 'zh-CN';
        document.documentElement.lang = lang;
        document.querySelector('#label').textContent = lang === 'en' ? 'Flight desk' : '飞行指挥台';
        let finished = false;
        window.__GA__ = { version: 1, reset() { finished = false; },
          step() { finished = true; }, status: () => finished ? 'won' : 'playing',
          legalActions: () => finished ? [] : [{ id: 'finish', idle: true }],
          state: () => ({ finished }), phase: () => 'flight' };
      </script>`);
    const report = await i18nSuite(ctx);
    const opening = report.details.samples['1001/informed/phone/en'].shots[0];
    t.diagnostic(`${cover ? 'covered' : 'exposed'}: ${report.status} ${report.summary}`);
    if (cover) {
      assert.equal(report.status, 'FAIL');
      assert.ok(opening.occlusions.some(({ subject, covering }) => subject === '#label' && covering === '#panel'));
      assert.deepEqual(opening.blocked, ['finish']);
    } else {
      assert.equal(report.status, 'PASS', report.summary);
      assert.deepEqual(opening.occlusions, []);
      assert.deepEqual(opening.blocked, []);
    }
  }
});
