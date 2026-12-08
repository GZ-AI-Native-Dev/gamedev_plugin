import { execFile } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { readCommand } from './command-meta.mjs';
import sharp from 'sharp';
import { openBrowser, openPackageFile, UsageError } from './runtime.mjs';
import { canonicalLocale, declaredLocaleProblems, localeConfig, shippedLocale } from './presentation.mjs';

const run = promisify(execFile);
export const hubBudget = 3_000_000;
const fps = 24;
const origin = 'http://localhost';
const mp4Mime = 'video/mp4;codecs=avc1';
const baseUrl = 'https://showcase.invalid/';
const html = (value) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function requireValue(condition, message) {
  if (!condition) throw new UsageError(message);
}

function line(value, label) {
  requireValue(typeof value === 'string' && value.trim() && !/[\r\n]/.test(value), `${label} needs one line`);
}

function localFile(file, label) {
  requireValue(typeof file === 'string' && file.split('/').every((part) =>
    part && !['.', '..'].includes(part) && !/[\\:\0]/.test(part)), `${label} needs a relative file inside its input directory`);
  return file;
}

function playLink(value) {
  line(value, 'Play URL');
  const url = URL.canParse(value, baseUrl) ? new URL(value, baseUrl) : null;
  requireValue(url && ['http:', 'https:'].includes(url.protocol) && !/^\s*\/\//.test(value) &&
    !/[\\\s]/.test(value) && !url.username && !url.password, 'Play URL must be a relative path or an HTTP(S) URL');
}

function cutLength(cuts, label, min, max) {
  requireValue(Array.isArray(cuts) && cuts.length > 0, `${label} needs at least one cut`);
  let duration = 0;
  for (const cut of cuts) {
    localFile(cut?.recording, `${label} recording.json`);
    localFile(cut.clip, `${label} clip`);
    requireValue(/\.(webm|mp4)$/i.test(cut.clip), `${label} clip must be WebM or MP4`);
    requireValue(Number.isFinite(cut.from) && Number.isFinite(cut.to) && cut.from >= 0 && cut.to > cut.from,
      `${label} cut needs 0 ≤ from < to in seconds`);
    duration += cut.to - cut.from;
  }
  duration = Number(duration.toFixed(6));
  requireValue(duration >= min && duration <= max, `${label} cut length must be between ${min} and ${max} seconds (got ${duration})`);
  return duration;
}

export function validateShowcasePlan(plan, languages) {
  const locales = Object.keys(plan?.copy ?? {});
  const normalized = locales.map(canonicalLocale);
  requireValue(locales.length && normalized.every((locale) => locale && locale !== 'en-XA') &&
    new Set(normalized).size === locales.length, 'Showcase copy needs one or more distinct locale keys');
  if (languages) {
    for (const locale of locales) requireValue(shippedLocale(languages, locale), `The game does not ship locale ${locale}`);
  }
  requireValue(typeof plan?.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plan.id), 'Showcase id needs lowercase words separated by hyphens');
  requireValue(Array.isArray(plan.shots) && plan.shots.length >= 4 && plan.shots.length <= 6, 'Provide 4–6 screenshot moments');
  for (const locale of locales) {
    const copy = plan.copy?.[locale];
    line(copy?.title, `${locale} title`);
    line(copy.pitch, `${locale} pitch`);
    playLink(copy.play);
    for (const shot of plan.shots) {
      localFile(shot?.files?.[locale], `${locale} screenshot`);
      line(shot.captions?.[locale], `${locale} screenshot caption`);
    }
    requireValue(new Set(plan.shots.map((shot) => shot.files[locale])).size === plan.shots.length,
      `${locale} needs separate files for each screenshot moment`);
  }
  const cover = plan.cover;
  requireValue(Number.isInteger(cover?.shot) && cover.shot >= 1 && cover.shot <= plan.shots.length,
    'Cover shot must be a 1-based screenshot index');
  requireValue(locales.includes(cover.locale), 'Hub cover locale must have shipped showcase copy');
  const focus = cover.focus ?? [0.5, 0.5];
  requireValue(Array.isArray(focus) && focus.length === 2 && focus.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
    'Cover focus needs two coordinates from 0 to 1');
  const zoom = cover.zoom ?? 1;
  requireValue(Number.isFinite(zoom) && zoom >= 1 && zoom <= 2, 'Cover zoom must be between 1 and 2');
  for (const role of ['ink', 'surface', 'accent', 'onAccent']) {
    requireValue(/^#[0-9a-f]{6}$/i.test(plan.palette?.[role] ?? ''), `Palette ${role} needs a six-digit hex color`);
  }
  requireValue(locales.includes(plan.videoLocale), 'Video locale must have shipped showcase copy');
  // The cut plan is an estimate. The encoded video is measured against the real limits.
  cutLength(plan.trailer, 'Trailer', 15, 30);
  cutLength(plan.preview, 'Preview', 1 / fps, 20);
  return plan;
}

