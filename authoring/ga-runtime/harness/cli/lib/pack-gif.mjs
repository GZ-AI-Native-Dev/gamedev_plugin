// Gameplay GIF: record a scripted real-input run with the CDP screencast, cut a window, reject
// blank or motionless footage, and encode an animated GIF and WebP under a byte budget.
// Reject near-solid frames so a loading screen stays out of the preview.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { BLANK_SHARE, dominantShare } from './pack-cover.mjs';
import { BROWSER_READY_MS, gameReady, UsageError } from './runtime.mjs';

export const GIF_BUDGET = 3_000_000;
export const CLIP = { min: 2, max: 20 };
// A visible change is a mean absolute RGB difference above 0.5/255 on a 160 × 100 thumbnail.
export const MOTION = { visible: 0.5, minMovingSeconds: 0.5, maxStillSeconds: 4 };
// Widest GIF, narrowest GIF we accept, and the most encode passes spent finding a width that fits.
const WIDTH = { max: 640, min: 360, passes: 4 };

/** Deterministic Math.random installed before any game script runs. */
export function seededRandomScript(seed) {
  return `(() => { let a = ${seed >>> 0}; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
}

/** Record frames while the steps script plays the game through real input. */
export async function recordRun({ browser, base, entry, steps, seed, lang, viewport }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const frames = [];
  try {
    await context.addInitScript({ content: seededRandomScript(seed) });
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (e) => errors.push(e.message));
    const q = new URLSearchParams({ seed: String(seed) });
    if (lang) q.set('lang', lang);
    const response = await tab.goto(`${base}/${entry.split('/').map(encodeURIComponent).join('/')}?${q}`, { waitUntil: 'load', timeout: BROWSER_READY_MS * 2 });
    if (!response?.ok()) throw new UsageError(`game entry returned HTTP ${response?.status() ?? 0}`);
    // Games with the Game API say when they are ready; others get a quiet network.
    const ready = await tab.waitForFunction(gameReady, null, { polling: 50, timeout: 1500 }).then(() => true, () => false);
    if (!ready) await tab.waitForLoadState('networkidle', { timeout: BROWSER_READY_MS }).catch(() => {});
    const cdp = await context.newCDPSession(tab);
    let t0 = null;
    cdp.on('Page.screencastFrame', async (f) => {
      t0 ??= f.metadata.timestamp;
      const t = f.metadata.timestamp - t0;
      frames.push({ t, jpeg: Buffer.from(f.data, 'base64') });
      await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1, maxWidth: viewport.width, maxHeight: viewport.height });
    // Steps may call mark() at a game event; the clip window then counts from that moment, so a slow
    // machine that reaches the event late still cuts the same beat.
    let markAt = null;
    const mark = () => { if (t0 !== null && markAt === null) markAt = Date.now() / 1000 - t0; };
    await steps(tab, { seed, lang, base, mark });
    await cdp.send('Page.stopScreencast');
    // A page that stops changing sends no more screencast frames; capture the final state explicitly.
    if (t0 !== null) {
      const t = Date.now() / 1000 - t0;
      frames.push({ t, jpeg: await tab.screenshot({ type: 'jpeg', quality: 90 }) });
    }
    if (!frames.length) throw new UsageError('the recording captured no frames');
    // The screencast only sends a frame when the page changes, so a still page ends with no frames;
    // the span runs to the end of the steps script, in the same wall clock as the frame timestamps.
    return { frames, errors, span: Date.now() / 1000 - t0, markAt };
  } finally {
    await context.close();
  }
}

/** Pick the screencast frame on screen at each tick of a fixed frame rate. */
export function sampleTimes(frames, from, to, fps) {
  const picks = [];
  let k = 0;
  for (let i = 0; from + i / fps <= to + 1e-9; i++) {
    const t = from + i / fps;
    while (k + 1 < frames.length && frames[k + 1].t <= t) k++;
    picks.push(k);
  }
  return picks;
}

/** Blank frames, still stretches and seconds with visible change, from 160 × 100 thumbnails. */
export async function motionReport(images, fps, from) {
  const thumbs = await Promise.all(images.map((img) => sharp(img).resize(160, 100, { fit: 'fill' }).removeAlpha().raw().toBuffer()));
  const blank = [];
  thumbs.forEach((raw, i) => { const share = dominantShare(raw); if (share > BLANK_SHARE) blank.push({ at: Number((from + i / fps).toFixed(2)), share }); });
  const diffs = [];
  for (let i = 1; i < thumbs.length; i++) {
    let sum = 0;
    for (let j = 0; j < thumbs[i].length; j++) sum += Math.abs(thumbs[i][j] - thumbs[i - 1][j]);
    diffs.push(sum / thumbs[i].length);
  }
  let run = 0, longest = 0;
  for (const d of diffs) { if (d > MOTION.visible) run = 0; else longest = Math.max(longest, ++run); }
  const windows = Math.max(1, Math.round(diffs.length / fps));
  let moving = 0;
  for (let s = 0; s < windows; s++) {
    if (diffs.slice(Math.round(s * fps), Math.round((s + 1) * fps)).some((d) => d > MOTION.visible)) moving++;
  }
  return { blank, movingSeconds: moving, seconds: windows, movingShare: moving / windows, longestStill: longest / fps,
    meanChange: diffs.reduce((a, b) => a + b, 0) / Math.max(1, diffs.length) };
}

export function judgeMotion(m) {
  if (m.blank.length) {
    throw new UsageError(`clip has ${m.blank.length} blank frame(s) (first at ${m.blank[0].at}s, ${(m.blank[0].share * 100).toFixed(1)}% one colour). Move --from/--to past them`);
  }
  if (m.movingShare < MOTION.minMovingSeconds) {
    throw new UsageError(`clip shows visible motion in ${m.movingSeconds} of ${m.seconds} seconds; it needs at least half. Pick a livelier window or a better steps script`);
  }
  if (m.longestStill > MOTION.maxStillSeconds) {
    throw new UsageError(`clip holds still for ${m.longestStill.toFixed(2)}s; the limit is ${MOTION.maxStillSeconds}s. Trim the window or keep the run moving`);
  }
}

export async function loadSteps(file) {
  const steps = (await import(pathToFileURL(path.resolve(file)).href)).default;
  if (typeof steps !== 'function') throw new UsageError(`${file} must export a default async function (page, { seed, lang })`);
  return steps;
}

/**
 * Encode sampled frames to GIF and WebP under the budget. GIF size grows with pixel area, so after a pass
 * that is too large the next width is scaled by the square root of the overshoot (one or two passes in practice).
 */
export async function encodeClip(images, fps, store, budget = GIF_BUDGET) {
  const delay = Math.round(1000 / fps / 10) * 10;
  const source = (await sharp(images[0]).metadata()).width;
  let width = Math.min(WIDTH.max, source);
  for (let pass = 0; pass < WIDTH.passes && width >= WIDTH.min; pass++) {
    const frames = [];
    for (const img of images) frames.push(await sharp(img).resize({ width, kernel: 'lanczos3', withoutEnlargement: true }).png().toBuffer());
    const anim = sharp(frames, { join: { animated: true } });
    const gif = await anim.clone().gif({ delay: frames.map(() => delay), loop: 0, effort: 10, colours: 128, dither: 0.6 }).toBuffer();
    if (gif.length > budget) {
      width = Math.floor(width * Math.sqrt(budget / gif.length) * 0.97 / 8) * 8;
      continue;
    }
    const webp = await anim.clone().webp({ delay: frames.map(() => delay), loop: 0, quality: 78, effort: 6 }).toBuffer();
    if (webp.length > budget) throw new UsageError(`the WebP is ${webp.length} bytes, over ${budget}. Shorten --from/--to`);
    // The encoder merges identical neighbouring frames into one longer frame; the running time must match.
    const meta = await sharp(gif, { animated: true }).metadata();
    const duration = meta.delay.reduce((a, b) => a + b, 0);
    if (Math.abs(duration - delay * images.length) > delay) throw new Error(`GIF runs ${duration} ms, expected ${delay * images.length} ms`);
    await writeFile(path.join(store, 'play.gif'), gif);
    await writeFile(path.join(store, 'play.webp'), webp);
    return { width: meta.width, height: meta.pageHeight, colours: 128, passes: pass + 1, frames: images.length, gifFrames: meta.pages,
      durationMs: duration, gifBytes: gif.length, webpBytes: webp.length, budget };
  }
  throw new UsageError(`the clip does not fit ${budget} bytes at ${WIDTH.min} px or wider. Shorten --from/--to`);
}

/** One tile per second of the clip, for reviewing the GIF at a glance. */
export async function clipSheet(images, fps, file) {
  const picks = [];
  for (let i = 0; i < images.length; i += Math.round(fps)) picks.push(images[i]);
  const cols = Math.min(5, picks.length), w = 320;
  const first = await sharp(picks[0]).metadata();
  const h = Math.round(w * first.height / first.width);
  const tiles = await Promise.all(picks.map((img) => sharp(img).resize(w, h).toBuffer()));
  await sharp({ create: { width: cols * w, height: Math.ceil(tiles.length / cols) * h, channels: 3, background: '#000000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * w, top: Math.floor(i / cols) * h }))).jpeg({ quality: 82 }).toFile(file);
}
