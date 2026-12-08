import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, serve } from '../../../lib/runtime.mjs';

const root = fileURLToPath(new URL('../../../../kits/engine-templates/realtime/', import.meta.url));
const dir = process.argv[2];
if (!dir) throw new Error('Usage: node capture.mjs <local-evidence-directory>');
await mkdir(dir, { recursive: true });
const server = await serve(root);
const browser = await openBrowser();
const errors = [];
const start = Date.UTC(2026, 0, 1);
const desktop = { width: 1280, height: 800 };
const phone = { width: 390, height: 844 };
const entries = { switchyard: '/game/index.html', relay: '/feel-gallery/', 'relay-solo': '/feel-gallery/' };

async function open(which, lang, viewport) {
  const page = await browser.newPage({ viewport, hasTouch: viewport === phone, isMobile: viewport === phone });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 60_000);
  const query = new URLSearchParams({ lang, seed: '1' });
  if (which === 'relay-solo') query.set('play', '1');
  await page.goto(`${server.base}${entries[which]}?${query}`);
  await page.waitForFunction(() => window.__GA__?.version === 1, null, { polling: 100 });
  assert.deepEqual(await page.evaluate(() => ({
    lang: document.documentElement.lang, fits: document.documentElement.scrollWidth === innerWidth,
  })), { lang, fits: true });
  return page;
}

async function capture(page, name) {
  const path = resolve(dir, `${name}.png`);
  await page.screenshot({ path });
  console.log(path);
}

try {
  for (const which of Object.keys(entries)) {
    for (const lang of ['zh-CN', 'en']) {
      for (const [size, viewport] of Object.entries({ desktop, phone })) {
        const page = await open(which, lang, viewport);
        await capture(page, `${which}-opening-${size}-${lang}`);
        await page.close();
      }
    }
  }

  const yard = await open('switchyard', 'en', desktop);
  const state = (page) => page.evaluate(() => window.__GA__.state());
  await yard.clock.runFor(54);
  await yard.keyboard.press('ArrowLeft');
  await yard.clock.runFor(1794);
  assert.equal((await state(yard)).events[0].target, 'barrier');
  await capture(yard, 'switchyard-mid');
  await yard.clock.runFor(2440);
  const yardState = await state(yard);
  const lane = yardState.waves.find(({ fatal }) => fatal).blocked[0];
  for (let current = yardState.lane; current !== lane; current += Math.sign(lane - current)) {
    await yard.keyboard.press(lane > current ? 'ArrowRight' : 'ArrowLeft');
    await yard.clock.runFor(190);
  }
  await yard.clock.runFor(600);
  assert.equal((await state(yard)).status, 'lost');
  await capture(yard, 'switchyard-result');
  await yard.close();

  const relay = await open('relay', 'en', desktop);
  await relay.locator('#replay').click();
  await relay.clock.runFor(746);
  assert.equal((await state(relay)).points, 1);
  await capture(relay, 'relay-mid');
  await relay.clock.runFor(3254);
  assert.equal((await state(relay)).status, 'won');
  assert.equal((await state(relay)).points, 6);
  await capture(relay, 'relay-result');
  await relay.close();

  const solo = await open('relay-solo', 'en', desktop);
  await solo.locator('#play').click();
  let elapsed = 0;
  for (const beat of [35, 102, 173]) {
    await solo.clock.runFor(beat * 20 - 12 - elapsed);
    await solo.keyboard.press('Space');
    await solo.clock.runFor(50);
    elapsed = beat * 20 + 38;
    await solo.keyboard.press('e');
    if (beat === 35) {
      assert.equal((await state(solo)).points, 1);
      await capture(solo, 'relay-solo-mid');
    }
  }
  await solo.clock.runFor(500);
  assert.equal((await state(solo)).status, 'won');
  assert.equal((await state(solo)).points, 6);
  await capture(solo, 'relay-solo-result');
  await solo.close();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