async function readLocal(root, file) {
  const { handle } = await openPackageFile(root, file.split('/'));
  try { return await handle.readFile(); }
  finally { await handle.close(); }
}

async function resolveCuts(root, cuts, reports, sources) {
  return Promise.all(cuts.map(async ({ recording, clip, from, to }) => {
    if (!reports.has(recording)) reports.set(recording, readLocal(root, recording).then(JSON.parse));
    const report = await reports.get(recording);
    const match = Array.isArray(report?.clips) && report.clips.find((item) => item?.file === clip || item?.mp4 === clip);
    requireValue(match && Number.isFinite(match.duration), `${clip} is missing from ga record manifest ${recording}`);
    requireValue(to <= match.duration, `${clip} ends at ${match.duration}s in ${recording}, before the ${to}s cut`);
    const file = path.posix.join(path.posix.dirname(recording), clip);
    if (!sources.has(file)) sources.set(file, '/clip-' + sources.size);
    return { file, url: sources.get(file), from, to };
  }));
}

async function composeStills(root, stage, plan) {
  const captions = plan.shots[plan.cover.shot - 1].captions;
  const [fx, fy] = plan.cover.focus ?? [0.5, 0.5];
  for (const locale of Object.keys(plan.copy)) {
    for (const [index, shot] of plan.shots.entries()) {
      const bytes = await readLocal(root, shot.files[locale]);
      const source = sharp(bytes);
      const { format, width, height, pages, orientation } = await source.metadata();
      requireValue(['png', 'jpeg', 'webp'].includes(format) && (pages ?? 1) === 1 && (orientation ?? 1) === 1,
        `${shot.files[locale]} must be an upright PNG, JPEG or WebP screenshot`);
      await source.clone().webp({ quality: 92 }).toFile(path.join(stage, 'media', `${locale}-${index + 1}.webp`));
      if (index + 1 !== plan.cover.shot) continue;
      const units = Math.floor(Math.min(width / 16, height / 9) / (plan.cover.zoom ?? 1));
      requireValue(units > 0, 'Cover screenshot is too small to crop');
      const w = units * 16, h = units * 9;
      const left = Math.max(0, Math.min(width - w, Math.round(width * fx - w / 2)));
      const top = Math.max(0, Math.min(height - h, Math.round(height * fy - h / 2)));
      const crop = source.extract({ left, top, width: w, height: h });
      const kernel = plan.cover.pixelArt ? 'nearest' : 'lanczos3';
      const capsule = crop.clone().resize(960, 540, { kernel }).webp({ quality: 92 });
      await capsule.toFile(path.join(stage, 'media', `capsule-${locale}.webp`));
      if (locale === plan.cover.locale) {
        await crop.resize(640, 360, { kernel }).webp({ quality: 88 }).toFile(path.join(stage, 'hub', 'assets', plan.id, 'cover.webp'));
      }
    }
  }
  return captions;
}

const ui = {
  en: { play: 'Play in browser', trailer: 'Gameplay trailer', shots: 'Screenshots' },
  'zh-CN': { play: '在浏览器中玩', trailer: '实机预告片', shots: '游戏截图' },
};

