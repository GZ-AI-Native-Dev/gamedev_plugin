// ga pack <game-dir>: store covers (16:9 and 3:4, hub card), a gameplay GIF, and an
// optional key art job. Inputs and outputs live in <game-dir>/store/.
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { checkStyle, composeCovers, hubCover, logoText, RATIOS, readKeyart } from './pack-cover.mjs';
import { CLIP, clipSheet, encodeClip, judgeMotion, loadSteps, motionReport, recordRun, sampleTimes } from './pack-gif.mjs';
import { keyartPrompt, runKeyartJob, writeKeyartJob } from './pack-keyart.mjs';
import { openBrowser, serve, UsageError } from './runtime.mjs';
import { assetAttribution } from './assets.mjs';
import { registryAssetLicense } from './registry.mjs';
import { hubBudget } from './showcase.mjs';
import { captureViewport, declaredLocaleProblems, localeConfig, manifestOptionsProblems, shippedLocale } from './presentation.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const relative = (file) => typeof file === 'string' && file.split('/').every((part) => part && part !== '.' && part !== '..' && !/[\\:\0]/.test(part));
const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);

/** Package facts the pack needs. ga.json is optional: a game folder with store/cover.json is enough. */
export function readGame(dir) {
  const root = path.resolve(dir);
  if (!existsSync(root)) throw new UsageError(`no game folder at ${root}`);
  const manifest = readJson(path.join(root, 'ga.json')) ?? {};
  const cover = readJson(path.join(root, 'store', 'cover.json')) ?? {};
  if (!manifest.title && !cover.title) throw new UsageError('ga pack needs ga.json or store/cover.json with the game title');
  const entry = manifest.entry ?? cover.entry ?? 'game/index.html';
  if (!relative(entry)) throw new UsageError('the game entry must be a package-relative path');
  const problems = [...manifestOptionsProblems(manifest), ...declaredLocaleProblems(manifest.i18n)];
  if (problems.length) throw new UsageError(problems[0]);
  const languages = localeConfig(root, { ...manifest, entry });
  if (!languages.locales.length && !manifest.title && cover.title) {
    // Standalone cover kits have no playable manifest.
    const locales = Object.keys(cover.title).filter((locale) => shippedLocale({ locales: [locale] }, locale));
    Object.assign(languages, { locales, default: locales[0] });
  }
  if (!languages.locales.length) throw new UsageError('the game needs a declared or detectable locale');
  return { root, store: path.join(root, 'store'), manifest, cover, entry, languages };
}

/** Prefer the cover title, then the locale table, then the manifest title in the default locale. */
export function readTitles({ root, manifest, cover, languages }) {
  const dir = languages.dir ?? 'game/i18n';
  if (!relative(dir)) throw new UsageError('i18n.dir must be a package-relative directory');
  const titles = {};
  for (const locale of languages.locales) {
    const table = readJson(path.join(root, dir, `${locale}.json`));
    titles[locale] = cover.title?.[locale] ?? table?.title ?? (locale === languages.default ? manifest.title : undefined);
    if (typeof titles[locale] !== 'string' || !titles[locale].trim()) {
      throw new UsageError(`no ${locale} title: add title to ${dir}/${locale}.json or store/cover.json title.${locale}`);
    }
  }
  return titles;
}

function stylePackOf(id) {
  if (!id) return null;
  if (!/^[a-z0-9-]+$/.test(id)) throw new UsageError('style pack ids are lowercase words with hyphens');
  const pack = readJson(path.join(REPO, 'harness/kits/style-packs', id, 'pack.json'));
  if (!pack) throw new UsageError(`unknown style pack ${id}`);
  return pack;
}

