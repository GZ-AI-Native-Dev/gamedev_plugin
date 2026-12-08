// Asset manifest checks and image generation. Every file the game ships under game/assets/ is
// accounted for: where it came from, under which licence, at what size, derived from what.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Source policy. Three art lines reach the same bar (harness/skills/ga-art-direction/references/art-lines.md):
// - code line: drawn by the game's own code (canvas / SVG / WebGL / procedural). Every host.
// - open line: open-licence asset sets and open-source implementations (pack / reuse).
// - gen line: output from an enabled image or video tool, with every asset guided by one hero
//   anchor so the set shares one style. Video: cutscenes, animated backdrops, frames cut into sheets.
// Any line may also use `made` (drawn by the person). Provenance is always recorded.
const SOURCE_KINDS = ['code', 'reuse', 'made', 'pack', 'generated', 'owner-authorized'];
export const ART_LINES = { code: ['code', 'made', 'reuse'], open: ['code', 'made', 'reuse', 'pack', 'owner-authorized'], gen: SOURCE_KINDS };
// Licences that allow shipping in a game. NC (non-commercial), ND (no derivatives) and unknown fail.
const OPEN_LICENSES = /^(CC0|CC-BY(-SA)?(-\d(\.\d)?)?|MIT|Apache-2\.0|BSD(-\d-Clause)?|OFL(-1\.1)?|Unlicense|Zlib|public domain|own)\b/i;
export const OPEN_ASSET_LICENSE = /^(?:CC0(?:-1\.0)?|CC-BY(?:-SA)?(?:-(?:1\.0|2\.[05]|3\.0|4\.0))?|MIT|Apache-2\.0|BSD(?:-[234]-Clause)?|OFL(?:-1\.1)?|Unlicense|Zlib|public domain)$/i;
const pixelAsset = ({ path: file, kind }) => /\.(png|webp)$/i.test(file) && ['sprite', 'icon'].includes(kind);
const CREDIT_LICENSES = /^CC-BY/i;
const KINDS = ['sprite', 'background', 'ui', 'icon', 'tile', 'texture', 'model', 'animation', 'video', 'audio', 'font', 'reference'];
export const ledgerPath = (base, file, paths = path) => paths.relative(base, file).split(paths.sep).join('/');

function walk(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, base, out);
    else if (f !== 'manifest.json' && !f.startsWith('.')) out.push(ledgerPath(base, p));
  }
  return out;
}

export function pngHasAlpha(png) {
  if ([4, 6].includes(png[25])) return true;
  if (png[25] !== 3) return false;
  let paletteSize = 0;
  for (let offset = 33; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > png.length) return false;
    const type = png.toString('ascii', offset + 4, offset + 8);
    if (type === 'PLTE') {
      if (!length || length % 3 || length > 768) return false;
      paletteSize = length / 3;
    }
    if (type === 'tRNS') {
      return length > 0 && length <= paletteSize &&
        png.subarray(offset + 8, offset + 8 + length).some((alpha) => alpha < 255);
    }
    if (type === 'IDAT' || type === 'IEND') return false;
    offset = end;
  }
  return false;
}

// PNG width and height straight from the IHDR chunk.
function pngHeader(file) {
  const b = readFileSync(file);
  if (b.length < 26 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: pngHasAlpha(b) };
}

export function manifestPath(pkg) { return pkg.path('game', 'assets', 'manifest.json'); }

export function loadManifest(pkg) {
  const p = manifestPath(pkg);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

// A standalone package can be the workspace root. A catalogued game uses the nearest
// enclosing workspace's consolidated notices.
function rootNoticeSections(pkg) {
  for (let dir = path.resolve(pkg.path()); ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'THIRD_PARTY_NOTICES.md');
    if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
      return readFileSync(file, 'utf8').split(/^## /m).slice(1);
    }
    if (dir === path.dirname(dir)) return [];
  }
}

