import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { packageBytes } from './blind.mjs';
import { fetchAsset } from './assets-fetch.mjs';
import { loadManifest } from './assets.mjs';
import { escapeHTML, sha256 as digest } from './encoding.mjs';
import { initGame } from './init.mjs';
import { openGame, UsageError } from './runtime.mjs';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hex = /^#[a-f\d]{6}$/i;
const paletteRoles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];
const typeScaleRoles = ['type-small', 'type-body', 'type-label', 'type-title', 'type-display'];
const responsiveType = {
  '--ga-type-readable': 'max(var(--ga-type-body), 18px)',
  '--ga-type-fluid-title': 'clamp(var(--ga-type-label), 4vw, var(--ga-type-title))',
  '--ga-type-fluid-display': 'clamp(var(--ga-type-title), 6vw, var(--ga-type-display))',
  '--ga-type-ceremony': 'clamp(var(--ga-type-title), 10vw, var(--ga-type-display))',
};
const reviewDimensions = ['silhouette', 'material', 'lighting', 'animation', 'effects', 'composition', 'palette', 'ui', 'identity', 'life'];
const langs = ['en', 'zh-CN'];
const engineDefaults = { plain: 'flat-vector', realtime: 'bold-comic', scene: 'ink-and-paper', '3d': 'low-poly-diorama' };
const sampleShared = ['sample.css', 'sample.mjs', 'draw.mjs', 'world3d.mjs'];
const threeGame = 'harness/kits/engine-templates/3d/game';
const threeAddons = ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js'];
const kitShared = ['kit.css', 'engines.mjs', 'recipes.mjs'];
const packFiles = ['pack.json', 'theme.css', 'scene.mjs', 'sample.css'];
const assetDirectory = (id) => `style-${id}`;
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const httpsUrl = (value) => typeof value === 'string' && /^https:\/\/[^\s]+$/.test(value);
const assetPath = /^(?:[a-z\d][a-z\d._-]*\/)*[a-z\d][a-z\d._-]+$/i;

function packDirectory(repo, id) {
  if (!slug.test(id ?? '')) throw new UsageError(`invalid style pack ID: ${id ?? ''}`);
  return path.join(repo, 'harness/kits/style-packs', id);
}

export function stylePackDigest(repo, id) {
  const hash = createHash('sha256');
  const add = (directory, files, prefix = '') => {
    for (const name of files) {
      const bytes = readFileSync(path.join(directory, name));
      hash.update(`${prefix}${name}:\0${bytes.length}:\0`);
      hash.update(bytes);
    }
  };
  add(packDirectory(repo, id), packFiles);
  add(path.join(repo, 'harness/kits/style-packs', '_shared'), [...kitShared, ...sampleShared]);
  add(path.join(repo, threeGame, 'vendor/three/addons'), threeAddons, 'three-addons/');
  const pack = json(path.join(packDirectory(repo, id), 'pack.json'));
  hash.update(tokensCSS(pack, relativeTokens(pack), `../assets/${assetDirectory(id)}`));
  for (const lang of langs) hash.update(sampleHTML(pack, lang));
  if (pack.dimension === '3d') {
    add(path.join(repo, threeGame, 'assets/three'),
      ['three.core.js', 'three.module.js']);
    add(path.join(repo, threeGame), ['THIRD-PARTY-NOTICES.md']);
  }
  return hash.digest('hex');
}

function readPack(repo, id) {
  const directory = packDirectory(repo, id);
  if (!existsSync(path.join(directory, 'pack.json'))) throw new UsageError(`unknown style pack "${id}"; run ga styles --list`);
  const pack = json(path.join(directory, 'pack.json'));
  const t = pack.tokens ?? {};
  const validScale = (values, n) => Array.isArray(values) && values.length === n &&
    values.every((value) => Number.isInteger(value) && value >= 0);
  const assets = Array.isArray(pack.assets) ? pack.assets : [];
  const artwork = assets.filter(({ kind }) => ['sprite', 'background', 'ui', 'icon', 'tile', 'texture', 'model', 'animation'].includes(kind));
  if (pack.id !== id || pack.version !== 1 ||
      ![pack.name, pack.description, pack.sampleTitle].every((entry) => langs.every((lang) => nonempty(entry?.[lang]))) ||
      !['2d', '2.5d', '3d'].includes(pack.dimension) || !slug.test(pack.style ?? '') ||
      !Array.isArray(pack.engines) || !pack.engines.length || !pack.engines.every((engine) => Object.hasOwn(engineDefaults, engine)) ||
      !paletteRoles.every((role) => hex.test(t.palette?.[role])) || !nonempty(t.type?.family) ||
      !validScale(t.type?.scale, 5) || !validScale(t.spacing, 5) || !validScale(t.radii, 2) ||
      !Number.isInteger(t.type.weight) || !Number.isInteger(t.border) || !nonempty(t.shadow) ||
      !pack.references?.length || !pack.references.every(({ title, page, screenshot, observation }) =>
        nonempty(title) && httpsUrl(page) && httpsUrl(screenshot) && nonempty(observation)) ||
      ![pack.render?.camera, pack.render?.recipe, pack.motion?.direction, pack.motion?.ease, pack.audio?.mood].every(nonempty) ||
      !validScale([pack.motion.fastMs, pack.motion.actionMs, pack.motion.idleMs], 3) ||
      !['do', 'avoid'].every((key) => Array.isArray(pack.rules?.[key]) && pack.rules[key].length && pack.rules[key].every(nonempty)) ||
      !slug.test(pack.family?.id ?? '') || !nonempty(pack.family?.author) || !httpsUrl(pack.family?.sourceUrl) ||
      !artwork.length || !artwork.every(({ author, sourceUrl }) => author === pack.family.author && sourceUrl === pack.family.sourceUrl) ||
      !assets.some(({ path: file, kind }) => file === 'display.woff2' && kind === 'font') ||
      !assets.some(({ path: file, kind }) => file === pack.audio.cue && kind === 'audio') ||
      new Set(assets.map((row) => row.path)).size !== assets.length ||
      !assets.every((row) => assetPath.test(row.path) &&
        httpsUrl(row.url) && httpsUrl(row.sourceUrl) && /^[a-f\d]{64}$/.test(row.sha256) &&
        nonempty(row.license) && nonempty(row.author) &&
        (row.kind === 'reference' || assets.some((license) => license.path === row.licensePath &&
          license.kind === 'reference' && license.license === row.license)))) {
    throw new UsageError(`invalid style manifest: ${id}/pack.json`);
  }
  const reviewFile = path.join(directory, 'review.json');
  const review = existsSync(reviewFile) ? json(reviewFile) : undefined;
  const values = reviewDimensions.map((key) => review?.ratings?.[key]);
  const scored = values.every((n) => Number.isInteger(n) && n >= 1 && n <= 5);
  const score = scored ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
  const current = !!review && review.sampleDigest === stylePackDigest(repo, id);
  const approved = current && review?.visualReviewerApproved === true && nonempty(review.reviewer) &&
    nonempty(review.host) && nonempty(review.reviewSession) && nonempty(review.builderSession) &&
    review.reviewSession !== review.builderSession &&
    review.verdict === 'pass' && nonempty(review.evidence) && Array.isArray(review.defects) &&
    review.defects.length === 0 && score >= 4 && values.every((n) => n >= 3);
  return { ...pack, review: { approved, score, current } };
}

