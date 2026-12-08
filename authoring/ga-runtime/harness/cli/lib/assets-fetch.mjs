import { lookup } from 'node:dns';
import { createHash } from 'node:crypto';
import {
  closeSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, renameSync,
  readFileSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import path from 'node:path';
import { ART_LINES, loadManifest, manifestPath, pngHasAlpha } from './assets.mjs';

const OPEN_LICENSE = /^(?:CC0(?:-1\.0)?|CC-BY(?:-SA)?(?:-(?:1\.0|2\.[05]|3\.0|4\.0))?|MIT|Apache-2\.0|BSD(?:-[234]-Clause)?|OFL(?:-1\.1)?|Unlicense|Zlib|public domain)$/i;
const KINDS = new Set(['sprite', 'background', 'ui', 'icon', 'tile', 'texture', 'model',
  'animation', 'video', 'audio', 'font', 'reference']);
const FORMATS = {
  texture: 'png jpg jpeg webp avif bmp ktx2 hdr exr',
  icon: 'svg',
  animation: 'gif',
  model: 'glb gltf bin fbx obj mtl',
  audio: 'ogg oga mp3 wav flac m4a aac opus',
  video: 'webm mp4',
  font: 'woff woff2 ttf otf',
  reference: 'txt md json',
};
const EXTENSIONS = new Map(Object.entries(FORMATS)
  .flatMap(([kind, formats]) => formats.split(' ').map((format) => [`.${format}`, kind])));
const MAX_BYTES = 64 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CONTENT_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif',
  bmp: 'image/bmp image/x-ms-bmp', ktx2: 'image/ktx2 application/octet-stream',
  hdr: 'image/vnd.radiance application/octet-stream', exr: 'image/x-exr application/octet-stream',
  svg: 'image/svg+xml', gif: 'image/gif', glb: 'model/gltf-binary application/octet-stream',
  gltf: 'model/gltf+json application/json', bin: 'application/octet-stream',
  fbx: 'application/octet-stream', obj: 'model/obj text/plain application/octet-stream', mtl: 'text/plain',
  ogg: 'audio/ogg application/ogg', oga: 'audio/ogg application/ogg', mp3: 'audio/mpeg',
  wav: 'audio/wav audio/wave audio/x-wav', flac: 'audio/flac audio/x-flac',
  m4a: 'audio/mp4 audio/x-m4a', aac: 'audio/aac', opus: 'audio/opus audio/ogg',
  webm: 'video/webm audio/webm', mp4: 'video/mp4', woff: 'font/woff application/font-woff',
  woff2: 'font/woff2', ttf: 'font/ttf application/x-font-ttf', otf: 'font/otf',
  txt: 'text/plain', md: 'text/markdown text/plain', json: 'application/json',
};
const OPAQUE_TYPES = [...new Set(Object.values(CONTENT_TYPES).flatMap((value) => value.split(' ')))]
  .filter((type) => type !== 'image/svg+xml');
const ACTIVE_EXTENSION = /^\.(?:html?|xhtml?|shtml|mhtml|[cm]?js|css|xml|xslt?|wasm)$/;

const nonPublic = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) nonPublic.addSubnet(address, prefix);
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  nonPublic.addSubnet(address, prefix, 'ipv6');
}
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

function checkAddress(address, family, allowLoopback) {
  if (allowLoopback === true && (address === '127.0.0.1' || address === '::1')) return;
  const ipv6 = family === 6;
  if (isIP(address) !== family || (ipv6 && !globalV6.check(address, 'ipv6')) ||
      nonPublic.check(address, ipv6 ? 'ipv6' : 'ipv4')) {
    throw new Error('asset URL must resolve to a public address');
  }
}

function httpUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('asset URL must be HTTP(S) without credentials');
  }
  return url;
}

