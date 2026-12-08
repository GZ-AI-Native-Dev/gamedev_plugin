import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildBrowserKernel } from '../../agent-api/js/build-browser-kernel.mjs';
import { stateHash } from '../../agent-api/js/env-runtime.mjs';
import { loadEnv } from '../lib/env.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';

const market = new URL('fixtures/env-market/', import.meta.url);
const objection = new URL('../../../games/objection/', import.meta.url).pathname;
const glider = new URL('../../../games/glider/', import.meta.url).pathname;
const museum = 'museum-loading-bay';
const seeds = [401209, 470025, 404242, 410804, 401801, 417864, 495897, 494327];

function nodeTrace(env, descriptor) {
  let view = env.reset(descriptor);
  const initial = env.hash();
  const actions = [];
  while (view.active.length && actions.length < env.manifest.playtest.maxSteps) {
    const action = view.legal[actions.length % view.legal.length].id;
    actions.push(action);
    view = env.step({ seat: view.seat, action });
  }
  assert.notEqual(view.status, 'playing', JSON.stringify(descriptor));
  return { initial, actions, final: env.hash(), status: view.status };
}

async function browserTrace(page, descriptor, actions) {
  return page.evaluate(({ descriptor, actions }) => {
    const api = window.__GA__;
    const hash = () => window.__GA_AGENTS__.hash(api.state());
    api.reset(descriptor);
    const initial = hash();
    for (const id of actions) {
      if (!api.step(id)) throw new Error('Browser rejected ' + id);
    }
    return { initial, final: hash(), status: api.status() };
  }, { descriptor, actions });
}

async function withGame(browser, dir, run) {
  const pkg = loadPackage(dir);
  const server = await serve(dir);
  try {
    const session = await openGame(browser, pkg, server.base, { seed: 17, lang: 'en' });
    try {
      assert.equal(session.agentReady, true, session.readinessError);
      const env = await loadEnv(dir);
      try {
        await run(session.page, env);
        assert.deepEqual(session.errors, []);
      } finally {
        env.close();
      }
    } finally {
      await session.context.close();
    }
  } finally {
    await server.close();
  }
}