export function listStylePacks(repo) {
  return readdirSync(path.join(repo, 'harness/kits/style-packs'), { withFileTypes: true })
    .filter((item) => item.isDirectory() && slug.test(item.name))
    .map((item) => readPack(repo, item.name))
    .sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

export async function verifyStyleIntegrity(repo) {
  const packs = listStylePacks(repo);
  const parent = path.resolve('.ga-tmp');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, 'style-integrity-'));
  try {
    const results = [];
    for (const pack of packs) {
      const dir = path.join(root, pack.id);
      mkdirSync(dir);
      try {
        stylePackDigest(repo, pack.id);
        checkStyleTokens(repo, pack);
        await installAssets(repo, dir, {}, pack);
        checkModelDependencies(dir, pack);
        results.push({ pack: pack.id, pins: pack.assets.length, ok: true });
      } catch (error) {
        results.push({ pack: pack.id, ok: false, error: error.message });
      }
    }
    return results;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function checkStyleTokens(repo, pack) {
  const generated = tokensCSS(pack, relativeTokens(pack), `../assets/${assetDirectory(pack.id)}`);
  const sheets = [
    ...['kit.css', 'sample.css'].map((file) => path.join(repo, 'harness/kits/style-packs', '_shared', file)),
    ...['theme.css', 'sample.css'].map((file) => path.join(packDirectory(repo, pack.id), file)),
  ];
  const css = [generated, ...sheets.map((file) => readFileSync(file, 'utf8'))].join('\n');
  const keys = new Set([...css.matchAll(/(--ga-[\w-]+)\s*:/g)].map((match) => match[1]));
  for (const [, key] of css.matchAll(/var\(\s*(--ga-[\w-]+)/g)) {
    if (!keys.has(key)) throw new Error(`CSS refers to an unknown pack token: ${key}`);
  }
}

function checkModelDependencies(root, pack) {
  const pins = new Set(pack.assets.map(({ path: file }) => file));
  for (const { path: file } of pack.assets.filter(({ kind }) => kind === 'model')) {
    const location = path.join(root, 'game', 'assets', assetDirectory(pack.id), file);
    let data;
    if (file.endsWith('.gltf')) data = json(location);
    else if (file.endsWith('.glb')) {
      const buffer = readFileSync(location);
      if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'glTF' || buffer.readUInt32LE(16) !== 0x4e4f534a) {
        throw new Error(`${file} has no glTF JSON chunk`);
      }
      data = JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)));
    } else continue;
    for (const { uri } of [...(data.images ?? []), ...(data.buffers ?? [])]) {
      if (uri && !uri.startsWith('data:') &&
          (!assetPath.test(uri) || !pins.has(path.posix.join(path.posix.dirname(file), uri)))) {
        throw new Error(`${file} references an unpinned file: ${uri}`);
      }
    }
  }
}

export function pickStylePack(repo, { style, engine = 'plain' } = {}) {
  if (style === 'none') return null;
  if (!Object.hasOwn(engineDefaults, engine)) {
    if (style) throw new UsageError(`style packs apply to browser templates; ${engine} exports own their UI and materials`);
    return null;
  }
  if (style && style !== 'surprise-me') {
    const pack = readPack(repo, style);
    if (!pack.engines.includes(engine)) throw new UsageError(`${style} fits ${pack.engines.join(', ')}; choose a compatible --engine`);
    return pack;
  }
  const candidates = listStylePacks(repo).filter((pack) => pack.engines.includes(engine));
  const approved = candidates.filter((pack) => pack.review.approved);
  return approved.find((pack) => pack.id === engineDefaults[engine]) ?? approved[0] ??
    candidates.find((pack) => pack.id === engineDefaults[engine]);
}

export function dealStylePack(repo, { engine = 'plain', history = path.resolve('.ga-tmp/style-history.json') } = {}) {
  const candidates = listStylePacks(repo).filter((pack) => pack.engines.includes(engine));
  if (!candidates.length) throw new UsageError(`no compatible browser style packs for ${engine}`);
  mkdirSync(path.dirname(history), { recursive: true });
  const lock = history + '.lock';
  try { mkdirSync(lock); } catch (error) {
    if (error.code === 'EEXIST') throw new UsageError('style history is being updated; retry the deal');
    throw error;
  }
  try {
    const previous = existsSync(history) ? json(history) : [];
    if (!Array.isArray(previous) || !previous.every((id) => typeof id === 'string' && slug.test(id))) {
      throw new UsageError('style history must contain an array of pack IDs');
    }
    const accepted = candidates.filter(({ review }) => review.approved);
    const deck = accepted.length ? accepted : candidates;
    const pack = deck.sort((a, b) => previous.lastIndexOf(a.id) - previous.lastIndexOf(b.id))[0];
    const staged = path.join(lock, 'next.json');
    writeFileSync(staged, JSON.stringify([...previous.slice(-31), pack.id], null, 2) + '\n');
    renameSync(staged, history);
    return pack;
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

function relativeTokens(pack, overrides = {}) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides) ||
      Object.entries(overrides).some(([k, v]) => !paletteRoles.includes(k) || !hex.test(v))) {
    throw new UsageError('style overrides must map approved palette roles to six-digit hex colors');
  }
  return { ...pack.tokens, palette: { ...pack.tokens.palette, ...overrides }, motion: pack.motion, style: pack.style };
}

function tokensCSS(pack, tokens, assetPrefix) {
  const { palette, type, spacing, radii, border, shadow, motion } = tokens;
  const props = (keys, values, suffix = '') => keys.map((key, i) => `  --ga-${key}: ${values[i]}${suffix};`).join('\n');
  return `@font-face { font-family: ${JSON.stringify(type.family)}; src: url("${assetPrefix}/display.woff2") format("woff2"); font-weight: ${type.weight}; font-display: swap; }
:root {
  --ga-pack: ${pack.id};
${props(paletteRoles, paletteRoles.map((role) => palette[role]))}
  --ga-font: ${JSON.stringify(type.family)}, ${type.serif ? '"Songti SC", "Noto Serif CJK SC", serif' : '"PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif'};
  --ga-weight: ${type.weight};
${props(typeScaleRoles, type.scale, 'px')}
  --ga-type-readable: ${responsiveType['--ga-type-readable']};
${props(['space-xs', 'space-sm', 'space-md', 'space-lg', 'space-xl'], spacing, 'px')}
${props(['radius-action', 'radius-edge'], radii, 'px')}
  --ga-radius-icon: 50%;
  --ga-type-fluid-title: ${responsiveType['--ga-type-fluid-title']};
  --ga-type-fluid-display: ${responsiveType['--ga-type-fluid-display']};
  --ga-type-ceremony: ${responsiveType['--ga-type-ceremony']};
  --ga-border: ${border}px;
  --ga-shadow: ${shadow};
  --ga-ease: ${motion.ease};
${props(['fast', 'action', 'idle'], [motion.fastMs, motion.actionMs, motion.idleMs], 'ms')}
}
`;
}

function kitFiles(repo, pack, overrides = {}) {
  const tokens = relativeTokens(pack, overrides);
  return {
    'tokens.css': tokensCSS(pack, tokens, `../assets/${assetDirectory(pack.id)}`),
    'tokens.mjs': `export default ${JSON.stringify(tokens, null, 2)};\n`,
    'kit.css': readFileSync(path.join(repo, 'harness/kits/style-packs', '_shared', 'kit.css'), 'utf8'),
    'engines.mjs': readFileSync(path.join(repo, 'harness/kits/style-packs', '_shared', 'engines.mjs'), 'utf8'),
    'recipes.mjs': readFileSync(path.join(repo, 'harness/kits/style-packs', '_shared', 'recipes.mjs'), 'utf8'),
    'theme.css': readFileSync(path.join(packDirectory(repo, pack.id), 'theme.css'), 'utf8'),
    'entry.css': '@import "./tokens.css";\n@import "./kit.css";\n@import "./theme.css";\n',
    'pack.json': JSON.stringify({ ...pack, review: undefined }, null, 2) + '\n',
    ...(Object.keys(overrides).length && { 'overrides.json': JSON.stringify(overrides, null, 2) + '\n' }),
  };
}

