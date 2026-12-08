import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AGENT_SCRIPT, serve } from '../lib/runtime.mjs';
import { workerBrowser } from './worker-browser.mjs';

const getBrowser = workerBrowser();

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const starter = fileURLToPath(new URL('../../kits/engine-templates/realtime/', import.meta.url));

function prepare(t, fixture) {
  const dir = mkdtempSync(path.join(os.tmpdir(), `${fixture}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(path.join(fixtures, 'rt-good'), dir, {
    recursive: true,
    filter: (source) => path.basename(source) !== 'qa',
  });

  // Apply just the mutant's change so all three packages exercise the same starter.
  if (fixture !== 'rt-good') {
    const config = path.join(fixtures, fixture, 'mutation.json');
    const { file, original, replacement } = JSON.parse(readFileSync(config, 'utf8'));
    const target = path.join(dir, file);
    const source = readFileSync(target, 'utf8');
    assert.equal(source.split(original).length, 2, `${fixture} must change exactly one place`);
    writeFileSync(target, source.replace(original, () => replacement));
  }
  return dir;
}

function run(command, dir, only) {
  const args = [cli, command, dir, '--json'];
  if (only) args.push('--only', only);
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
  try {
    return { code: 0, report: JSON.parse(execFileSync(process.execPath, args, opts)) };
  } catch (error) {
    if (error.status !== 1) throw error;
    return { code: error.status, report: JSON.parse(error.stdout) };
  }
}

test('rt-good passes validate and playtest', (t) => {
  const dir = prepare(t, 'rt-good');
  for (const command of ['validate', 'playtest']) {
    const { code, report } = run(command, dir);
    assert.equal(code, 0, JSON.stringify(report.suites));
    assert.equal(report.status, 'PASS');
  }
});

test('rt-autoloop fails the determinism idle-drift check', (t) => {
  const dir = prepare(t, 'rt-autoloop');
  const { code, report } = run('validate', dir, 'determinism');
  const suite = report.suites.determinism;
  assert.equal(code, 1, JSON.stringify(suite));
  assert.equal(suite.status, 'FAIL');
  assert.equal(suite.details.diffs.length, 1);
  assert.match(suite.details.diffs[0], /state changes by itself in test mode.*without any step/);
});

test('rt-tooeasy fails outcome because random agents win', (t) => {
  const dir = prepare(t, 'rt-tooeasy');
  const { code, report } = run('playtest', dir, 'outcome');
  const suite = report.suites.outcome;
  assert.equal(code, 1, JSON.stringify(suite));
  assert.equal(suite.status, 'FAIL');
  assert.match(suite.summary, /random play wins .*too easy/);
});

test('real-time play accepts keyboard and touch, and hands off the clock to agents', async (t) => {
  const dir = prepare(t, 'rt-good');
  const server = await serve(dir);
  t.after(server.close);
  const browser = await getBrowser();
  const page = await browser.newPage({ hasTouch: true });
  t.after(() => page.close());
  const url = `${server.base}/game/index.html`;
  const state = () => page.evaluate(() => {
    const { turn, lane } = window.__GA__.state();
    return { turn, lane };
  });

  const start = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 60000);
  await page.goto(url);
  await page.clock.runFor(450);
  assert.deepEqual(await state(), { turn: 4, lane: 1 });

  await page.keyboard.press('ArrowLeft');
  await page.clock.runFor(100);
  assert.deepEqual(await state(), { turn: 5, lane: 0 });

  const right = await page.locator('[data-ga-action="right"]').boundingBox();
  await page.touchscreen.tap(right.x + right.width / 2, right.y + right.height / 2);
  await page.clock.runFor(100);
  assert.deepEqual(await state(), { turn: 6, lane: 1 });

  await page.addScriptTag({ content: AGENT_SCRIPT });
  await page.clock.runFor(1500);
  assert.deepEqual(await state(), { turn: 6, lane: 1 });
  await page.evaluate(() => window.__GA__.step('right'));
  assert.deepEqual(await state(), { turn: 7, lane: 2 });

  await page.goto(`${url}?fast=1`);
  await page.clock.runFor(1500);
  assert.deepEqual(await state(), { turn: 0, lane: 1 });
  await page.evaluate(() => window.__GA__.step('wait'));
  assert.deepEqual(await state(), { turn: 1, lane: 1 });
});

test('the realtime starter stages rule cues during keyboard and touch play', async (t) => {
  const server = await serve(starter);
  t.after(server.close);
  const browser = await getBrowser();
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
  t.after(() => page.close());
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.addInitScript(() => {
    window.cuePitches = [];
    const makeOscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const oscillator = makeOscillator.call(this);
      const setPitch = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
      oscillator.frequency.setValueAtTime = (pitch, now) => {
        window.cuePitches.push(pitch);
        return setPitch(pitch, now);
      };
      return oscillator;
    };
  });
  const start = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 60000);
  await page.goto(`${server.base}/game/index.html`);
  await page.evaluate(() => window.GAI18n);

  const state = () => page.evaluate(() => window.__GA__.state());
  const pixel = (x, y) => page.locator('#yard').evaluate((canvas, point) => {
    const fit = Math.min(canvas.width / 720, canvas.height / 320);
    const left = (canvas.width - 720 * fit) / 2;
    const top = (canvas.height - 320 * fit) / 2;
    return [...canvas.getContext('2d').getImageData(left + point.x * fit, top + point.y * fit, 1, 1).data];
  }, { x, y });

  await page.clock.runFor(50);
  await page.keyboard.press('Space'); // unlock audio before the warning
  assert.equal(await page.locator('[data-ga-action="wait"]').evaluate((el) =>
    el.classList.contains('acknowledged')), true);
  await page.clock.runFor(1500);
  assert.equal((await state()).turn, 15);
  assert.deepEqual((await state()).events.map(({ kind }) => kind), ['telegraph']);
  assert.deepEqual(await pixel(180, 256), [187, 118, 41, 255]);

  await page.clock.runFor(200);
  await page.keyboard.press('ArrowRight');
  await page.clock.runFor(100);
  assert.equal((await state()).sparks, 1);
  assert.deepEqual((await state()).events.map(({ kind }) => kind), ['steer', 'hit']);
  assert.deepEqual(await pixel(540, 230), [161, 107, 17, 255]);

  await page.evaluate(() => window.__GA__.reset(1));
  await page.clock.runFor(50);
  const left = await page.locator('[data-ga-action="left"]').boundingBox();
  await page.touchscreen.tap(left.x + left.width / 2, left.y + left.height / 2);
  assert.equal(await page.locator('[data-ga-action="left"]').evaluate((el) =>
    getComputedStyle(el).backgroundColor), 'rgb(185, 205, 181)');
  await page.clock.runFor(1800);
  assert.equal((await state()).lane, 0);
  assert.deepEqual((await state()).events.map(({ kind }) => kind), ['hit', 'stagger']);
  assert.deepEqual(await pixel(180, 249), [242, 197, 124, 255]);
  await page.clock.runFor(300);
  assert.equal((await state()).turn, 21, 'the clock advances through impact and recovery');
  assert.deepEqual(await pixel(180, 249), [169, 195, 167, 255]);
  assert.deepEqual(await page.evaluate(() => window.cuePitches), [310, 620, 310, 175]);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => window.__GA__.reset(1));
  await page.clock.runFor(50);
  await page.keyboard.press('ArrowLeft');
  await page.clock.runFor(1800);
  const cameraNudge = () => page.locator('#yard').evaluate((canvas) => {
    const fit = Math.min(canvas.width / 720, canvas.height / 320);
    return canvas.getContext('2d').getTransform().e - (canvas.width - 720 * fit) / 2;
  });
  assert.notEqual(await cameraNudge(), 0);
  await page.clock.runFor(300);
  assert.equal(await cameraNudge(), 0);
  assert.deepEqual(errors, []);
});
