// Local owner review for the style and the first playable build.
import { createHash, randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { packageBytes, packageJSON, playableIdentity } from './blind.mjs';
import { serve, UsageError } from './runtime.mjs';
import { declaredLocaleProblems, gamePlatforms, localeConfig, manifestOptionsProblems,
  platformViewport, PORTFOLIO_LOCALES } from './presentation.mjs';

const reviewHeaders = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const playHeaders = {
  ...reviewHeaders,
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; "
    + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "
    + "media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; "
    + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const ledgerName = 'checkpoints.json';
const stillPath = 'production/evidence/target.png';
const targetSetPath = 'production/evidence/target-set.json';
const checkpointUsage = 'ga checkpoint <dir> style|greybox';
const copy = {
  target: {
    heading: 'Approve the style', headingZh: '定风格',
    description: 'Does this look fit the game? Can you tell at a glance what you’ll do?',
    descriptionZh: '这个画风适合游戏吗？能一眼看出要做什么吗？',
  },
  greybox: {
    heading: 'Two-minute playtest', headingZh: '两分钟试玩',
    description: 'Try this rough build from the opening prompt to the first result. Where did you hesitate?',
    descriptionZh: '从开场提示玩到第一次结算。哪一步让你犹豫了？',
  },
};

const hasText = (value) => typeof value === 'string' && !!value.trim();
const escape = (value) => value.replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function stillImage(root, source) {
  const image = await packageBytes(root, source).catch((error) => {
    if (error.code === 'ENOENT') {
      throw new UsageError(`Style mock-up is missing: ${source}. Supply --still <image> or --target-set <json>.`);
    }
    throw error;
  });
  const info = await sharp(image).metadata().catch(() => ({}));
  if (!['png', 'jpeg', 'webp'].includes(info.format)) {
    throw new UsageError('style mock-up must be a PNG, JPEG or WebP image');
  }
  return { image, ...info };
}

async function targetSet(root, source, optional, manifest, locales) {
  const entries = await packageJSON(root, source).catch((error) => {
    if (optional && error.code === 'ENOENT') return undefined;
    if (error.code === 'ENOENT') throw new UsageError(`Style target set is missing: ${source}.`);
    throw error;
  });
  const targetViews = gamePlatforms(manifest).flatMap((platform) => {
    const { width, height } = platformViewport(manifest, platform);
    return locales.map((locale) => ({ width, height, locale }));
  });
  const valid = Array.isArray(entries) && entries.length === targetViews.length &&
    new Set(entries.map((entry) => entry?.path)).size === targetViews.length;
  if (entries === undefined) return;
  if (!valid) throw new UsageError(`style review needs ${targetViews.length} distinct image paths`);
  const images = [];
  for (const view of targetViews) {
    const { width, height, locale } = view;
    const entry = entries.find((row) => row?.width === width && row.height === height && row.locale === locale);
    const label = `${width}×${height} · ${locale}`;
    if (!hasText(entry?.path)) throw new UsageError(`style review needs a ${label} image`);
    const info = await stillImage(root, entry.path);
    if (info.width !== width || info.height !== height) {
      throw new UsageError(`${entry.path} must be ${width}×${height} pixels`);
    }
    images.push({ ...view, path: entry.path, label, name: `target-${width}x${height}-${locale}.${info.format}`,
      sha256: createHash('sha256').update(info.image).digest('hex'), image: info.image });
  }
  return images;
}

async function checkpointEvidence(dir, stage, { still, 'target-set': set } = {}) {
  if (!Object.hasOwn(copy, stage)) throw new UsageError(checkpointUsage);
  if (still !== undefined && (stage !== 'target' || !hasText(still))) {
    throw new UsageError('--still needs a package-relative image path and is only for the style review');
  }
  if (set !== undefined && (stage !== 'target' || still !== undefined || !hasText(set))) {
    throw new UsageError('--target-set needs a package-relative JSON path and is only for the style review without --still');
  }
  const root = await realpath(dir);
  const manifest = await packageJSON(root, 'ga.json');
  if (![manifest?.id, manifest?.title, manifest?.version].every(hasText)) {
    throw new UsageError('ga.json needs id, title and version for owner review');
  }

  const options = [...manifestOptionsProblems(manifest), ...declaredLocaleProblems(manifest.i18n)];
  if (options.length) throw new UsageError(options[0]);
  const languages = localeConfig(root, manifest);
  const base = [manifest.id, manifest.title, manifest.version, stage];
  const hash = (source) => createHash('sha256').update(JSON.stringify([...base, source]));
  if (stage === 'greybox') {
    const source = manifest.entry;
    if (typeof manifest.entry !== 'string' || !manifest.entry.endsWith('.html')) {
      throw new UsageError('greybox needs an HTML entry inside the playable directory');
    }
    const scope = source.split('/')[0];
    if (['production', 'design', 'qa'].includes(scope) || scope.startsWith('.')) {
      throw new UsageError('greybox needs a separate playable directory');
    }
    const { digest } = playableIdentity(root, manifest);
    return { root, stage, source, manifest, languages, scope, buildDigest: digest,
      revision: hash(source).update(digest).digest('hex') };
  }
  if (still === undefined) {
    const source = set ?? targetSetPath;
    const images = await targetSet(root, source, set === undefined, manifest, languages.locales.length ? languages.locales : PORTFOLIO_LOCALES);
    if (images) {
      const views = images.map(({ locale, width, height, path, name, sha256 }) => ({ locale, width, height, path, name, sha256 }));
      return { root, stage, source, manifest, images, views,
        revision: hash(source).update(JSON.stringify(views)).digest('hex') };
    }
  }
  const source = still ?? stillPath;
  const { image, format } = await stillImage(root, source);
  return { root, stage, source, manifest, images: [{ image, name: `target.${format}` }],
    revision: hash(source).update(image).digest('hex') };
}

function reviewPage(evidence, playBase) {
  const { stage, manifest, images, revision } = evidence;
  const words = copy[stage];
  const links = playBase ? (evidence.languages.locales.length ? evidence.languages.locales : [undefined]).map((lang) => {
    const label = lang === 'zh-CN' ? '简体中文试玩' : lang === 'en' ? 'Play in English' : lang
      ? new Intl.DisplayNames([lang], { type: 'language' }).of(lang) : 'Play the game';
    const entry = evidence.source.split('/').map(encodeURIComponent).join('/');
    return `<a href="${playBase}/${entry}${lang ? `?lang=${lang}" lang="${lang}` : ''}">${escape(label)}</a>`;
  }).join('') : '';
  const title = escape(manifest.title);
  const stills = images?.map(({ name, label }) => `<figure>
    ${label ? `<figcaption>${label}</figcaption>` : ''}
    <a class="still" href="./${name}"><img src="./${name}" alt="Open the full-size style mock-up / 查看原尺寸的画面样图"></a>
  </figure>`).join('');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title} | ${words.heading}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f5f1e8; color: #282a24; font: 1rem/1.55 system-ui, sans-serif; }
  main { max-width: 76rem; margin: auto; padding: clamp(1rem, 3vw, 2.25rem); }
  header { border-bottom: 3px solid #3f503f; padding-bottom: 0.7rem; }
  h1 { margin: 0; font-size: clamp(1.7rem, 5vw, 3rem); line-height: 1.15; overflow-wrap: anywhere; }
  h2 { margin: 0 0 0.3rem; font-size: 1.15rem; }
  .context { margin: 1rem 0; }
  p { max-width: 65ch; margin: 0.25rem 0; }
  img { display: block; width: 100%; max-height: 66vh; object-fit: contain; background: #dfdacd; }
  nav { display: flex; flex-wrap: wrap; gap: 0.65rem; margin: 1.25rem 0; }
  nav a { color: #fff; background: #3f503f; padding: 0.65em 1em; border-radius: 0.25rem; }
  .still { display: block; }
  .stills { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 23rem), 1fr)); gap: 1rem; }
  figure { margin: 0; }
  a:focus-visible { outline: 3px solid #835423; outline-offset: 3px; }
  footer { margin-top: 1rem; border-top: 1px solid #aaa496; padding-top: 0.7rem; color: #56584d; }
  code { overflow-wrap: anywhere; }
</style>
<main>
  <header><h1>${title}</h1></header>
  <section class="context">
    <h2><span lang="zh-CN">${words.headingZh}</span> / ${words.heading}</h2>
    <p lang="zh-CN">${words.descriptionZh}</p>
    <p>${words.description}</p>
  </section>
  ${stills ? `<section class="stills">${stills}</section>`
    : `<nav aria-label="Play in your language">${links}</nav>`}
  <footer>
    <p><span lang="zh-CN">请告诉制作者是否可以继续，以及你希望改哪一处。</span></p>
    <p>Tell the builder whether to continue and what you would change.</p>
    <code aria-label="Revision">${revision}</code>
  </footer>
</main>`;
}

export async function openCheckpoint(dir, stage, options) {
  const evidence = await checkpointEvidence(dir, stage, options);
  const temp = await mkdtemp(path.join(os.tmpdir(), 'ga-checkpoint-'));
  const pageDir = path.join(temp, 'review');
  let game, page;
  const close = async () => {
    await Promise.all([page?.close(), game?.close()]);
    await rm(temp, { recursive: true, force: true });
  };
  try {
    await mkdir(pageDir);
    if (evidence.images) {
      await Promise.all(evidence.images.map(({ name, image }) => writeFile(path.join(pageDir, name), image)));
    } else {
      // Freeze the exact playable bytes behind the links. Editing the working build cannot change this review.
      const snapshot = path.join(temp, 'play');
      await mkdir(snapshot);
      await cp(path.join(evidence.root, evidence.scope), path.join(snapshot, evidence.scope), { recursive: true });
      if (playableIdentity(snapshot, evidence.manifest).digest !== evidence.buildDigest) {
        throw new UsageError('playable build changed during checkpoint preparation');
      }
      game = await serve(snapshot, { scope: evidence.scope, responseHeaders: playHeaders });
    }
    await writeFile(path.join(pageDir, 'index.html'), reviewPage(evidence, game?.base));
    page = await serve(pageDir, { responseHeaders: reviewHeaders });
    return { stage, revision: evidence.revision, source: evidence.source,
      ...(evidence.views && { views: evidence.views }), url: `${page.base}/`, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function recordCheckpoint(dir, stage, { revision, verdict, note, ...options } = {}) {
  if (!['approve', 'revise'].includes(verdict) || !hasText(note) || !/^[a-f0-9]{64}$/.test(revision ?? '')) {
    throw new UsageError('record with --revision <review revision> --verdict approve|revise --note <owner’s exact words>');
  }
  const evidence = await checkpointEvidence(dir, stage, options);
  if (evidence.revision !== revision) {
    throw new UsageError('review revision differs from the current evidence. Open a new checkpoint first.');
  }
  const production = path.join(evidence.root, 'production');
  await mkdir(production, { recursive: true });
  if (!(await lstat(production)).isDirectory()) throw new UsageError('production must be a real directory');
  const report = path.join(production, ledgerName);
  const lock = report + '.lock';
  await mkdir(lock).catch((error) => {
    if (error.code === 'EEXIST') throw new UsageError('another checkpoint write holds production/checkpoints.json.lock');
    throw error;
  });
  const draft = path.join(lock, randomUUID() + '.json');
  try {
    let ledger = { version: 1, game: evidence.manifest.id, decisions: [] };
    const existing = await lstat(report).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (existing) {
      if (!existing.isFile()) throw new UsageError('production/checkpoints.json must be a regular file');
      ledger = JSON.parse(await readFile(report, 'utf8'));
      if (ledger?.version !== 1 || ledger.game !== evidence.manifest.id || !Array.isArray(ledger.decisions)) {
        throw new UsageError('production/checkpoints.json has an unexpected format or game id');
      }
    }
    const decision = { stage, source: evidence.source, revision, verdict, note, at: new Date().toISOString(),
      ...(evidence.buildDigest && { buildDigest: evidence.buildDigest }),
      ...(evidence.views && { views: evidence.views }) };
    ledger.decisions.push(decision);
    await writeFile(draft, JSON.stringify(ledger, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(draft, report);
    return { report, decision };
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

export async function checkpointCommand(dir, stage, args) {
  if (!dir || !stage || args._.length !== 3) throw new UsageError(checkpointUsage);
  // Keep the stored stage and revision hashes compatible with existing reviews.
  const evidenceStage = stage === 'style' ? 'target' : stage;
  const { verdict } = args;
  if (['revision', 'verdict', 'note'].some((flag) => Object.hasOwn(args, flag))) {
    const result = await recordCheckpoint(dir, evidenceStage, args);
    console.log(args.json ? JSON.stringify(result) : `${verdict} → ${result.report}`);
    return 0;
  }
  const { url, close, ...review } = await openCheckpoint(dir, evidenceStage, args);
  console.log(args.json ? JSON.stringify({ ...review, url }) : `${url}\nRevision: ${review.revision}`);
  try {
    await new Promise((resolve) => {
      function stop() {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        resolve();
      }
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  } finally {
    await close();
  }
  return 0;
}