function writeStyleKit(repo, gameDir, pack, overrides) {
  const target = path.join(gameDir, 'style-pack');
  mkdirSync(target);
  for (const [file, bytes] of Object.entries(kitFiles(repo, pack, overrides))) {
    writeFileSync(path.join(target, file), bytes);
  }
}

export function refreshStylePack(repo, pkg) {
  const { source = 'builtin', pack: id } = pkg.manifest.style ?? {};
  if (source !== 'builtin' || !id) throw new UsageError('ga style refresh needs a built-in style.pack');
  const pack = readPack(repo, id);
  const gameDir = pkg.path('game');
  const kitDir = path.join(gameDir, 'style-pack');
  const stat = (file) => lstatSync(file, { throwIfNoEntry: false });
  if (!stat(gameDir)?.isDirectory() || !stat(kitDir)?.isDirectory()) {
    throw new UsageError('game/style-pack must be a local directory');
  }
  const file = path.join(kitDir, 'pack.json');
  const installed = stat(file);
  if (installed && !installed.isFile()) throw new UsageError('game/style-pack/pack.json must be a local file');
  const canonical = kitFiles(repo, pack, {})['pack.json'];
  if (installed && readFileSync(file, 'utf8') === canonical) return;
  const temp = mkdtempSync(path.join(kitDir, '.ga-style-refresh-'));
  try {
    const draft = path.join(temp, 'pack.json');
    writeFileSync(draft, canonical);
    renameSync(draft, file);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function styleCache() {
  return process.env.GA_STYLE_ASSET_CACHE || path.resolve('.ga-tmp/style-assets');
}

async function installAssets(repo, root, manifest, pack) {
  const pkg = { manifest, path: (...parts) => path.join(root, ...parts) };
  const userPins = styleCache();
  const bundledPins = path.join(repo, 'harness/kits/style-packs', '_pinned');
  // Read all completions before staging can be removed after a failed download.
  const results = await Promise.allSettled(pack.assets.map((asset) => fetchAsset(pkg, {
    url: asset.url, sourceUrl: asset.sourceUrl, license: asset.license, author: asset.author,
    sha256: asset.sha256, kind: asset.kind, out: `${assetDirectory(pack.id)}/${asset.path}`, sourceKind: 'reuse',
    pinnedCache: existsSync(path.join(bundledPins, asset.sha256)) ? bundledPins : userPins,
    maxBytes: 2 * 1024 * 1024, httpsOnly: true,
  })));
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
  }
}

export async function initWithStyle(repo, dir, args, log = console.log) {
  if (!dir || !args.id || !args.title) return initGame(repo, dir, args, log);
  if (existsSync(path.resolve(dir))) throw new UsageError(`${path.resolve(dir)} already exists`);
  const pack = args.style === 'surprise-me' ? dealStylePack(repo, args) : pickStylePack(repo, args);
  if (!pack) {
    if (args['style-overrides']) throw new UsageError('--style-overrides requires a browser style pack');
    return initGame(repo, dir, args, log);
  }
  const target = path.resolve(dir);
  if (existsSync(target)) throw new UsageError(`${target} already exists`);
  const overrides = args['style-overrides'] ? json(path.resolve(args['style-overrides'])) : {};
  relativeTokens(pack, overrides);
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-style-init-'));
  const draft = path.join(staging, 'game-package');
  const messages = [];
  try {
    initGame(repo, draft, { ...args, style: pack.id }, (line) => messages.push(line));
    const file = path.join(draft, 'ga.json');
    const manifest = json(file);
    manifest.engine ??= args.engine ?? 'plain';
    manifest.style = { pack: pack.id };
    manifest.art = { ...manifest.art, line: 'open' };
    const palette = relativeTokens(pack, overrides).palette;
    manifest.look = { dimension: pack.dimension, style: pack.style, stylisation: pack.description.en,
      palette: Object.values(palette), camera: pack.render.camera, conceit: pack.name.en };
    const gameDir = path.join(draft, 'game');
    const htmlFile = path.join(draft, manifest.entry);
    const html = readFileSync(htmlFile, 'utf8');
    const fallback = /<link\b[^>]*\bdata-ga-graybox\b[^>]*>/i;
    if (!fallback.test(html)) throw new Error('browser template entry is missing its style link');
    writeStyleKit(repo, gameDir, pack, overrides);
    writeFileSync(htmlFile, html.replace(fallback, '<link rel="stylesheet" href="style-pack/entry.css" data-ga-style>'));
    rmSync(path.join(gameDir, 'graybox.css'));
    writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
    await installAssets(repo, draft, manifest, pack);
    checkModelDependencies(draft, pack);

    mkdirSync(target); // Reserve the destination without replacing an existing package.
    try { renameSync(draft, target); } catch (error) {
      rmdirSync(target);
      throw error;
    }
    messages.forEach((line) => log(line.replace(draft, target)));
    log(`style: ${pack.id}${pack.review.approved ? '' : ' (preview; art review below release bar or pending)'}`);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

const galleryCopy = {
  en: { headline: 'Choose a look', intro: 'Play a scene to see how its world, controls and motion fit your game.',
    title: 'Game-Anything style gallery', open: 'Open scene', reference: 'Screenshot reference',
    pick: 'Copy pack ID', copied: 'Copied', preview: 'Preview', surprise: 'Use “surprise me” to delegate the choice.' },
  'zh-CN': { headline: '选一个游戏画风', intro: '先玩一小段，看看场景、操作和动效是不是你想要的。',
    title: 'Game-Anything 画风图鉴', open: '全屏试玩', reference: '参考截图',
    pick: '复制风格编号', copied: '已复制', preview: '预览', surprise: '也可以选「给我惊喜」，由制作方代选。' },
};

const sampleHTML = (pack, lang) => `<!doctype html>
<html lang="${lang}" data-pack="${pack.id}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(pack.sampleTitle[lang])}</title><link rel="icon" href="data:,">
<script type="importmap">{"imports":{"three":"../_shared/three/three.module.js"}}</script>
<link rel="stylesheet" href="style-pack/entry.css"><link rel="stylesheet" href="../_shared/sample.css"><link rel="stylesheet" href="sample.css">
</head><body>
<main id="room"><canvas class="spill spill-top" aria-hidden="true"></canvas>
<canvas class="spill spill-bottom" aria-hidden="true"></canvas><canvas id="stage" aria-hidden="true"></canvas><div id="field"></div>
<header id="identity"><h1></h1><span id="score" class="ga-hud"></span></header>
<footer id="tools"><p id="hint"></p><button id="sound" type="button" class="ga-button"></button>
<button id="restart" type="button" class="ga-button" hidden></button></footer><output id="result" class="ga-toast" aria-live="polite" hidden></output>
</main><script type="module" src="scene.mjs"></script></body></html>`;

export function styleLanguage(lang) {
  try {
    const locale = new Intl.Locale(lang);
    return locale.language === 'zh' ? 'zh-CN' : 'en';
  } catch {
    throw new UsageError('ga styles --lang requires a locale identifier');
  }
}

export async function buildStyleGallery(repo, { dest, lang = 'en' } = {}) {
  lang = styleLanguage(lang);
  const packs = listStylePacks(repo);
  const galleryCopyRoot = path.join(repo, 'harness/kits/style-packs', '_gallery');
  const parent = path.resolve('.ga-tmp');
  if (!dest) mkdirSync(parent, { recursive: true });
  const root = dest ? path.resolve(dest) : mkdtempSync(path.join(parent, 'style-gallery-'));
  if (dest) mkdirSync(root);
  const copy = galleryCopy[lang];
  for (const folder of ['_shared', '_gallery']) mkdirSync(path.join(root, folder));
  for (const name of sampleShared) {
    const target = path.join(root, '_shared', name);
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(path.join(repo, 'harness/kits/style-packs', '_shared', name), target);
  }
  cpSync(galleryCopyRoot, path.join(root, '_gallery'), { recursive: true });
  const three = path.join(repo, threeGame, 'assets/three');
  cpSync(three, path.join(root, '_shared', 'three'), { recursive: true });
  cpSync(path.join(repo, threeGame, 'vendor/three/addons'), path.join(root, '_shared', 'three-addons'), { recursive: true });
  cpSync(path.resolve(three, '../../THIRD-PARTY-NOTICES.md'),
    path.join(root, '_shared', 'three', 'THIRD-PARTY-NOTICES.md'));
  const warnings = [];
  const assetStage = mkdtempSync(path.join(root, '.assets-'));
  try {
    for (const pack of packs) {
      const packRoot = path.join(root, pack.id);
      mkdirSync(packRoot);
      for (const name of ['scene.mjs', 'sample.css']) cpSync(path.join(packDirectory(repo, pack.id), name), path.join(packRoot, name));
      writeStyleKit(repo, packRoot, pack);
      const stage = path.join(assetStage, pack.id);
      mkdirSync(stage);
      try {
        await installAssets(repo, stage, {}, pack);
        checkModelDependencies(stage, pack);
      } catch (error) {
        warnings.push(`${pack.id}: ${error.message}`);
      }
      if (existsSync(path.join(stage, 'game', 'assets'))) cpSync(path.join(stage, 'game', 'assets'), path.join(packRoot, 'assets'), { recursive: true });
      for (const locale of langs) writeFileSync(path.join(packRoot, `${locale}.html`), sampleHTML(pack, locale));
    }
  } finally {
    rmSync(assetStage, { recursive: true, force: true });
  }
  const tiles = packs.map((pack) => {
    const name = escapeHTML(pack.name[lang]);
    const sample = `${pack.id}/${lang}.html`;
    return `<article><iframe src="${sample}?embed=1" title="${escapeHTML(pack.sampleTitle[lang])}" loading="lazy"></iframe>
<div class="label"><h2>${name}</h2><span>${pack.dimension.toUpperCase()}${pack.review.approved ? '' : ` / ${copy.preview}`}</span></div>
<p>${escapeHTML(pack.description[lang])}</p>
<div class="links"><a href="${sample}">${copy.open}</a><a href="${escapeHTML(pack.references[0].screenshot)}">${copy.reference}</a>
<button type="button" data-copy="${pack.id}" data-copied="${copy.copied}">${copy.pick}</button><code>${pack.id}</code></div></article>`;
  }).join('\n');
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${copy.title}</title><link rel="icon" href="data:,"><link rel="stylesheet" href="_gallery/gallery.css"></head>
<body><main><header><nav aria-label="Language"><a href="index-en.html" lang="en">English</a><a href="index-zh-CN.html" lang="zh-CN">简体中文</a></nav>
<h1>${copy.headline}</h1><p>${copy.intro}</p><p>${copy.surprise}</p></header><section class="gallery">${tiles}</section></main>
<script defer src="_gallery/gallery.js"></script></body></html>`;
  writeFileSync(path.join(root, `index-${lang}.html`), html);
  const alt = langs.find((locale) => locale !== lang);
  const other = galleryCopy[alt];
  const altHTML = html.replaceAll(`lang="${lang}"`, (match, index) => index < 30 ? `lang="${alt}"` : match)
    .replace(copy.title, other.title).replace(copy.headline, other.headline)
    .replace(copy.intro, other.intro).replace(copy.surprise, other.surprise)
    .replace(tiles, () => packs.map((pack) => {
      const sample = `${pack.id}/${alt}.html`;
      return `<article><iframe src="${sample}?embed=1" title="${escapeHTML(pack.sampleTitle[alt])}" loading="lazy"></iframe>
<div class="label"><h2>${escapeHTML(pack.name[alt])}</h2><span>${pack.dimension.toUpperCase()}${pack.review.approved ? '' : ` / ${other.preview}`}</span></div>
<p>${escapeHTML(pack.description[alt])}</p><div class="links"><a href="${sample}">${other.open}</a><a href="${escapeHTML(pack.references[0].screenshot)}">${other.reference}</a>
<button type="button" data-copy="${pack.id}" data-copied="${other.copied}">${other.pick}</button><code>${pack.id}</code></div></article>`;
    }).join('\n'));
  writeFileSync(path.join(root, `index-${alt}.html`), altHTML);
  writeFileSync(path.join(root, 'index.html'), html);
  return { root, warnings };
}

const media = /\.(?:png|jpe?g|webp|gif|svg|avif|ico|bmp|ktx2|hdr|exr|woff2?|ttf|otf|glb|gltf|bin|fbx|obj|mtl|mp[34]|ogg|oga|opus|webm|wav|flac|m4a|aac)$/i;
const kitNames = ['button', 'panel', 'dialogue', 'tooltip', 'hud', 'menu', 'card', 'toast'];
const kitSelector = kitNames.map((name) => '.ga-' + name).join(',');
const uiColors = /#[a-f\d]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklch|oklab|color)\(|\b(?:black|white|red|rebeccapurple|navy|cyan|magenta|yellow|purple|gray|grey|blue|green|orange|pink|brown|gold|ivory|salmon|crimson|tomato|aliceblue|slategray)\b/iu;
const uiMeasures = /^(?:padding(?:-.+)?|gap|(?:column|row)-gap|font-(?:size|weight|family)|border(?:-.+)?-(?:radius|width)|border-radius|letter-spacing|border-width)$/;
const fontDimension = /(?:^|[\s(/,+*-])(?:\d*\.?\d+)(?:[a-z]+|%)(?![\w-])/i;
const kitPaint = /^(?:background(?:-.+)?|color|border(?:-.+)?|box-shadow|text-shadow|font(?:-.+)?|padding(?:-.+)?)$/;
const spatialInline = /^(?:left|top|right|bottom|width|height|transform|--anchor-[xy]|--tail|--level|--impact)$/;
const geometry = /^(?:(?:-?[\d.]+(?:px|%)?\s*)+|(?:matrix(?:3d)?|translate(?:[XYZ]|3d)?|scale(?:[XYZ]|3d)?|rotate(?:[XYZ]|3d)?)\([\d.,\s\-%a-z]+\)(?:\s+.*)?)$/i;
const antiGaming = /\b(?:webdriver|__playwright(?:__|_[a-z]+)?|_phantom|styleConformance|STYLE00[1-9])\b/i;
const rawEngineColor = /(?:\b(?:fillStyle|strokeStyle|shadowColor)\s*=\s*|\b(?:setTint|setFillStyle|setStrokeStyle|lineStyle|addColorStop)\s*\(\s*(?:[\d.]+\s*,\s*)?)(?:(['"])(#[a-f\d]{3,8}|(?:rgba?|hsla?)\([^'"]+\)|black|white|red|cyan|purple)\1|(0x[a-f\d]{6})\b)/gi;
const removeNotes = (source) => source.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '');
const declarations = /(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g;
const pathKey = (file) => file.split(path.sep).join('/');
const colorFunctions = /\b(?:rgba?|hsla?|hwb|lab|lch|oklch|oklab|color)\(/i;
const projectColorLiteral = new RegExp(uiColors.source.replace(String.raw`color)\(`, String.raw`color)\([^)]*\)`), 'giu');
const projectMeasure = /^(?:font(?:-(?:size|weight|family|stretch|style))?|line-height)$/;
const customProperty = /^--[a-z][\w-]*$/i;
const cssValue = (value) => value.trim().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').replace(/ !important$/i, '');

function solidColor(value) {
  const hexValue = value.match(/^#([a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i)?.[1].toLowerCase();
  if (hexValue) return '#' + (hexValue.length < 5
    ? [...hexValue.slice(0, 3)].map((digit) => digit.repeat(2)).join('') : hexValue.slice(0, 6));
  const channels = value.match(/^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})(?=\s*[,/) ])/i)?.slice(1);
  if (channels?.every((channel) => Number(channel) <= 255)) {
    return '#' + channels.map((channel) => Number(channel).toString(16).padStart(2, '0')).join('');
  }
  return null;
}

function sourceColors(value) {
  return [...value.replace(/url\([^)]+\)|var\(\s*--[\w-]+/gi, '').matchAll(projectColorLiteral)]
    .map(([color]) => color);
}

function projectTypeValue(value, properties, { canvas = false } = {}) {
  const normalized = cssValue(value);
  if (canvas) return Object.values(properties).some((token) => cssValue(token) === normalized);
  if (/^(?:inherit|unset|revert(?:-layer)?|0(?: 0)*)$/i.test(normalized)) return true;
  const variables = [...normalized.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)];
  if (!variables.length || variables.some(([, token]) => !Object.hasOwn(properties, token))) return false;
  const remainder = normalized.replace(/var\(\s*--[\w-]+\s*\)/g, '').trim();
  return !remainder || /^\/$/.test(remainder) || /^0(?:\s+0)*$/.test(remainder);
}

const canvasFontAssignment = /\.font\s*=\s*("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`)/g;
const scriptStringsAndComments = /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`|\/\/[^\r\n]*/g;
const lengthUnit = /(?:px|r?em|pt|pc|in|cm|mm|q|r?ex|r?ch|r?cap|r?ic|r?lh|[lsd]?v(?:w|h|i|b|min|max)|%)/i.source;
const canvasLength = String.raw`\d*\.?\d+${lengthUnit}`;
const fullLength = new RegExp('^' + canvasLength + '$', 'i');
const fontLengths = new RegExp(String.raw`(?:^|\s)(${canvasLength})(?=\s|/|$)`, 'gi');
const fontInterpolations = new RegExp(String.raw`\$\{([^{}]*)\}(${lengthUnit})?(?![a-z%-])`, 'gi');
const computedStyleRead = /^(?:window\.)?getComputedStyle\((?:[^()]|\([^()]*\))*\)$/;
const sizeFunction = /^(?:calc|min|max|clamp)\(.+\)$/i;
const scaledCanvasSize = Symbol('scaled canvas size');
const numericCanvasSize = (size) => Number.isFinite(size) || size === scaledCanvasSize;
const scaleFactor = String.raw`(?:\d*\.?\d+|[\w$]+(?:\.[\w$]+)*)`;
const canvasSizeProduct = new RegExp(String.raw`^([\w$]+)\s*(?:[*/]\s*${scaleFactor}\s*)+$`);

function canvasFontProblems(filename, text, tokens) {
  text = text.replace(scriptStringsAndComments, (part) => part.startsWith('//') ? '' : part);
  const assignments = [...text.matchAll(canvasFontAssignment)];
  if (!assignments.length) return [];
  const { project, type } = tokens;
  const properties = project ? tokens.properties : { ...responsiveType, ...Object.fromEntries(
    typeScaleRoles.map((role, index) => ['--ga-' + role, type?.scale?.[index] + 'px'])) };
  const sizes = new Set(Object.values(properties).map(cssValue).filter((value) => fullLength.test(value)));
  const computed = new Set([...text.matchAll(/\bconst\s+([\w$]+)\s*=\s*(?:window\.)?getComputedStyle\s*\(/g)]
    .map(([, name]) => name));
  const packs = new Set([...text.matchAll(/\bimport\s+([\w$]+)\s+from\s+(['"])(\.[^'"]+)\2/g)]
    .filter(([, , , file]) => path.posix.normalize(path.posix.join(path.posix.dirname(filename), file)) === 'game/style-pack/tokens.mjs')
    .map(([, name]) => name));
  const constants = new Map(), members = new Map();
  const read = (expression) => {
    const conversion = expression.match(/^(?:Number\.)?parseFloat\(\s*(.*?)\s*\)$/s);
    const value = (conversion?.[1] ?? expression).replace(/\.trim\(\s*\)$/, '').trim();
    const css = value.match(/^(.*?)\.getPropertyValue\(\s*(['"])(--[\w-]+)\2\s*\)$/s);
    const member = value.replace(/\[\s*(['"])(--[\w-]+)\1\s*\]/g, "['$2']");
    let result = constants.get(value) ?? members.get(member);
    if (css && (computed.has(css[1]) || computedStyleRead.test(css[1]))) {
      result = Object.hasOwn(properties, css[3]) ? cssValue(properties[css[3]]) : undefined;
    }
    const scale = value.match(/^([\w$]+)\.type\.scale\[\s*(\d+)\s*\]$/);
    if (!project && scale && packs.has(scale[1])) result = type?.scale?.[Number(scale[2])];
    if (conversion) {
      return typeof result === 'string' && /^\d*\.?\d+px$/i.test(result) ? Number.parseFloat(result) : undefined;
    }
    if (result !== undefined) return result;
    const product = value.match(canvasSizeProduct);
    if (product && numericCanvasSize(read(product[1]))) return scaledCanvasSize;
    const rounded = value.match(/^Math\.round\((.+)\)$/);
    if (rounded && numericCanvasSize(read(rounded[1].trim()))) return scaledCanvasSize;
    const bounded = value.match(/^Math\.(?:min|max)\((.+)\)$/);
    if (bounded && bounded[1].split(',').every((part) => numericCanvasSize(read(part.trim())))) return scaledCanvasSize;
  };
  // Follow constant bindings and token maps. Scaling, rounding and bounds must keep a token as the size source.
  const bindings = text.matchAll(/\bconst\s+([\w$]+)\s*=\s*\{([^{}]*)\}|(?:\bconst\s+|,\s*)([\w$]+)\s*=\s*((?:[^=,;(){}\r\n]|\((?:[^(){}]|\([^(){}]*\))*\))+?)(?=\s*[,;\r\n]|$)/g);
  for (const [, map, body, name, expression] of bindings) {
    if (name) {
      constants.set(name, read(expression.trim()));
      continue;
    }
    if (!project) continue;
    for (const [, , property, alias, entry] of body.matchAll(/(?:^|,)\s*(?:(['"])(--[\w-]+)\1|([\w$]+))\s*:\s*([^,]+)/g)) {
      const value = entry.trim();
      const literal = value.match(/^(['"])(.*?)\1$/)?.[2];
      const size = read(value) ?? (property && Object.hasOwn(properties, property) &&
        literal === properties[property] ? literal : undefined);
      if (size !== undefined) members.set(alias ? map + '.' + alias : map + "['" + property + "']", size);
    }
  }
  const problems = [];
  for (const [, quoted] of assignments) {
    const value = quoted.slice(1, -1);
    const interpolations = [];
    const literal = quoted.startsWith('`') ? value.replace(fontInterpolations, (_, expression, unit) => {
      const size = read(expression.trim());
      interpolations.push({ unit, token: unit ? numericCanvasSize(size) && unit.toLowerCase() === 'px' :
        typeof size === 'string' && (fullLength.test(size) || sizeFunction.test(size)) });
      return '';
    }) : value;
    const rawSizes = [...literal.replace(/"[^"]*"|'[^']*'/g, '').matchAll(fontLengths)].map(([, size]) => size);
    if ((quoted.startsWith('`') && literal.includes('${')) || interpolations.some(({ unit, token }) => unit && !token) ||
        (interpolations.length && !rawSizes.length && !interpolations.some(({ token }) => token)) ||
        (!project && rawSizes.some((size) => !sizes.has(size))) ||
        (project && literal.trim() && !projectTypeValue(literal, properties, { canvas: true }))) {
      const style = project ? 'project' : 'pack';
      problems.push(`renderer uses typography outside the ${style} tokens: ${value}`);
    }
  }
  return problems;
}

