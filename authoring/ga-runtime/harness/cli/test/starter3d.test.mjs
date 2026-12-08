import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AGENT_SCRIPT, imageStats, openBrowser, serve } from '../lib/runtime.mjs';
import { ownedResources } from './owned-resources.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const canonicalKernel = new URL('../../kits/engine-templates/realtime/game/ga-kernel.js', import.meta.url);

const runGa = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

function passingOutput(result) {
  assert.equal(result.status, 0, [result.error, result.stdout, result.stderr].filter(Boolean).join('\n'));
  return result.stdout;
}

const ga = (...args) => passingOutput(runGa(...args));

function validate(t, dir) {
  const args = ['validate', dir, '--json'];
  const first = runGa(...args);
  if (first.status === 1 && first.stdout.trim()) {
    const report = JSON.parse(first.stdout);
    const failed = Object.entries(report.suites).filter(([, suite]) => suite.status !== 'PASS');
    const startupOnly = failed.length > 0 && failed.every(([name, { details }]) =>
      ['launch', 'render', 'input'].includes(name) && details.errors?.length === 0 &&
      /^page\.waitForFunction: Timeout \d+ms exceeded\./.test(details.readinessError));
    if (startupOnly) {
      t.diagnostic(`Cold browser startup timed out in ${failed.map(([name]) => name).join(', ')}. Repeating full validate once.`);
      return JSON.parse(passingOutput(runGa(...args)));
    }
  }
  return JSON.parse(passingOutput(first));
}

function createArena(t) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ga-3d-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'arena');
  ga('init', dir, '--engine', '3d', '--id', 'arena-test', '--title', 'Arena Test');
  return dir;
}

async function openArena(t, options) {
  const dir = createArena(t);
  const own = ownedResources(t);
  const server = await own(() => serve(dir), (server) => server.close());
  const browser = await own(openBrowser, (browser) => browser.close());
  const page = await browser.newPage(options);
  return { server, browser, page };
}

