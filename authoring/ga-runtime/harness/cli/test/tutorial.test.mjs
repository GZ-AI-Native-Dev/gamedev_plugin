import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { onboarding } from '../lib/suites.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { validateScript } from '../../skills/ga-ux-flow/kit/tutorial.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const kit = 'skills/ga-ux-flow/kit';
const entry = `${kit}/demo/index.html`;
const packs = ['ink-and-paper', 'bold-comic'];
let browser, demoServer;

before(async () => {
  browser = await openBrowser();
  demoServer = await serve(repo);
});
after(async () => {
  try { await demoServer?.close(); }
  finally { await browser?.close(); }
});

function fixture(t, empty) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-tutorial-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  cpSync(path.join(repo, 'harness/cli/test/fixtures/tutorial-guided'), root, { recursive: true });
  cpSync(path.join(repo, 'harness', kit), path.join(root, 'game', kit), { recursive: true });
  const styles = path.join(root, 'game/kits/style-packs');
  for (const pack of [...packs, '_shared']) mkdirSync(path.join(styles, pack), { recursive: true });
  for (const pack of packs) {
    for (const file of ['pack.json', 'theme.css']) cpSync(path.join(repo, 'harness/kits/style-packs', pack, file), path.join(styles, pack, file));
  }
  cpSync(path.join(repo, 'harness/kits/style-packs/_shared/kit.css'), path.join(styles, '_shared/kit.css'));
  if (empty) cpSync(path.join(repo, 'harness/cli/test/fixtures/tutorial-empty/tutorial.json'),
    path.join(root, 'game', kit, 'demo/tutorial.json'));
  return root;
}

async function runOnboarding(t, empty) {
  const root = fixture(t, empty);
  const pkg = loadPackage(root);
  const server = await serve(root, { scope: 'game' });
  try {
    const result = await onboarding({ pkg, browser, base: server.base });
    t.diagnostic(`${result.status} ${result.summary}`);
    assert.deepEqual(result.details.unavailable, []);
    return result;
  } finally {
    await server.close();
  }
}

test('the script accepts no guidance and rejects malformed or untranslated active steps', () => {
  assert.doesNotThrow(() => validateScript({ version: 1, steps: [] }, {}));
  assert.throws(() => validateScript({ version: 2, steps: [] }, {}), /version 1/);
  const strings = { goal: 'Cross', prompt: 'Pull', confirm: 'Track lined up', 'tutorial.skip': 'Skip', 'tutorial.replay': 'Replay' };
  const script = { version: 1, goal: 'goal', steps: [{ action: 'pull-lever', prompt: 'prompt', confirm: 'confirm' }] };
  assert.doesNotThrow(() => validateScript(script, strings));
  assert.throws(() => validateScript(script, { ...strings, confirm: ' ' }), /Missing tutorial string "confirm"/);
  assert.throws(() => validateScript({ ...script, steps: [{ ...script.steps[0], target: false }] }, strings), /Invalid tutorial step/);
});

test('HX2 accepts the game with the tutorial kit in both locales', async (t) => {
  const result = await runOnboarding(t, false);
  assert.equal(result.status, 'PASS');
  for (const row of result.details.firstMinute) {
    assert.equal(row.prompts.length, 1);
    assert.equal(row.prompts[0].nearAction, true);
    assert.equal(row.confirmed.key, 'pull-lever');
    assert.equal(row.next.key, 'clear-signal');
    assert.ok(row.confirmed.ms <= row.next.ms && row.next.ms <= 60000);
    t.diagnostic(`${row.lang}: confirmation ${row.confirmed.ms} ms, next prompt ${row.next.ms} ms`);
  }
  assert.equal(result.details.firstMinute.length, 2);
});

test('HX2 rejects the same playable game when its only guidance steps are removed', async (t) => {
  const result = await runOnboarding(t, true);
  assert.equal(result.status, 'FAIL');
  assert.equal(result.details.busy, 1);
  for (const lang of ['zh-CN', 'en']) {
    assert.ok(result.details.problems.some((p) => p.startsWith(`${lang}: show one visible prompt`)));
    assert.ok(result.details.problems.some((p) => p.startsWith(`${lang}: click "pull-lever" must change game state`)));
  }
  const root = fixture(t, true);
  const server = await serve(root, { scope: 'game' });
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  try {
    await page.goto(`${server.base}/game/${entry}?lang=en`);
    await page.locator('[data-ga-action="pull-lever"]').click();
    await page.locator('[data-ga-action="clear-signal"]').click();
    assert.equal(await page.evaluate(() => window.__GA__.status()), 'won');
    assert.equal(await page.locator('.ga-tutorial').count(), 0);
    await page.getByRole('button', { name: 'Run again' }).click();
    assert.deepEqual(await page.evaluate(() => window.__GA__.state()), { beat: 0 });
  } finally {
    await page.close();
    await server.close();
  }
});