export function assetAttribution(pkg) {
  let sections;
  return (source) => {
    if (!CREDIT_LICENSES.test(source.license || '')) return null;
    const { author, url, license } = source;
    if (typeof author !== 'string' || !author.trim() || typeof url !== 'string' || !/^https?:\/\/[^\s]+$/.test(url)) {
      return `${license} attribution requires source.author and source.url in game/assets/manifest.json`;
    }
    sections ??= rootNoticeSections(pkg);
    if (!sections.some((section) => section.includes(author) && section.includes(url) && section.includes(license))) {
      return `${license} attribution for "${author}" needs the author, source URL and licence together in THIRD_PARTY_NOTICES.md`;
    }
    return null;
  };
}

function validateReuse(gameDir, entries, problems) {
  if (entries === undefined) return;
  if (!Array.isArray(entries)) { problems.push('manifest reuse must be an array'); return; }
  const names = new Set();
  function declaredFile(value, label) {
    if (typeof value !== 'string' || value.split('/').some((part) =>
      !part || part === '.' || part === '..' || /[\\:\0]/.test(part))) {
      problems.push(`${label}: expected a path relative to game/`);
      return;
    }
    let file = gameDir;
    try {
      if (!lstatSync(file).isDirectory()) throw new Error('game directory is not real');
      const parts = value.split('/');
      for (const [index, part] of parts.entries()) {
        file = path.join(file, part);
        const info = lstatSync(file);
        if (index === parts.length - 1 ? !info.isFile() || !info.size : !info.isDirectory()) {
          throw new Error('expected a nonempty regular file');
        }
      }
    } catch (error) { problems.push(`${label}: ${value} (${error.code === 'ENOENT' ? 'missing on disk' : error.message})`); }
  }
  for (const [index, row] of entries.entries()) {
    const label = `reuse[${index}]`;
    declaredFile(row?.path, `${label}.path`);
    declaredFile(row?.licenseFile, `${label}.licenseFile`);
    if (row?.noticesFile !== undefined) declaredFile(row.noticesFile, `${label}.noticesFile`);
    if (names.has(row?.path)) problems.push(`${label}: duplicate reused file ${row.path}`);
    names.add(row?.path);
    const source = row?.source;
    const nonempty = (value) => typeof value === 'string' && !!value.trim();
    if (!nonempty(row?.version) || source?.kind !== 'reuse' || !nonempty(source.author) ||
      !/^https?:\/\/[^\s]+$/.test(source.url ?? '') || !OPEN_LICENSES.test(source.license || '') ||
      /(?:^|-)N[CD](?:-|$)/i.test(source.license || '')) {
      problems.push(`${label}: record the version, author, source URL and redistributable licence`);
    }
  }
}