function storePage(plan, locale, coverCaption, duration, pageNames) {
  const { title, pitch, play } = plan.copy[locale];
  const { ink, surface, accent, onAccent } = plan.palette;
  const labels = ui[locale] ?? ui.en;
  const alternatives = Object.entries(pageNames).filter(([candidate]) => candidate !== locale);
  const languageNames = { en: 'English', 'zh-CN': '简体中文' };
  const alternates = alternatives.map(([tag, file]) =>
    `<link rel="alternate" hreflang="${tag}" href="${file}">`).join('\n');
  const navigation = alternatives.length ? `<nav>${alternatives.map(([tag, file]) =>
    `<a hreflang="${tag}" lang="${tag}" href="${file}">${html(languageNames[tag] ?? new Intl.DisplayNames([tag], { type: 'language' }).of(tag))}</a>`).join(' ')}</nav>` : '';
  const shots = plan.shots.map(({ captions }, index) => {
    const caption = html(captions[locale]);
    return `<figure><a href="media/${locale}-${index + 1}.webp"><img src="media/${locale}-${index + 1}.webp" alt="${caption}" loading="lazy"></a><figcaption>${caption}</figcaption></figure>`;
  }).join('\n');
  return `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)}</title><meta name="description" content="${html(pitch)}">
${alternates}
<style>
*{box-sizing:border-box}body{margin:0;background:${surface};color:${ink};font:1rem/1.5 system-ui,sans-serif}
a{color:inherit}a:focus-visible,video:focus-visible{outline:3px solid currentColor;outline-offset:5px}
nav,main{width:min(1240px,calc(100% - 48px));margin:auto}nav{display:flex;justify-content:flex-end;padding:1.1rem 0}
.hero{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);align-items:center;border-block:2px solid;gap:clamp(1rem,4vw,4rem);padding:1rem 0}
.hero img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover}
h1,h2,p,figure{margin:0}h1{font-size:clamp(2.5rem,5.8vw,5.8rem);line-height:.98;letter-spacing:-.045em;overflow-wrap:anywhere}
:lang(zh-CN) h1{letter-spacing:-.02em;line-height:1.08}p{margin-top:1rem;max-width:39ch;font-size:clamp(1rem,1.6vw,1.28rem)}
.play{display:inline-flex;align-items:center;min-height:48px;margin:1.4rem 0 .3rem;padding:.65rem 1.15rem;background:${accent};color:${onAccent};font-weight:750;text-decoration:none}
.play:focus-visible{outline-color:${ink}}section{margin:clamp(2rem,5vw,4rem) 0}h2{font-size:clamp(1.45rem,3vw,2.3rem);margin-bottom:.7rem}
video{display:block;width:100%;max-width:960px;aspect-ratio:16/9;background:${ink}}
.gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.4rem 1rem}
figure img{display:block;width:100%;height:auto}figcaption{padding:.45rem 0;font-weight:550}
@media(max-width:680px){nav,main{width:calc(100% - 32px)}.hero,.gallery{grid-template-columns:1fr}.hero{gap:1.2rem}.play{margin-top:1rem}}
</style></head><body>
${navigation}
<main><header class="hero"><img src="media/capsule-${locale}.webp" alt="${html(coverCaption)}" width="960" height="540">
<div><h1>${html(title)}</h1><p>${html(pitch)}</p><a class="play" href="${html(play)}">${labels.play}</a></div></header>
<section><h2 id="trailer">${labels.trailer}</h2><video controls playsinline preload="metadata" aria-labelledby="trailer" lang="${plan.videoLocale}" poster="media/${locale}-1.webp" src="media/trailer.mp4"></video></section>
<section><h2>${labels.shots}</h2><div class="gallery">${shots}</div></section></main>
<script>
const video = document.querySelector('video');
video.addEventListener('loadedmetadata', async () => {
  // On hosts without byte-range support the verification browser can report only the first MP4 fragment.
  if (Math.abs(video.duration - ${duration}) < 0.15 || location.protocol === 'file:') return;
  try {
    const response = await fetch(video.currentSrc);
    if (!response.ok) return;
    const file = await response.blob();
    const playing = !video.paused;
    video.src = URL.createObjectURL(file);
    if (playing) await video.play();
  } catch {}
}, { once: true });
</script></body></html>\n`;
}

async function ffmpegCapability(option) {
  if (option === false) return null;
  const command = option ?? process.env.GA_FFMPEG ?? 'ffmpeg';
  try {
    const { stdout } = await run(command, ['-version'], { timeout: 4000 });
    if (!/^ffmpeg version\s/m.test(stdout)) return null;
    const { stdout: encoders } = await run(command, ['-hide_banner', '-encoders'], { timeout: 4000 });
    return /^\s*V\S*\s+libx264\s/m.test(encoders) ? command : null;
  } catch { return null; }
}