function inspect(file) {
  try { return lstatSync(file); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function ensureDirectory(dir) {
  try { mkdirSync(dir); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (!inspect(dir)?.isDirectory()) throw new Error(`asset directory must be a real directory: ${dir}`);
  }
}

function outputPath(url, out) {
  const relative = out ?? decodeURIComponent(url.pathname.split('/').at(-1));
  if (typeof relative !== 'string' || (!out && relative.includes('/')) ||
      !relative.split('/').every((part) => /^[a-z0-9_-][a-z0-9 ._-]*$/i.test(part) &&
        !/[. ]$/.test(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) ||
      relative.split('/').some((part) => part.toLowerCase() === 'manifest.json')) {
    throw new Error('asset output must be a safe relative file path under game/assets/');
  }
  return relative;
}

function requestAsset(url, signal, allowLoopback, httpsOnly) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(hostname);
  if (family) checkAddress(hostname, family, allowLoopback);
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(url, {
      agent: false, signal, headers: { 'accept-encoding': 'identity' },
      ...(httpsOnly && { rejectUnauthorized: true }),
      // Resolve at connection time and return only these checked addresses to the socket.
      lookup(host, options, callback) {
        lookup(host, { all: true }, (error, addresses) => {
          if (error) { callback(error); return; }
          try {
            if (!addresses.length) throw new Error('asset URL did not resolve');
            for (const entry of addresses) checkAddress(entry.address, entry.family, allowLoopback);
          } catch (error) { callback(error); return; }
          if (options.all) callback(null, addresses);
          else callback(null, addresses[0].address, addresses[0].family);
        });
      },
    }, resolve);
    req.once('error', reject);
    req.end();
  });
}

async function download(url, maxBytes, acceptedTypes, allowLoopback, httpsOnly) {
  const signal = AbortSignal.timeout(30_000);
  let response;
  for (let hops = 0; ; hops++) {
    if (httpsOnly && url.protocol !== 'https:') throw new Error('pinned pack downloads require HTTPS');
    response = await requestAsset(url, signal, allowLoopback, httpsOnly);
    if (![301, 302, 303, 307, 308].includes(response.statusCode)) break;
    const location = response.headers.location;
    response.destroy();
    if (!location || hops >= 5) throw new Error('asset download exceeded its redirect limit or has no redirect location');
    url = httpUrl(new URL(location, url));
  }
  try {
    if (response.statusCode !== 200) throw new Error(`asset download failed: HTTP ${response.statusCode}`);
    const type = response.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (type === 'text/html' || type === 'application/xhtml+xml') {
      throw new Error('asset URL returned an HTML page; use the direct file URL');
    }
    if (!acceptedTypes.includes(type)) throw new Error('asset Content-Type does not match its output extension');
    const encoding = response.headers['content-encoding'];
    if (encoding && encoding.toLowerCase() !== 'identity') throw new Error('asset download requires identity content encoding');
    if (Number(response.headers['content-length']) > maxBytes) {
      throw new Error(`asset download exceeds ${maxBytes} bytes`);
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of response) {
      length += chunk.length;
      if (length > maxBytes) throw new Error(`asset download exceeds ${maxBytes} bytes`);
      chunks.push(chunk);
    }
    if (!length) throw new Error('asset download returned an empty file');
    const body = Buffer.concat(chunks, length);
    if (/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body.toString('utf8', 0, 256))) {
      throw new Error('asset URL returned an HTML page; use the direct file URL');
    }
    return { body, type };
  } finally {
    response.destroy();
  }
}

function pngSize(body, kind) {
  if (body.length < 33 || !body.subarray(0, 8).equals(PNG_SIGNATURE) ||
      body.readUInt32BE(8) !== 13 || body.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('download is missing a valid PNG header');
  }
  const size = { w: body.readUInt32BE(16), h: body.readUInt32BE(20) };
  if (!size.w || !size.h || size.w > 0x7fffffff || size.h > 0x7fffffff) {
    throw new Error('PNG has invalid dimensions');
  }
  if (kind === 'sprite' && !pngHasAlpha(body)) {
    throw new Error('PNG sprite needs an alpha channel');
  }
  return size;
}