test('on a phone the spotlight passes through input, supports skip and replay, and respects reduced motion', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    await page.goto(`${demoServer.base}/harness/${entry}?pack=bold-comic&lang=zh-CN`);
    const first = page.locator('[data-ga-action="pull-lever"]');
    const next = page.locator('[data-ga-action="clear-signal"]');
    const skip = page.locator('[data-tutorial-control="skip"]');
    const replay = page.locator('[data-tutorial-control="replay"]');
    await first.waitFor();
    assert.equal(await page.locator('.ga-tutorial__cue').evaluate((el) => getComputedStyle(el).animationName), 'none');

    await page.touchscreen.tap(24, 165);
    assert.equal(await page.locator('[data-ga-prompt]').getAttribute('data-ga-prompt'), 'pull-lever');
    assert.equal(await page.locator('[data-ga-confirmed]').count(), 0);

    await skip.tap();
    assert.equal(await page.locator('[data-ga-prompt]').count(), 0);
    await first.tap();
    assert.deepEqual(await page.evaluate(() => window.__GA__.state()), { beat: 1 });
    assert.equal(await page.locator('[data-ga-confirmed]').count(), 0);
    await replay.tap();
    assert.deepEqual(await page.evaluate(() => window.__GA__.state()), { beat: 0 });

    await first.tap();
    assert.equal(await page.locator('[data-ga-confirmed="pull-lever"]').textContent(), '轨道已接通。');
    assert.equal(await page.locator('[data-ga-prompt="clear-signal"]').textContent(), '点亮信号绿灯。');
    assert.equal(await next.isVisible(), true);
    await next.tap();
    assert.equal(await page.locator('[data-ga-confirmed="clear-signal"]').textContent(), '绿灯亮了。');
    assert.equal(await page.locator('.result').textContent(), '火车过桥了。');
    await replay.tap();
    assert.equal(await first.isVisible(), true);
  } finally {
    await page.close();
  }
});

test('keyboard activation applies the normal actions, then focuses the next control', async () => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  try {
    await page.goto(`${demoServer.base}/harness/${entry}?lang=en`);
    const first = page.locator('[data-ga-action="pull-lever"]');
    await first.waitFor();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.gaAction), 'pull-lever');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.gaAction), 'clear-signal');
    await page.keyboard.press('Space');
    assert.equal(await page.evaluate(() => window.__GA__.status()), 'won');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.tutorialControl), 'replay');
  } finally {
    await page.close();
  }
});

for (const engine of ['phaser', 'three']) {
  test(`${engine} projects and follows a world target while the real control still receives clicks`, async () => {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    try {
      await page.goto(`${demoServer.base}/harness/cli/test/fixtures/tutorial-engines/index.html?engine=${engine}`);
      try { await page.waitForFunction(() => window.fixture, null, { timeout: 8000 }); }
      catch (err) { throw new Error(errors.join('\n') || err.message); }
      assert.equal(await page.evaluate(() => window.fixture.check()), true);
      assert.equal(await page.evaluate(() => window.fixture.invalidAction()), false);
      assert.equal(await page.locator('[data-ga-confirmed]').count(), 0);
      const spot = page.locator('.ga-tutorial__spot');
      const initial = await spot.evaluate((node) => node.style.left);
      await page.evaluate(() => window.fixture.moveCamera());
      await page.waitForFunction((left) => document.querySelector('.ga-tutorial__spot').style.left !== left, initial);
      assert.equal(await page.evaluate(() => window.fixture.check()), true);
      await page.locator('[data-ga-action="move"]').click();
      assert.equal(await page.locator('[data-ga-confirmed="move"]').textContent(), 'Marker moved.');
      await page.evaluate(() => window.fixture.translate());
      assert.equal(await page.locator('[data-ga-confirmed="move"]').textContent(), 'Marqueur déplacé.');
      await page.evaluate(() => window.fixture.destroy());
      assert.equal(await page.locator('.ga-tutorial').count(), 0);
    } finally {
      await page.close();
    }
  });
}
