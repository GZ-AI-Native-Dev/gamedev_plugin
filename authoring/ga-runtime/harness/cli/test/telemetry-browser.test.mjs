import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { materializeTemplate } from '../../kits/genre-templates/build.mjs';
import { chooseAction } from '../../kits/genre-templates/_shared/policy.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';
import { parseSession, SIGNALS, summarizeSession } from '../lib/telemetry.mjs';
import { serveViewer } from '../../skills/ga-playtest-research/viewer/serve.mjs';

const out = process.env.GA_TELEMETRY_EVIDENCE_DIR && path.resolve(process.env.GA_TELEMETRY_EVIDENCE_DIR);
const image = (name, buffer) => ({ name: name + '.png', mimeType: 'image/png', buffer });
const put = async (name, bytes) => { if (out) await writeFile(path.join(out, name), bytes); };

async function attach(page, pkg) {
  await page.evaluate(async ({ game, build }) => {
    const tools = await import('/cli/lib/telemetry.mjs');
    const root = document.querySelector('[data-ga-world]');
    const telemetry = tools.createRecorder({ game, build, locale: document.documentElement.lang,
      source: 'scripted', root, steps: ['opening', 'build-route', 'result', 'retry'],
      actions: ['place-0-0', 'place-0-1', 'place-1-0', 'place-1-1', 'place-2-0', 'place-2-1',
        'wait', 'undo', 'test', 'next'],
    });
    const api = window.__GA__;
    const step = api.step;
    api.step = (action) => {
      // Instrument only a real UI event. The game draws and changes state in its ordinary handler.
      const applied = step(action);
      if (navigator.userActivation.isActive) {
        telemetry.action(action, !applied ? 'rejected' : api.state().ok ? 'accepted' : 'failed');
        if (api.status() !== 'playing') telemetry.step('result');
        else if (api.state().round > 0) telemetry.step('build-route');
      }
      return applied;
    };
    window.proof = { telemetry, ...tools };
  }, pkg);
}
const stamp = (page, name) => page.evaluate((name) => window.proof.telemetry.frame(name), name);
const worldView = (page) => page.evaluate(() => {
  const api = window.__GA__;
  return { observation: window.GAME_RULES.env.observe(api.state()), legal: api.legalActions(), status: api.status() };
});

