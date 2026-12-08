import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadEnv } from '../lib/env.mjs';
import { BROWSER_READY_MS, imageStats, loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const editor = process.env.GA_TEST_GODOT;

test('real the scene-editor headless Web export loads, animates and matches the headless rules', {
  skip: editor ? false : 'Set GA_TEST_GODOT to an editor with matching single-thread Web templates',
  timeout: 120_000,
}, async (t) => {
  const work = await mkdtemp(path.join(os.tmpdir(), 'ga-native-godot-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const root = path.join(work, 'sample');
  await exec(process.execPath, [cli, 'init', root, '--id', 'native-godot', '--title', 'Starter Smoke Test', '--engine', 'godot']);
  const authoring = path.join(work, '.ga-tmp', 'engine-source', 'sample');
  const project = path.join(authoring, 'engine');
  const output = path.join(root, 'game/web');
  await mkdir(output);
  await exec(editor, ['--headless', '--path', project, '--editor', '--import'], { timeout: 60_000 });
  await exec(editor, ['--headless', '--path', project, '--script', 'res://sample.gd', '--check-only'], { timeout: 30_000 });
  const exported = await exec(editor,
    ['--headless', '--path', project, '--export-release', 'Web', path.join(output, 'index.html')],
    { timeout: 60_000 });
  assert.doesNotMatch(exported.stderr, /SCRIPT ERROR|Parse Error/);
  await exec(process.execPath, [path.join(authoring, 'tools/compress-web.mjs'), output]);

  const server = await serve(root);
  const env = await loadEnv(root);
  const browser = await openBrowser();
  t.after(async () => { await browser.close(); env.close(); await server.close(); });
  const game = await openGame(browser, loadPackage(root), server.base, {
    seed: 17, lang: 'zh-CN', fast: false, viewport: { width: 960, height: 540 },
  });
  try {
    assert.equal(game.agentReady, true, [game.readinessError, ...game.errors].join('; '));
    const boot = await game.page.evaluate(() => {
      const mark = (name) => performance.getEntriesByName(name)[0]?.startTime;
      return {
        api: mark('ga:rules-ready'),
        paint: mark('ga:first-paint'),
        actors: window.__GA_LIFE__().actors.length,
        lang: document.documentElement.lang,
      };
    });
    assert.ok(Number.isFinite(boot.api) && boot.api < boot.paint, JSON.stringify(boot));
    assert.ok(boot.paint <= BROWSER_READY_MS, `Native first paint at ${boot.paint} ms exceeds ${BROWSER_READY_MS} ms`);
    assert.equal(boot.actors, 3);
    assert.equal(boot.lang, 'zh-CN');
    t.diagnostic(`Rules API ${Math.round(boot.api)} ms, native paint ${Math.round(boot.paint)} ms`);

    const canvas = game.page.locator('#canvas');
    const first = await imageStats(browser, await canvas.screenshot());
    const later = await imageStats(browser, await canvas.screenshot());
    assert.ok(later.colors > 12 && first.hash !== later.hash, 'composited native canvas should animate');

    env.reset(17);
    for (const id of ['left', 'right', 'wait']) {
      await game.page.locator(`[data-ga-action="${id}"]`).click();
      env.step({ action: id });
      assert.deepEqual(await game.page.evaluate(() => window.__GA__.state()), env.api.state());
    }
    assert.deepEqual(game.errors, []);
  } finally {
    await game.context.close();
  }
});


test('canvas-only the scene-editor export keeps the real browser and env gates, and exempts DOM text', {
  skip: editor ? false : 'Set GA_TEST_GODOT to an editor with matching single-thread Web templates',
  timeout: 150_000,
}, async (t) => {
  const work = await mkdtemp(path.join(os.tmpdir(), 'ga-canvas-godot-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const root = path.join(work, 'canvas-sort');
  await exec(process.execPath, [cli, 'init', root, '--id', 'canvas-sort', '--title', 'Canvas Sort', '--engine', 'godot']);
  const project = path.join(work, '.ga-tmp', 'engine-source', 'canvas-sort', 'engine');
  const manifestFile = path.join(root, 'ga.json');
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  Object.assign(manifest, {
    platforms: ['desktop'], presentation: 'canvas', i18n: { locales: ['en'], default: 'en' },
    inputWitness: { version: 2, cases: [{ id: 'canvas-key', seed: 17,
      events: [{ kind: 'key', key: 'ArrowLeft' }], expect: { source: 'state', path: ['turn'], changes: true },
    }] },
  });
  await writeFile(manifestFile, JSON.stringify(manifest));
  const shellFile = path.join(project, 'shell.html');
  const shell = await readFile(shellFile, 'utf8');
  await writeFile(shellFile, shell.replace(/<body>[\s\S]*?(?=<script src="..\/ga-kernel)/,
    '<body style="margin:0"><main data-ga-world><canvas id="canvas" style="display:block;width:100vw;height:100vh"></canvas></main>'));
  await writeFile(path.join(root, 'game/engine-bridge.js'), `
    (() => {
      const kernel = window.GAKernel(window.GAME_RULES);
      const game = kernel.api;
      const query = new URLSearchParams(location.search);
      let revision = 0, changedAt = 0;
      const update = () => { revision++; changedAt = performance.now() / 1000; };
      for (const method of ['reset', 'step', 'restore']) {
        const original = game[method];
        game[method] = (...args) => { const result = original(...args); update(); return result; };
      }
      game.reset(Number(query.get('seed')) || 1);
      window.__GA__ = game;
      window.__GA_READY__ = false;
      performance.mark('ga:rules-ready');
      window.GAEngine = {
        locale: Promise.resolve(),
        now: () => performance.now() / 1000,
        frame: (previous) => previous === revision ? '' : JSON.stringify({
          revision, ...kernel.def.env.observe(kernel.S), lastResult: kernel.S.lastResult,
          lastAction: kernel.S.lastAction, variation: kernel.S.variation, status: game.status(),
          reduced: false, fast: query.has('fast'), changedAt,
        }),
        paint: (painted) => {
          if (painted === revision && !window.__GA_READY__) {
            window.__GA_READY__ = true;
            performance.mark('ga:first-paint');
          }
        },
        fail: (error) => { queueMicrotask(() => { throw error; }); },
      };
      window.addEventListener('keydown', (event) => {
        if (event.code === 'ArrowLeft' && game.status() === 'playing') game.step('left');
      });
    })();
  `);
  const output = path.join(root, manifest.entry);
  await mkdir(path.dirname(output), { recursive: true });
  await exec(editor, ['--headless', '--path', project, '--editor', '--import'], { timeout: 60_000 });
  const exported = await exec(editor, ['--headless', '--path', project, '--export-release', 'Web', output], { timeout: 60_000 });
  assert.doesNotMatch(exported.stderr, /SCRIPT ERROR|Parse Error/);
  assert.ok((await readFile(path.join(path.dirname(output), 'index.wasm'))).length > 100_000);

  const args = [cli, 'verify', root, '--only', 'launch,render,input,restart,i18n,copy,readability,env', '--json'];
  const report = JSON.parse((await exec(process.execPath, args, { maxBuffer: 8 * 1024 * 1024 })).stdout);
  for (const [name, suite] of Object.entries(report.suites)) {
    t.diagnostic(`${name} ${suite.status} · ${suite.summary}`);
    assert.equal(suite.status, ['copy', 'readability'].includes(name) ? 'NOT_APPLICABLE' : 'PASS', suite.summary);
  }
  assert.equal(report.suites.i18n.details.diagnostics.text.status, 'NOT_APPLICABLE');
  assert.equal(report.suites.env.details.equivalence.mismatchAt, -1);
  assert.equal(report.suites.input.details.witness.records[0].events[0].kind, 'key');

  const html = await readFile(output, 'utf8');
  await writeFile(output, html.replace('<main data-ga-world>', '<p>DOM text</p><main data-ga-world>'));
  const rejected = await exec(process.execPath, [cli, 'verify', root, '--only', 'render', '--json'])
    .then(() => assert.fail('A canvas-only declaration must not hide DOM text'), (error) => error);
  assert.equal(rejected.code, 1);
  assert.match(JSON.parse(rejected.stdout).suites.render.summary, /no rendered DOM text/);
});
