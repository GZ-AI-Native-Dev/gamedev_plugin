import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { input } from '../lib/suites.mjs';

test('input waits for `phaser` controls and rejects a missing legal control', async (t) => {
  const pkg = loadPackage(fileURLToPath(new URL('../../kits/engine-templates/scene/', import.meta.url)));
  const server = await serve(pkg.root);
  t.after(server.close);
  const chromium = await openBrowser();
  t.after(() => chromium.close());

  const browserWith = (setup) => ({
    async newContext(options) {
      const context = await chromium.newContext(options);
      await setup(context);
      return context;
    },
  });
  const delayed = browserWith(async (context) => {
    let signalInjected;
    const injected = new Promise((resolve) => { signalInjected = resolve; });
    await context.exposeBinding('gaAgentInjected', () => { signalInjected(); });
    await context.addInitScript(() => {
      Object.defineProperty(window, '__GA_AGENTS__', {
        configurable: true,
        set(value) {
          Object.defineProperty(window, '__GA_AGENTS__', { value, writable: true, configurable: true });
          void window.gaAgentInjected();
        },
      });
    });
    await context.route('**/vendor/phaser-*.min.js', async (route) => {
      await injected;
      await delay(1200);
      await route.continue();
    });
  });
  const healthy = await input({ pkg, browser: delayed, base: server.base });
  assert.equal(healthy.status, 'PASS', JSON.stringify(healthy));
  assert.deepEqual(healthy.details.ids, ['upper', 'lower', 'talk', 'wait']);
  assert.match(healthy.summary, /state changed/);

  const missingControl = browserWith((context) => context.route('**/style.css', async (route) => {
    const response = await route.fetch();
    const css = await response.text();
    await route.fulfill({ response, body: css + '\n[data-ga-action="lower"] { display: none !important; }' });
  }));
  const broken = await input({ pkg, browser: missingControl, base: server.base });
  assert.equal(broken.status, 'FAIL', JSON.stringify(broken));
  assert.deepEqual(broken.details.missing, ['lower']);
  assert.match(broken.summary, /actions with no clickable element: lower/);
});
