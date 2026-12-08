import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { commands } from '../lib/command-meta.mjs';
import { checkManifest, ledgerPath } from '../lib/assets.mjs';
import { browserLaunchFailure, browserSettings, loadPackage, openGame, serve } from '../lib/runtime.mjs';
import { STUDIO_ROSTER } from '../lib/team.mjs';
import { checkLiveHub } from '../../../gamehub/check-live.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const cli = path.join(repo, 'harness/cli', 'ga.mjs');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args],
  { cwd, encoding: 'utf8', timeout: 180000, env: { ...process.env, GA_NO_ANALYTICS: '1' } });

function scratch(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'ga-installed-workflow-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('every command and action resolves help before doing work, and syntax errors name the invalid token', (t) => {
  const root = scratch(t);
  const names = [...Object.keys(commands).filter((key) => key !== 'session role'),
    'style', 'assets', 'registry', 'content', 'session', ...STUDIO_ROSTER.map(({ id }) => 'session ' + id)];
  for (const name of names) {
    const result = spawnSync(process.execPath, [cli, ...name.split(' '), '--help'],
      { cwd: root, encoding: 'utf8', timeout: 8000 });
    assert.equal(result.status, 0, `${name}: ${result.error ?? result.stderr}`);
    assert.match(result.stdout, /ga /);
    assert.doesNotMatch(result.stdout, /http:\/\/(localhost|127\.0\.0\.1):\d/);
  }
  for (const [token, args] of [
    ['--polciies', ['arena', '.', '--polciies', 'random', '--trace', 'ran.json']],
    ['--port', ['hub', '--port', '7000']],
    ['publish', ['registry', 'publish', '.']],
    ['fetchh', ['assets', 'fetchh']],
    ['grey-box', ['checkpoint', '.', 'grey-box']],
    ['--title', ['init', 'scratch', '--id', 'scratch', '--title']],
  ]) {
    const result = run(root, ...args);
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.ok(result.stderr.includes(token), result.stderr);
  }
  assert.deepEqual(readdirSync(root), []);
  const style = run(root, 'styles', '--list', '--lang', 'ja');
  assert.equal(style.status, 0, style.stderr);
  assert.match(style.stderr, /using English for ja/);
});

test('nested ledger keys are platform-independent, claims control the loader, and browser settings use the manifest', (t) => {
  assert.equal(ledgerPath('C:\\pkg\\game\\assets', 'C:\\pkg\\game\\assets\\ui\\cards\\icon.png', path.win32), 'ui/cards/icon.png');
  const root = scratch(t);
  const file = path.join(root, 'ga.json');
  const manifest = { id: 'chips', title: 'Chips', genre: 'Puzzle', entry: 'game/index.html', version: '1.0.0' };
  save(file, manifest);
  assert.throws(() => loadPackage(root), /knowledgeGoal/);
  save(file, { ...manifest, claims: { knowledge: false } });
  const pkg = loadPackage(root);
  assert.equal(pkg.playerCapability, undefined);
  const ledger = pkg.path('game/assets/manifest.json');
  mkdirSync(pkg.path('game/assets/ui/cards'), { recursive: true });
  writeFileSync(pkg.path('game/assets/ui/cards/icon.webp'), 'ledger boundary fixture');
  const row = { path: 'ui/cards/icon.webp', kind: 'ui', source: { kind: 'made', license: 'CC0-1.0' } };
  save(ledger, { assets: [row] });
  assert.equal(checkManifest(pkg).ok, true);
  save(ledger, { assets: [{ ...row, path: 'ui\\cards\\icon.webp' }] });
  assert.match(checkManifest(pkg).problems.join(' '), /ui\/cards\/icon.webp is shipped but not in the manifest/);
  assert.equal(browserSettings(undefined, { manifest: { ...manifest, engine: 'godot' } }).channel, 'chrome');
  assert.notEqual(browserSettings(undefined, { manifest, channel: 'chromium' }).channel, 'chrome');
  const timeout = browserLaunchFailure(Object.assign(new Error('deadline'), { name: 'TimeoutError' }), 'chromium', 'chrome');
  assert.equal(timeout.reason, 'startup_timeout');
  assert.match(timeout.message, /Browser startup timed out/);
  const missing = browserLaunchFailure(new Error("Executable doesn't exist"), 'chromium', 'chrome');
  assert.equal(missing.reason, 'not_installed');
  assert.match(missing.message, /npx playwright install chrome/);
});