export function scanStyleSource(filename, source, tokens, { tokenChecks = true } = {}) {
  const problems = [];
  const issue = (id, message) => problems.push({ id, path: filename, message });
  const text = removeNotes(source);
  const { project, properties } = tokens;
  const palette = new Set(Object.values(tokens.palette).map((color) => color.toLowerCase()));
  const checkColor = (color, context) => {
    if (!palette.has(solidColor(color))) issue('STYLE003', `${context} uses colour outside the project palette: ${color}`);
  };
  if (/\.[cm]?js$|\.html?$/i.test(filename)) {
    if (antiGaming.test(text)) issue('STYLE006', 'game code looks for checker or browser-automation signals');
    if (tokenChecks && /\.style\s*\.\s*(?:cssText|(?:background|color|font|boxShadow|textShadow|border|padding)[a-z]*\s*=|setProperty\(\s*['"](?:--ga-|color|font|border|padding|background))/i.test(text)) {
      issue('STYLE004', 'script replaces kit styling with an inline value');
    }
    if (tokenChecks) for (const match of text.matchAll(rawEngineColor)) {
      const color = (match[2] ?? '#' + match[3].slice(2)).toLowerCase();
      if (!project && !palette.has(color)) issue('STYLE003', `renderer uses an unapproved raw colour ${color}`);
      if (project && match[3]) checkColor(color, 'renderer');
    }
    if (tokenChecks && project && /\.[cm]?js$/i.test(filename)) {
      // Canvas colours also appear in tables and ternaries before reaching fillStyle.
      for (const [quoted] of text.matchAll(scriptStringsAndComments)) {
        if (quoted.startsWith('//')) continue;
        const value = quoted.slice(1, -1);
        if (/^#[a-f\d]{3,8}$/i.test(value) || colorFunctions.test(value)) {
          for (const color of sourceColors(value.replace(/\$\{[^{}]*\}/g, ''))) {
            if (!color.includes('(') || solidColor(color) || !value.includes('${')) checkColor(color, 'renderer');
          }
        }
      }
      for (const match of text.matchAll(rawEngineColor)) {
        if (match[2] && /^[a-z]+$/i.test(match[2])) checkColor(match[2], 'renderer');
      }
    }
    if (tokenChecks && /\.[cm]?js$/i.test(filename)) {
      for (const message of canvasFontProblems(filename, text, tokens)) issue('STYLE003', message);
    }
  }
  if (/\.html?$/i.test(filename)) {
    if (tokenChecks) for (const [, quote, value] of text.matchAll(/\s+style\s*=\s*(['"])([\s\S]*?)\1/gi)) {
      for (const [, name, paint] of value.matchAll(declarations)) {
        if (!spatialInline.test(name) || !geometry.test(paint.trim())) issue('STYLE004', `inline style overrides ${name}`);
      }
    }
    if (/<(?:img|image|source|video|audio)\b[^>]*(?:src|href)\s*=\s*['"](?:https?:|\/\/|data:)/i.test(text)) {
      issue('STYLE005', 'runtime artwork must resolve to a local pinned file');
    }
    if (/<(?:button|span|p|i|label|h[1-6])\b[^>]*>\s*(?:[\p{Extended_Pictographic}\uFE0F]\s*){2,}\s*</u.test(text)) {
      issue('STYLE007', 'emoji are being used as artwork or control faces');
    }
    for (const [, css] of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) {
      problems.push(...scanStyleSource(filename + ' (inline).css', css, tokens, { tokenChecks }).map((row) => ({ ...row, path: filename })));
    }
    for (const [, script] of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
      if (project) {
        problems.push(...scanStyleSource(filename + ' (inline).js', script, tokens, { tokenChecks }).map((row) => ({ ...row, path: filename })));
      } else {
        for (const message of canvasFontProblems(filename, script, tokens)) issue('STYLE003', message);
      }
    }
    if (tokenChecks && project) {
      for (const [, , value] of text.matchAll(/\s(?:fill|stroke|stop-color|flood-color)\s*=\s*(['"])([^'"]+)\1/gi)) {
        sourceColors(value).forEach((color) => checkColor(color, 'SVG paint'));
      }
    }
  }
  if (!/\.css$/i.test(filename)) return problems;
  if (!project && /@font-face\b/i.test(text)) issue('STYLE004', 'load the typeface from pack tokens');
  if (!project && /(?:^|[\s])(?:\bInter\b|\bSpace\s+Grotesk\b)/i.test(text)) issue('STYLE007', 'default UI typeface is banned');
  if (/(?:-webkit-)?backdrop-filter\s*:\s*[^;{}]*blur\s*\(/i.test(text)) issue('STYLE007', 'frosted overlay blur is banned');
  if (/@import\s+[^;]*(?:https?:|\/\/|data:)|url\(\s*['"]?(?:https?:|\/\/|data:[^;]+;base64)/i.test(text)) {
    issue('STYLE005', 'stylesheet loads unpinned remote or embedded media');
  }
  if (!tokenChecks) return problems;
  for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    const kit = /\.ga-(?:button|panel|dialogue|tooltip|hud|menu|card|toast)\b/.test(selector);
    for (const [, sourceName, value] of body.matchAll(declarations)) {
      const name = sourceName.toLowerCase();
      const literal = value.replace(/var\([^)]+\)/g, '').trim();
      if (project) {
        if (Object.hasOwn(properties, sourceName) && cssValue(value) !== cssValue(properties[sourceName])) {
          issue('STYLE004', `use the declared project value for ${sourceName}`);
        }
        if (/^(?:background|color|fill|stroke|outline|border|(?:box|text)-shadow|--|.*-color|filter)/.test(name)) {
          sourceColors(value.replace(/"[^"]*"|'[^']*'/g, '')).forEach((color) => checkColor(color, sourceName));
        }
        if (/@font-face\s*$/i.test(selector)) {
          if (name === 'src') {
            const sheet = filename.replace(/ \(inline\)\.css$/, '');
            const urls = [...value.matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi)];
            if (!urls.length || urls.some(([, url]) => !tokens.fonts.includes(url.startsWith('/')
              ? url.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(sheet), url))))) {
              issue('STYLE004', 'use local font files declared in style.fonts');
            }
          }
        } else if ((projectMeasure.test(name) || uiMeasures.test(name)) &&
            !projectTypeValue(value, properties)) {
          issue('STYLE003', `${name} must use a declared project size or font token`);
        }
        continue;
      }
      if (name.startsWith('--ga-') || (kit && kitPaint.test(name))) issue('STYLE004', `use the shipped kit for ${name}`);
      if (/^(?:background|color|fill|stroke|outline|border|font|(?:box|text)-shadow|--)/.test(name) &&
        (uiColors.test(literal) ||
          /^(?:font|font-family|font-size|font-weight)$/.test(name) && !/\b(?:inherit|var\()/.test(value))) {
        issue('STYLE003', `${name} must use a pack colour or type token`);
      }
      const rawMeasure = uiMeasures.test(name) && /(?:\d|["'])/.test(literal) &&
        !/^(?:0\s*)+(?:!important\s*)?$/.test(literal);
      const rawFontDimension = name === 'font' && fontDimension.test(literal.replace(/"[^"]*"|'[^']*'/g, ''));
      if (rawMeasure || rawFontDimension) {
        issue('STYLE003', `${name} uses a raw size or font value`);
      }
    }
  }
  return problems;
}

function gameFiles(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? gameFiles(root, file) : [{ file, key: pathKey(path.relative(root,file)), link: entry.isSymbolicLink() }];
  });
}

function engineLibrary(repo, engine) {
  if (engine !== '3d' && engine !== 'scene') return new Map();
  const location = engine === '3d' ? 'assets/three' : 'vendor';
  const root = path.join(repo, 'harness/kits/engine-templates', engine, 'game');
  return new Map(gameFiles(root, path.join(root, location)).map(({ file, key }) => [key, digest(readFileSync(file))]));
}

export function styleReview(repo, id) {
  const pack = readPack(repo, id);
  return {
    status: pack.review.approved ? 'PASS' : 'NOT_RUN',
    summary: pack.review.approved ? `${id} was approved by the visual reviewer` : `${id} needs a current independent art score of at least 4/5 and visual-reviewer approval`,
    details: { pack: id, references: pack.references, review: pack.review },
  };
}

/** A project's style definition and its referenced files form one review input. */
export async function projectStyle(pkg) {
  const { pack, artBible, fonts, palette } = pkg.manifest.style ?? {};
  if (pack !== undefined || !nonempty(artBible) || !nonempty(palette) || !Array.isArray(fonts) ||
      new Set(fonts).size !== fonts.length ||
      fonts.some((file) => typeof file !== 'string' || !/^game\/.+\.(?:woff2?|ttf|otf)$/i.test(file))) {
    throw new Error('style.source project needs a package-relative artBible and palette, and a list of shipped font paths');
  }
  const hash = createHash('sha256');
  let projectPalette;
  let properties = {};
  for (const file of [artBible, palette, ...fonts]) {
    const bytes = await packageBytes(pkg.root, file);
    if (!bytes.length) throw new Error(`Empty project style file: ${file}`);
    if (file === artBible && !bytes.toString('utf8').trim()) throw new Error('Project art bible is empty');
    if (file === palette) {
      const definition = JSON.parse(bytes.toString('utf8'));
      const colors = definition?.palette && typeof definition.palette === 'object' ? definition.palette : definition;
      if (!colors || typeof colors !== 'object' || !Object.values(colors).length ||
          !Object.values(colors).every((color) => typeof color === 'string' && hex.test(color))) {
        throw new Error('Project palette must be a JSON array or map of six-digit hex colors');
      }
      projectPalette = colors;
      if (colors !== definition && Object.hasOwn(definition, 'properties')) {
        properties = definition.properties;
        if (!properties || typeof properties !== 'object' || Array.isArray(properties) ||
            Object.entries(properties).some(([name, value]) => !customProperty.test(name) ||
              !nonempty(value) || /[;{}]|\bvar\(/i.test(value))) {
          throw new Error('Project properties must map CSS custom property names to concrete CSS values');
        }
      }
    }
    hash.update(JSON.stringify([file, bytes.length])).update(bytes);
  }
  return { digest: 'sha256:' + hash.digest('hex'), tokens: { project: true, palette: projectPalette, properties, fonts } };
}

const handBuiltChecks = Object.freeze({ STYLE003: 'NOT_APPLICABLE', STYLE004: 'NOT_APPLICABLE' });

async function projectStyleConformance(repo, { pkg, browser, base }) {
  const source = 'project';
  const problems = [];
  const add = (id, file, message) => problems.push({ id, path: file, message });
  let definition;
  try {
    definition = await projectStyle(pkg);
  } catch (error) {
    return { status: 'FAIL', summary: error.message, details: { source, checks: handBuiltChecks, problems } };
  }
  const { tokens } = definition;
  const libraries = engineLibrary(repo, pkg.manifest.engine);
  const root = pkg.path('game');
  for (const { file, key, link } of gameFiles(root)) {
    if (link) add('STYLE005', 'game/' + key, 'linked project game files are unsupported');
    else if (/\.(?:css|[cm]?js|html?)$/i.test(key)) {
      const bytes = readFileSync(file);
      if (libraries.get(key) !== digest(bytes)) {
        problems.push(...scanStyleSource('game/' + key, bytes.toString('utf8'), tokens, { tokenChecks: false }));
      }
    }
  }
  let witness;
  if (browser) {
    const game = await openGame(browser, pkg, base,
      { lang: pkg.manifest.i18n?.default, fast: false, injectAgent: false });
    try {
      witness = await game.page.evaluate(async (properties) => {
        await document.fonts.ready;
        const root = getComputedStyle(document.documentElement);
        return {
          palette: [...root].filter((name) => name.startsWith('--')).map((name) => root.getPropertyValue(name).trim()),
          properties: Object.fromEntries(properties.map((name) => [name, root.getPropertyValue(name)])),
          fontLoaded: [...document.fonts].some((face) => face.status === 'loaded'),
        };
      }, Object.keys(tokens.properties));
      const exposed = new Set(witness.palette.map(solidColor));
      witness.missingColors = [...new Set(Object.values(tokens.palette).map((color) => color.toLowerCase()))]
        .filter((color) => !exposed.has(color));
      witness.missingProperties = Object.keys(tokens.properties)
        .filter((name) => cssValue(witness.properties[name]) !== cssValue(tokens.properties[name]));
      if (!game.apiReady || game.errors.length) {
        add('STYLE008', pkg.manifest.entry, 'browser did not load the project style and game without errors');
      }
      if (witness.missingColors.length || witness.missingProperties.length) {
        add('STYLE008', pkg.manifest.entry, `expose all project tokens as root CSS custom properties (missing or different: ${
          [...witness.missingColors, ...witness.missingProperties].join(', ')})`);
      }
      if (tokens.fonts.length && !witness.fontLoaded) add('STYLE008', pkg.manifest.entry, 'use a loaded project font in the browser');
    } finally {
      await game.context.close();
    }
  } else {
    add('STYLE008', pkg.manifest.entry, 'project token exposure requires a browser');
  }
  const unique = [...new Map(problems.map((row) => [JSON.stringify(row), row])).values()];
  return { status: unique.length ? 'FAIL' : 'PASS',
    summary: unique.length ? [...new Set(unique.map(({ id }) => id))].join(', ') + ' · ' + unique[0].message :
      'Hand-built look. STYLE003 and STYLE004 NOT_APPLICABLE',
    details: { source, checks: handBuiltChecks, projectStyleDigest: definition.digest, problems: unique, witness } };
}

export async function styleConformance(repo, { pkg, browser, base }) {
  const problems = [];
  const warnings = [];
  const add = (id, path, message) => problems.push({ id, path, message });
  const { source = 'builtin', pack: id } = pkg.manifest.style ?? {};
  if (!pkg.manifest.style && !existsSync(pkg.path('game', 'style-pack'))) {
    return { status: 'PASS', summary: 'No style pack declared. STYLE003 and STYLE004 NOT_APPLICABLE',
      details: { checks: handBuiltChecks, problems } };
  }
  if (source === 'project') return projectStyleConformance(repo, { pkg, browser, base });
  if (source !== 'builtin') return { status: 'FAIL', summary: 'style.source must be builtin or project' };
  const result = (details = {}) => ({
    status: problems.length ? 'FAIL' : 'PASS',
    summary: [problems.length ? Array.from(new Set(problems.map((problem) => problem.id))).join(', ') + ' · ' + problems[0].message :
      `${id} uses its pinned kit and assets`, ...warnings.map(({ id, message }) => `warning: ${id} · ${message}`)].join('; '),
    details: { pack: id, problems, warnings, ...details },
  });
  if (!id) {
    add('STYLE001', 'ga.json', 'declare style.pack for this game');
    return result();
  }
  let pack;
  try { pack = readPack(repo, id); } catch (error) {
    add('STYLE001', 'ga.json', error.message);
    return result();
  }
  const gameDir = pkg.path('game');
  const kitDir = pkg.path('game', 'style-pack');
  if (existsSync(kitDir) && !lstatSync(kitDir).isDirectory()) {
    add('STYLE002', 'game/style-pack', 'style kit must be a local directory');
    return result();
  }
  let overrides;
  let expected;
  try {
    const overrideFile = path.join(kitDir, 'overrides.json');
    if (existsSync(overrideFile) && !lstatSync(overrideFile).isFile()) throw new Error('override file must be a local file');
    overrides = existsSync(overrideFile) ? json(overrideFile) : {};
    expected = kitFiles(repo, pack, overrides);
  } catch (error) {
    add('STYLE002', 'game/style-pack/overrides.json', error.message);
    return result();
  }
  for (const [name, canonical] of Object.entries(expected)) {
    const file = path.join(kitDir, name);
    if (!existsSync(file) || !lstatSync(file).isFile() || digest(readFileSync(file)) !== digest(canonical)) {
      const hint = name === 'pack.json' ? '. Run ga style refresh <dir> to regenerate pack.json' : '';
      add('STYLE002', 'game/style-pack/' + name, 'kit file differs from the original' + hint);
    }
  }
  if (pkg.manifest.look?.dimension !== pack.dimension) {
    add('STYLE009', 'ga.json', 'look.dimension must describe the selected pack');
  }
  if (pkg.manifest.stylePackFidelity !== undefined && typeof pkg.manifest.stylePackFidelity !== 'boolean') {
    add('STYLE009', 'ga.json', 'stylePackFidelity must be a boolean');
  }
  if (pkg.manifest.look?.style !== pack.style) {
    const message = `look.style (${pkg.manifest.look?.style ?? 'missing'}) differs from the pack label (${pack.style})`;
    if (!pkg.manifest.look?.style || pkg.manifest.stylePackFidelity === true) add('STYLE009', 'ga.json', message);
    else warnings.push({ id: 'STYLE009', path: 'ga.json', message });
  }
  const files = gameFiles(gameDir);
  const localFiles = new Map(files.map((entry) => [entry.key, entry]));
  const allowed = new Set();
  let rows;
  try { rows = new Map((loadManifest(pkg)?.assets ?? []).map((asset) => [asset.path, asset])); }
  catch (error) { add('STYLE005', 'game/assets/manifest.json', error.message); rows = new Map(); }
  for (const asset of pack.assets) {
    const key = path.posix.join(assetDirectory(id), asset.path);
    const pathname = 'assets/' + key;
    const entry = localFiles.get(pathname);
    const source = rows.get(key)?.source;
    if (!entry || entry.link || digest(readFileSync(entry.file)) !== asset.sha256 ||
      source?.sha256 !== asset.sha256 || source?.author !== asset.author || source?.url !== asset.sourceUrl ||
      source?.downloadUrl !== asset.url || source?.kind !== 'reuse' || source?.license !== asset.license) {
      add('STYLE005', 'game/' + pathname, 'pinned file or provenance differs from the selected pack');
    } else {
      allowed.add(pathname);
    }
  }
  // Generated art (ga.json art.line "gen") joins the whitelist when the manifest row records it as
  // generated and its sha256 matches the shipped bytes; provenance itself is checked by the assets suite.
  if (pkg.manifest.art?.line === 'gen') {
    for (const [key, asset] of rows) {
      if (asset?.source?.kind !== 'generated' || typeof asset.source.sha256 !== 'string') continue;
      const pathname = 'assets/' + key;
      const entry = localFiles.get(pathname);
      if (entry && !entry.link && digest(readFileSync(entry.file)) === asset.source.sha256) allowed.add(pathname);
    }
  }
  const libraries = engineLibrary(repo, pkg.manifest.engine);
  const tokens = relativeTokens(pack, overrides);
  const licencePaths = new Set(pack.assets.map(({ licensePath }) => licensePath));
  const pinnedKitFiles = new Map(pack.assets.filter(({ kind, path: file }) =>
    kind === 'font' || (licencePaths.has(file) && /\.txt$/i.test(file)))
    .map((asset) => ['style-pack/' + asset.path, asset.sha256]));
  for (const { file, key, link } of files) {
    const pathname = 'game/' + key;
    if (link) { add('STYLE005', pathname, 'linked game files are outside the whitelist'); continue; }
    if (libraries.has(key) && libraries.get(key) === digest(readFileSync(file))) continue;
    if (key.startsWith('style-pack/')) {
      if (Object.hasOwn(expected, key.slice('style-pack/'.length))) continue;
      if (pinnedKitFiles.has(key) && digest(readFileSync(file)) === pinnedKitFiles.get(key)) allowed.add(key);
      else add('STYLE002', pathname, 'extra or altered file in the style kit');
      continue;
    }
    if (/^(?:assets\/)?style-[\w-]+\//.test(key) && !allowed.has(key)) {
      add('STYLE005', pathname, 'file belongs outside the selected style pack');
    } else if (media.test(key) && !allowed.has(key)) {
      add('STYLE005', pathname, 'file is outside the selected asset whitelist');
    } else if (/\.(?:css|[cm]?js|html?)$/i.test(key)) {
      problems.push(...scanStyleSource(pathname, readFileSync(file,'utf8'), tokens));
    }
  }
  const requests = new Set();
  const watchedBrowser = {
    async newContext(options) {
      const context = await browser.newContext(options);
      context.on('request', (request) => {
        const url = new URL(request.url());
        if (['http:', 'https:'].includes(url.protocol) &&
          (url.origin !== base || media.test(url.pathname) || ['image','font','media'].includes(request.resourceType()))) {
          requests.add(url.href);
        }
      });
      return context;
    },
  };
  const game = await openGame(watchedBrowser, pkg, base, { lang: 'en', fast: false });
  let witness;
  try {
    witness = await game.page.evaluate(async ({ kitSelector, spatialInline, geometry }) => {
      await document.fonts.ready;
      const place = new RegExp(spatialInline), position = new RegExp(geometry,'i');
      const root = getComputedStyle(document.documentElement);
      const family = root.getPropertyValue('--ga-font').trim().split(',')[0].replaceAll('"','');
      const visible = (el) => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
      const buttons = [...document.querySelectorAll('button')].filter(visible);
      const untreated = buttons.filter((el) => {
        if (el.classList.contains('ga-button')) return false;
        return getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
      }).map((el) => el.id || el.className || el.tagName);
      const inline = [...document.querySelectorAll('[style]')].filter(visible).flatMap((el) =>
        [...el.style].filter((prop) => !place.test(prop) || !position.test(el.style.getPropertyValue(prop).trim())));
      return {
        pack: root.getPropertyValue('--ga-pack').trim(),
        kit: [...document.querySelectorAll(kitSelector)].filter((el) => visible(el) &&
          getComputedStyle(el).fontFamily.includes(family)).length,
        font: [...document.fonts].some((face) => face.status === 'loaded' && face.family.replaceAll('"','') === family),
        untreated,
        inline,
      };
    }, { kitSelector, spatialInline: spatialInline.source, geometry: geometry.source });
    if (!game.apiReady || game.errors.length) add('STYLE008', pkg.manifest.entry, `browser did not load the game and pack without errors (${game.apiReady ? 'API ready' : 'API not ready'}${game.errors.length ? '; ' + String(game.errors[0]).slice(0, 160) : ''})`);
    if (witness.pack !== id || !witness.font || !witness.kit) {
      add('STYLE008', pkg.manifest.entry, 'use the selected tokens, loaded font and visible kit in the browser');
    }
    if (witness.untreated.length || witness.inline.length) {
      add('STYLE004', pkg.manifest.entry, 'visible controls reimplement the kit or use inline visual overrides');
    }
    for (const href of requests) {
      const url = new URL(href);
      const file = decodeURIComponent(url.pathname).replace(/^\/game\//, '');
      if (url.origin !== base || !allowed.has(file)) {
        add('STYLE005', url.pathname, 'browser requested media outside the selected whitelist');
      }
    }
  } finally {
    await game.context.close();
  }
  return result({ packDigest: stylePackDigest(repo, id), references: pack.references, witness });
}