async function ffmpegCut(command, root, output, cuts, { width, height, bitrate, matte }) {
  const inputs = cuts.flatMap(({ file, from, to }) => ['-ss', String(from), '-t', String(to - from), '-i', path.join(root, file)]);
  const filters = cuts.map((_, i) => `[${i}:v]setpts=PTS-STARTPTS,fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x${matte.slice(1)},setsar=1,format=yuv420p[v${i}]`);
  const sequence = cuts.map((_, i) => `[v${i}]`).join('');
  await run(command, ['-hide_banner', '-v', 'error', '-nostdin', '-y', '-filter_complex_threads', '1', ...inputs,
    '-filter_complex', `${filters.join(';')};${sequence}concat=n=${cuts.length}:v=1:a=0[out]`, '-map', '[out]',
    '-an', '-c:v', 'libx264', '-profile:v', 'baseline', '-threads', '2', '-preset', 'fast', '-b:v', String(bitrate),
    '-maxrate', String(bitrate), '-bufsize', String(bitrate * 2), '-movflags', '+faststart', output], { timeout: 60_000 });
}

async function browserEditor(browser, payloads) {
  const page = await browser.newPage();
  try {
    await page.route(origin + '/**', (route) => {
      const url = new URL(route.request().url()).pathname;
      if (url === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Showcase editor</title>' });
      if (payloads.has(url)) return route.fulfill({ body: payloads.get(url) });
      return route.fulfill({ status: 404 });
    });
    await page.goto(origin);
    return { page, payloads };
  } catch (error) {
    await page.close();
    throw error;
  }
}

async function inspectVideo(page, url, checkEnd = false) {
  return page.evaluate(async ({ url, checkEnd }) => {
    const video = document.createElement('video');
    const blob = await (await fetch(url)).blob();
    const source = URL.createObjectURL(blob);
    const event = (name) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(`Timed out waiting for ${name} in ${url}`)), 10_000);
      video.addEventListener(name, () => { clearTimeout(timer); resolve(); }, { once: true });
      video.addEventListener('error', () => {
        clearTimeout(timer);
        reject(Error(video.error?.message || 'Could not decode video'));
      }, { once: true });
    });
    try {
      const ready = event('loadeddata');
      video.src = source;
      await ready;
      const { duration, videoWidth: width, videoHeight: height } = video;
      if (!Number.isFinite(duration) || duration <= 0 || !width || !height) throw Error('Video has no finite duration or dimensions');
      if (checkEnd && duration > 0.12) {
        const seek = event('seeked');
        video.currentTime = Math.max(0, duration - 0.12);
        await seek;
      }
      return { duration, width, height };
    } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(source); }
  }, { url, checkEnd });
}

async function browserCut(page, cuts, settings) {
  const base64 = await page.evaluate(async ({ cuts, width, height, bitrate, matte, fps, mime }) => {
    if (!globalThis.MediaRecorder?.isTypeSupported(mime)) throw Error('The browser cannot record H.264 MP4. Use an H.264-capable browser or `ffmpeg` with `libx264`.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    document.body.append(canvas);
    const ctx = canvas.getContext('2d', { alpha: false });
    const stream = canvas.captureStream(fps);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
    const chunks = [];
    recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };

    const videos = new Map();
    function waitFor(video, event) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error(`Timed out waiting for ${event}`)), 10_000);
        video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
        video.addEventListener('error', () => {
          clearTimeout(timer);
          reject(Error(video.error?.message || 'Video decoding failed'));
        }, { once: true });
      });
    }
    async function load(url) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      const source = URL.createObjectURL(await (await fetch(url)).blob());
      videos.set(url, { video, source });
      const ready = waitFor(video, 'loadeddata');
      video.src = source;
      await ready;
    }
    function paint(video) {
      const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
      const w = video.videoWidth * scale, h = video.videoHeight * scale;
      ctx.fillStyle = matte;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
    }
    async function seek(video, at) {
      if (Math.abs(video.currentTime - at) < 0.001) return;
      const ready = waitFor(video, 'seeked');
      video.currentTime = at;
      await ready;
    }
    async function play(video, to, started) {
      await video.play();
      // Record only once playback is running, so decoder start-up on a busy machine is not kept as a held frame.
      started();
      await new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(Error('Gameplay cut timed out')), (to - video.currentTime) * 1000 + 10_000);
        function frame() {
          paint(video);
          if (video.currentTime >= to || video.ended) {
            clearTimeout(deadline);
            resolve();
          } else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      video.pause();
    }

    try {
      for (const url of new Set(cuts.map((cut) => cut.url))) await load(url);
      const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
      const failed = new Promise((_, reject) => { recorder.onerror = (event) => reject(event.error); });
      const edit = async () => {
        for (const { url, from, to } of cuts) {
          const { video } = videos.get(url);
          if (recorder.state === 'recording') recorder.pause();
          await seek(video, from);
          paint(video);
          await play(video, to, () => {
            if (recorder.state === 'paused') recorder.resume();
            else recorder.start();
          });
        }
        recorder.stop();
        await stopped;
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(new Blob(chunks, { type: mime }));
        });
      };
      return await Promise.race([edit(), failed]);
    } finally {
      if (recorder.state !== 'inactive') recorder.stop();
      for (const track of stream.getTracks()) track.stop();
      for (const { video, source } of videos.values()) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(source);
      }
      canvas.remove();
    }
  }, { cuts, ...settings, fps, mime: mp4Mime });
  return Buffer.from(base64, 'base64');
}

