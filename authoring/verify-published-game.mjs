import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { playerCopy } from './game-anything/player-copy.mjs';

export const workbenchBase = 'http://127.0.0.1:31944/neon/created/';
const timeout = 4000;

function browserPath() {
  const candidates = [process.env.DSH_GAME_CHROME];
  if (process.platform === 'win32') {
    for (const folder of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
      if (!folder) continue;
      candidates.push(join(folder, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(join(folder, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  }
  return candidates.find(path => path && existsSync(path));
}

export async function verifyPublishedGame(url, signal, requireWebGL = false) {
  signal?.throwIfAborted();
  let browser;
  try {
    browser = await chromium.launch({ executablePath: browserPath(), headless: true, timeout: 8000, args: ['--enable-unsafe-swiftshader'] });
  } catch {
    throw Error('Could not launch Chromium to verify the game. Install Chrome or Edge, or set DSH_GAME_CHROME.');
  }

  const stop = () => { void browser.close().catch(() => {}); };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    signal?.throwIfAborted();
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1000, height: 740 }, hasTouch: true });
    await context.addInitScript(() => {
      const metrics = { draws: 0, depth: false };
      Object.defineProperty(window, '__dshWebGL', { value: metrics });
      for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (!type) continue;
        for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          const native = type.prototype[name];
          if (!native) continue;
          type.prototype[name] = function (...args) {
            if (!metrics.depth) metrics.depth = this.getParameter(this.DEPTH_BITS) > 0;
            metrics.draws++;
            return native.apply(this, args);
          };
        }
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);
    const folder = new URL('.', url).href;
    const resources = new Set();
    const problems = new Set();
    const record = detail => { if (problems.size < 8) problems.add(detail.slice(0, 200)); };
    const pathOf = value => new URL(value).pathname;
    await context.route('**/*', route => {
      if (route.request().url().startsWith(folder)) return route.continue();
      record('outside game folder: ' + pathOf(route.request().url()));
      return route.abort();
    });
    await context.routeWebSocket('**/*', socket => {
      record('unexpected WebSocket: ' + pathOf(socket.url()));
      socket.close();
    });
    page.on('response', response => {
      if (response.ok()) resources.add(new URL(response.url()).pathname);
      else if (response.status() >= 400) record('HTTP ' + response.status() + ' ' + pathOf(response.url()));
    });
    page.on('requestfailed', request => record('request failed: ' + pathOf(request.url())));
    page.on('pageerror', error => record(error.message));
    page.on('console', message => { if (message.type() === 'error') record(message.text()); });

    function assertNoErrors() {
      if (problems.size) throw Error([...problems].join(' | '));
    }
    let step = 'load';
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 8000 });
      assertNoErrors();
      for (const file of ['index.html', 'style.css', 'game.js']) {
        if (!resources.has(pathOf(new URL(file, folder).href))) throw Error('missing browser resource: ' + file);
      }
      const action = name => page.locator('[data-dsh-action="' + name + '"]:visible');
      const state = status => page.locator('[data-dsh-game-state="' + status + '"]:visible');
      await state('ready').waitFor();
      step = 'Game-Anything onboarding';
      for (const viewport of [{ width: 390, height: 740 }, { width: 1000, height: 740 }]) {
        await page.setViewportSize(viewport);
        const start = action('start');
        await start.waitFor();
        const prior = await start.evaluate(el => {
          const value = el.getAttribute('data-ga-action');
          el.setAttribute('data-ga-action', 'dsh-start');
          return value;
        });
        try {
          const evidence = await page.evaluate(playerCopy, { scan: false, ids: ['dsh-start'] });
          if (!evidence.actions.some(control => control.label)) {
            throw Error('No visible, readable start label at ' + viewport.width + ' px.');
          }
        } finally {
          await start.evaluate((el, value) =>
            value === null ? el.removeAttribute('data-ga-action') : el.setAttribute('data-ga-action', value), prior);
        }
      }
      step = 'start';
      await action('start').click();
      const playing = state('playing');
      await playing.waitFor();
      const checks = ['resources', 'game-anything-onboarding', 'start', 'primary-action', 'restart'];
      if (requireWebGL || await page.locator('[data-dsh-renderer-required="webgl"]').count()) {
        step = 'WebGL rendering';
        await page.waitForFunction(() => window.__dshWebGL?.depth && window.__dshWebGL.draws >= 8,
          undefined, { timeout });
        checks.push('webgl-depth-and-draws');
      }
      step = 'primary action';
      const before = await playing.getAttribute('data-dsh-progress');
      if (before === null) throw Error('missing data-dsh-progress on the game root');
      await action('primary').click();
      await page.waitForFunction(previous => {
        const root = document.querySelector('[data-dsh-game-state]');
        return root?.hasAttribute('data-dsh-progress') && root.getAttribute('data-dsh-progress') !== previous;
      }, before, { timeout });
      step = 'restart';
      if (await action('pause').isVisible()) await action('pause').click();
      await action('restart').click();
      await page.waitForFunction(initial => {
        const root = document.querySelector('[data-dsh-game-state]');
        return root?.dataset.dshGameState === 'ready'
          || (root?.dataset.dshGameState === 'playing' && root.dataset.dshProgress === initial);
      }, before, { timeout });
      if (await state('ready').isVisible()) await action('start').click();
      await playing.waitFor();
      if (await playing.getAttribute('data-dsh-progress') !== before) {
        throw Error('the new round did not reset input progress');
      }
      assertNoErrors();
      return { browser: 'Chromium', checks };
    } catch (error) {
      signal?.throwIfAborted();
      throw Error('Game browser check failed at ' + step + ': ' +
        (problems.size ? [...problems].join(' | ') : error.message.split('\n')[0]));
    }
  } finally {
    signal?.removeEventListener('abort', stop);
    await browser.close().catch(() => {});
  }
}