function publish(pkg, entry, body) {
  const assetsDir = pkg.path('game', 'assets');
  ensureDirectory(pkg.path('game'));
  ensureDirectory(assetsDir);
  const lock = path.join(assetsDir, '.fetch-lock');
  let fd;
  try { fd = openSync(lock, 'wx'); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('asset manifest update already in progress; retry after the other fetch finishes');
  }

  let staging;
  const file = path.join(assetsDir, entry.path);
  try {
    const manifestFile = manifestPath(pkg);
    const current = inspect(manifestFile);
    if (current && !current.isFile()) throw new Error('asset manifest must be a regular file');
    const manifest = current ? loadManifest(pkg) : { version: 1, assets: [] };
    if (!Array.isArray(manifest?.assets)) throw new Error('asset manifest needs an assets array');
    if (manifest.assets.some((asset) => asset.path.toLowerCase() === entry.path.toLowerCase())) {
      throw new Error(`asset already exists in the manifest: ${entry.path}`);
    }
    let dir = assetsDir;
    for (const part of entry.path.split('/').slice(0, -1)) {
      dir = path.join(dir, part);
      ensureDirectory(dir);
    }
    const stagedEntry = JSON.stringify({ ...manifest, assets: [...manifest.assets, entry] }, null, 2);
    staging = mkdtempSync(path.join(assetsDir, '.fetch-'));
    const stagedAsset = path.join(staging, '.asset');
    const stagedManifest = path.join(staging, '.manifest');
    writeFileSync(stagedAsset, body);
    writeFileSync(stagedManifest, `${stagedEntry}\n`);
    // Link the fully written file into place with no replacement, then publish the manifest.
    linkSync(stagedAsset, file);
    try { renameSync(stagedManifest, manifestFile); } catch (error) {
      unlinkSync(file);
      throw error;
    }
    return file;
  } finally {
    try {
      if (staging) rmSync(staging, { recursive: true, force: true });
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }
}

/**
 * Import one verified open asset into a package returned by loadPackage.
 * url points to bytes; sourceUrl may point to the publisher's licence/provenance page.
 */
export async function fetchAsset(pkg, { url, license, author, out, kind, sourceUrl, sha256, pinnedCache,
  sourceKind = 'pack', maxBytes = MAX_BYTES, allowLoopback = false, httpsOnly = false }) {
  const licenseId = typeof license === 'string' && license.trim();
  if (!licenseId || !OPEN_LICENSE.test(licenseId)) {
    throw new Error(`unsupported asset licence "${license ?? ''}"; use a known open licence (no NC or ND)`);
  }
  if (typeof author !== 'string' || !author.trim()) throw new Error('asset author is required');
  if (sourceKind !== 'pack' && sourceKind !== 'reuse') throw new Error('sourceKind must be pack or reuse');
  const line = pkg.manifest.art?.line;
  if (Object.hasOwn(ART_LINES, line) && !ART_LINES[line].includes(sourceKind)) {
    throw new Error(`${sourceKind} assets are outside the ${line} art line`);
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('maxBytes must be a positive integer');
  if (maxBytes > MAX_BYTES) throw new Error('maxBytes cannot exceed 64 MiB');
  if (sha256 !== undefined && !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('sha256 needs 64 lowercase hex characters');
  const downloadUrl = httpUrl(url);
  if (httpsOnly && (downloadUrl.protocol !== 'https:' || !sha256 || allowLoopback)) {
    throw new Error('pinned pack downloads require HTTPS and SHA-256 with public destinations');
  }
  const relative = outputPath(downloadUrl, out);
  const extension = path.posix.extname(relative).toLowerCase();
  const assetKind = kind ?? EXTENSIONS.get(extension);
  if (assetKind === undefined) throw new Error('cannot infer asset kind; specify kind or use a known extension');
  if (!KINDS.has(assetKind)) throw new Error(`unrecognised asset kind: ${assetKind}`);
  if (ACTIVE_EXTENSION.test(extension)) throw new Error('asset output cannot use an executable or document extension');
  const types = Object.hasOwn(CONTENT_TYPES, extension.slice(1)) ? CONTENT_TYPES[extension.slice(1)].split(' ') : OPAQUE_TYPES;
  const provenance = sourceUrl === undefined ? downloadUrl : httpUrl(sourceUrl);
  const cacheFile = pinnedCache && sha256 ? path.resolve(pinnedCache, sha256) : null;
  const cached = cacheFile ? inspect(cacheFile) : null;
  if (cached && (!cached.isFile() || cached.size > maxBytes)) throw new Error(`invalid cached asset: ${relative}`);
  const { body, type } = cached
    ? { body: readFileSync(cacheFile), type: types[0] }
    : await download(downloadUrl, maxBytes, types, allowLoopback, httpsOnly);
  if (sha256 && createHash('sha256').update(body).digest('hex') !== sha256) {
    throw new Error(`asset checksum mismatch: ${relative}`);
  }
  const size = type === 'image/png' ? pngSize(body, assetKind) : undefined;
  const entry = {
    path: relative,
    kind: assetKind,
    ...(extension === '.png' ? { size } : {}),
    source: {
      kind: sourceKind,
      url: provenance.href,
      author: author.trim(),
      license: /^cc-by/i.test(licenseId) ? licenseId.toUpperCase() : licenseId,
      ...(sourceUrl === undefined ? {} : { downloadUrl: downloadUrl.href }),
      ...(sha256 && { sha256 }),
      at: new Date().toISOString(),
    },
  };
  return { file: publish(pkg, entry, body), entry };
}