// Static checks (no browser): every shipped file is accounted for, provenance is recorded,
// licences allow shipping, generated sets share one anchor, sources match the declared art line.
export function checkManifest(pkg) {
  const problems = [], notes = [];
  const assetsDir = pkg.path('game', 'assets');
  const onDisk = new Set(walk(assetsDir));
  const m = loadManifest(pkg);
  if (!m) {
    if (onDisk.size) problems.push(`game/assets/ holds ${onDisk.size} files but manifest.json is missing`);
    else notes.push('no asset files: all art is drawn by code');
    return { ok: !problems.length, problems, notes, stats: { files: 0, pixelFiles: 0 } };
  }
  validateReuse(pkg.path('game'), m.reuse, problems);
  const listed = new Map((m.assets || []).map((a) => [a.path, a]));
  const attribution = assetAttribution(pkg);
  for (const f of onDisk) if (!listed.has(f)) problems.push(`${f} is shipped but not in the manifest`);
  for (const [f, a] of listed) {
    if (!onDisk.has(f)) { problems.push(`${f} is in the manifest but missing on disk`); continue; }
    if (!KINDS.includes(a.kind)) problems.push(`${f}: kind must be one of ${KINDS.join('/')}`);
    const src = a.source || {};
    if (!SOURCE_KINDS.includes(src.kind)) problems.push(`${f}: source.kind must be one of ${SOURCE_KINDS.join('/')}`);
    if (!src.license) problems.push(`${f}: record the licence (or "own") in source.license`);
    if (src.kind === 'owner-authorized') {
      if (![src.holder, src.evidence].every((value) => typeof value === 'string' && value.trim()) ||
          !['private', 'public'].includes(src.scope)) {
        problems.push(`${f}: owner authorization requires a holder, evidence pointer and scope`);
      }
      if (src.scope === 'private' && src.license !== 'LicenseRef-Owner-Authorized') {
        problems.push(`${f}: private owner authorization requires LicenseRef-Owner-Authorized`);
      }
      if (src.scope === 'public' && !OPEN_ASSET_LICENSE.test(src.license ?? '')) {
        problems.push(`${f}: public owner authorization requires an open licence`);
      }
    }
    if (['reuse', 'pack'].includes(src.kind) && !(src.url && src.author)) problems.push(`${f}: ${src.kind} assets need source.url and source.author`);
    if (src.kind === 'generated' && !(src.provider && src.prompt)) problems.push(`${f}: generated assets need source.provider and source.prompt`);
    if (['reuse', 'pack'].includes(src.kind) && src.license && !OPEN_LICENSES.test(src.license)) problems.push(`${f}: licence "${src.license}" does not allow shipping (use CC0, CC-BY, MIT, Apache-2.0, BSD or OFL; never NC/ND)`);
    if (src.kind === 'generated' && !a.anchor && !a.derivedFrom) problems.push(`${f}: generated assets derive from the hero anchor (derivedFrom) or are the anchor (anchor: true), so the set keeps one style`);
    const line = pkg.manifest.art?.line;
    if (line && ART_LINES[line] && !ART_LINES[line].includes(src.kind)) problems.push(`${f}: ${src.kind} asset on the ${line} art line (ga.json art.line); change the line or the asset`);
    const credit = attribution(src);
    if (credit) problems.push(`${f}: ${credit}`);
    if (/\.png$/i.test(f)) {
      const h = pngHeader(path.join(assetsDir, f));
      if (!h) problems.push(`${f}: not a valid PNG`);
      else if (a.size && (a.size.w !== h.w || a.size.h !== h.h)) problems.push(`${f}: manifest says ${a.size.w}×${a.size.h}, file is ${h.w}×${h.h}`);
      if (h && a.kind === 'sprite' && !h.alpha) problems.push(`${f}: sprite has no alpha channel`);
    }
  }
  const bySource = {};
  for (const a of listed.values()) bySource[a.source?.kind || '?'] = (bySource[a.source?.kind || '?'] || 0) + 1;
  notes.push(`${listed.size} asset files (${Object.entries(bySource).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'})`);
  return { ok: !problems.length, problems, notes, stats: { files: listed.size, pixelFiles: [...listed.values()].filter(pixelAsset).length, bySource } };
}

// Pixel checks need a decoder: use the browser. Flags fake transparency and near-empty images.
export async function checkPixels(pkg, browser) {
  const assets = (loadManifest(pkg)?.assets ?? []).filter(pixelAsset);
  if (!assets.length) return [];
  const page = await browser.newPage();
  const problems = [];
  try {
    for (const a of assets) {
      const b64 = readFileSync(pkg.path('game', 'assets', a.path)).toString('base64');
      const mime = a.path.endsWith('.webp') ? 'image/webp' : 'image/png';
      const r = await page.evaluate(async ([data, mt]) => {
        const img = new Image(); img.src = `data:${mt};base64,${data}`; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let clear = 0, opaque = 0;
        for (let i = 3; i < d.length; i += 4) { if (d[i] < 16) clear++; else if (d[i] > 240) opaque++; }
        const n = d.length / 4;
        // checkerboard "fake transparency": opaque image whose corners alternate grey/white tiles
        const px = (x, y) => { const k = (y * c.width + x) * 4; return [d[k], d[k + 1], d[k + 2]]; };
        const corner = [px(2, 2), px(18, 2), px(2, 18), px(18, 18)];
        const greyish = corner.every(([r, g, b]) => Math.abs(r - g) < 6 && Math.abs(g - b) < 6 && r > 150);
        const alternating = Math.abs(corner[0][0] - corner[1][0]) > 20 && Math.abs(corner[0][0] - corner[3][0]) < 6;
        return { clear: clear / n, opaque: opaque / n, checker: greyish && alternating };
      }, [b64, mime]);
      if ((a.kind === 'sprite' || a.kind === 'icon') && r.clear < 0.02) problems.push(`${a.path}: sprite has no transparent pixels${r.checker ? ' (looks like a baked-in checkerboard)' : ''}`);
      if (r.opaque < 0.02) problems.push(`${a.path}: almost nothing is drawn`);
    }
  } finally { await page.close(); }
  return problems;
}

