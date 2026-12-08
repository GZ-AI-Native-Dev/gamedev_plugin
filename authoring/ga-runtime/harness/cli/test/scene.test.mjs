import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { measureArtFrame } from '../lib/artchecks.mjs';
import { loadEnv } from '../lib/env.mjs';
import { imageStats, loadPackage, openGame, serve } from '../lib/runtime.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));

function starter(t) {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'ga-scene-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const dir = path.join(temp, 'game');
  const ga = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  ga('init', dir, '--engine', 'scene', '--id', 'scene-test', '--title', 'Scene test');
  return { dir, ga };
}

test('scene exposes the Game API before the locale and renderer, then paints the latest state', async (t) => {
  const { dir } = starter(t);
  const server = await serve(dir);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: loadPackage(dir).viewport });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let release;
  const opening = new Promise((resolve) => { release = resolve; });
  const locale = '**/game/i18n/zh-CN.json';
  const phaser = '**/game/vendor/phaser-4.2.1.min.js';
  const hold = async (route) => {
    await opening;
    await route.continue();
  };
  try {
    await page.route(locale, hold);
    await page.route(phaser, hold);
    await page.addInitScript(() => {
      window.yardFrames = [];
      new MutationObserver((records) => {
        for (const { target } of records) window.yardFrames.push(target.dataset.detail);
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-detail'] });
    });
    const timeout = 8000;
    const [response] = await Promise.all([
      page.goto(server.base + '/game/index.html?seed=7&lang=zh-CN&fast=1', { waitUntil: 'domcontentloaded', timeout }),
      page.waitForRequest(locale, { timeout }),
      page.waitForRequest(phaser, { timeout }),
    ]);
    assert.equal(response.status(), 200);
    const progressed = await page.evaluate(() => {
      const game = window.__GA__;
      if (game?.version !== 1) throw new Error('the Game API is missing');
      game.reset(17);
      const initial = game.snapshot();
      game.step('wait');
      game.restore(initial);
      game.step('upper');
      return { snapshot: game.snapshot(), canvas: Boolean(document.querySelector('#stage canvas')),
        locale: document.title, phaser: Boolean(window.Phaser) };
    });
    assert.equal(progressed.snapshot.seed, 17);
    assert.equal(progressed.snapshot.done, 1);
    assert.equal(progressed.snapshot.turn, 1);
    assert.equal(progressed.canvas, false);
    assert.equal(progressed.phaser, false);
    assert.equal(progressed.locale, '');

    release();
    await page.locator('#stage[data-detail="full"]').waitFor({ state: 'visible', timeout });
    assert.equal(await page.locator('#stage').getAttribute('data-renderer'), 'canvas');
    assert.deepEqual(await page.evaluate(() => window.yardFrames), ['base', 'full']);
    assert.deepEqual(await page.evaluate(() => window.__GA__.snapshot()), progressed.snapshot);
    assert.match(await page.title(), /\p{Script=Han}/u);
    assert.match(await page.locator('#counter').textContent(), /02\/22/);
    assert.deepEqual(errors, []);
  } finally {
    release();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await browser.close();
    await server.close();
  }
});

