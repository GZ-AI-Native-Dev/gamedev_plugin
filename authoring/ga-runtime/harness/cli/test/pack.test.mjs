import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { buildPack, readBoxes, readStyle, readTitles, readGame } from '../lib/pack.mjs';
import { dominantShare, logoText, RATIOS } from '../lib/pack-cover.mjs';
import { judgeMotion, MOTION, motionReport, sampleTimes, seededRandomScript } from '../lib/pack-gif.mjs';
import { openBrowser } from '../lib/runtime.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'fixtures', 'pack-tiny');
const GA = path.join(HERE, '..', 'ga.mjs');
const run = promisify(execFile);

/** No-text stand-in key art: a night river with lanterns, drawn as SVG. */
async function keyart(width, height) {
  const dots = Array.from({ length: 14 }, (_, i) => `<circle cx="${(i * 137) % width}" cy="${height * 0.45 + ((i * 53) % (height * 0.4))}" r="${height * 0.03}" fill="hsl(${30 + i * 3} 90% 60%)"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#7b8fb8"/><stop offset="0.6" stop-color="#2a3d66"/><stop offset="1" stop-color="#14203a"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/><rect y="${height * 0.72}" width="100%" height="${height * 0.28}" fill="#1c3358"/>${dots}
<rect x="${width * 0.55}" y="${height * 0.76}" width="${width * 0.2}" height="${height * 0.06}" fill="#f2c14e"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function workspace(t, { art = true } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-pack-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'pack-tiny');
  await cp(FIXTURE, dir, { recursive: true });
  if (art) {
    const store = path.join(dir, 'store');
    await mkdir(store, { recursive: true });
    await writeFile(path.join(store, 'keyart-16x9.png'), await keyart(1600, 900));
    await writeFile(path.join(store, 'keyart-3x4.png'), await keyart(960, 1280));
  }
  return dir;
}

let shared;
async function browser(t) {
  shared ??= await openBrowser();
  return shared;
}
test.after(() => shared?.close());

test('logo rule: subtitles drop, at most four words or eight CJK characters', () => {
  assert.equal(logoText('Lantern Ferry: A River Night Puzzle', 'en'), 'LANTERN FERRY');
  assert.equal(logoText('Objection!', 'en'), 'OBJECTION!');
  assert.equal(logoText('Objection!', 'en', { uppercase: false }), 'Objection!');
  assert.equal(logoText('灯笼渡船：夜河', 'zh-CN'), '灯笼渡船');
  assert.throws(() => logoText('One Two Three Four Five', 'en'), /1–4/);
  assert.throws(() => logoText('一二三四五六七八九', 'zh-CN'), /1–8/);
  assert.throws(() => logoText('   ', 'en'), /missing/);
});

test('titles come from the locale tables, store/cover.json wins, and safe boxes are bounded', () => {
  const game = readGame(FIXTURE);
  assert.deepEqual(readTitles(game), { en: 'Lantern Ferry: A River Night Puzzle', 'zh-CN': '灯笼渡船' });
  assert.deepEqual(readTitles({ ...game, cover: { title: { en: 'Ferry', 'zh-CN': '渡' } } }), { en: 'Ferry', 'zh-CN': '渡' });
  assert.throws(() => readTitles({ ...game, languages: { ...game.languages, dir: 'nowhere' }, cover: {} }), /no en title/);
  assert.deepEqual(readBoxes({ cover: {} })['16x9'], RATIOS['16x9'].box);
  assert.throws(() => readBoxes({ cover: { logo: { box: { '16x9': [0.2, 0.6, 0.8, 0.9] } } } }), /bottom 20%/);
  assert.throws(() => readBoxes({ cover: { logo: { box: { '3x4': [0, 0.05, 0.9, 0.3] } } } }), /3% margin/);
  // Touching logo bands must separate: a fill the same as its rim is refused.
  assert.throws(() => readStyle({ manifest: {}, cover: { colors: { fill: '#ffffff', rim: '#fffffe' } } }), /fill and rim/);
  assert.throws(() => readStyle({ manifest: {}, cover: { colors: { rim: '#1d1b2f' } } }), /rim and stroke/);
  assert.throws(() => readStyle({ manifest: {}, cover: { colors: { fill: 'red' } } }), /hex/);
});

test('blank-frame measure: a flat frame is one colour, a scene is not', async () => {
  const flat = Buffer.alloc(160 * 100 * 3, 250);
  assert.equal(dominantShare(flat), 1);
  const scene = await sharp(await keyart(160, 100)).removeAlpha().raw().toBuffer();
  assert.ok(dominantShare(scene) < 0.995);
});

test('motion gate: two-sided on healthy and mutated clips', () => {
  const ok = { blank: [], movingSeconds: 13, seconds: 17, movingShare: 13 / 17, longestStill: 3.0 };
  // Healthy Objection! run used for calibration passes; each mutation fails on its own rule.
  assert.doesNotThrow(() => judgeMotion(ok));
  assert.throws(() => judgeMotion({ ...ok, blank: [{ at: 1.5, share: 0.999 }] }), /blank frame/);
  assert.throws(() => judgeMotion({ ...ok, movingSeconds: 8, movingShare: 8 / 17 }), /visible motion in 8 of 17/);
  assert.throws(() => judgeMotion({ ...ok, longestStill: MOTION.maxStillSeconds + 0.1 }), /holds still/);
  const frames = [{ t: 0 }, { t: 0.2 }, { t: 0.5 }];
  assert.deepEqual(sampleTimes(frames, 0, 0.5, 10), [0, 0, 1, 1, 1, 2]);
  assert.match(seededRandomScript(7), /Math\.random/);
});

test('ga pack composes covers for both locales and ratios with a hub card under budget', async (t) => {
  const dir = await workspace(t);
  const report = await buildPack(dir, { browser: await browser(t) });
  assert.equal(report.logos.en, 'LANTERN FERRY');
  assert.equal(report.logos['zh-CN'], '灯笼渡船');
  for (const locale of ['en', 'zh-CN']) {
    for (const [ratio, { width, height }] of Object.entries(RATIOS)) {
      const facts = report.covers[locale][ratio];
      for (const ext of ['png', 'webp']) {
        const meta = await sharp(path.join(dir, `store/cover-${ratio}.${locale}.${ext}`)).metadata();
        assert.deepEqual([meta.width, meta.height], [width, height], `${locale} ${ratio} ${ext}`);
      }
      const [x0, y0, x1, y1] = facts.box;
      assert.ok(facts.ink.left >= x0 * width && facts.ink.top >= y0 * height, `${locale} ${ratio} ink starts inside`);
      assert.ok(facts.ink.left + facts.ink.width <= x1 * width && facts.ink.top + facts.ink.height <= y1 * height, `${locale} ${ratio} ink ends inside`);
      assert.ok(facts.logoShare >= 0.08 && facts.edgeContrast >= 3);
    }
    const hub = await sharp(path.join(dir, `store/hub-cover.${locale}.webp`)).metadata();
    assert.deepEqual([hub.width, hub.height], [640, 360]);
    assert.ok(report.covers[locale].hub.bytes <= report.covers[locale].hub.budget);
  }
  // The logo really is on the cover: the title band differs from the bare key art.
  const band = { left: 384, top: 54, width: 1152, height: 270 };
  const cover = await sharp(path.join(dir, 'store/cover-16x9.en.png')).extract(band).raw().toBuffer();
  const bare = await sharp(path.join(dir, 'store/keyart-16x9.png')).resize(1920, 1080).extract(band).removeAlpha().raw().toBuffer();
  let diff = 0;
  for (let i = 0; i < bare.length; i++) diff += Math.abs(cover[i] - bare[i]);
  assert.ok(diff / bare.length > 8, 'title band changed');
  assert.ok(JSON.parse(await readFile(path.join(dir, 'store/pack-report.json'), 'utf8')).covers);
  await assert.rejects(stat(path.join(dir, 'store/keyart-job')), { code: 'ENOENT' }, 'no key art job without --keyart');
});

test('ga pack refuses missing, mis-shaped or blank key art', async (t) => {
  const dir = await workspace(t, { art: false });
  await assert.rejects(buildPack(dir, { browser: await browser(t) }), /keyart-16x9.png is missing.*--keyart/);
  const store = path.join(dir, 'store');
  await writeFile(path.join(store, 'keyart-16x9.png'), await keyart(1600, 1200));
  await writeFile(path.join(store, 'keyart-3x4.png'), await keyart(960, 1280));
  await assert.rejects(buildPack(dir, { browser: await browser(t) }), /must be 16:9/);
  await writeFile(path.join(store, 'keyart-16x9.png'), await keyart(1024, 576));
  await assert.rejects(buildPack(dir, { browser: await browser(t) }), /at least 1280×720/);
  await writeFile(path.join(store, 'keyart-16x9.png'), await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#808080' } }).png().toBuffer());
  await assert.rejects(buildPack(dir, { browser: await browser(t) }), /looks blank/);
});

test('ga pack --gif records a seeded run into a GIF and WebP under 3 MB', async (t) => {
  const dir = await workspace(t);
  const opts = { browser: await browser(t), skipCovers: true, gif: path.join(dir, 'steps.mjs'), from: '0', to: '3', seed: '42' };
  const first = await buildPack(dir, opts);
  assert.equal(first.gif.seed, 42);
  assert.ok(first.gif.gifBytes <= 3_000_000 && first.gif.webpBytes <= 3_000_000);
  const gif = await sharp(path.join(dir, 'store/play.gif'), { animated: true }).metadata();
  // The GIF merges identical neighbouring frames; its running time still covers the whole window.
  assert.equal(gif.pages, first.gif.gifFrames);
  assert.ok(Math.abs(gif.delay.reduce((a, b) => a + b, 0) - 3000) <= 2 * 83);
  assert.equal(gif.width, 480);
  const webp = await sharp(path.join(dir, 'store/play.webp'), { animated: true }).metadata();
  assert.ok(Math.abs(webp.delay.reduce((a, b) => a + b, 0) - 3000) <= 2 * 83);
  assert.ok(first.gif.motion.movingSeconds / first.gif.motion.seconds >= MOTION.minMovingSeconds);
  // Same seed, same dealt lanterns: the first frame matches across runs; another seed deals differently.
  const frame0 = async () => sharp(path.join(dir, 'store/play.gif'), { page: 0 }).resize(96, 60).raw().toBuffer();
  const a = await frame0();
  await buildPack(dir, { ...opts, to: '2.5' });
  const lanterns = (buf) => buf.subarray(0, buf.length * 0.6);
  const b = await frame0();
  await buildPack(dir, { ...opts, to: '2.5', seed: '43' });
  const c = await frame0();
  const distance = (x, y) => { let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s / x.length; };
  assert.ok(distance(lanterns(b), lanterns(c)) > distance(lanterns(a), lanterns(b)), 'a different seed deals a different scene');
});

test('ga pack builds a Japanese cover and GIF and rejects an unshipped language', async (t) => {
  const dir = await workspace(t);
  const ga = path.join(dir, 'ga.json');
  const manifest = JSON.parse(await readFile(ga, 'utf8'));
  manifest.i18n = { locales: ['ja'], default: 'ja' };
  await writeFile(ga, JSON.stringify(manifest));
  await writeFile(path.join(dir, 'game/i18n/ja.json'), JSON.stringify({ title: '灯りの渡し船' }));
  const opts = { gif: path.join(dir, 'steps.mjs'), from: '0', to: '2.5', lang: 'ja' };
  await assert.rejects(buildPack(dir, { ...opts, lang: 'fr' }), /does not ship locale "fr"/);
  const report = await buildPack(dir, { ...opts, browser: await browser(t) });
  assert.equal(report.gif.lang, 'ja');
  assert.deepEqual(Object.keys(report.titles), ['ja']);
  assert.match(report.covers.ja.hub.webp, /ja[.]webp$/);
});

test('ga pack --gif counts the window from mark() when the steps script sets it', async (t) => {
  const dir = await workspace(t);
  const report = await buildPack(dir, { browser: await browser(t), skipCovers: true, gif: path.join(dir, 'steps-mark.mjs'), from: '0', to: '2.5' });
  assert.ok(report.gif.recorded.markAt >= 0.9, `mark at ${report.gif.recorded.markAt}`);
  assert.ok(report.gif.recorded.span >= report.gif.recorded.markAt + 2.5);
  assert.equal(report.gif.frames, Math.floor(2.5 * report.gif.fps) + 1);
});

test('ga pack --gif rejects a blank clip and a clip with no visible motion', async (t) => {
  const dir = await workspace(t);
  const base = { browser: await browser(t), skipCovers: true, from: '0.5', to: '3.5' };
  await assert.rejects(buildPack(dir, { ...base, gif: path.join(dir, 'steps-blank.mjs') }), /blank frame/);
  // Only a 4 × 4 px dot blinks: below the visible-change level, so the clip has no motion.
  await assert.rejects(buildPack(dir, { ...base, gif: path.join(dir, 'steps-still.mjs') }), /visible motion in 0 of 3/);
  await assert.rejects(buildPack(dir, { ...base, gif: path.join(dir, 'steps.mjs'), from: '0', to: '30' }), /2–20 seconds/);
  await assert.rejects(stat(path.join(dir, 'store/play.gif')), { code: 'ENOENT' });
});

test('ga pack --keyart writes a job from the pitch and look, and runs only the named image tool', async (t) => {
  const dir = await workspace(t, { art: false });
  const job = path.join(dir, 'store', 'keyart-job');
  const written = await buildPack(dir, { browser: await browser(t), keyart: true, run: false });
  assert.equal(written.keyart.ran, false);
  const prompt = await readFile(path.join(job, 'prompt.md'), 'utf8');
  assert.match(prompt, /Lantern Ferry: A River Night Puzzle/);
  assert.match(prompt, /灯笼渡船/);
  assert.match(prompt, /Ferry lanterns across a windy river/);
  assert.match(prompt, /night blue river/);
  assert.match(prompt, /NO text/);
  assert.match(prompt, /top 30%/);
  assert.equal((await sharp(path.join(job, 'ref-ingame.png')).metadata()).width, 480);
  // A stand-in image tool draws the two files; ga pack validates them and composes covers.
  const tool = path.join(dir, 'fake-image-tool.mjs');
  await writeFile(tool, `import sharp from ${JSON.stringify(import.meta.resolve('sharp'))};
const job = process.env.GA_IMAGE_JOB;
const draw = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#3a5a8c' } })
  .composite([{ input: { create: { width: Math.round(w / 2), height: Math.round(h / 3), channels: 3, background: '#f2c14e' } }, left: 10, top: Math.round(h / 2) }]).png();
await draw(1600, 900).toFile(job + '/keyart-16x9.png');
await draw(960, 1280).toFile(job + '/keyart-3x4.png');
console.log('drew', process.argv.at(-1).length > 100);`);
  t.after(() => { delete process.env.GA_IMAGE_COMMAND; });
  process.env.GA_IMAGE_COMMAND = `${JSON.stringify(process.execPath)} ${JSON.stringify(tool)}`;
  const ran = await buildPack(dir, { browser: await browser(t), keyart: true });
  assert.equal(ran.keyart.ran, true);
  assert.equal(ran.keyart.host, 'command');
  assert.match(await readFile(path.join(job, 'gen.log'), 'utf8'), /drew true/);
  assert.equal((await sharp(path.join(dir, 'store/keyart-16x9.png')).metadata()).width, 1600);
  assert.ok(ran.covers.en['16x9']);
});

test('key art dry-run with GIF options reports only the job it writes', async (t) => {
  const dir = await workspace(t, { art: false });
  const steps = path.join(dir, 'steps.mjs');
  await writeFile(steps, 'export default async function play() {}');
  const report = path.join(dir, 'store', 'pack-report.json');
  const args = [GA, 'pack', dir, '--keyart', '--no-run', '--gif', steps, '--to', '3'];
  const expected = '• key art job written: store/keyart-job/prompt.md (not run)';
  assert.equal((await run(process.execPath, args)).stdout.trim(), expected);
  assert.equal(JSON.parse(await readFile(report, 'utf8')).gif, undefined);
  await stat(path.join(dir, 'store', 'keyart-job', 'prompt.md'));

  await writeFile(report, JSON.stringify({ gif: { gif: 'store/previous.gif' } }));
  assert.equal((await run(process.execPath, args)).stdout.trim(), expected);
  assert.equal(JSON.parse(await readFile(report, 'utf8')).gif.gif, 'store/previous.gif');
});

test('ga pack CLI: usage, help line and flag pairing', async () => {
  const { stdout } = await run(process.execPath, [GA, 'help', '--all']);
  assert.match(stdout, /pack <dir> \[--gif <steps\.mjs> --from s --to s\]/);
  const help = await run(process.execPath, [GA, 'pack', '--help']);
  assert.match(help.stdout, /store\/cover-16x9\.<locale>/);
  await assert.rejects(run(process.execPath, [GA, 'pack', FIXTURE, '--no-run']), /--no-run and --ref go with --keyart/);
  await assert.rejects(run(process.execPath, [GA, 'pack', FIXTURE, '--gif', path.join(FIXTURE, 'steps.mjs')]), /--gif needs --to/);
});