/** Display font: store/cover.json font.file, else the style pack's display font, else the system heavy sans. */
async function readFont({ root, manifest, cover }) {
  const spec = cover.font ?? {};
  if (spec.file) {
    if (!relative(spec.file) || !/\.(woff2|woff|ttf|otf)$/i.test(spec.file)) throw new UsageError('store/cover.json font.file must be a package-relative font file');
    if (!spec.family) throw new UsageError('store/cover.json font.family is required with font.file');
    const ext = path.extname(spec.file).slice(1).toLowerCase();
    return { family: spec.family, weight: spec.weight ?? 700, bytes: await readFile(path.join(root, spec.file)), mime: `font/${ext}`, source: spec.file };
  }
  const id = spec.stylePack ?? manifest.style?.pack;
  const pack = stylePackOf(id);
  if (!pack) return { family: null, weight: spec.weight ?? 800, bytes: null, source: 'system' };
  const asset = pack.assets.find((row) => row.path === 'display.woff2');
  const local = path.join(root, 'game', 'assets', `style-${id}`, 'display.woff2');
  const file = existsSync(local) ? local : path.join(REPO, 'harness/kits/style-packs', '_pinned', asset.sha256);
  if (!existsSync(file)) throw new UsageError(`style pack ${id} display font is not installed (${asset.sha256.slice(0, 12)})`);
  return { family: pack.tokens.type.family, weight: pack.tokens.type.weight, bytes: await readFile(file), mime: 'font/woff2',
    source: `style pack ${id}`, license: asset.license };
}

export function readStyle({ manifest, cover }) {
  const pack = stylePackOf(cover.font?.stylePack ?? manifest.style?.pack);
  const palette = pack?.tokens.palette;
  const c = cover.colors ?? {};
  const stroke = c.stroke ?? palette?.ink ?? '#1d1b2f';
  const style = {
    fill: c.fill ?? palette?.surface ?? ['#fff3d6', '#ffc94a'],
    rim: c.rim ?? palette?.accent ?? '#d2352f',
    stroke, shade: c.shade ?? stroke, scrimColor: c.scrim ?? stroke,
    scrim: cover.logo?.scrim ?? 0.28,
    weight: cover.font?.weight ?? pack?.tokens.type.weight ?? 800,
    cjkWeight: cover.font?.cjkWeight ?? 900,
    tracking: cover.logo?.tracking ?? 0.01, outer: 0.075, inner: 0.035, drop: 0.05,
  };
  if (!(style.scrim >= 0 && style.scrim <= 0.7)) throw new UsageError('store/cover.json logo.scrim runs from 0 to 0.7');
  return checkStyle(style);
}

export function readBoxes({ cover }) {
  const boxes = {};
  for (const [ratio, spec] of Object.entries(RATIOS)) {
    const box = cover.logo?.box?.[ratio] ?? spec.box;
    const [x0, y0, x1, y1] = box;
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite) || x0 < 0.03 || y0 < 0.03 || x1 > 0.97 || x1 - x0 < 0.3 || y1 - y0 < 0.1) {
      throw new UsageError(`store/cover.json logo.box.${ratio} must be [x0, y0, x1, y1] fractions inside a 3% margin`);
    }
    // The bottom fifth carries store meta bars and the hero's feet; the logo never goes there.
    if (y1 > 0.8) throw new UsageError(`store/cover.json logo.box.${ratio} reaches the bottom 20% of the cover`);
    boxes[ratio] = box;
  }
  return boxes;
}

function readSize(value, fallback) {
  if (!value) return fallback;
  const m = /^(\d{3,4})x(\d{3,4})$/.exec(value);
  if (!m) throw new UsageError('--size takes WxH, for example 960x600');
  return { width: +m[1], height: +m[2] };
}

function number(value, name, fallback, min, max) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new UsageError(`${name} must be a number from ${min} to ${max}`);
  return n;
}

async function contactSheet(store, locales) {
  const tiles = [];
  for (const locale of locales) {
    tiles.push(await sharp(path.join(store, `cover-16x9.${locale}.png`)).resize(640, 360).toBuffer());
    tiles.push(await sharp(path.join(store, `cover-3x4.${locale}.png`)).resize(270, 360).toBuffer());
  }
  const width = locales.length * (640 + 270 + 2 * 16) + 16;
  const composite = [];
  let x = 16;
  for (const [i, tile] of tiles.entries()) {
    composite.push({ input: tile, left: x, top: 16 });
    x += (i % 2 ? 270 : 640) + 16;
  }
  await sharp({ create: { width, height: 392, channels: 3, background: '#f4ede0' } }).composite(composite).jpeg({ quality: 86 }).toFile(path.join(store, 'pack-sheet.jpg'));
}