async function encode({ editor, root, output, cuts, ffmpeg, settings, min, max, budget, progress }) {
  let encoder = ffmpeg ? 'ffmpeg' : 'browser';
  for (const scale of [1, 0.65, 0.4]) {
    progress?.(`showcase: ${path.basename(output)} via ${encoder}, ${Math.round(settings.bitrate * scale / 1000)} kb/s`);
    const attempt = { ...settings, bitrate: Math.floor(settings.bitrate * scale) };
    let bytes;
    if (encoder === 'ffmpeg') {
      try {
        await ffmpegCut(ffmpeg, root, output, cuts, attempt);
        bytes = await readFile(output);
      } catch (error) {
        progress?.(`Showcase encoder cut failed. Retrying in the browser (${error.message.split('\n')[0]})`);
        encoder = 'browser';
      }
    }
    bytes ??= await browserCut(editor.page, cuts, attempt);
    requireValue(bytes.toString('ascii', 4, 8) === 'ftyp', `${path.basename(output)} is not MP4`);
    if (bytes.length > budget) continue;
    const url = '/encoded.mp4';
    editor.payloads.set(url, bytes);
    const video = await inspectVideo(editor.page, url, true);
    requireValue(video.width === settings.width && video.height === settings.height, 'Encoded video has unexpected dimensions');
    requireValue(video.duration >= min && video.duration <= max,
      `${path.basename(output)} is ${video.duration.toFixed(3)}s; expected ${min}–${max}s after encoding. Move the cut points inside the duration limits.`);
    await writeFile(output, bytes);
    return { encoder, ...video, bytes: bytes.length };
  }
  throw new UsageError(`${path.basename(output)} could not fit its ${budget}-byte budget. Shorten the cut.`);
}

