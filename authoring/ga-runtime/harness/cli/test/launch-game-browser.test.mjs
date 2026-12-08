import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { evaluatePolicy } from '../lib/arena.mjs';
import { loadEnv } from '../lib/env.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';
import { workerBrowser } from './worker-browser.mjs';

const getBrowser = workerBrowser(() => openBrowser('chromium'));

async function launch(t, game, run) {
  const dir = fileURLToPath(new URL(`../../../games/${game}/`, import.meta.url));
  const pkg = loadPackage(dir);
  const browser = await getBrowser();
  const server = await serve(dir);
  t.after(() => server.close());
  await run({ browser, pkg, base: server.base, dir });
}

async function openNativeObjection(t, { browser, pkg, base }, { shortenPresentation = false, ...options }) {
  const context = await browser.newContext(options);
  t.after(() => context.close());
  if (shortenPresentation) {
    await context.addInitScript(() => {
      const schedule = window.setTimeout.bind(window);
      window.setTimeout = (fn, delay, ...args) => schedule(fn, delay >= 1100 ? delay / 10 : delay, ...args);
    });
  }
  const page = await context.newPage();
  await page.goto(`${base}/${pkg.manifest.entry}?seed=1&lang=en&fast=1`);
  await page.waitForFunction(() => window.__GA__?.version === 1);
  await page.locator('#start').click();
  await page.locator('#actGo').click();
  return page;
}

async function passQuestion(page) {
  await page.waitForFunction(() => ['ask', 'decide'].includes(window.__GA__.state().live.phase));
  await page.evaluate(() => {
    const phase = () => window.__GA__.state().live.phase;
    const pass = document.getElementById('passBtn');
    if (phase() === 'ask') pass.click();
    if (phase() !== 'decide') throw new Error('Expected an active question');
    pass.click();
  });
}

test('Objection disables Pass while an objection is armed and re-enables it on the next question', async (t) => {
  await launch(t, 'objection', async (game) => {
    const page = await openNativeObjection(t, game, { viewport: { width: 1280, height: 800 } });
    await passQuestion(page);
    await page.waitForFunction(() => window.__GA__.state().live.phase === 'ask');
    await page.locator('#objBtn').click();
    const armed = await page.evaluate(() => ({
      phase: window.__GA__.state().live.phase, disabled: document.getElementById('passBtn').disabled,
    }));
    assert.deepEqual(armed, { phase: 'armedWait', disabled: true });
    await page.waitForFunction(() => window.__GA__.state().live.patience === 4);
    await page.waitForFunction(() => window.__GA__.state().live.phase === 'ask');
    assert.equal(await page.locator('#passBtn').isEnabled(), true);
  });
});