test('public browser reset matches Node for held-out tasks and preserves the Museum start', async (t) => {
  const browser = await openBrowser('chromium');
  t.after(() => browser.close());
  const fixture = await mkdtemp(path.join(tmpdir(), 'ga-browser-tasks-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  await cp(market, fixture, { recursive: true });
  const marketManifest = loadPackage(fixture).manifest;
  await writeFile(path.join(fixture, 'game/ga-kernel.js'), await buildBrowserKernel(marketManifest));

  for (const dir of [fixture, objection]) {
    const { id } = loadPackage(dir).manifest;
    await t.test(id + ' step-0 and terminal hashes', async (inner) => {
      await withGame(browser, dir, async (page, env) => {
        for (const [i, seed] of seeds.entries()) {
          const { scenarios, difficulties } = env.manifest.env.tasks;
          const descriptor = {
            seed, split: 'heldout', difficulty: difficulties[i % difficulties.length],
            scenario: scenarios[Math.floor(i / difficulties.length) % scenarios.length],
          };
          const { actions, ...expected } = nodeTrace(env, descriptor);
          assert.deepEqual(await browserTrace(page, descriptor, actions), expected, JSON.stringify(descriptor));
        }
        const { actions, ...numeric } = nodeTrace(env, 17);
        assert.deepEqual(await browserTrace(page, 17, actions), numeric);
        await assert.rejects(browserTrace(page, { seed: 17, split: 'heldout', difficulty: 1 }, []),
          /Seed is outside split heldout/);
        const state = await page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state()));
        assert.equal(state, numeric.final);
      });
      inner.diagnostic(`${seeds.length} held-out tasks and one numeric reset reached matching terminal hashes`);
    });
  }

  await t.test('the Call to order button keeps an explicit task in a clean profile', async (inner) => {
    await withGame(browser, objection, async (page, env) => {
      const descriptor = { seed: seeds[0], split: 'heldout', difficulty: 1, scenario: museum };
      env.reset(descriptor);
      const initial = env.hash();
      const clickAndCheck = async (id) => {
        await page.locator(id).click();
        const state = await page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state()));
        assert.equal(state, initial);
        assert.equal(await page.locator('#caseTitle').textContent(), 'The Empty Trolley');
      };
      assert.deepEqual(await page.evaluate(() => ({
        progress: localStorage.getItem('objection.receipt-completed'),
        museumLocked: document.querySelectorAll('.docket-entry')[1].disabled,
      })), { progress: null, museumLocked: true });
      assert.equal((await browserTrace(page, descriptor, [])).initial, initial);
      await clickAndCheck('#start');
      await clickAndCheck('#actGo');
      env.step({ action: 'pass' });
      await page.locator('#passBtn').click();
      assert.equal(await page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state())), env.hash());
      await page.evaluate(() => window.__GA__.reset(17));
      assert.equal(await page.locator('.docket-entry').nth(1).isDisabled(), true);
      await page.locator('#start').click();
      assert.match(await page.locator('#caseTitle').textContent(), /Receipt/i);
      inner.diagnostic(`Museum step-0 hash ${initial} survived both visible start controls`);
    });
  });

  await t.test('Glide Home preserves an early explicit reset when the view loads', async () => {
    const server = await serve(glider);
    const context = await browser.newContext();
    const env = await loadEnv(glider);
    try {
      const page = await context.newPage();
      let releaseLocale;
      const localeReady = new Promise((resolve) => { releaseLocale = resolve; });
      await page.route('**/i18n/en.json', async (route) => {
        await localeReady;
        await route.continue();
      });
      try {
        await page.goto(server.base + '/game/index.html?lang=en&fast=1&seed=17', { waitUntil: 'commit' });
        await page.waitForFunction(() => window.__GA__?.version === 1);
        assert.equal(await page.evaluate(() => typeof window.__GA_LIFE__), 'undefined');
        const descriptor = { seed: seeds[0], split: 'heldout', difficulty: 3 };
        env.reset(descriptor);
        const initial = await page.evaluate((task) => {
          window.__GA__.reset(task);
          return window.__GA__.state();
        }, descriptor);
        assert.equal(stateHash(initial), env.hash());
        releaseLocale();
        await page.waitForFunction(() => document.querySelectorAll('#days button').length === 4);
        assert.equal(stateHash(await page.evaluate(() => window.__GA__.state())), env.hash());
        assert.equal(await page.locator('#days button').nth(2).getAttribute('aria-pressed'), 'true');
      } finally {
        releaseLocale();
      }
    } finally {
      env.close();
      await context.close();
      await server.close();
    }
  });
});

test('generic market keeps ladder tasks, held-out resets and normal retry separate in a persistent profile', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ga-market-menu-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(market, dir, { recursive: true });
  const ladder = JSON.parse(await readFile(path.join(dir, 'game/ladder.json'), 'utf8'));
  await writeFile(path.join(dir, 'game/ga-kernel.js'), await buildBrowserKernel(loadPackage(dir).manifest));
  const browser = await openBrowser('chromium');
  try {
    await withGame(browser, dir, async (page, env) => {
      const stored = { rating: 997, played: 1 };
      await page.evaluate((value) => localStorage.setItem('corner-market.rating.v1', JSON.stringify(value)), stored);
      await page.reload();
      await page.waitForFunction(() => window.__GA__?.version === 1);
      // Reload cleared the injected diagnostic helper. Compare the game's public raw state.
      const state = () => page.evaluate(() => window.__GA__.state());
      const holdout = { seed: seeds[0], split: 'heldout', difficulty: 3, scenario: 'solo' };
      env.reset(holdout);
      await page.evaluate((task) => window.__GA__.reset(task), holdout);
      assert.equal(stateHash(await state()), env.hash());
      await assert.rejects(page.evaluate((task) => window.__GA__.reset({ ...task, seed: 17 }), holdout),
        /Seed is outside split heldout/);
      assert.equal(stateHash(await state()), env.hash());

      await page.locator('#challenge').click();
      await page.locator('#restart').waitFor({ state: 'visible' });
      const traces = ladder.bots.at(-1).traces;
      assert.equal(stateHash(await state()), stateHash(traces[stored.played % traces.length].initial.state));
      await page.locator('#restart').click();
      env.reset(17);
      assert.equal(stateHash(await state()), env.hash());
      assert.equal(await page.locator('#restart').isHidden(), true);
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('corner-market.rating.v1'))), stored);
    });
  } finally { await browser.close(); }
});