/** Build covers, then (when asked) the GIF. Returns the report written to store/pack-report.json. */
export async function buildPack(dir, opts = {}) {
  const game = readGame(dir);
  const { languages } = game;
  const requested = opts.lang ?? languages.default;
  const lang = shippedLocale(languages, requested);
  if (!lang) throw new UsageError(`the game does not ship locale "${requested}"`);
  const titles = opts.skipCovers && !opts.keyart ? {} : readTitles(game);
  const logos = Object.fromEntries(Object.keys(titles).map((locale) => [locale, logoText(titles[locale], locale,
    { uppercase: game.cover.logo?.uppercase ?? true })]));
  const boxes = readBoxes(game);
  const style = readStyle(game);
  const font = await readFont(game);
  const tilt = number(game.cover.logo?.tilt, 'logo.tilt', 0, -8, 8);
  const gifPlan = opts.gif ? {
    steps: await loadSteps(opts.gif),
    from: number(opts.from, '--from', 0, 0, 600),
    to: number(opts.to, '--to', undefined, 0, 600),
    seed: number(opts.seed, '--seed', 1, 1, 0xffffffff),
    lang,
    fps: number(opts.fps, '--fps', 12, 6, 30),
    viewport: readSize(opts.size, captureViewport(game.manifest)),
  } : null;
  if (gifPlan) {
    if (gifPlan.to === undefined) throw new UsageError('--gif needs --to <seconds> (and usually --from)');
    const length = gifPlan.to - gifPlan.from;
    if (!(length >= CLIP.min && length <= CLIP.max)) throw new UsageError(`GIF window must be ${CLIP.min}–${CLIP.max} seconds (got ${length.toFixed(2)})`);
  }
  const handoff = opts.registryCover && prepareRegistryCover(game);
  await mkdir(game.store, { recursive: true });
  const reportFile = path.join(game.store, 'pack-report.json');
  const report = { ...(readJson(reportFile) ?? {}), titles, logos };
  const progress = opts.progress ?? (() => {});
  let browser = opts.browser, server;
  try {
    browser ??= await openBrowser(undefined, { manifest: game.manifest });
    if (opts.keyart) {
      server = await serve(game.root);
      const reference = opts.ref ? await readFile(opts.ref) : await screenshotGame({ browser, base: server.base, entry: game.entry,
        viewport: gifPlan?.viewport ?? readSize(opts.size, captureViewport(game.manifest)), lang, seed: gifPlan?.seed ?? 1 });
      const stylePack = stylePackOf(game.cover.font?.stylePack ?? game.manifest.style?.pack);
      const job = await writeKeyartJob({ store: game.store, reference,
        prompt: keyartPrompt({ job: path.join(game.store, 'keyart-job'), titles, manifest: game.manifest, cover: game.cover, stylePack, boxes }) });
      report.keyart = { job: 'store/keyart-job/prompt.md', ran: false };
      if (opts.run === false) {
        await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n');
        return report;
      }
      report.keyart = { ...await runKeyartJob({ store: game.store, ...job, progress }), ran: true };
    }
    if (!opts.skipCovers) {
      const art = {};
      for (const ratio of Object.keys(RATIOS)) art[ratio] = await readKeyart(path.join(game.store, `keyart-${ratio}.png`), ratio);
      const covers = {};
      for (const locale of languages.locales) {
        progress(`pack: covers ${locale}`);
        covers[locale] = await composeCovers({ browser, store: game.store, locale, logo: logos[locale], art, font, style, boxes, tilt });
        covers[locale].hub = await hubCover(game.store, locale, hubBudget);
      }
      await contactSheet(game.store, languages.locales);
      report.covers = { ...covers, sheet: 'store/pack-sheet.jpg',
        keyart: Object.fromEntries(Object.entries(art).map(([ratio, a]) => [ratio, { file: `store/keyart-${ratio}.png`, width: a.width, height: a.height, sha256: a.sha256 }])),
        font: { family: font.family ?? 'system sans', source: font.source, license: font.license ?? null } };
      if (handoff) report.registryCover = await handoff(covers[languages.default].hub.webp);
    }
    if (gifPlan) {
      server ??= await serve(game.root);
      progress(`pack: recording ${gifPlan.from}–${gifPlan.to}s at seed ${gifPlan.seed}`);
      const run = await recordRun({ browser, base: server.base, entry: game.entry, steps: gifPlan.steps, seed: gifPlan.seed,
        lang: gifPlan.lang, viewport: gifPlan.viewport });
      const zero = run.markAt ?? 0;
      const [from, to] = [zero + gifPlan.from, zero + gifPlan.to];
      if (run.span + 0.25 < to) throw new UsageError(`the steps script ended at ${run.span.toFixed(2)}s, before the window ends at ${to.toFixed(2)}s`);
      // GIF frame delays are whole centiseconds, so sample at the rate the GIF will actually play.
      const rate = 1000 / (Math.round(100 / gifPlan.fps) * 10);
      const picks = sampleTimes(run.frames, from, to, rate);
      const images = picks.map((k) => run.frames[k].jpeg);
      const measured = await motionReport(images, rate, from);
      judgeMotion(measured);
      progress(`pack: encoding ${images.length} frames`);
      await clipSheet(images, rate, path.join(game.store, 'play-sheet.jpg'));
      const encoded = await encodeClip(images, rate, game.store);
      report.gif = { gif: 'store/play.gif', webp: 'store/play.webp', sheet: 'store/play-sheet.jpg', steps: path.relative(game.root, path.resolve(opts.gif)).split(path.sep).join('/'),
        seed: gifPlan.seed, lang: gifPlan.lang, viewport: gifPlan.viewport, from: gifPlan.from, to: gifPlan.to, fps: rate,
        recorded: { frames: run.frames.length, span: Number(run.span.toFixed(2)), markAt: run.markAt === null ? null : Number(run.markAt.toFixed(2)), pageErrors: run.errors },
        motion: { movingSeconds: measured.movingSeconds, seconds: measured.seconds, longestStill: Number(measured.longestStill.toFixed(2)),
          meanChange: Number(measured.meanChange.toFixed(3)) }, ...encoded };
    }
    await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n');
    return report;
  } finally {
    await server?.close();
    if (!opts.browser) await browser?.close().catch(() => {});
  }
}