test('Objection makes a long native verdict readable and closes its browser actions until retry', async (t) => {
  await launch(t, 'objection', async (game) => {
    const page = await openNativeObjection(t, game, {
      viewport: { width: 390, height: 844 }, hasTouch: true, shortenPresentation: true,
    });
    for (let question = 0; question < 30; question++) {
      await page.waitForFunction(() => ['actcard', 'ask', 'decide'].includes(window.__GA__.state().live.phase));
      if (await page.locator('#stage').getAttribute('data-phase') === 'actcard') await page.locator('#actGo').click();
      await passQuestion(page);
    }
    await page.locator('#end.on').waitFor();
    const result = await page.evaluate(() => {
      const api = window.__GA__;
      const card = document.querySelector('#end .card');
      const title = document.getElementById('verdict').getBoundingClientRect();
      const retry = document.getElementById('again').getBoundingClientRect();
      return {
        verdict: document.getElementById('stage').dataset.verdict,
        mistakes: document.querySelectorAll('#mistakes .m').length,
        titleVisible: title.top >= 0 && title.bottom <= innerHeight,
        retryVisible: retry.top >= 0 && retry.bottom <= innerHeight,
        scrollable: card.scrollHeight > card.clientHeight && getComputedStyle(card).overflowY === 'auto',
        status: api.status(), legal: api.legalActions(), acceptsPass: api.step('pass'),
      };
    });
    assert.equal(result.verdict, 'guilty');
    assert.ok(result.mistakes > 10);
    assert.equal(result.titleVisible, true);
    assert.equal(result.retryVisible, true);
    assert.equal(result.scrollable, true);
    assert.equal(result.status, 'lost');
    assert.deepEqual(result.legal, []);
    assert.equal(result.acceptsPass, false);
    const lastMistake = page.locator('#mistakes .m').last();
    await lastMistake.scrollIntoViewIfNeeded();
    assert.ok(await lastMistake.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
    await page.locator('#again').tap();
    assert.equal(await page.evaluate(() => window.__GA__.status()), 'playing');
    assert.equal(await page.locator('#actGo').isVisible(), true);
  });
});

test('Bridge keeps the latest requested locale after a stale translation arrives', { timeout: 30_000 }, async (t) => {
  await launch(t, 'bridge', async ({ browser, pkg, base }) => {
    const { page, context, apiReady, readinessError } = await openGame(browser, pkg, base, {
      lang: 'en', injectAgent: false,
    });
    t.after(() => context.close());
    assert.equal(apiReady, true, readinessError);
    const slot = page.locator('.hotspot').first();
    await slot.click();
    await page.locator('#confirm').waitFor();
    const readLocale = () => page.evaluate(() => ({
      url: new URL(location.href).searchParams.get('lang'),
      html: document.documentElement.lang,
      api: window.GALocale.lang,
      title: document.title,
      goal: document.getElementById('goal').textContent,
      button: document.getElementById('lang').textContent,
      confirmation: document.getElementById('confirm').textContent,
      state: window.__GA__.snapshot(),
    }));
    const before = await readLocale();
    let releaseChinese, markIntercepted;
    const delayed = new Promise((resolve) => { releaseChinese = resolve; });
    const intercepted = new Promise((resolve) => { markIntercepted = resolve; });
    let finishEnglish, finishChinese;
    const english = new Promise((resolve) => { finishEnglish = resolve; });
    const chinese = new Promise((resolve) => { finishChinese = resolve; });
    await page.route('**/i18n/zh-CN.json', async (route) => {
      markIntercepted();
      await delayed;
      await route.continue();
    });
    await page.exposeFunction('recordLocaleCompletion', (code) => {
      if (code === 'zh-CN') finishChinese();
      if (code === 'en') finishEnglish();
    });
    await page.evaluate(() => {
      const locale = window.GALocale;
      const set = locale.set.bind(locale);
      locale.set = async (code) => {
        try { return await set(code); }
        finally { await window.recordLocaleCompletion(code); }
      };
    });
    try {
      await page.locator('#lang').click();
      await intercepted;
      await page.locator('#lang').click();
      await english;
      releaseChinese();
      await chinese;
      assert.deepEqual(await readLocale(), before);
      await page.locator('#lang').click();
      await page.waitForFunction(() => document.getElementById('confirm').textContent.startsWith('木杆'));
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
    } finally {
      releaseChinese();
    }
  });
});

test('Bridge exposes Long Ravine’s edge slot to a DPR-1 phone and displays the remaining coins', async (t) => {
  await launch(t, 'bridge', async ({ browser, pkg, base, dir }) => {
    const env = await loadEnv(dir);
    t.after(() => env.close());
    const { episodes: [{ trace, outcomes }] } = await evaluatePolicy(dir, env, 'informed', [{ seed: 1 }], { keepTrace: true });
    const { page, context, apiReady, readinessError } = await openGame(browser, pkg, base, {
      lang: 'en', viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1, injectAgent: false,
    });
    t.after(() => context.close());
    assert.equal(apiReady, true, readinessError);
    const moves = trace.frames.map(({ envelope }) => envelope.action);
    const edge = trace.frames.findIndex(({ state, envelope }) => state.siteIndex === 3 && envelope.action === 'slot-0');
    assert.ok(edge >= 0);
    const replay = (actions) => page.evaluate(async (actions) => {
      for (const id of actions) {
        if (!window.__GA__.step(id)) throw new Error(`Browser rejected ${id}`);
        await Promise.resolve(); // Let each step reach the normal view notification before the next.
      }
    }, actions);
    await replay(moves.slice(0, edge));
    const slot = page.locator('[data-ga-action="slot-0"]');
    const point = await slot.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return [x + width / 2, y + height / 2];
    });
    assert.ok(point[0] > 0 && point[0] < 390, `Slot centre: ${point}`);
    await page.touchscreen.tap(...point);
    assert.equal(await page.evaluate(() => window.__GA__.snapshot().turn), edge + 1);
    await replay(moves.slice(edge + 1));
    assert.equal(await page.evaluate(() => window.__GA__.status()), 'won');
    const { score, metrics } = outcomes.player;
    assert.equal(score, 92);
    assert.equal(metrics.budgetLeft, 42);
    assert.equal(await page.locator('#end-score').textContent(), 'Coins saved: 42');
  });
});