test('ga init --engine scene creates a playable Phaser diorama that passes validate', async (t) => {
  const { dir, ga } = starter(t);
  let report;
  try {
    report = JSON.parse(ga('validate', dir, '--json'));
  } catch (error) {
    assert.fail(error.stdout || error.message);
  }
  assert.equal(report.status, 'PASS');
  for (const [name, suite] of Object.entries(report.suites)) {
    assert.equal(suite.status, 'PASS', `${name}: ${suite.summary}`);
  }

  const server = await serve(dir);
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const pkg = loadPackage(dir);
    const page = await browser.newPage({ viewport: pkg.viewport });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(server.base + '/game/index.html?renderer=webgl', { waitUntil: 'domcontentloaded', timeout: 8000 });
    await page.waitForFunction(() => window.__GA__?.version === 1, null, { polling: 50, timeout: 8000 });
    const canvas = page.locator('#stage[data-detail="full"][data-renderer="webgl"] canvas');
    const canvasPng = await canvas.evaluate((element) => {
      if (!(element.getContext('webgl2') || element.getContext('webgl'))) return '';
      return element.toDataURL().split(',')[1];
    });
    assert.ok(canvasPng, '`phaser` should paint a WebGL canvas');
    const pixels = await imageStats(browser, Buffer.from(canvasPng, 'base64'));
    assert.ok(pixels.variance >= 40 && pixels.colors >= 12, JSON.stringify(pixels));

    const upper = page.getByRole('button', { name: 'Latch upper relay' });
    const original = await upper.boundingBox();
    assert.ok(original);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForFunction((width) =>
      document.querySelector('[data-ga-action="upper"]').getBoundingClientRect().width > width + 3, original.width);
    const zoomed = await upper.boundingBox();
    await page.mouse.move(900, 560);
    await page.mouse.down();
    await page.mouse.move(825, 560);
    await page.mouse.up();
    await page.waitForFunction((x) =>
      document.querySelector('[data-ga-action="upper"]').getBoundingClientRect().x < x - 35, zoomed.x);
    const panned = await upper.boundingBox();
    await page.getByRole('button', { name: 'Center map on active bay' }).click();
    await page.waitForFunction((x) =>
      document.querySelector('[data-ga-action="upper"]').getBoundingClientRect().x > x + 30, panned.x);

    const beforeMap = await page.evaluate(() => window.__GA__.snapshot());
    const map = page.getByRole('button', { name: 'Toggle top-down map' });
    await map.click();
    assert.equal(await map.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.evaluate(() => window.__GA__.snapshot()), beforeMap);
    await upper.click();
    assert.equal(await page.evaluate(() => window.__GA__.state().done), 1);

    const progressed = await page.evaluate(() => {
      const G = window.__GA__;
      for (let i = 0; i < 5; i++) {
        G.step(G.legalActions().find((action) => G.actionTags(action).includes('K1:follow')));
      }
      return { phase: G.phase(), event: G.state().events[0].kind };
    });
    assert.deepEqual(progressed, { phase: 'yard', event: 'commission' });
    const stamp = page.locator('#stamp');
    await stamp.waitFor({ state: 'visible' });
    assert.equal(await stamp.textContent(), 'SECTOR LIVE');
    assert.deepEqual(errors, []);
    // Stop the software WebGL loop before starting the separate Canvas contexts.
    await page.close();

    const fast = await openGame(browser, pkg, server.base);
    assert.ok(fast.apiReady, [fast.readinessError, ...fast.errors].filter(Boolean).join('\n'));
    await fast.page.locator('#stage[data-detail="full"]').waitFor({ state: 'visible' });
    assert.equal((await measureArtFrame(fast.page)).stage, '#world');
    assert.deepEqual(await fast.page.locator('#world[data-ga-world][data-ga-art-stage]').boundingBox(),
      { x: 0, y: 0, width: pkg.viewport.width, height: pkg.viewport.height });
    const phase = await fast.page.evaluate(() => {
      const G = window.__GA__;
      for (let i = 0; i < 6; i++) G.step(G.legalActions()[0]);
      return G.phase();
    });
    assert.equal(phase, 'yard');
    await fast.page.waitForFunction(() => document.querySelector('#counter').textContent.startsWith('Yard'),
      null, { polling: 50 });
    assert.equal(await fast.page.locator('#stamp').isVisible(), false);
    assert.deepEqual(fast.errors, []);
    await fast.context.close();

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const phoneErrors = [];
    phone.on('pageerror', (error) => phoneErrors.push(error.message));
    await phone.goto(server.base + '/game/index.html?renderer=canvas');
    await phone.waitForFunction(() => window.__GA__?.version === 1, null, { polling: 50, timeout: 8000 });
    await phone.locator('#stage[data-detail="full"]').waitFor({ state: 'visible', timeout: 8000 });
    assert.equal((await measureArtFrame(phone)).stage, '#world');
    assert.deepEqual(await phone.locator('#world[data-ga-world][data-ga-art-stage]').boundingBox(),
      { x: 0, y: 0, width: 390, height: 844 });
    assert.equal(await phone.locator('#stage').getAttribute('data-renderer'), 'canvas');
    assert.equal(await phone.locator('#stage canvas').evaluate((el) => Boolean(el.getContext('2d'))), true);
    assert.ok(await phone.evaluate(() => window.__GA_LIFE__().depth.mode === 'isometric'));
    await phone.clock.install();
    await phone.clock.pauseAt(new Date(Date.now() + 60000));
    await phone.getByRole('button', { name: 'Talk to keeper' }).tap();
    await phone.clock.runFor(100);
    await phone.locator('#bubble[data-speaker="keeper"][data-recipient="operator"]').waitFor({ state: 'visible' });
    await phone.waitForFunction(() => /^The (upper|lower) ports meet\.$/.test(document.querySelector('#line').textContent),
      null, { polling: 50, timeout: 8000 });
    const beforeSkip = await phone.evaluate(() => window.__GA__.snapshot());
    await phone.getByRole('button', { name: 'Skip dialogue' }).tap();
    await phone.locator('#bubble').waitFor({ state: 'hidden' });
    assert.deepEqual(await phone.evaluate(() => window.__GA__.snapshot()), beforeSkip);
    await phone.getByRole('button', { name: 'Latch lower relay' }).tap();
    assert.equal(await phone.evaluate(() => window.__GA__.state().done), 1);
    assert.deepEqual(phoneErrors, []);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('scene tasks expose current geometry and verify a held-out run headlessly', async (t) => {
  const { dir } = starter(t);
  const env = await loadEnv(dir);
  const trained = env.reset({ split: 'train', seed: 100001, difficulty: 1 });
  let view = env.reset({ split: 'heldout', seed: 400001, difficulty: 3 });
  assert.ok(trained.observation.charge > view.observation.charge);
  assert.deepEqual(env.leakCheck(), { pass: true, variants: 3, leaks: [] });
  assert.ok(!Object.hasOwn(view.observation, 'aligned'));
  while (view.status === 'playing') {
    const { sockets, upper } = view.observation;
    const action = upper.every((point, i) => point.x === sockets[i].x && point.y === sockets[i].y)
      ? 'upper' : 'lower';
    view = env.step({ action });
  }
  assert.deepEqual(env.verify(), { success: true, outcome: 'won', score: 1, metrics: { connectedBays: 22, turns: 22 } });
  assert.deepEqual(view.observation.sockets, []);
  assert.deepEqual(view.observation.upper, []);
  assert.deepEqual(view.observation.lower, []);
  assert.deepEqual(env.leakCheck(), { pass: true, variants: 2, leaks: [] });
});

test('scene charge expiry after a latch does not reveal the next untouched bay', async (t) => {
  const { dir } = starter(t);
  const env = await loadEnv(dir);
  let view = env.reset({ split: 'heldout', seed: 400000, difficulty: 3 });
  while (view.observation.charge > 1) view = env.step({ action: 'wait' });
  assert.equal(view.observation.sockets.length, 2);
  view = env.step({ action: 'lower' });
  assert.equal(view.status, 'lost');
  assert.equal(view.observation.completed, 1);
  assert.equal(view.observation.charge, 0);
  assert.deepEqual(view.observation.sockets, []);
  assert.deepEqual(view.observation.upper, []);
  assert.deepEqual(view.observation.lower, []);
  assert.deepEqual(view.legal, []);
  assert.deepEqual(env.verify(), {
    success: false, outcome: 'lost', score: 1 / 22, metrics: { connectedBays: 1, turns: 26 },
  });
  assert.deepEqual(env.leakCheck(), { pass: true, variants: 3, leaks: [] });
});