async function screenshotGame({ browser, base, entry, viewport, seed, lang }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  try {
    const tab = await context.newPage();
    await tab.goto(`${base}/${entry.split('/').map(encodeURIComponent).join('/')}?${new URLSearchParams({ seed, lang })}`, { waitUntil: 'load' });
    await tab.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await tab.waitForTimeout(1200);
    return await tab.screenshot({ type: 'png' });
  } finally {
    await context.close();
  }
}

// The author declares rights to the complete cover composition before exporting it.
function prepareRegistryCover({ root, manifest, cover, store }) {
  const source = cover.registrySource;
  if (!manifest.id) throw new UsageError('--registry-cover requires a playable ga.json');
  if (!source || !['made', 'code', 'reuse'].includes(source.kind) || !registryAssetLicense(source.license) ||
    (typeof source.author !== 'string' || !source.author.trim()) || ((source.kind === 'reuse' || /^CC-BY/i.test(source.license)) && !/^https:\/\//.test(source.url ?? ''))) {
    throw new UsageError('store/cover.json registrySource needs kind made, code or reuse, an approved SPDX licence, author and source URL for reuse or CC attribution');
  }
  const creditProblem = assetAttribution({ path: (...parts) => path.join(root, ...parts) })(source);
  if (creditProblem) throw new UsageError(creditProblem);
  const relative = 'game/assets/cover.webp';
  const assets = path.join(root, 'game', 'assets');
  const ledger = path.join(assets, 'manifest.json');
  const target = path.join(root, relative);
  const manifestFile = path.join(root, 'ga.json');
  for (const directory of [path.join(root, 'game'), assets]) {
    const stat = lstatSync(directory, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new UsageError(`${directory} must be a real directory`);
  }
  for (const file of [ledger, target, manifestFile]) {
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw new UsageError(`${file} must be a regular file`);
  }
  const originalManifest = readFileSync(manifestFile, 'utf8');
  const originalLedger = existsSync(ledger) ? readFileSync(ledger, 'utf8') : null;
  const record = originalLedger === null ? { assets: [] } : JSON.parse(originalLedger);
  if (!Array.isArray(record.assets)) throw new UsageError('game/assets/manifest.json needs an assets array');
  const existing = record.assets.find(({ path: asset }) => asset === 'cover.webp');
  if ((manifest.cover && manifest.cover !== relative) ||
    ((existing || existsSync(target)) && existing?.source?.tool !== 'ga pack')) {
    throw new UsageError('ga pack will keep the existing cover. Publish uses the cover already declared in ga.json.');
  }
  return async (generated) => {
    const bytes = await readFile(path.join(store, path.basename(generated)));
    const currentLedger = existsSync(ledger) ? readFileSync(ledger, 'utf8') : null;
    if (readFileSync(manifestFile, 'utf8') !== originalManifest || currentLedger !== originalLedger) {
      throw new UsageError('ga.json or the asset ledger changed during cover composition. Rerun pack against the current package.');
    }
    const entry = { path: 'cover.webp', kind: 'ui', source: { ...source, tool: 'ga pack' } };
    await mkdir(assets, { recursive: true });
    await writeFile(target, bytes);
    await writeFile(ledger, JSON.stringify({ ...record, assets: [...record.assets.filter((row) => row !== existing), entry] }, null, 2) + '\n');
    await writeFile(manifestFile, JSON.stringify({ ...manifest, cover: relative }, null, 2) + '\n');
    return relative;
  };
}

export async function packCommand(dir, values) {
  if ((values['no-run'] || values.ref) && !values.keyart) throw new UsageError('--no-run and --ref go with --keyart');
  if (values['registry-cover'] && (values['skip-covers'] || values.keyart)) {
    throw new UsageError('--registry-cover composes existing key art and requires covers');
  }
  if (values['skip-covers'] && !values.gif) throw new UsageError('--skip-covers goes with --gif');
  const report = await buildPack(dir, { gif: values.gif, from: values.from, to: values.to, seed: values.seed, lang: values.lang,
    size: values.size, fps: values.fps, registryCover: values['registry-cover'], skipCovers: values['skip-covers'], keyart: values.keyart, run: !values['no-run'], ref: values.ref,
    progress: (message) => console.error('[ga]', message) });
  if (values.json) { console.log(JSON.stringify(report, null, 2)); return; }
  if (values.keyart && values['no-run']) {
    console.log(`• key art job written: ${report.keyart.job} (not run)`);
    return;
  }
  const lines = [];
  for (const locale of Object.keys(report.logos)) {
    const c = report.covers?.[locale];
    if (c && !values['skip-covers']) lines.push(`✓ ${locale} "${report.logos[locale]}": ${c['16x9'].png}, ${c['3x4'].png}, ${c.hub.webp} (${c.hub.bytes} bytes)`);
  }
  if (report.registryCover && values['registry-cover']) lines.push(`✓ Registry cover: ${report.registryCover} (declared in ga.json and the asset ledger)`);
  if (values.gif) lines.push(`✓ ${report.gif.gif} ${report.gif.width}×${report.gif.height}, ${report.gif.frames} frames, ${(report.gif.gifBytes / 1e6).toFixed(2)} MB; ${report.gif.webp} ${(report.gif.webpBytes / 1e6).toFixed(2)} MB`);
  if (report.keyart && values.keyart) lines.push(report.keyart.ran ? `✓ key art from ${report.keyart.host}` : `• key art job written: store/keyart-job/prompt.md (not run)`);
  console.log(lines.join('\n'));
}