test('ga init --engine 3d ships a starter that passes validate and playtest', (t) => {
  const dir = createArena(t);
  assert.deepEqual(readFileSync(path.join(dir, 'game/ga-kernel.js')), readFileSync(canonicalKernel));
  const installed = JSON.parse(readFileSync(path.join(dir, 'game/style-pack/pack.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(path.join(dir, 'ga.json'), 'utf8'));
  assert.equal(installed.id, manifest.style.pack);
  assert.ok(installed.assets.length > 0);
  const ledger = JSON.parse(readFileSync(path.join(dir, 'game/assets/manifest.json'), 'utf8'));
  assert.deepEqual(ledger.assets.map((asset) => asset.path).sort(), [
    'three/three.core.js', 'three/three.module.js',
    ...installed.assets.map((asset) => `style-${installed.id}/${asset.path}`),
  ].sort());
  const fileCount = ledger.assets.length;
  assert.ok(ga('assets', 'check', dir).split('\n').includes(`· ${fileCount} asset files (reuse ${fileCount})`));

  const validation = validate(t, dir);
  assert.equal(validation.status, 'PASS');
  for (const name of ['launch', 'render', 'input', 'determinism', 'restart', 'readability', 'onboarding', 'world']) {
    assert.equal(validation.suites[name].status, 'PASS', name);
  }
  const { render, determinism } = validation.suites;
  assert.notEqual(render.details.start.hash, render.details.later.hash);
  assert.ok(determinism.details.steps > 0);
  assert.deepEqual(determinism.details.diffs, []);

  const playtest = JSON.parse(ga('playtest', dir, '--json'));
  assert.equal(playtest.status, 'PASS');
  for (const name of ['coreLoop', 'outcome', 'groundTruth', 'difficulty', 'dominance']) {
    assert.equal(playtest.suites[name].status, 'PASS', name);
  }
  const { winRates } = playtest.suites.outcome.details;
  assert.ok(winRates.informed > winRates.random);
  assert.equal(winRates.idle, 0);
});

test('3D canvas draws and the same pulse action resolves differently across shield phases', async (t) => {
  const { server, browser, page } = await openArena(t, { viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (new URLSearchParams(location.search).has('noWebGL')) {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind === 'webgl2' ? null : getContext.call(this, kind, ...options);
      };
      return;
    }
    const requestFrame = window.requestAnimationFrame.bind(window);
    const queued = [];
    window.requestAnimationFrame = (callback) => queued.push(callback);
    window.resumeFrames = () => {
      window.requestAnimationFrame = requestFrame;
      for (const callback of queued) requestFrame(callback);
    };
  });
  await page.goto(`${server.base}/game/index.html?fast=1&seed=7&inspect=1`);
  await page.waitForFunction(() => window.__GA_THREE__?.(), null, { polling: 50 });
  assert.equal(await page.evaluate(() => window.__GA__?.version), 1);
  assert.ok(await page.locator('.pad:not([inert])').count(), 'first frame exposes input without rAF');
  await page.evaluate(() => window.resumeFrames());

  await page.waitForFunction(() => window.__GA_LIFE__?.()?.actors.length >= 2);
  assert.equal(await page.evaluate(() => window.__GA_LIFE__().depth.mode), 'perspective');
  const canvas = page.locator('#arena');
  const renderer = await canvas.evaluate((el) => {
    const gl = el.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
  });
  assert.ok(renderer?.trim(), 'canvas should have a live WebGL2 renderer');
  t.diagnostic(`WebGL renderer: ${renderer}`);
  const start = await imageStats(browser, await canvas.screenshot());
  assert.ok(start.variance >= 40 && start.colors >= 12, JSON.stringify(start));
  assert.equal(await page.evaluate(() => window.__GA__.state().turn), 0, 'fast mode must not tick while rendering');

  const result = await page.evaluate(() => {
    const api = window.__GA__;
    for (let i = 0; i < 3; i++) api.step('fire');
    for (let i = 0; i < 15; i++) api.step('forward');
    const beforePulse = api.snapshot();
    const closedTags = api.actionTags('pulse');
    api.step('pulse');
    const closed = api.state();
    api.restore(beforePulse);
    api.step('wait');
    const openTags = api.actionTags({ id: 'pulse' });
    api.step({ id: 'pulse' });
    const open = api.state();
    while (api.status() === 'playing' && api.state().turn < 50) api.step('wait');
    return { closedTags, closed, openTags, open, final: api.state(), phase: api.phase() };
  });
  assert.deepEqual(result.closedTags, ['K1:violate']);
  assert.equal(result.closed.keeper, true);
  assert.equal(result.closed.charge, false);
  assert.equal(result.closed.event.kind, 'grounded');
  assert.deepEqual(result.openTags, ['K1:follow']);
  assert.equal(result.open.keeper, false);
  assert.equal(result.open.charge, false);
  assert.equal(result.open.event.kind, 'keeper-down');
  assert.equal(result.final.status, 'won');
  assert.equal(result.final.event.kind, 'capture');
  assert.equal(result.phase, 'relay');

  const finish = await imageStats(browser, await canvas.screenshot());
  assert.ok(finish.variance >= 40 && finish.colors >= 12, JSON.stringify(finish));
  assert.notEqual(start.hash, finish.hash);
  assert.deepEqual(errors, []);

  const [failure] = await Promise.all([
    page.waitForEvent('pageerror', { timeout: 30_000 }),
    page.goto(`${server.base}/game/index.html?fast=1&inspect=1&noWebGL`),
  ]);
  assert.match(failure.message, /WebGL context/i);
  assert.equal(await page.evaluate(() => window.__GA_THREE__?.() ?? null), null);
  assert.ok(await page.locator('.pad[inert]').count());
  assert.ok(await page.locator('[data-ga-action="forward"]').isDisabled());
});

test('live 3D input shares the fixed tick across keyboard, touch, and mouse controls', { timeout: 30000 }, async (t) => {
  const { server, page } = await openArena(t, { viewport: { width: 960, height: 540 }, hasTouch: true });
  const time = Date.UTC(2026, 0, 1);
  await page.clock.install({ time });
  await page.clock.pauseAt(time + 60000);
  await page.goto(`${server.base}/game/index.html`);
  await page.waitForFunction(() => window.__GA__?.version === 1);
  const state = () => page.evaluate(() => window.__GA__.state());
  await page.waitForFunction(() => typeof window.__GA_LIFE__ === 'function', null, { polling: 50 });

  await page.clock.runFor(500);
  assert.equal((await state()).turn, 0, 'live clock waits for the first action');
  const speech = page.locator('#speech[data-speaker="keeper"][data-recipient="scout"]');
  assert.ok(await speech.isVisible());
  await speech.getByRole('button', { name: 'Skip dialogue' }).click();
  assert.equal(await speech.isVisible(), false);
  assert.equal((await state()).turn, 0, 'skipping dialogue stays in the view');
  await page.keyboard.press('KeyW');
  await page.clock.runFor(160);
  assert.equal((await state()).turn, 1);
  assert.ok((await state()).z < 6.6);

  await page.locator('[data-ga-action="fire"]').tap();
  await page.clock.runFor(125);
  assert.equal((await state()).turn, 2);
  assert.equal((await state()).scout.hp, 2);

  await page.evaluate(() => {
    const api = window.__GA__;
    for (let i = 0; i < 14; i++) api.step('wait');
  });
  assert.equal((await state()).turn, 16);
  await page.evaluate(() => {
    window.lockResult = new Promise((resolve) => {
      document.addEventListener('pointerlockchange', () => resolve(document.pointerLockElement?.id), { once: true });
      document.addEventListener('pointerlockerror', () => resolve('pointerlockerror'), { once: true });
    });
  });
  await page.locator('#lock').click();
  const lockResult = await page.evaluate(() => window.lockResult);
  const originalYaw = (await state()).yaw;
  if (lockResult === 'arena') {
    await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 24 })));
  } else {
    assert.equal(lockResult, 'pointerlockerror');
    assert.equal(await page.locator('#lock').textContent(), 'Mouse unavailable');
    t.diagnostic('Pointer lock denied by browser. Exercising keyboard fallback.');
    await page.keyboard.press('ArrowRight');
  }
  await page.clock.runFor(160);
  assert.equal((await state()).yaw, originalYaw + 1);
  if (lockResult === 'arena') await page.evaluate(() => document.exitPointerLock());

  await page.addScriptTag({ content: AGENT_SCRIPT });
  const agentState = await state();
  await page.clock.runFor(500);
  assert.deepEqual(await state(), agentState, 'agent handoff stops the live clock');
  await page.locator('[data-ga-action="turn-left"]').click();
  assert.equal((await state()).turn, agentState.turn + 1);
  assert.equal((await state()).yaw, originalYaw);
});