test('a missing explicit registry root fails and an empty workspace reports zero', (t) => {
  const root = scratch(t);
  const empty = run(root, 'registry', 'check', '.');
  assert.equal(empty.status, 0, empty.stderr);
  assert.match(empty.stdout, /0 entries checked/);
  const missing = run(root, 'registry', 'check', 'misspelled-root');
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /misspelled-root/);
});

test('live preflight names an absent frame policy on the isolated game response', async () => {
  const lobby = 'https://lobby.example.org/hub/';
  const game = 'https://pond.games.example.net/game/index.html';
  const fetcher = (valid) => (url) => {
    if (url.pathname.endsWith('catalog.json')) return Response.json({ games: [{ id: 'pond', playable: true }] });
    if (url.pathname.endsWith('launch.json')) return Response.json({ id: 'pond', entry: game });
    const headers = { 'content-type': 'text/html', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
    if (url.href === game) {
      if (valid) headers['content-security-policy'] = 'frame-ancestors https://lobby.example.org';
    } else if (url.pathname.includes('/play/')) {
      headers['content-security-policy'] = 'frame-src https://pond.games.example.net';
    }
    return new Response('<!doctype html>', { headers });
  };
  assert.deepEqual(await checkLiveHub(lobby, { fetcher: fetcher(true), gameId: 'pond' }), ['pond']);
  await assert.rejects(checkLiveHub(lobby, { fetcher: fetcher(false) }), /pond.*frame-ancestors/);
});

function startServer(t, cwd, entry, command, ...args) {
  const child = spawn(process.execPath, [entry, command, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.on('data', (chunk) => { errors += chunk; });
  const exit = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  const stop = async () => { if (child.exitCode === null && child.signalCode === null) child.kill(); await exit; };
  t.after(stop);
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${command} did not start: ${errors}`)), 15000);
    lines.once('line', (line) => { clearTimeout(timeout); resolve(new URL(line)); });
    exit.then(([code]) => { clearTimeout(timeout); reject(new Error(`${command} exited ${code}: ${errors}`)); });
  });
  return { ready, stop, errors: () => errors };
}

const startHub = (t, cwd, entry, ...args) => startServer(t, cwd, entry, 'hub', ...args);

test('serve prints a working URL for entry names with URL-reserved characters', async (t) => {
  const root = scratch(t);
  const entry = 'game/index #play%.html';
  save(path.join(root, 'ga.json'), {
    id: 'reserved-entry', title: 'Reserved entry', genre: 'Puzzle', entry,
    version: '1.0.0', claims: { knowledge: false },
  });
  mkdirSync(path.join(root, 'game'));
  writeFileSync(path.join(root, entry), '<title>Playable entry</title>');
  const server = startServer(t, root, cli, 'serve', '.');
  const url = await server.ready;
  assert.equal(url.hash, '');
  assert.equal(url.pathname, '/game/index%20%23play%25.html');
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '<title>Playable entry</title>');
});

test('a packed newcomer can verify, pack, preview and play a fresh game; a bad entry is rejected at both boundaries', { timeout: 480000 }, async (t) => {
  // Use the real `npm pack` package file list, with already-installed dependencies for an offline test.
  const root = scratch(t);
  const npmRoot = path.join(root, 'node_modules', 'game-anything');
  mkdirSync(npmRoot, { recursive: true });
  const archive = execFileSync('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', root],
    { cwd: repo, encoding: 'utf8' }).trim();
  execFileSync('tar', ['-xzf', path.join(root, archive), '-C', npmRoot, '--strip-components=1']);
  for (const name of ['playwright', 'playwright-core', 'sharp', 'es-module-lexer', 'parse5']) {
    symlinkSync(path.join(repo, 'node_modules', name), path.join(root, 'node_modules', name), 'dir');
  }

  const entry = path.join(npmRoot, json(path.join(npmRoot, 'package.json')).bin.ga);
  const relative = 'games/lantern-loom';
  const dir = path.join(root, relative);
  const command = (...args) => spawnSync(process.execPath, [entry, ...args],
    { cwd: root, encoding: 'utf8', timeout: 330000, env: { ...process.env, GA_NO_ANALYTICS: '1' } });
  const pass = (...args) => {
    const result = command(...args);
    assert.equal(result.status, 0, result.stdout + result.stderr + (result.error?.message ?? ''));
    return result.stdout;
  };
  const init = pass('init', relative, '--id', 'lantern-loom', '--title', 'Lantern Loom', '--title-zh', '灯火织场', '--style', 'none');
  assert.match(init, /Next steps:.*requirements.json/);
  assert.equal(existsSync(path.join(dir, 'game/style-pack')), false);
  assert.equal(json(path.join(dir, 'game/i18n/en.json')).title, 'Lantern Loom');
  assert.equal(json(path.join(dir, 'game/i18n/zh-CN.json')).title, '灯火织场');

  // The kit supplies a browser/headless toy. Make independent, geometric cover art for this test.
  const store = path.join(dir, 'store');
  mkdirSync(store);
  for (const [ratio, width, height] of [['16x9', 1280, 720], ['3x4', 900, 1200]]) {
    const svg = `<svg width="${width}" height="${height}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect width="100" height="100" fill="#233c49"/><path d="M0 100L38 42 100 100" fill="#bf744f"/>
      <circle cx="55" cy="66" r="16" fill="#e3bd63"/><path d="M55 51v30 M41 66h28" stroke="#233c49" stroke-width="2"/></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.join(store, `keyart-${ratio}.png`));
  }
  const before = command('pack', relative, '--registry-cover');
  assert.equal(before.status, 2, before.stderr);
  assert.match(before.stderr, /registrySource/);
  save(path.join(store, 'cover.json'), { registrySource: { kind: 'code', license: 'CC0-1.0', author: 'Game-Anything test fixture' } });
  assert.match(pass('pack', relative, '--registry-cover'), /Registry cover: game\/assets\/cover.webp/);
  assert.equal(json(path.join(dir, 'game/assets/manifest.json')).assets.find(({ path }) => path === 'cover.webp').source.tool, 'ga pack');
  assert.match(pass('assets', 'check', relative), /ok|asset file/i);

  const { connectStdio } = await import(pathToFileURL(path.join(npmRoot, 'harness/agent-api/js/ga-env.mjs')).href);
  const client = connectStdio(dir);
  try {
    const description = await client.describe();
    assert.equal(description.id, 'lantern-loom');
    let view = await client.reset({ seed: 600001, split: 'showcase', difficulty: 1 });
    while (view.status === 'playing') view = await client.step('wait');
    assert.equal(view.status, 'lost');
    t.diagnostic('Installed JS client reached a terminal showcase result.');
  } finally { await client.close(); }
  if (process.env.GA_INSTALLED_WORKFLOW_PYTHON) {
    const python = spawnSync(process.env.GA_INSTALLED_WORKFLOW_PYTHON, ['-B', '-c', `
import sys
from ga_gymnasium import GymEnv

env = GymEnv(command=["node", sys.argv[1], "env", sys.argv[2]])
try:
    env.reset(seed=600001, options={"split": "showcase", "difficulty": 1})
    for _ in range(12):
        _, _, done, truncated, _ = env.step(env.action_ids.index("wait"))
        if done or truncated:
            break
    assert done and not truncated
    print("GymEnv reached a terminal showcase result.")
finally:
    env.close()
`, entry, dir], { cwd: root, encoding: 'utf8', timeout: 30000,
      env: { ...process.env, GA_NO_ANALYTICS: '1', PYTHONPATH: path.join(npmRoot, 'harness/agent-api/python') } });
    assert.equal(python.status, 0, python.stdout + python.stderr);
    t.diagnostic(python.stdout.trim());
  }

  const verify = command('verify', relative, '--json');
  // The scratch greybox has no independent review. It remains valid as a local preview.
  assert.equal(verify.status, 1, verify.stdout + verify.stderr);
  assert.match(verify.stderr, /Report: .*verification.json/);
  assert.match(verify.stderr, /Verification command: npx ga verify/);
  const report = json(path.join(dir, 'qa/verification.json'));
  assert.equal(report.scope, 'full');
  assert.equal(report.checks.length, 6);
  assert.equal(report.suites.launch.status, 'PASS');
  assert.equal(report.suites.render.status, 'PASS');
  assert.equal(report.suites.blind.status, 'NOT_RUN');
  t.diagnostic(`Full default verification saved six checks with status ${report.status}; launch and render passed.`);

  const alias = root.startsWith('/private/') ? root.slice('/private'.length) : root;
  assert.equal(realpathSync(alias), realpathSync(root));
  assert.match(pass('publish', relative, '--preview', '--registry', path.join(alias, 'registry.preview.json')), /preview/);
  pass('publish', relative, '--preview');
  const register = path.join(root, 'registry.preview.json');
  const preview = json(register);
  assert.equal(preview.games[0].path, relative);
  assert.match(pass('registry', 'check', '.', '--registry', 'registry.preview.json'), /1 entries checked/);
  const first = startHub(t, root, entry);
  const url = await first.ready;
  const catalogue = await fetch(new URL('catalog.json', url)).then((response) => response.json());
  assert.deepEqual(catalogue.games.map(({ id, playable }) => [id, playable]), [['lantern-loom', true]]);
  assert.equal((await fetch(new URL(catalogue.games[0].cover, url))).status, 200);
  const launch = await fetch(new URL('play/lantern-loom/launch.json', url)).then((response) => response.json());
  assert.notEqual(new URL(launch.entry).origin, url.origin);

  const browser = await chromium.launch();
  try {
    const evidence = process.env.GA_INSTALLED_WORKFLOW_EVIDENCE_DIR;
    if (evidence) mkdirSync(evidence, { recursive: true });
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      for (const locale of ['en', 'zh-CN']) {
        await page.goto(new URL(`play/lantern-loom/?lang=${locale}`, url).href);
        const frame = page.frameLocator('iframe');
        const firstAction = frame.locator('[data-ga-action="tend-plot-0"]');
        await firstAction.waitFor({ state: 'visible' });
        if (evidence) await page.screenshot({ path: path.join(evidence, `opening-${width}x${height}-${locale}.png`) });
        if (width === 1280 && locale === 'en') {
          await firstAction.click();
          if (evidence) await page.screenshot({ path: path.join(evidence, 'mid-play.png') });
          for (let i = 0; i < 10; i++) await frame.locator('[data-ga-action="wait"]').click();
          assert.equal(await frame.locator('html').evaluate(() => window.__GA__.status()), 'lost');
          if (evidence) await page.screenshot({ path: path.join(evidence, 'result.png') });
          await frame.locator('[data-ga-restart]').click();
          assert.equal(await frame.locator('html').evaluate(() => window.__GA__.status()), 'playing');
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
  await first.stop();

  // Leave store/ and explicitly request first-party display to exercise the old fallback.
  mkdirSync(path.join(root, 'gamehub'));
  save(path.join(root, 'gamehub/catalog.config.json'), { firstParty: ['lantern-loom'] });
  preview.games[0].entry = 'game/missing.html';
  save(register, preview);
  const rejected = command('registry', 'check', '.', '--registry', 'registry.preview.json');
  assert.equal(rejected.status, 1);
  assert.match(rejected.stdout, /lantern-loom: entry differs from ga.json/);
  const second = startHub(t, root, entry);
  const rejectedUrl = await second.ready;
  const empty = await fetch(new URL('catalog.json', rejectedUrl)).then((response) => response.json());
  assert.deepEqual(empty.games, []);
  assert.equal((await fetch(new URL('play/lantern-loom/launch.json', rejectedUrl))).status, 404);
  assert.match(second.errors(), /entry differs from ga.json/);
  t.diagnostic('Preview registry listed one playable package, cover HTTP 200; changing only entry yielded zero listings and launch HTTP 404.');
});

test('a responsive browser reports a separate deadline for a game that never publishes its API', async (t) => {
  const root = scratch(t);
  mkdirSync(path.join(root, 'game'));
  writeFileSync(path.join(root, 'game/index.html'), '<title>Unready fixture</title>');
  const server = await serve(root);
  const browser = await chromium.launch();
  try {
    const game = await openGame(browser, { manifest: { entry: 'game/index.html' } }, server.base, { timeout: 300 });
    try {
      assert.equal(game.httpStatus, 200);
      assert.equal(game.agentReady, false);
      assert.match(game.readinessError, /Game response timed out.*first paint/);
    } finally { await game.context.close(); }
  } finally {
    await browser.close();
    await server.close();
  }
});

test('ready `Chromium` proves starter parity and replays a browser-only state mismatch', { timeout: 120000 }, (t) => {
  const root = scratch(t);
  const game = path.join(root, 'starter');
  const init = run(root, 'init', game, '--id', 'starter-replay', '--title', 'Replay Test', '--style', 'none');
  assert.equal(init.status, 0, init.stdout + init.stderr);
  const card = run(root, 'runcard', game, '--n', '8', '--out', 'card');
  assert.equal(card.status, 0, card.stdout + card.stderr);
  assert.equal(json(path.join(root, 'card/run-card.json')).sample.split, 'showcase');
  const verify = () => run(root, 'verify', game, '--only', 'env', '--json');

  const absent = spawnSync(process.execPath, [cli, 'verify', game, '--only', 'env', '--json'], {
    cwd: root, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, GA_BROWSER_ENGINE: 'chromium', GA_CHROMIUM_CHANNEL: '', PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'empty-cache') },
  });
  assert.equal(absent.status, 1, absent.stderr);
  const headless = JSON.parse(absent.stdout).suites.env;
  assert.equal(headless.status, 'NOT_RUN', headless.summary);
  assert.equal(headless.details.tasks.length, 12);
  assert.match(headless.summary, /npx playwright install chromium/);
  assert.equal(headless.details.browser.reason, 'not_installed');

  const healthy = verify();
  assert.equal(healthy.status, 0, healthy.stdout + healthy.stderr);
  assert.ok(JSON.parse(healthy.stdout).suites.env.details.equivalence.steps > 0);
  const script = path.join(game, 'game/main.js');
  const source = readFileSync(script, 'utf8');
  writeFileSync(script, source.replace('window.__GA__ = K.api;',
    'window.__GA__ = { ...K.api, state: () => ({ ...K.api.state(), browserOnlyKey: true }) };'));
  const broken = verify();
  assert.equal(broken.status, 1, broken.stderr + broken.stdout);
  const suite = JSON.parse(broken.stdout).suites.env;
  assert.match(suite.summary, /diverge at step 0.*browserOnlyKey/);
  const file = path.join(game, suite.details.replayFile);
  const reproduced = run(root, 'replay', game, file);
  assert.equal(reproduced.status, 1, reproduced.stdout + reproduced.stderr);
  assert.equal(JSON.parse(reproduced.stdout).phase, 'reset');
  writeFileSync(script, source);
  const repaired = run(root, 'replay', game, file);
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.equal(JSON.parse(repaired.stdout).matches, true);
});