// ---------- generation ----------
// Providers are called with the person's own key. Paid calls are refused without --yes.
const PROVIDERS = {
  openai: {
    env: 'OPENAI_API_KEY',
    async generate({ prompt, size = '1024x1024', transparent = false, model = 'gpt-image-1' }) {
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({ model, prompt, size, n: 1, ...(transparent ? { background: 'transparent' } : {}) }),
      });
      if (!res.ok) throw new Error(`Image provider returned HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = await res.json();
      return Buffer.from(j.data[0].b64_json, 'base64');
    },
  },
};

export async function generateAsset(pkg, { provider = 'openai', prompt, out, kind = 'sprite', derivedFrom, size, yes }) {
  const P = PROVIDERS[provider];
  if (!P) throw new Error(`unknown provider ${provider}; known: ${Object.keys(PROVIDERS).join(', ')}`);
  if (!process.env[P.env]) throw new Error(`${P.env} is not set: generation needs the person's own key`);
  if (!yes) throw new Error('image generation is a paid call on the person\'s key: rerun with --yes');
  const m = loadManifest(pkg) || { version: 1, assets: [] };
  const anchor = derivedFrom && m.assets.find((a) => a.path === derivedFrom);
  // Derive the style from the anchor's own prompt so every asset shares one look.
  const style = anchor?.source?.prompt ? `Match this established style exactly: ${anchor.source.prompt}. ` : '';
  const full = `${style}${prompt}`;
  const buf = await P.generate({ prompt: full, size, transparent: kind === 'sprite' || kind === 'icon' });
  const file = pkg.path('game', 'assets', out);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, buf);
  const h = pngHeader(file);
  m.assets = (m.assets || []).filter((a) => a.path !== out);
  m.assets.push({ path: out, kind, size: h ? { w: h.w, h: h.h } : undefined, derivedFrom: derivedFrom || undefined, anchor: derivedFrom ? undefined : true,
    source: { kind: 'generated', provider, prompt: full, license: `${provider} terms`, at: new Date().toISOString() } });
  writeFileSync(manifestPath(pkg), JSON.stringify(m, null, 2));
  return { file, size: h };
}

// Which art lines this machine can run. The host's own image tool cannot be detected from here:
// The agent adds it when its host has a suitable media tool.
export async function artLines() {
  const lines = { code: { ok: true, why: 'always available' } };
  let net = false;
  try { const r = await fetch('https://opengameart.org/', { method: 'HEAD', signal: AbortSignal.timeout(5000) }); net = r.status < 500; } catch { net = false; }
  lines.open = { ok: net, why: net ? 'network reachable: open-licence asset sets can be downloaded' : 'no network: open line unavailable' };
  lines.gen = generationReadiness(process.env);
  return lines;
}

export function generationReadiness(env) {
  const providers = Object.entries(PROVIDERS).map(([provider, { env: key }]) =>
    ({ provider, key, configured: Boolean(env[key]?.trim()) }));
  const configured = providers.filter((provider) => provider.configured);
  return {
    cli: { ok: !!configured.length, providers,
      why: configured.length ? `provider credentials configured (${configured.map(({ provider }) => provider).join(', ')})`
        : 'no supported provider credentials configured' },
    host: { status: 'unknown', why: 'the active host has supplied no image or video tool capability result' },
  };
}