/** Build a self-contained local store kit from a capture plan. No game or hub files are modified. */
export async function buildShowcase(planFile, opts = {}) {
  requireValue(typeof planFile === 'string' && typeof opts.out === 'string' && opts.out.length, 'Provide a capture plan and --out <new directory>');
  const root = await realpath(path.dirname(path.resolve(planFile)));
  const sourcePlan = JSON.parse(await readFile(planFile, 'utf8'));
  let languages;
  for (let candidate = opts.game ? await realpath(opts.game) : root; ; candidate = path.dirname(candidate)) {
    const manifest = await readLocal(candidate, 'ga.json').then(JSON.parse).catch((error) => {
      if (opts.game || error.code !== 'ENOENT') throw error;
    });
    if (manifest && (opts.game || manifest.id === sourcePlan.id)) {
      const problems = declaredLocaleProblems(manifest.i18n);
      requireValue(!problems.length, problems[0]);
      languages = localeConfig(candidate, manifest);
      break;
    }
    if (opts.game || path.dirname(candidate) === candidate) break;
  }
  const plan = validateShowcasePlan(sourcePlan, languages);
  const locales = Object.keys(plan.copy);
  const defaultLocale = locales.includes('en') ? 'en' : locales.find((locale) =>
    canonicalLocale(locale) === canonicalLocale(languages?.default)) ?? locales[0];
  const pageNames = Object.fromEntries(locales.map((locale) => [locale, locale === defaultLocale ? 'index.html' : `${locale}.html`]));
  const out = path.resolve(opts.out);
  const existing = await lstat(out).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  requireValue(!existing, 'Showcase output already exists. Choose a new directory.');

  const sources = new Map(), recordings = new Map();
  const trailerCuts = await resolveCuts(root, plan.trailer, recordings, sources);
  const previewCuts = await resolveCuts(root, plan.preview, recordings, sources);
  // Resolve inputs before launching the browser or creating output.
  const payloads = new Map(await Promise.all([...sources].map(async ([file, url]) => [url, await readLocal(root, file)])));
  await mkdir(path.dirname(out), { recursive: true });
  const stage = await mkdtemp(path.join(path.dirname(out), '.ga-showcase-'));
  const hub = path.join(stage, 'hub', 'assets', plan.id);
  const media = path.join(stage, 'media');
  let browser, editor;
  try {
    await mkdir(hub, { recursive: true });
    await mkdir(media);
    const captions = await composeStills(root, stage, plan);
    const coverBytes = (await stat(path.join(hub, 'cover.webp'))).size;
    const ffmpeg = await ffmpegCapability(opts.ffmpeg);
    browser = opts.browser ?? await openBrowser();
    editor = await browserEditor(browser, payloads);
    const lengths = new Map();
    for (const url of sources.values()) lengths.set(url, (await inspectVideo(editor.page, url)).duration);
    for (const cut of [...trailerCuts, ...previewCuts]) {
      requireValue(cut.to <= lengths.get(cut.url), `${cut.file} media ends before the ${cut.to}s cut`);
    }
    const shared = { editor, root, ffmpeg, progress: opts.progress };
    const trailer = await encode({ ...shared, output: path.join(media, 'trailer.mp4'), cuts: trailerCuts,
      settings: { width: 1280, height: 720, bitrate: 3_200_000, matte: plan.palette.ink },
      min: 15, max: 30, budget: Infinity });
    const previewBudget = hubBudget - coverBytes;
    const previewLength = cutLength(plan.preview, 'Preview', 1 / fps, 20);
    const preview = await encode({ ...shared, output: path.join(hub, 'preview.mp4'), cuts: previewCuts,
      settings: { width: 640, height: 360, bitrate: Math.min(1_200_000, Math.floor(previewBudget * 8 * 0.82 / previewLength)), matte: plan.palette.ink },
      min: 0.01, max: 20, budget: previewBudget });
    for (const locale of locales) {
      await writeFile(path.join(stage, pageNames[locale]), storePage(plan, locale, captions[locale], trailer.duration, pageNames));
    }
    const report = { id: plan.id, pages: pageNames,
      trailer: { file: 'media/trailer.mp4', locale: plan.videoLocale, ...trailer, cuts: plan.trailer },
      hub: { cover: `hub/assets/${plan.id}/cover.webp`, preview: `hub/assets/${plan.id}/preview.mp4`,
        coverBytes, totalBytes: coverBytes + preview.bytes, maxBytes: hubBudget, ...preview, cuts: plan.preview } };
    await writeFile(path.join(stage, 'showcase.json'), JSON.stringify(report, null, 2) + '\n');
    await rename(stage, out);
    return report;
  } finally {
    await editor?.page.close().catch(() => {});
    if (!opts.browser) await browser?.close().catch(() => {});
    await rm(stage, { recursive: true, force: true });
  }
}

async function showcaseMain(argv) {
  const { help, args } = readCommand(['showcase', ...argv]);
  if (help) { console.log(help); return; }
  return showcaseCommand(args._[1], args);
}

export async function showcaseCommand(plan, values) {
  requireValue(values.out, 'ga showcase <plan.json> --out <new directory>');
  requireValue(!values.ffmpeg || !values['browser-only'], 'Choose --browser-only or --ffmpeg');
  const result = await buildShowcase(plan, { out: values.out, game: values.game,
    ffmpeg: values['browser-only'] ? false : values.ffmpeg, progress: (message) => console.error('[ga]', message) });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  showcaseMain(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
