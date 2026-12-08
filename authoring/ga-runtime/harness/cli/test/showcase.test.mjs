import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { openBrowser, serve } from '../lib/runtime.mjs';
import { buildShowcase, validateShowcasePlan } from '../lib/showcase.mjs';

function plan() {
  const cut = (from, to) => ({ recording: 'record/recording.json', clip: 'win-desktop.webm', from, to });
  return {
    id: 'dock-rescue',
    palette: { ink: '#241f3a', surface: '#ffe174', accent: '#842950', onAccent: '#ffffff' },
    copy: { en: { title: 'Dock <&>', pitch: 'Tow the ships home.', play: '../game/en.html?lang=en&seed=1' },
      'zh-CN': { title: '码头救援', pitch: '把船拖回码头。', play: '../game/zh.html' } },
    cover: { shot: 2, locale: 'en', focus: [0.5, 0.65] },
    shots: Array.from({ length: 4 }, (_, i) => ({
      files: { en: `en-${i}.png`, 'zh-CN': `zh-${i}.png` },
      captions: { en: `Ship ${i + 1}`, 'zh-CN': `船只 ${i + 1}` },
    })),
    videoLocale: 'en',
    trailer: Array.from({ length: 6 }, () => [cut(0.5, 1.4), cut(3.3, 4.2), cut(5.8, 6.7)]).flat(),
    preview: [cut(5.8, 6.7), cut(0.5, 1.4)],
  };
}

async function workspace(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-showcase-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'record'));
  return root;
}

test('showcase validates shipped copy, separate frames, local media and exact planned duration bounds', () => {
  assert.doesNotThrow(() => validateShowcasePlan(plan()));
  const variants = [
    [(p) => { p.cover.locale = 'fr'; }, /Hub cover locale must have shipped showcase copy/],
    [(p) => { p.videoLocale = 'fr'; }, /Video locale must have shipped showcase copy/],
    [(p) => { p.copy.en.play = 'javascript:alert(1)'; }, /HTTP/],
    [(p) => { p.copy.en.play = '//other.test/play'; }, /HTTP/],
    [(p) => { p.palette.ink = '#fff}<script>'; }, /hex color/],
    [(p) => { p.shots[1].files.en = p.shots[0].files.en; }, /separate/],
    [(p) => { p.shots[1].files.en = '../outside.png'; }, /inside/],
    [(p) => { p.trailer[0].clip = 'unrelated.webp'; }, /WebM or MP4/],
    [(p) => { p.trailer = [p.trailer[0]]; }, /15 and 30/],
    [(p) => { p.preview[0].to = 25; }, /and 20/],
    [(p) => { p.cover.focus[0] = 1.2; }, /coordinates/],
    [(p) => { p.cover.zoom = 3; }, /zoom/],
  ];
  for (const [mutate, reason] of variants) {
    const bad = plan();
    mutate(bad);
    assert.throws(() => validateShowcasePlan(bad), reason);
  }
});

test('showcase accepts a ja-only release and rejects copy for an unshipped locale', () => {
  const japanese = plan();
  japanese.copy = { ja: japanese.copy.en };
  for (const shot of japanese.shots) {
    shot.files = { ja: shot.files.en };
    shot.captions = { ja: '開場' };
  }
  japanese.cover.locale = japanese.videoLocale = 'ja';
  assert.equal(validateShowcasePlan(japanese, { default: 'ja', locales: ['ja'] }), japanese);
  assert.throws(() => validateShowcasePlan(japanese, { default: 'en', locales: ['en'] }), /does not ship locale ja/);
});

test('showcase rejects a clip missing from the capture manifest or cut past its end before creating a kit', async (t) => {
  const root = await workspace(t);
  const script = path.join(root, 'plan.json');
  const out = path.join(root, 'kit');
  const report = path.join(root, 'record', 'recording.json');
  await writeFile(script, JSON.stringify(plan()));
  await writeFile(report, JSON.stringify({ clips: [{ file: 'other.webm', duration: 12 }] }));
  await assert.rejects(buildShowcase(script, { out, ffmpeg: false }), /missing from ga record manifest/);
  await writeFile(report, JSON.stringify({ clips: [{ file: 'win-desktop.webm', duration: 3 }] }));
  await assert.rejects(buildShowcase(script, { out, ffmpeg: false }), /ends at 3s/);
  await assert.rejects(access(out), { code: 'ENOENT' });
});

