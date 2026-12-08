import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { launchBrowser } from '../lib/runtime.mjs';

test('doctor reports failed browser independently of headless readiness', { timeout: 60_000 }, () => {
  const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, 'doctor'], {
    env: { ...process.env, PATH: path.dirname(process.execPath), GA_WORKBUDDY_BIN: '/ga-test-host-missing',
      GA_CURSOR_BIN: '/ga-test-host-missing', GA_BROWSER_ENGINE: 'chromium',
      GA_CHROMIUM_CHANNEL: 'ga-test-channel-does-not-exist' }, encoding: 'utf8', timeout: 55_000,
  });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Headless runtime: PASS/);
  assert.match(stdout, /Playwright Chromium \(ga-test-channel-does-not-exist\): .*ga-test-channel-does-not-exist/);
});
test('alternate engines launch or return a structured unsupported reason', { timeout: 45_000 }, async () => {
  for (const engine of ['firefox', 'webkit']) {
    const launch = await launchBrowser(engine);
    assert.equal(launch.engine, engine);
    if (launch.status === 'supported') {
      try {
        const page = await launch.browser.newPage();
        await page.setContent('<input aria-label="Input">');
        await page.getByLabel('Input').press('A');
        assert.match(await page.getByLabel('Input').inputValue(), /^a$/i);
      } finally { await launch.browser.close(); }
    } else {
      assert.equal(launch.status, 'unsupported');
      assert.ok(['not_installed', 'launch_failed'].includes(launch.reason));
      assert.ok(launch.message);
    }
  }
  assert.deepEqual(await launchBrowser('unavailable'), {
    status: 'unsupported', engine: 'unavailable', reason: 'unknown_engine', gateStatus: 'NOT_RUN',
    message: 'Unknown browser engine unavailable. Set GA_BROWSER_ENGINE to chromium, firefox or webkit.',
  });
});