test('3D dialogue and the fire control stay separate during the opening advance', async (t) => {
  const { server, page } = await openArena(t, { viewport: { width: 320, height: 568 } });
  const time = Date.UTC(2026, 0, 1);
  await page.clock.install({ time });
  await page.clock.pauseAt(time + 60000);
  await page.goto(`${server.base}/game/index.html?seed=1&inspect=1`);
  await page.waitForFunction(() => window.__GA_THREE__?.(), null, { polling: 50 });
  const bubble = page.locator('#speech');
  await bubble.getByRole('button', { name: 'Skip dialogue' }).click();
  assert.equal(await page.evaluate(() => window.__GA__.step('forward')), true);
  await page.clock.runFor(48);

  const fire = page.locator('[data-ga-action="fire"]');
  const [speechBox, fireBox] = await Promise.all([bubble.boundingBox(), fire.boundingBox()]);
  assert.equal(await bubble.locator('span').textContent(), 'Closing in.');
  assert.ok(speechBox && fireBox && await fire.isEnabled(), 'both dialogue and the action are available');
  const overlaps = speechBox.x < fireBox.x + fireBox.width && fireBox.x < speechBox.x + speechBox.width &&
    speechBox.y < fireBox.y + fireBox.height && fireBox.y < speechBox.y + speechBox.height;
  assert.equal(overlaps, false, 'the fire control must not intersect the dialogue');

  await bubble.getByRole('button', { name: 'Skip dialogue' }).click();
  await page.clock.runFor(48);
  assert.equal(await fire.getAttribute('data-ga-world-object'), '', 'the target returns to its world position');
});