test('showcase records a multi-cut MP4 in the verification browser and serves each localized store page', { timeout: 90_000 }, async (t) => {
  const root = await workspace(t);
  const browser = await openBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const file = 'win-desktop.webm';
  try {
    await page.setContent('<style>body{margin:0;background:#e02020}</style>');
    await page.screencast.start({ path: path.join(root, 'record', file), size: { width: 320, height: 180 }, fps: 24 });
    // Each colour holds 2.5s and every sampled cut sits at least 1.2s inside its phase, so a loaded runner
    // that delivers the colour change late still records the cuts in order.
    await page.waitForTimeout(2500);
    await page.evaluate(() => { document.body.style.background = '#16bc35'; });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { document.body.style.background = '#214efa'; });
    await page.waitForTimeout(2500);
    await page.screencast.stop();
  } finally { await page.close(); }

  const planFile = path.join(root, 'plan.json'), out = path.join(root, 'kit');
  const releasePlan = plan();
  releasePlan.copy.ja = { title: '波止場', pitch: '波止場に船を運ぼう。', play: '../game/ja.html' };
  releasePlan.cover.locale = releasePlan.videoLocale = 'ja';
  for (const [index, shot] of releasePlan.shots.entries()) {
    shot.files.ja = `ja-${index + 1}.png`;
    shot.captions.ja = '波止場の場面';
  }
  await writeFile(path.join(root, 'ga.json'), JSON.stringify({ id: releasePlan.id,
    i18n: { locales: ['en', 'zh-CN', 'ja'], default: 'en' } }));
  await writeFile(planFile, JSON.stringify(releasePlan));
  await writeFile(path.join(root, 'record', 'recording.json'), JSON.stringify({ clips: [{ file, duration: 7.4 }] }));
  for (const shot of releasePlan.shots) {
    for (const image of Object.values(shot.files)) {
      await sharp({ create: { width: 320, height: 200, channels: 3, background: '#194347' } })
        .png().toFile(path.join(root, image));
    }
  }
  const result = await buildShowcase(planFile, { out, browser, ffmpeg: false });
  assert.equal(result.trailer.encoder, 'browser');
  assert.equal(result.trailer.locale, 'ja');
  assert.equal(result.pages.ja, 'ja.html');
  assert.ok(result.trailer.duration >= 15 && result.trailer.duration <= 30);
  assert.ok(result.hub.duration > 1 && result.hub.duration <= 20);
  assert.equal(result.hub.totalBytes, (await stat(path.join(out, result.hub.cover))).size + (await stat(path.join(out, result.hub.preview))).size);
  assert.ok(result.hub.totalBytes <= 3_000_000);
  assert.equal((await readFile(path.join(out, result.hub.preview))).toString('ascii', 4, 8), 'ftyp');
  const cover = await sharp(path.join(out, result.hub.cover)).metadata();
  assert.deepEqual([cover.format, cover.width, cover.height], ['webp', 640, 360]);
  await assert.rejects(buildShowcase(planFile, { out, browser, ffmpeg: false }), /already exists/);

  const server = await serve(root);
  try {
    const preview = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await preview.goto(`${server.base}/kit/`);
      assert.equal(await preview.title(), 'Dock <&>');
      assert.equal(await preview.locator('figure').count(), 4);
      const hero = await preview.locator('.hero img').boundingBox();
      assert.ok(Math.abs(hero.width / hero.height - 16 / 9) < 0.02);
      await preview.waitForFunction(() => document.querySelector('video').duration >= 15);
      // Sample the first 2.7s of the trailer every 0.1s: the red, green and blue source cuts must each appear
      // once, in that order, for at least 0.5s.
      const timeline = await preview.locator('video').evaluate(async (video) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d');
        let colors = '';
        for (let step = 0; step < 27; step += 1) {
          const seek = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
          video.currentTime = 0.05 + step * 0.1;
          await seek;
          ctx.drawImage(video, 500, 250, 60, 60, 0, 0, 1, 1);
          const rgb = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
          colors += 'RGB'[rgb.indexOf(Math.max(...rgb))];
        }
        return colors;
      }, undefined, { timeout: 30_000 });
      assert.match(timeline, /^R{5,}G{5,}B{5,}$/, `discontinuous source cuts play in order: ${timeline}`);
      await preview.getByRole('link', { name: '简体中文' }).click();
      assert.equal(await preview.title(), '码头救援');
      assert.equal(await preview.locator('html').getAttribute('lang'), 'zh-CN');
      assert.equal(await preview.getByRole('link', { name: '在浏览器中玩' }).getAttribute('href'), '../game/zh.html');
      assert.equal(await preview.locator('figure').count(), 4);
      await preview.getByRole('link', { name: '日本語' }).click();
      assert.equal(await preview.title(), '波止場');
      assert.equal(await preview.locator('video').getAttribute('lang'), 'ja');
    } finally { await preview.close(); }
  } finally { await server.close(); }
});