test('real builder inputs produce a local JSON download, aligned heatmap and check-2 handoff', { timeout: 120_000 }, async (t) => {
  if (out) await mkdir(out, { recursive: true });
  const temp = await mkdtemp(path.join(tmpdir(), 'ga-telemetry-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const pkg = loadPackage(materializeTemplate('builder-sandbox', path.join(temp, 'bridge'), { theme: 'bridge' }));
  const rules = JSON.parse(await readFile(pkg.path('game', 'data', 'rules.json'), 'utf8'));
  const telemetryDir = path.join(temp, 'cli', 'lib');
  await mkdir(telemetryDir, { recursive: true });
  await copyFile(new URL('../lib/telemetry.mjs', import.meta.url), path.join(telemetryDir, 'telemetry.mjs'));
  const staticServer = await serve(temp);
  t.after(() => staticServer.close());
  const browser = await openBrowser();
  t.after(() => browser.close());
  const viewer = await serveViewer();
  t.after(() => viewer.close());
  const gameBase = staticServer.base + '/bridge';
  const screenshots = [];
  let json;
  let result;
  let turns = 0;
  for (const [size, width, height] of [['desktop', 1280, 800], ['phone', 390, 844]]) {
    for (const lang of ['en', 'zh-CN']) {
      const { page, context, apiReady, errors, readinessError } = await openGame(browser, pkg, gameBase, {
        seed: 1, fast: false, viewport: { width, height }, lang,
      });
      try {
        assert.ok(apiReady, readinessError);
        assert.equal(await page.locator('html').getAttribute('lang'), lang);
        assert.deepEqual(errors, []);
        const first = await page.screenshot();
        await put('game-first-' + size + '-' + lang + '.png', first);
        if (size === 'phone' && lang === 'en') {
          await attach(page, { game: pkg.manifest.id, build: pkg.manifest.version });
          assert.equal(await page.evaluate(() => window.proof.telemetry.start({ consent: true, recover: true })), true);
          // A real same-origin navigation exercises pagehide and draft recovery.
          await page.goto(page.url() + '&after-playtest=1');
          const draft = await page.evaluate(async () => (await import('/cli/lib/telemetry.mjs')).localSessions()[0].session);
          assert.equal(draft.end, 'page-left');
          await put('page-left.json', JSON.stringify(draft, null, 2) + '\n');
        }
        if (size !== 'desktop' || lang !== 'en') continue;

        await attach(page, { game: pkg.manifest.id, build: pkg.manifest.version });
        const requests = [];
        page.on('request', (request) => requests.push(request.url()));
        assert.equal(await page.evaluate(() => {
          const rec = window.proof.telemetry;
          return rec.start({ consent: false });
        }), false);
        await page.mouse.click(width / 2, height / 3);
        assert.equal(await page.evaluate(() => window.proof.telemetry.read()), undefined);
        assert.equal(await page.evaluate(() => {
          const rec = window.proof.telemetry;
          const ready = rec.start({ consent: true });
          rec.step('opening');
          rec.frame('opening');
          return ready;
        }), true);
        screenshots.push(image('opening', first));
        const wait = page.locator('[data-ga-action="wait"]');
        await wait.hover();
        await page.waitForFunction(() => {
          const { summarizeSession, telemetry } = window.proof;
          return summarizeSession(telemetry.read()).moments.some(({ kind, frame }) => kind === 'idle' && frame === 'opening');
        }, undefined, { polling: 100 });
        const box = await wait.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: 4 });
        for (let i = 0; i < 3; i++) await wait.click();
        await stamp(page, 'first-build');
        let view;
        while ((view = await worldView(page)).status === 'playing') {
          const id = chooseAction(rules, view);
          await page.locator(`[data-ga-action="${id}"]`).click();
          if (++turns === 8) {
            await stamp(page, 'mid-play');
            const mid = await page.screenshot();
            screenshots.push(image('mid-play', mid));
            await put('game-mid-play.png', mid);
          }
          if (turns === 9) await stamp(page, 'later-jobs');
          assert.ok(turns < 80, 'enabled real input should reach the result');
        }
        result = view.status;
        assert.equal(result, 'won');
        await stamp(page, 'result');
        const end = await page.screenshot();
        screenshots.push(image('result', end));
        await put('game-result.png', end);
        const downloading = page.waitForEvent('download');
        await page.evaluate(() => window.proof.downloadSession(window.proof.telemetry.finish('completed')));
        const download = await downloading;
        json = await readFile(await download.path());
        assert.match(download.suggestedFilename(), /-playtest\.json$/);
        assert.deepEqual(requests.filter((url) => /^https?:/i.test(url)), []);
        assert.equal(await page.evaluate(() => localStorage.length), 0);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  }
  const summary = summarizeSession(parseSession(json.toString()));
  assert.equal(summary.end, 'completed');
  assert.equal(summary.firstAction.name, 'wait');
  assert.ok(summary.firstAction.visibleMs >= SIGNALS.idleMs);
  assert.deepEqual(summary.funnel.map(({ name, visits }) => [name, visits]),
    [['opening', 1], ['build-route', 1], ['result', 1], ['retry', 0]]);
  assert.ok(summary.funnel[0].failed >= 3);
  for (const kind of ['idle', 'rapid-clicks', 'repeated-failure']) {
    assert.ok(summary.moments.some((moment) => moment.kind === kind), 'missing ' + kind);
  }
  assert.ok(summary.frames[0].cells.some(({ hovers }) => hovers > 2));
  assert.equal(summary.check2.status, 'needs-human-review');
  await put('session.json', json);
  await put('summary.json', JSON.stringify(summary, null, 2) + '\n');
  for (const item of screenshots) await put(item.name, item.buffer);
  console.log('Builder browser result:', result, 'after', turns, 'policy clicks;', summary.funnel[0].failed, 'failed opening actions');
  console.log('First action (visible ms):', summary.firstAction.visibleMs, '| moments:', summary.moments.map(({ kind }) => kind).join(', '));

  for (const [size, width, height] of [['desktop', 1280, 800], ['phone', 390, 844]]) {
    for (const lang of ['en', 'zh-CN']) {
      const page = await browser.newPage({ viewport: { width, height } });
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      try {
        const response = await page.goto(viewer.url + '?lang=' + lang);
        assert.ok(response.ok());
        await page.locator('h1').waitFor();
        assert.equal(await page.locator('html').getAttribute('lang'), lang);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        await put('viewer-first-' + size + '-' + lang + '.png', await page.screenshot());
        const requests = [];
        page.on('request', (request) => requests.push(request.url()));
        await page.locator('#session').setInputFiles({ name: 'session.json', mimeType: 'application/json', buffer: json });
        await page.locator('#images').setInputFiles(screenshots);
        await page.waitForFunction(() => document.getElementById('screenshot').naturalWidth === 1280);
        await put('viewer-review-' + size + '-' + lang + '.png', await page.screenshot());
        if (size === 'desktop' && lang === 'en') {
          const layerOpacity = () => page.locator('#heat').evaluate((canvas) => {
            const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            return pixels.some((byte, index) => index % 4 === 3 && byte > 0);
          });
          assert.equal(await layerOpacity(), true);
          await put('viewer-handoff-desktop-en.png', await page.screenshot({ fullPage: true }));
          await page.locator('#overlay').selectOption('hovers');
          assert.equal(await layerOpacity(), true);
          await put('viewer-heatmap-hovers.png', await page.screenshot());
          await page.locator('#overlay').selectOption('off');
          assert.equal(await layerOpacity(), false);
          await page.locator('#overlay').selectOption('clicks');
          await page.locator('#moments button').first().click();
          assert.match(await page.locator('#screen-caption').textContent(), /opening/);
          await page.locator('#frame').selectOption('result');
          await page.waitForFunction(() => document.getElementById('screenshot').alt.includes('result'));
          await put('viewer-result.png', await page.screenshot());
          await page.locator('#images').setInputFiles([{ ...screenshots[0], name: 'result.png',
            buffer: Buffer.from('This file is not a PNG.') }]);
          await page.waitForFunction(() => document.getElementById('screen-note').textContent.includes('Could not read'));
          await page.locator('#session').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
          await page.waitForFunction(() => !document.getElementById('message').hidden);
        } else if (size === 'phone' && lang === 'zh-CN') {
          await page.locator('#frame').selectOption('mid-play');
          await page.waitForFunction(() => document.getElementById('screenshot').alt.includes('mid-play'));
          await put('viewer-mid-phone-zh-CN.png', await page.screenshot());
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.deepEqual(pageErrors, []);
        assert.deepEqual(requests.filter((url) => /^https?:/i.test(url)), []);
      } finally {
        await page.close();
      }
    }
  }
});
