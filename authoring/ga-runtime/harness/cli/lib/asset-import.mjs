import { execFile } from 'node:child_process';
import {
  closeSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync,
  renameSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { ART_LINES, OPEN_ASSET_LICENSE, assetAttribution, checkManifest, loadManifest, manifestPath } from './assets.mjs';
import { escapeHTML, sha256 as digest } from './encoding.mjs';
import { openBrowser } from './runtime.mjs';

const exec = promisify(execFile);
const MAX_BYTES = 64 * 1024 * 1024;
const IMAGES = { '.png': 'png', '.webp': 'webp' };
const AUDIO = { '.wav': 'wav', '.ogg': 'ogg', '.oga': 'ogg', '.opus': 'ogg', '.mp3': 'mp3',
  '.flac': 'flac', '.m4a': 'mov', '.aac': 'aac' };
const artKit = readFileSync(new URL('../../skills/ga-art-direction/kit/unify.js', import.meta.url));
const json = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const text = (value) => typeof value === 'string' && !!value.trim();
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const slug = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value) &&
  !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(value);
const present = (file) => lstatSync(file, { throwIfNoEntry: false });

function regularFile(file, max = MAX_BYTES) {
  const info = present(file);
  if (!info?.isFile() || !info.size || info.size > max) {
    throw new Error(`expected a nonempty regular file up to ${max} bytes: ${file}`);
  }
  return readFileSync(file);
}

function ensureDirectory(dir) {
  try { mkdirSync(dir); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (!present(dir)?.isDirectory()) throw new Error(`expected a real directory: ${dir}`);
  }
}

function publicUrl(value, label) {
  try {
    const url = new URL(value);
    if (text(value) && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  throw new Error(`${label} must be an HTTP(S) URL without credentials`);
}

function provenance(pkg, options, existing) {
  const { fromGen, provider, prompt, termsUrl, at, anchor, derivedFrom } = options;
  const kind = options.sourceKind ?? existing?.source?.kind ?? (options.license === 'own' ? 'made' : 'pack');
  let license = options.license?.trim() ?? existing?.source?.license;
  let source;
  if (fromGen) {
    if (options.sourceKind !== undefined && options.sourceKind !== 'generated') {
      throw new Error('--from-gen requires generated provenance');
    }
    if (!text(provider) || !text(prompt) || !text(license) ||
        !text(at) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(at) || !finite(Date.parse(at))) {
      throw new Error('--from-gen needs provider, effective prompt, licence, terms URL and ISO generation time');
    }
    source = { kind: 'generated', provider: provider.trim(), prompt, license,
      termsUrl: publicUrl(termsUrl, 'terms URL'), at: new Date(at).toISOString() };
    if (existing) {
      const previous = existing.source;
      if (previous.kind !== 'generated' || ['provider', 'prompt', 'license', 'termsUrl', 'at'].some((key) =>
        previous[key] !== undefined && previous[key] !== source[key]) ||
        derivedFrom !== (existing.anchor ? existing.path : existing.derivedFrom)) {
        throw new Error('a listed source asset must keep its generated provenance and hero link');
      }
    }
  } else {
    if (kind === 'generated' || anchor || derivedFrom || provider || prompt || termsUrl || at) {
      throw new Error('generated images and anchor fields require --from-gen');
    }
    if (kind === 'owner-authorized') {
      const holder = options.rightsHolder ?? existing?.source.holder;
      const evidence = options.authorizationEvidence ?? existing?.source.evidence;
      const scope = options.scope ?? existing?.source.scope;
      if (!text(holder) || !text(evidence) || !['private', 'public'].includes(scope)) {
        throw new Error('owner-authorized sources require a rights holder, evidence pointer and private or public scope');
      }
      if (scope === 'private') {
        if (license !== undefined && license !== 'LicenseRef-Owner-Authorized') {
          throw new Error('private owner authorization cannot be recorded as an open licence');
        }
        license = 'LicenseRef-Owner-Authorized';
      } else if (!OPEN_ASSET_LICENSE.test(license ?? '')) {
        throw new Error('public owner authorization requires a supported open licence');
      }
      source = { kind, holder: holder.trim(), evidence: evidence.trim(), scope, license };
      if (/^CC-BY/i.test(license)) {
        source.license = license.toUpperCase();
        source.author = (options.author ?? existing?.source.author ?? holder).trim();
        source.url = publicUrl(options.sourceUrl ?? existing?.source.url, 'source URL');
      }
    } else if (['pack', 'reuse'].includes(kind)) {
      if (!text(license) || !OPEN_ASSET_LICENSE.test(license)) {
        throw new Error('open sources need a known licence that permits distribution and adaptation');
      }
      if (/^cc-by/i.test(license)) license = license.toUpperCase();
      const author = options.author ?? existing?.source.author;
      if (!text(author)) throw new Error('open sources need an author');
      source = { kind, license, author: author.trim(),
        url: publicUrl(options.sourceUrl ?? existing?.source.url, 'source URL') };
    } else if (['code', 'made'].includes(kind) && (license === 'own' || OPEN_ASSET_LICENSE.test(license ?? ''))) {
      source = { kind, license };
      if (text(options.author ?? existing?.source?.author)) source.author = (options.author ?? existing.source.author).trim();
    } else {
      throw new Error('record the source kind and licence (own for original work, or a supported open licence)');
    }
    if (existing) {
      // A conversion of a listed asset retains its existing rights and credit details.
      const original = existing.source;
      if (source.kind !== original.kind || source.license.toLowerCase() !== original.license.toLowerCase() ||
          source.author !== original.author || (source.url && source.url !== publicUrl(original.url, 'source URL')) ||
          ['holder', 'evidence', 'scope'].some((key) => source[key] !== original[key])) {
        throw new Error('a listed source asset must keep its manifest provenance');
      }
      source = original;
    }
  }
  const line = pkg.manifest.art?.line;
  if ((fromGen && line !== 'gen') || (Object.hasOwn(ART_LINES, line) && !ART_LINES[line].includes(source.kind))) {
    throw new Error(`${source.kind} asset is outside the ${line ?? 'undeclared'} art line`);
  }
  const credit = assetAttribution(pkg)(source);
  if (credit) throw new Error(credit);
  return source;
}

function heroLineage(pkg, entries, options) {
  const { anchor, derivedFrom } = options;
  const anchors = entries.filter((row) => row.source?.kind === 'generated' && row.anchor === true);
  if (anchor) {
    if (derivedFrom || options.kind !== 'sprite' || anchors.length) {
      throw new Error('the generated set needs one hero sprite anchor');
    }
    return;
  }
  if (anchors.length !== 1 || !text(derivedFrom) || anchors[0].path !== derivedFrom ||
      !/\.(png|webp)$/i.test(derivedFrom) ||
      derivedFrom.split('/').some((part) => !part || part === '.' || part === '..' || /[\\:\0]/.test(part))) {
    throw new Error('--derived-from must name the single existing generated hero image anchor');
  }
  const dir = pkg.path('game', 'assets');
  const file = path.join(dir, derivedFrom);
  lookupListedSource(pkg, file, entries, dir);
  const body = regularFile(file);
  if (anchors[0].sha256 && digest(body) !== anchors[0].sha256) throw new Error('generated hero anchor has changed on disk');
  validateRaster(body, path.extname(file).toLowerCase());
}

function imageNames(recipe, count) {
  const names = recipe.names ?? Array.from({ length: count }, (_, i) => `frame-${String(i + 1).padStart(2, '0')}`);
  if (!Array.isArray(names) || names.length !== count || !names.every(slug) || new Set(names).size !== count) {
    throw new Error('frame names must be unique lowercase slugs and match the number of cells');
  }
  return names;
}

function frameLayout(kind, recipe) {
  if (recipe.pivot !== undefined && (!Array.isArray(recipe.pivot) ||
      recipe.pivot.length !== 2 || !recipe.pivot.every(finite))) {
    throw new Error('pivot must be [x, y] in source-frame pixels');
  }
  if (kind === 'sprite') {
    if (recipe.grid || recipe.frames || recipe.names) throw new Error('grid, names and frames are for atlas imports');
    return { grid: [1, 1], names: ['sprite'] };
  }
  if (recipe.frames !== undefined) {
    if (recipe.grid || recipe.names || !Array.isArray(recipe.frames) || !recipe.frames.length ||
        recipe.frames.length > 256 || new Set(recipe.frames.map((frame) => frame?.name)).size !== recipe.frames.length ||
        !recipe.frames.every((frame) => slug(frame?.name) && Array.isArray(frame.rect) && frame.rect.length === 4 &&
          frame.rect.every(Number.isSafeInteger) && (frame.pivot === undefined ||
            (Array.isArray(frame.pivot) && frame.pivot.length === 2 && frame.pivot.every(finite))))) {
      throw new Error('use up to 256 named atlas frames with a [x, y, width, height] rectangle and optional pivot');
    }
    return { frames: recipe.frames };
  }
  const match = /^(\d+)x(\d+)$/i.exec(recipe.grid ?? '');
  const grid = match?.slice(1).map(Number);
  if (!grid || grid.some((n) => n < 1 || n > 256) || grid[0] * grid[1] > 256) {
    throw new Error('atlas needs a COLSxROWS grid or explicit frames in its recipe');
  }
  return { grid, names: imageNames(recipe, grid[0] * grid[1]) };
}

// Runs in the verification browser with the same Canvas 2D pass used by the game at runtime.
async function rasterFrames({ url, kind, layout, recipe }) {
  const canvas = (w, h) => new OffscreenCanvas(w, h);
  const pixels = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  const image = new Image();
  image.src = url;
  await image.decode();
  const w = image.naturalWidth, h = image.naturalHeight;
  if (!w || !h || w * h > 16_777_216) throw new Error('sprite source must be at most 16 megapixels');
  const sheet = canvas(w, h);
  sheet.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0);
  if (!pixels(sheet).some((alpha, i) => i % 4 === 3 && alpha < 16)) {
    throw new Error('sprite source needs real transparency');
  }

  let frames = layout.frames;
  if (!frames) {
    const [cols, rows] = layout.grid;
    if (w % cols || h % rows) throw new Error('image dimensions must divide evenly by the atlas grid');
    frames = layout.names.map((name, i) => ({
      name, rect: [i % cols * (w / cols), Math.floor(i / cols) * (h / rows), w / cols, h / rows],
    }));
  }
  if (frames.reduce((area, { rect }) => area + Math.max(0, rect[2]) * Math.max(0, rect[3]), 0) > 33_554_432) {
    throw new Error('combined atlas frame area cannot exceed 32 megapixels');
  }
  const pass = recipe.art ? window.importArtPass(recipe.art) : null;
  const results = [];
  for (const { name, rect, pivot } of frames) {
    const [x, y, width, height] = rect;
    if (x < 0 || y < 0 || width < 1 || height < 1 || x + width > w || y + height > h) {
      throw new Error(`frame ${name} is outside the image`);
    }
    const anchor = pivot ?? recipe.pivot ?? [width / 2, height];
    let frame = { canvas: canvas(width, height), anchorX: anchor[0], anchorY: anchor[1] };
    if (pass) frame = pass.prepare(sheet, { region: rect, anchor, swatches: recipe.swatches });
    else frame.canvas.getContext('2d', { willReadFrequently: true }).drawImage(sheet, ...rect, 0, 0, width, height);
    const imageData = pixels(frame.canvas);
    const fw = frame.canvas.width, fh = frame.canvas.height;
    let left = fw, top = fh, right = -1, bottom = -1, opaque = 0, clear = 0;
    for (let i = 3; i < imageData.length; i += 4) {
      const alpha = imageData[i];
      if (alpha < 16) { clear++; continue; }
      if (alpha > 240) opaque++;
      const sample = (i - 3) / 4;
      const px = sample % fw, py = Math.floor(sample / fw);
      left = Math.min(left, px); right = Math.max(right, px);
      top = Math.min(top, py); bottom = Math.max(bottom, py);
    }
    if (!opaque || right < left) throw new Error(`frame ${name} is empty or has no opaque art`);
    const tw = right - left + 1, th = bottom - top + 1;
    // Keep a small transparent gutter for runtime filtering and the existing pixel gate.
    const pad = Math.max(1, Math.ceil(Math.min(tw, th) / 100));
    const size = { w: tw + 2 * pad, h: th + 2 * pad };
    if (opaque / (size.w * size.h) < 0.02 || (!clear && kind === 'sprite' && !pass)) {
      throw new Error(`frame ${name} does not meet the sprite alpha coverage requirement`);
    }
    const out = canvas(size.w, size.h);
    out.getContext('2d').drawImage(frame.canvas, left, top, tw, th, pad, pad, tw, th);
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      out.convertToBlob({ type: 'image/png' }).then((blob) => reader.readAsDataURL(blob), reject);
    });
    results.push({ name, data, size, rect, trim: { x: left, y: top, w: tw, h: th, pad },
      pivot: { x: frame.anchorX - left + pad, y: frame.anchorY - top + pad } });
  }
  return { size: { w, h }, results };
}

function validateRaster(body, ext) {
  if (ext === '.webp') {
    if (body.length < 20 || body.toString('ascii', 0, 4) !== 'RIFF' || body.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error('image bytes must match the WebP extension');
    }
    if (body.toString('ascii', 12, 16) === 'VP8X' && (body[20] & 2)) {
      throw new Error('animated source images require a static atlas');
    }
  } else {
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (body.length < 33 || !body.subarray(0, 8).equals(pngSignature)) {
      throw new Error('image bytes must match the PNG extension');
    }
    for (let offset = 8; offset + 12 <= body.length; offset += 12 + body.readUInt32BE(offset)) {
      const type = body.toString('ascii', offset + 4, offset + 8);
      if (type === 'acTL') throw new Error('animated source images require a static atlas');
      if (type === 'IDAT') break;
    }
  }
}

async function importRaster(body, format, kind, recipe) {
  const layout = frameLayout(kind, recipe);
  if (recipe.art?.outline?.width > 16) throw new Error('import outline cannot exceed 16 pixels');
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => route.abort());
    await page.evaluate(async (kit) => {
      window.importArtPass = (await import(`data:text/javascript;base64,${kit}`)).createArtPass;
    }, artKit.toString('base64'));
    const { size, results } = await page.evaluate(rasterFrames, {
      url: `data:image/${format};base64,${body.toString('base64')}`, kind, layout, recipe,
    });
    return { parent: { size }, outputs: results.map(({ name, data, ...metadata }) => ({
      filename: `${name}.png`, body: Buffer.from(data, 'base64'), kind: 'sprite', ...metadata,
    })) };
  } finally {
    await browser.close();
  }
}

function assetToolRequire() {
  const base = process.env.GA_ASSET_TOOLS;
  return createRequire(base ? path.resolve(base, 'package.json') : import.meta.url);
}

function toolPackage(name, load = (require) => require(name)) {
  try { return load(assetToolRequire()); } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error(`asset import needs ${name}; install the model tools or set GA_ASSET_TOOLS`, { cause: error });
  }
}

async function modelTooling() {
  const { NodeIO } = toolPackage('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTMeshoptCompression } = toolPackage('@gltf-transform/extensions');
  const { MeshoptEncoder, MeshoptDecoder } = await toolPackage('meshoptimizer', (require) =>
    import(pathToFileURL(require.resolve('meshoptimizer')).href));
  const draco = toolPackage('draco3dgltf');
  return { NodeIO, ALL_EXTENSIONS, EXTMeshoptCompression, MeshoptEncoder, MeshoptDecoder, draco };
}

function namedParts(doc, getBounds) {
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const indices = new Map(nodes.map((node, i) => [node, i]));
  const bounds = (value) => {
    const box = getBounds(value);
    return [...box.min, ...box.max].every(finite) ? box : null;
  };
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  return {
    bounds: scene ? bounds(scene) : null,
    parts: nodes.flatMap((node, index) => {
      if (!node.getName() && !node.getMesh()?.getName()) return [];
      return [{
        index, name: node.getName(), mesh: node.getMesh()?.getName() || null,
        parent: indices.get(node.getParentNode()) ?? null,
        pivot: node.getTranslation(), worldPivot: node.getWorldTranslation(),
        bounds: node.getMesh() ? bounds(node) : null,
      }];
    }),
    animations: root.listAnimations().map((animation) => animation.getName()),
    textures: root.listTextures().map((texture) => ({ name: texture.getName(), size: texture.getSize() })),
  };
}

function modelResources(input, configured) {
  if (!object(configured) || Object.keys(configured).length > 64) {
    throw new Error('resources must map up to 64 local image URIs to SHA-256 digests');
  }
  let bytes = 0;
  return new Map(Object.entries(configured).map(([uri, hash]) => {
    const parts = uri.split('/');
    if (!parts.every((part) => /^[a-z0-9_-][a-z0-9._-]*$/i.test(part)) ||
        !/\.(png|jpe?g|webp)$/i.test(uri) || !/^[a-f0-9]{64}$/.test(hash)) {
      throw new Error(`invalid pinned GLB image URI or digest: ${uri}`);
    }
    let dir = path.dirname(input);
    for (const part of parts.slice(0, -1)) {
      dir = path.join(dir, part);
      if (!present(dir)?.isDirectory()) throw new Error(`GLB image directory must be a real directory: ${uri}`);
    }
    const body = regularFile(path.join(dir, parts.at(-1)), MAX_BYTES - bytes);
    bytes += body.length;
    if (digest(body) !== hash) throw new Error(`GLB image digest mismatch: ${uri}`);
    return [uri, body];
  }));
}

async function modelDefinition(io, body, resources, bufferKey) {
  if (!resources.size) return io.binaryToJSON(body);
  if (body.length < 20 || body.toString('ascii', 0, 4) !== 'glTF' || body.readUInt32LE(4) !== 2 ||
      body.readUInt32LE(8) !== body.length || body.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error('expected a valid glTF 2.0 binary with a JSON chunk');
  }
  const end = 20 + body.readUInt32LE(12);
  if (end + 8 > body.length || body.readUInt32LE(end + 4) !== 0x004e4942 ||
      end + 8 + body.readUInt32LE(end) !== body.length) throw new Error('expected one GLB binary chunk');
  const definition = JSON.parse(body.toString('utf8', 20, end));
  const externalImages = new Set((definition.images ?? []).map(({ uri }) => uri)
    .filter((uri) => uri !== undefined && !uri.startsWith('data:')));
  if ((definition.buffers ?? []).some(({ uri }) => uri !== undefined) ||
      externalImages.size !== resources.size || [...externalImages].some((uri) => !resources.has(uri))) {
    throw new Error('GLB must embed buffers and list every external image in recipe.resources');
  }
  return { json: definition, resources: { [bufferKey]: body.subarray(end + 8), ...Object.fromEntries(resources) } };
}

function modelClips(root, recipe) {
  const animations = root.listAnimations();
  const renamed = recipe.clips === undefined ? {} : recipe.clips;
  if (!object(renamed)) throw new Error('clips must map source names to runtime clip names');
  for (const [source, name] of Object.entries(renamed)) {
    if (animations.filter((clip) => clip.getName() === source).length !== 1 || !slug(name)) {
      throw new Error(`clip ${source} must resolve uniquely and have a lowercase runtime slug`);
    }
  }
  const names = animations.map((clip) => Object.hasOwn(renamed, clip.getName()) ? renamed[clip.getName()] : clip.getName());
  if (Object.keys(renamed).length && new Set(names).size !== names.length) throw new Error('runtime clip names must be unique');
  for (const [i, clip] of animations.entries()) clip.setName(names[i]);
}

function modelMarkers(doc, recipe) {
  const root = doc.getRoot();
  const sceneNodes = new Set();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  for (const child of scene?.listChildren() ?? []) child.traverse((node) => sceneNodes.add(node));
  const jointSet = new Set(root.listSkins().flatMap((skin) => skin.listJoints()));
  const vector = (value, count) => Array.isArray(value) && value.length === count && value.every(finite);
  for (const [key, type] of [['attachments', 'attachment'], ['pivots', 'pivot'], ['colliders', 'collider']]) {
    const markers = recipe[key] === undefined ? {} : recipe[key];
    if (!object(markers) || Object.keys(markers).length > 64) throw new Error(`${key} must contain up to 64 named markers`);
    for (const [name, spec] of Object.entries(markers)) {
      if (!slug(name) || !object(spec) || !text(spec.node)) throw new Error(`invalid ${type} ${name}: name and node are required`);
      const matches = [...sceneNodes].filter((node) => node.getName() === spec.node);
      if (matches.length !== 1) throw new Error(`${type} ${name} must name a unique node in the default scene`);
      const [node] = matches;
      if (type === 'attachment' && jointSet.size && !jointSet.has(node)) {
        throw new Error(`attachment ${name} must be parented to a skin joint on a rigged model`);
      }
      const translation = spec.translation ?? [0, 0, 0];
      const rotation = spec.rotation ?? [0, 0, 0, 1];
      if (!vector(translation, 3) || !vector(rotation, 4) || Math.abs(Math.hypot(...rotation) - 1) > 1e-5) {
        throw new Error(`${type} ${name} needs finite translation and a unit quaternion`);
      }
      const extra = { type, name };
      if (type === 'collider') {
        const components = { box: 3, sphere: 1, capsule: 2 };
        if (!Object.hasOwn(components, spec.shape) || !vector(spec.size, components[spec.shape]) || spec.size.some((v) => v <= 0)) {
          throw new Error(`collider ${name} needs a box, sphere or capsule with positive dimensions`);
        }
        Object.assign(extra, { shape: spec.shape, size: spec.size });
      }
      const nodeName = `ga-${type}-${name}`;
      if (root.listNodes().some((candidate) => candidate.getName() === nodeName ||
          (candidate.getExtras().gaAsset?.type === type && candidate.getExtras().gaAsset?.name === name))) {
        throw new Error(`model already has marker ${nodeName}`);
      }
      node.addChild(doc.createNode(nodeName).setTranslation(translation).setRotation(rotation).setExtras({ gaAsset: extra }));
    }
  }
}

function modelMetadata(root) {
  const nodes = root.listNodes();
  const indices = new Map(nodes.map((node, index) => [node, index]));
  return {
    clips: root.listAnimations().map((clip) => ({ name: clip.getName(), channels: clip.listChannels().length,
      duration: clip.listSamplers().reduce((end, sampler) => Math.max(end, sampler.getInput()?.getMax([])[0] ?? 0), 0) })),
    skins: root.listSkins().map((skin) => ({ name: skin.getName(), joints: skin.listJoints().map((joint) => indices.get(joint)) })),
    markers: nodes.flatMap((node, index) => {
      const marker = node.getExtras().gaAsset;
      return marker ? [{ ...marker, index, node: node.getName(), parent: indices.get(node.getParentNode()) ?? null,
        translation: node.getTranslation(), rotation: node.getRotation() }] : [];
    }),
  };
}

function modelMetrics(root, textures) {
  let triangles = 0, drawCalls = 0;
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  for (const child of scene.listChildren()) child.traverse((node) => {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const count = primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION')?.getCount() ?? 0;
      const mode = primitive.getMode();
      const instances = node.getExtension('EXT_mesh_gpu_instancing')?.listAttributes()[0]?.getCount() ?? 1;
      triangles += instances * (mode === 4 ? Math.floor(count / 3) : [5, 6].includes(mode) ? Math.max(0, count - 2) : 0);
      drawCalls++;
    }
  });
  const texturePixels = textures.reduce((sum, { size: [w, h] }) => sum + w * h, 0);
  return { triangles, drawCalls, texturePixels, textureEdge: Math.max(0, ...textures.flatMap(({ size }) => size)),
    decodedTextureBytes: texturePixels * 4, joints: new Set(root.listSkins().flatMap((skin) => skin.listJoints())).size };
}

async function renderModelPreviews(body, previewClips) {
  const repo = new URL('../../../', import.meta.url);
  const modules = new Map([
    ['/preview.mjs', 'harness/skills/ga-assets/kit/model-preview.mjs'],
    ...['three.module.js', 'three.core.js'].map((name) =>
      [`/three/${name}`, `harness/kits/engine-templates/3d/game/assets/three/${name}`]),
    ...['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js'].map((name) =>
      [`/addons/${name}`, `harness/kits/engine-templates/3d/game/vendor/three/addons/${name}`]),
  ]);
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://ga-asset-preview.test') return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
        <script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script>` });
      if (url.pathname === '/model.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: Buffer.from(body) });
      const file = modules.get(url.pathname);
      return file ? route.fulfill({ contentType: 'text/javascript', body: readFileSync(new URL(file, repo)) }) : route.abort();
    });
    await page.goto('https://ga-asset-preview.test/');
    const images = await page.evaluate(async (clips) => {
      await import('/preview.mjs');
      return window.renderModel(clips);
    }, previewClips);
    return Object.entries(images).map(([file, data]) => ({ file, body: Buffer.from(data, 'base64') }));
  } finally {
    await browser.close();
  }
}

async function importModel(body, recipe, resources) {
  const codec = recipe.codec ?? 'meshopt';
  const maxTexture = recipe.maxTexture ?? 1024;
  if (!['meshopt', 'draco'].includes(codec) || !Number.isSafeInteger(maxTexture) ||
      maxTexture < 16 || maxTexture > 4096) {
    throw new Error('model recipe needs codec meshopt or draco and maxTexture from 16 to 4096');
  }
  const { NodeIO, ALL_EXTENSIONS, EXTMeshoptCompression, MeshoptEncoder, MeshoptDecoder, draco } = await modelTooling();
  const { dedup, draco: compressDraco, getBounds, reorder, textureCompress } = toolPackage('@gltf-transform/functions');
  const sharp = toolPackage('sharp');
  const [dracoDecoder, dracoEncoder] = await Promise.all([
    draco.createDecoderModule(), draco.createEncoderModule(), MeshoptEncoder.ready, MeshoptDecoder.ready,
  ]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
    'draco3d.encoder': dracoEncoder, 'draco3d.decoder': dracoDecoder,
  });
  const { GLB_BUFFER, Logger, Verbosity } = toolPackage('@gltf-transform/core');
  const logger = new Logger(Verbosity.WARN);
  io.setLogger(logger);
  const definition = await modelDefinition(io, body, resources, GLB_BUFFER);
  const known = new Set(ALL_EXTENSIONS.map((extension) => extension.EXTENSION_NAME));
  const unsupported = (definition.json.extensionsUsed ?? []).filter((name) => !known.has(name));
  if (unsupported.length) throw new Error(`unsupported glTF extensions: ${unsupported.join(', ')}`);
  const document = await io.readJSON(definition);
  document.setLogger(logger);
  const root = document.getRoot();
  modelClips(root, recipe);
  modelMarkers(document, recipe);
  const counts = () => ({ accessors: root.listAccessors().length, meshes: root.listMeshes().length,
    materials: root.listMaterials().length, textures: root.listTextures().length });
  const before = counts();
  const originalParts = namedParts(document, getBounds);
  if (!originalParts.bounds || !before.meshes) throw new Error('GLB needs visible geometry in a scene');
  for (const ext of root.listExtensionsUsed()) {
    if (['EXT_meshopt_compression', 'KHR_draco_mesh_compression'].includes(ext.extensionName)) ext.dispose();
  }
  await document.transform(dedup({ keepUniqueNames: true }),
    textureCompress({ encoder: sharp, resize: [maxTexture, maxTexture] }));
  if (root.listTextures().some((texture) => !texture.getSize()?.every((n) => n > 0 && n <= maxTexture))) {
    throw new Error('GLB contains a texture that could not be resized to the requested budget');
  }
  const after = counts();
  if (codec === 'meshopt') {
    // Compress reordered geometry without POSITION quantization, which can move named node pivots.
    await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
    document.createExtension(EXTMeshoptCompression).setRequired(true);
  } else {
    await document.transform(compressDraco());
  }
  const runtime = await io.writeBinary(document);
  const compressed = await io.binaryToJSON(runtime);
  const extension = codec === 'meshopt' ? 'EXT_meshopt_compression' : 'KHR_draco_mesh_compression';
  if (!compressed.json.extensionsRequired?.includes(extension)) {
    throw new Error(`GLB geometry did not support ${codec} compression`);
  }
  const runtimeDoc = await io.readJSON(compressed);
  const exported = namedParts(runtimeDoc, getBounds);
  const info = modelMetadata(runtimeDoc.getRoot());
  const { previewClips } = recipe;
  if (previewClips !== undefined && (!Array.isArray(previewClips) || !previewClips.length || previewClips.length > 6 ||
      new Set(previewClips).size !== previewClips.length || !previewClips.every((name) =>
        text(name) && info.clips.filter((clip) => clip.name === name && clip.duration > 0).length === 1))) {
    throw new Error('previewClips must name one to six unique, nonempty runtime clips');
  }
  const size = exported.bounds.max.map((max, i) => max - exported.bounds.min[i]);
  const metrics = modelMetrics(runtimeDoc.getRoot(), exported.textures);
  const report = { codec, size, ...exported, ...info, metrics, dedup: { before, after }, maxTexture };
  return {
    metrics,
    render: async () => {
      for (const ext of runtimeDoc.getRoot().listExtensionsUsed()) {
        if (ext.extensionName === extension) ext.dispose();
      }
      return renderModelPreviews(await io.writeBinary(runtimeDoc), previewClips);
    },
    parent: { bounds: originalParts.bounds, textures: originalParts.textures },
    outputs: [
      { filename: 'model.glb', kind: 'model', body: runtime, size, codec, bounds: exported.bounds,
        parts: 'parts.json', thumbnail: 'preview.png', names: exported.parts.map(({ name, mesh }) => name || mesh),
        textures: exported.textures },
      { filename: 'parts.json', kind: 'reference', body: json(report) },
      { filename: 'preview.png', kind: 'reference', size: { w: 192, h: 192 },
        body: await sharp(Buffer.from(modelDiagram(runtimeDoc, exported.bounds))).png().toBuffer() },
    ],
  };
}

async function ffmpeg(args, input) {
  try {
    return await exec(process.env.GA_ASSET_FFMPEG || 'ffmpeg', ['-hide_banner', '-nostdin', '-nostats', ...input, '-map', '0:a:0', ...args],
      { maxBuffer: 4 * 1024 * 1024, timeout: 120_000 });
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('asset audio import needs the `ffmpeg` executable on PATH or an explicit GA_ASSET_FFMPEG path');
    const lines = error.stderr?.trim().split('\n').slice(-4).join('\n');
    throw new Error(`asset audio processing failed${lines ? `: ${lines}` : `: ${error.message}`}`);
  }
}

function audioInput(file, format) {
  return ['-protocol_whitelist', 'file', '-f', format, '-i', file];
}

function loudness(stderr) {
  const match = stderr.match(/\{\s*"input_i"[^}]+\}/);
  if (!match) throw new Error('The audio encoder did not report measured loudness');
  const sample = JSON.parse(match[0]);
  const number = (value) => Number.isFinite(Number(value)) ? Number(value) : null;
  return { lufs: number(sample.input_i), truePeak: number(sample.input_tp),
    range: number(sample.input_lra), threshold: number(sample.input_thresh), offset: number(sample.target_offset) };
}

const clipDuration = (stdout) => Number([...stdout.matchAll(/^out_time_(?:us|ms)=(\d+)$/gm)].at(-1)?.[1]) / 1e6;

function pcmWave(wav) {
  let sampleRate, channels, bits, dataBytes, dataOffset;
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('The audio encoder did not produce a RIFF/WAVE file');
  }
  for (let offset = 12; offset + 8 <= wav.length;) {
    const chunk = wav.toString('ascii', offset, offset + 4);
    const length = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + length > wav.length) throw new Error('The audio encoder produced a truncated WAV chunk');
    if (chunk === 'fmt ' && length >= 16) {
      channels = wav.readUInt16LE(start + 2);
      sampleRate = wav.readUInt32LE(start + 4);
      bits = wav.readUInt16LE(start + 14);
    } else if (chunk === 'data') {
      dataBytes = length;
      dataOffset = start;
    }
    offset = start + length + (length % 2);
  }
  if (![1, 2].includes(channels) || sampleRate !== 48_000 || bits !== 16 || !dataBytes || dataBytes % (channels * 2)) {
    throw new Error('The audio encoder did not produce nonempty 48 kHz mono/stereo PCM');
  }
  const frames = dataBytes / (channels * 2);
  return { size: { duration: frames / sampleRate, sampleRate, channels }, frames, dataOffset, dataBytes };
}

async function loopAudio(staging, input, spec, target, ceiling) {
  if (!object(spec) || ![spec.start, spec.end, spec.crossfade].every(finite)) {
    throw new Error('loop needs start, end and crossfade in seconds');
  }
  const rate = 48_000;
  const [start, end, fade] = [spec.start, spec.end, spec.crossfade].map((seconds) => Math.round(seconds * rate));
  const length = end - start;
  if (![start, end, fade, end + fade].every(Number.isSafeInteger) || spec.start < 0 ||
      fade < 2 || fade >= length || (length + fade) * 4 + 1024 > MAX_BYTES) {
    throw new Error('loop needs a nonnegative start and a crossfade of at least two samples, shorter than the loop');
  }
  const clip = path.join(staging, '.loop.wav');
  await ffmpeg(['-af', `aformat=channel_layouts=mono|stereo,aresample=${rate},` +
    `atrim=start_sample=${start}:end_sample=${end + fade},asetpts=PTS-STARTPTS`,
  '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-y', clip], input);
  const raw = regularFile(clip);
  const { size: { channels }, frames, dataOffset } = pcmWave(raw);
  if (frames !== length + fade) throw new Error('loop needs source audio through end + crossfade');
  const sampleBytes = channels * 2;
  const data = raw.subarray(dataOffset, dataOffset + length * sampleBytes);
  const head = new Float64Array(fade * channels);
  let peak = 32768;
  // Blend the continuation into the head, keeping the loop's original length.
  for (let i = 0; i < fade; i++) {
    const ratio = i / (fade - 1);
    for (let c = 0; c < channels; c++) {
      const sample = i * channels + c;
      const value = data.readInt16LE(sample * 2) * Math.sqrt(ratio) +
        raw.readInt16LE(dataOffset + length * sampleBytes + sample * 2) * Math.sqrt(1 - ratio);
      head[sample] = value;
      peak = Math.max(peak, Math.abs(value));
    }
  }
  const gain = 32767 / peak;
  for (let sample = 0; sample < length * channels; sample++) {
    const value = sample < head.length ? head[sample] : data.readInt16LE(sample * 2);
    data.writeInt16LE(Math.round(value * gain), sample * 2);
  }
  const wave = raw.subarray(0, dataOffset + data.length);
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.writeUInt32LE(data.length, dataOffset - 4);
  writeFileSync(clip, wave);
  const loudnessFilter = `loudnorm=I=${target}:TP=${ceiling}:LRA=11:print_format=json`;
  const measure = async (file) => loudness((await ffmpeg(['-af', loudnessFilter, '-f', 'null', '-'], audioInput(file, 'wav'))).stderr);
  const initial = await measure(clip);
  if (initial.truePeak === null) throw new Error('audio loop contains no measurable signal');
  const db = Math.min(initial.lufs === null ? Infinity : target - initial.lufs, ceiling - 0.1 - initial.truePeak);
  const output = path.join(staging, '.audio.wav');
  await ffmpeg(['-af', `volume=${db}dB`, '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-y', output], audioInput(clip, 'wav'));
  const actual = await measure(output);
  if (actual.truePeak === null || actual.truePeak > ceiling + 0.3) throw new Error('loop exceeded the measured true-peak ceiling');
  const body = regularFile(output);
  const normalized = pcmWave(body);
  if (normalized.frames !== length) throw new Error('normalized audio changed the loop length');
  return { parent: { loopSource: { startSample: start, endSample: end, sampleRate: rate } }, outputs: [{
    filename: 'audio.wav', kind: 'audio', body, size: normalized.size,
    loop: { startSample: 0, endSample: length, crossfadeSamples: fade, sampleRate: rate },
    loudness: { lufs: actual.lufs, truePeakDb: actual.truePeak, inputLufs: initial.lufs,
      targetLufs: target, ceilingDb: ceiling, mode: 'loop-gain' },
  }] };
}

async function importAudio(staging, body, format, recipe) {
  const target = recipe.lufs ?? -18;
  const ceiling = recipe.truePeak ?? -2;
  const threshold = recipe.silenceDb ?? -50;
  if (![target, ceiling, threshold].every(finite) || target < -35 || target > -10 ||
      ceiling < -9 || ceiling > -1 || threshold < -90 || threshold > -25) {
    throw new Error('audio recipe needs lufs [-35, -10], truePeak [-9, -1] and silenceDb [-90, -25]');
  }

  const source = path.join(staging, '.input');
  const output = path.join(staging, '.audio.wav');
  writeFileSync(source, body);
  const input = audioInput(source, format);
  if (recipe.loop !== undefined) {
    const result = await loopAudio(staging, input, recipe.loop, target, ceiling);
    result.parent.format = format;
    return result;
  }
  const layout = 'aformat=channel_layouts=mono|stereo';
  const signal = await ffmpeg(['-af', `${layout},silencedetect=n=${threshold}dB:d=0.015`,
    '-progress', 'pipe:1', '-f', 'null', '-'], input);
  const duration = clipDuration(signal.stdout);
  const silences = [...signal.stderr.matchAll(/silence_start:\s*(-?[\d.e+]+)[\s\S]*?silence_end:\s*([\d.e+]+)/g)]
    .map((match) => match.slice(1).map(Number));
  const start = silences[0]?.[0] <= 0.001 ? silences[0][1] : 0;
  const last = silences.at(-1);
  const end = last?.[1] >= duration - 0.002 ? last[0] : duration;
  if (!finite(duration) || end <= start) throw new Error('audio contains no audible signal at the trim threshold');

  const trim = `${layout},asetpts=PTS-STARTPTS,atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS`;
  const filter = `loudnorm=I=${target}:TP=${ceiling}:LRA=11`;
  const measured = async (inputs, prefix = '') => ffmpeg([
    '-af', prefix + filter + ':print_format=json', '-progress', 'pipe:1', '-f', 'null', '-',
  ], inputs);
  const initial = loudness((await measured(input, trim + ',')).stderr);
  if (initial.truePeak === null) throw new Error('audio contains no measurable peak');
  const shortCue = initial.lufs === null || initial.threshold === null;
  const normalize = shortCue
    ? `volume=${ceiling - 1 - initial.truePeak}dB`
    : `${filter}:linear=true:measured_I=${initial.lufs}:measured_TP=${initial.truePeak}` +
      `:measured_LRA=${initial.range}:measured_thresh=${initial.threshold}:offset=${initial.offset ?? 0}`;
  await ffmpeg(['-af', `${trim},${normalize}`, '-ar', '48000', '-c:a', 'pcm_s16le',
    '-map_metadata', '-1', '-y', output], input);

  const measuredOutput = await measured(audioInput(output, 'wav'));
  const actual = loudness(measuredOutput.stderr);
  if (actual.truePeak === null || actual.truePeak > ceiling + 0.3) {
    throw new Error('normalized audio exceeded the measured true-peak ceiling after resampling');
  }
  const wav = regularFile(output);
  return {
    parent: { duration, format },
    outputs: [{ filename: 'audio.wav', kind: 'audio', body: wav,
      size: pcmWave(wav).size,
      trim: { start, end, thresholdDb: threshold },
      loudness: { lufs: actual.lufs, truePeakDb: actual.truePeak, inputLufs: initial.lufs,
        targetLufs: target, ceilingDb: ceiling, mode: shortCue ? 'true-peak' : 'integrated' } }],
  };
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

function importRecipe(pkg, input, kind, grid) {
  let recipe = typeof input === 'string' ? JSON.parse(regularFile(path.resolve(input), 256 * 1024)) : input ?? {};
  if (!recipe || Array.isArray(recipe) || typeof recipe !== 'object') throw new Error('import recipe must be a JSON object');
  recipe = { ...recipe, ...(grid === undefined ? {} : { grid }) };
  if (kind === 'atlas' || kind === 'sprite') {
    const defaultArt = pkg.path('design', 'art-import.json');
    if (recipe.art === undefined && present(defaultArt)) {
      recipe.art = JSON.parse(regularFile(defaultArt, 256 * 1024));
    }
    if (recipe.art !== undefined && (!recipe.art || typeof recipe.art !== 'object' || Array.isArray(recipe.art))) {
      throw new Error('art recipe must be an art-kit configuration object');
    }
    if (recipe.swatches && !recipe.art) throw new Error('swatches require an art-kit configuration');
  }
  return stable(recipe);
}

const BUDGET_FIELDS = ['bytes', 'triangles', 'drawCalls', 'textureEdge', 'texturePixels',
  'decodedTextureBytes', 'joints', 'spritePixels', 'decodedAudioBytes'];

function platformBudgets(pkg, recipe) {
  const file = pkg.path('design', 'asset-budgets.json');
  const packageProfiles = present(file) ? JSON.parse(regularFile(file, 256 * 1024)) : undefined;
  const combined = Object.create(null);
  for (const profiles of [packageProfiles, recipe.budgets].filter((value) => value !== undefined)) {
    if (!object(profiles) || !Object.keys(profiles).length || !Object.entries(profiles).every(([name, limits]) =>
      slug(name) && object(limits) && Object.keys(limits).length && Object.entries(limits).every(([metric, value]) =>
        BUDGET_FIELDS.includes(metric) && Number.isSafeInteger(value) && value >= 0))) {
      throw new Error(`budgets need named platforms with nonnegative integer limits for ${BUDGET_FIELDS.join(', ')}`);
    }
    for (const [name, limits] of Object.entries(profiles)) {
      const current = combined[name] ??= {};
      for (const [metric, value] of Object.entries(limits)) current[metric] = Math.min(current[metric] ?? Infinity, value);
    }
  }
  return Object.keys(combined).length ? stable(combined) : null;
}

function auditBudgets({ outputs, metrics }, profiles) {
  const measured = { ...Object.fromEntries(BUDGET_FIELDS.map((field) => [field, 0])), ...metrics };
  for (const { body, kind, size } of outputs) {
    if (body.length > MAX_BYTES) throw new Error('asset import output exceeds the 64 MiB file limit');
    measured.bytes += body.length;
    if (kind === 'sprite') {
      measured.spritePixels += size.w * size.h;
      measured.decodedTextureBytes += size.w * size.h * 4;
      measured.textureEdge = Math.max(measured.textureEdge, size.w, size.h);
      measured.texturePixels += size.w * size.h;
    }
    if (kind === 'audio') measured.decodedAudioBytes += pcmWave(body).frames * size.channels * 4;
  }
  const violations = Object.entries(profiles ?? {}).flatMap(([platform, limits]) =>
    Object.entries(limits).filter(([field, max]) => measured[field] > max)
      .map(([field, max]) => `${platform} ${field}: measured ${measured[field]}, limit ${max}`));
  if (violations.length) throw new Error(`asset budget exceeded: ${violations.join('; ')}`);
  return { measured, profiles };
}

function modelDiagram(doc, bounds) {
  const project = ([x, y, z]) => [x - z, (x + z) * 0.45 - y * 1.4];
  const corners = Array.from({ length: 8 }, (_, index) => project([0, 1, 2].map((axis) =>
    bounds[index & (1 << axis) ? 'max' : 'min'][axis])));
  const low = [0, 1].map((i) => Math.min(...corners.map((point) => point[i])));
  const high = [0, 1].map((i) => Math.max(...corners.map((point) => point[i])));
  const scale = 162 / (Math.max(high[0] - low[0], high[1] - low[1]) || 1);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const primitives = [];
  for (const parent of scene.listChildren()) {
    parent.traverse((node) => {
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        if ([0, 1, 4].includes(primitive.getMode()) && primitive.getAttribute('POSITION')) {
          primitives.push({ primitive, matrix: node.getWorldMatrix() });
        }
      }
    });
  }
  const paths = [];
  const strideBudget = Math.max(1, Math.floor(1200 / Math.min(1200, primitives.length)));
  for (const { primitive, matrix: m } of primitives.slice(0, 1200)) {
    const positions = primitive.getAttribute('POSITION');
    const indices = primitive.getIndices();
    const size = { 0: 1, 1: 2, 4: 3 }[primitive.getMode()];
    const count = Math.floor((indices?.getCount() ?? positions.getCount()) / size);
    const step = Math.max(1, Math.ceil(count / strideBudget));
    const point = (i) => {
      const [x, y, z] = positions.getElement(indices ? indices.getScalar(i) : i, []);
      return project([
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      ]).map((v, j) => (96 + (v - (high[j] + low[j]) / 2) * scale).toFixed(2)).join(',');
    };
    for (let i = 0; i < count; i += step) {
      const pts = Array.from({ length: size }, (_, j) => point(i * size + j));
      paths.push(size === 1 ? 'M' + pts[0] + 'h1' : 'M' + pts.join('L') + (size === 3 ? 'Z' : ''));
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192">' +
    '<rect width="100%" height="100%" fill="#ede2cf"/>' +
    '<path fill="none" stroke="#805737" stroke-width="1.25" d="' + paths.join('') + '"/></svg>';
}

function previewSheet(manifest) {
  const entries = new Map(manifest.assets.map((entry) => [entry.path, entry]));
  const url = (entry) => '../../game/assets/' + entry.path.split('/').map(encodeURIComponent).join('/');
  const card = (entry) => {
    const href = escapeHTML(url(entry));
    let media = '', details = '';
    if (entry.kind === 'sprite') {
      const { w, h } = entry.size;
      const { x, y } = entry.pivot;
      media = `<div class="sprite"><img src="${href}" alt=""><i style="left:${x * 100 / w}%;top:${y * 100 / h}%"></i></div>`;
      details = `${w} × ${h} px · pivot (${x}, ${y})`;
    } else if (entry.kind === 'audio') {
      media = `<audio controls${entry.loop ? ' loop' : ''} preload="none" src="${href}"></audio>`;
      details = `${entry.size.duration.toFixed(3)} s · ${entry.loudness.lufs ?? '—'} LUFS · ${entry.loudness.truePeakDb} dBTP`;
      if (entry.loop) details += ` · loop · ${entry.loop.crossfadeSamples} sample blend`;
    } else if (entry.kind === 'model') {
      media = `<img class="model" src="${escapeHTML(url({ path: entry.thumbnail }))}" alt="Isometric mesh preview">`;
      details = `${entry.codec} · ${entry.names.join(', ') || 'unnamed model'}`;
    }
    return `<li>${media}<a href="${href}">${escapeHTML(path.posix.basename(entry.path))}</a><small>${entry.bytes.toLocaleString('en-US')} B${details ? ' · ' + escapeHTML(details) : ''}</small></li>`;
  };
  const sections = manifest.imports.map((item) => {
    const files = item.outputs.map((file) => entries.get(file)).filter(Boolean);
    const source = item.source;
    const labels = { 'textured.png': 'Textured views', 'clay.png': 'Clay views', 'skeleton.png': 'Skeleton poses and markers' };
    const images = (item.previews ?? []).map(({ file }) => {
      const title = escapeHTML(labels[file] ?? file);
      const src = `${encodeURIComponent(item.id)}/${encodeURIComponent(file)}`;
      return `<a href="${src}"><img class="sheet" src="${src}" alt="${title}" loading="lazy"></a>`;
    });
    const budgets = item.budgets?.profiles;
    const limits = budgets ? Object.entries(budgets).map(([platform, fields]) =>
      `${platform} · ${Object.entries(fields).map(([key, limit]) => `${key} ${item.budgets.measured[key]} / ${limit}`).join(' · ')}`).join('\n') : '';
    return `<section><h2>${escapeHTML(item.name)}</h2><p>${escapeHTML(source.author ?? source.provider ?? source.kind)} · ${escapeHTML(source.license)}</p>${limits ? `<pre>${escapeHTML(limits)}</pre>` : ''}<ul>${files.map(card).join('')}</ul>${images.join('')}</section>`;
  });
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Asset imports</title>
<style>
*{box-sizing:border-box}body{margin:2rem auto;max-width:70rem;padding:0 1.25rem;background:#f4eee3;color:#302820;font:16px/1.45 system-ui,sans-serif}
h1,h2,p{margin:.4rem 0}section{margin:2rem 0}ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));gap:.75rem}
li{display:grid;justify-items:start;align-content:start;gap:.35rem;padding:1rem;border:1px solid #d6c6b0;background:#fff9ed;min-width:0;overflow-wrap:anywhere}
.model{width:8rem;height:8rem}small{color:#625344}a{color:#6c451e}audio{width:100%;height:2rem}
.sheet{display:block;max-width:100%;height:auto;margin:.75rem 0;border-radius:4px}pre{white-space:pre-wrap;overflow-wrap:anywhere}
.sprite{position:relative;margin:.6rem;max-width:calc(100% - 1.2rem);background:repeating-conic-gradient(#daceba 0 25%,#ede2cf 0 50%) 0/12px 12px}
.sprite img{display:block;max-width:100%;height:auto}.sprite i{position:absolute;width:8px;height:8px;border:2px solid #b01834;border-radius:50%;transform:translate(-50%,-50%)}
</style>
<h1>Asset imports</h1>
${sections.join('\n')}
</html>\n`;
}

function lookupListedSource(pkg, file, entries, assetsDir) {
  const relative = path.relative(assetsDir, file);
  if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) return null;
  const parts = relative.split(path.sep);
  if (!parts.length || !present(pkg.path('game'))?.isDirectory() || !present(assetsDir)?.isDirectory()) {
    throw new Error('listed source needs a real game/assets directory');
  }
  let dir = assetsDir;
  for (const part of parts.slice(0, -1)) {
    dir = path.join(dir, part);
    if (!present(dir)?.isDirectory()) throw new Error('listed source cannot be reached through a symbolic link');
  }
  const listed = entries.find((row) => row.path === parts.join('/'));
  if (!listed?.source) throw new Error('source under game/assets must already have manifest provenance');
  return listed;
}

function readState(pkg) {
  const file = manifestPath(pkg);
  if (present(file) && !present(file).isFile()) throw new Error('asset manifest must be a regular file');
  const manifest = loadManifest(pkg) ?? { version: 1, assets: [] };
  // Older genre scaffolds wrote this empty ledger. Publish the versioned
  // ledger with the import, after the normal validation and staging succeed.
  if (Object.keys(manifest).length === 1 && Array.isArray(manifest.assets) && manifest.assets.length === 0) {
    return { version: 1, assets: [] };
  }
  if (manifest.version !== 1 || !Array.isArray(manifest.assets) ||
      (manifest.imports !== undefined && !Array.isArray(manifest.imports))) {
    throw new Error('asset import requires a version 1 manifest with an assets array');
  }
  return manifest;
}

function verifiedRepeat(pkg, manifest, id, preview) {
  const existing = manifest.imports?.find((item) => item.id === id);
  if (!existing) return null;
  for (const dir of [pkg.path('game', 'assets', 'imported'), pkg.path('game', 'assets', 'imported', id)]) {
    if (!present(dir)?.isDirectory()) throw new Error(`existing import directory has changed on disk: ${dir}`);
  }
  const entries = existing.outputs.map((file) => {
    const entry = manifest.assets.find((row) => row.path === file);
    if (!file.startsWith(`imported/${id}/`) || path.posix.basename(file) !== file.slice(`imported/${id}/`.length) ||
        !entry || !entry.sha256 || digest(regularFile(pkg.path('game', 'assets', file))) !== entry.sha256) {
      throw new Error(`existing import has changed on disk: ${file}`);
    }
    return entry;
  });
  if (!present(preview)?.isFile()) throw new Error('existing import preview is missing or is not a regular file');
  const views = path.join(path.dirname(preview), id);
  const previews = (existing.previews ?? []).map(({ file, sha256 }) => {
    if (!['textured.png', 'clay.png', 'skeleton.png'].includes(file) || !present(views)?.isDirectory() ||
        digest(regularFile(path.join(views, file))) !== sha256) {
      throw new Error(`existing import preview has changed on disk: ${file}`);
    }
    return path.join(views, file);
  });
  return { id, reused: true, entries, preview, ...(previews.length && { previews }), ...(existing.budgets && { budgets: existing.budgets }) };
}

function publish(pkg, work) {
  const { staging, assetsDir, preview, id, input, parent, outputs, views, budgets, source, options, listed } = work;
  ensureDirectory(pkg.path('game'));
  ensureDirectory(assetsDir);
  const lock = path.join(assetsDir, '.fetch-lock');
  let fd;
  try { fd = openSync(lock, 'wx'); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('asset manifest update already in progress; retry the import');
  }
  try {
    const manifest = readState(pkg);
    const repeated = verifiedRepeat(pkg, manifest, id, preview);
    if (repeated) return repeated;
    const currentSource = lookupListedSource(pkg, input, manifest.assets, assetsDir);
    if (JSON.stringify(currentSource) !== JSON.stringify(listed)) {
      throw new Error('source provenance changed during import; retry against the current manifest');
    }
    if (listed && digest(regularFile(input)) !== parent.sha256) throw new Error('listed source changed during import');
    if (options.fromGen) heroLineage(pkg, manifest.assets, options);
    const prefix = `imported/${id}/`;
    const entries = outputs.map(({ filename, body, parts, thumbnail, ...metadata }) => ({
      path: prefix + filename, ...metadata, bytes: body.length, sha256: digest(body), source, parentAsset: id,
      ...(parts ? { parts: prefix + parts, thumbnail: prefix + thumbnail } : {}),
      ...(options.fromGen
        ? options.anchor ? { anchor: true } : { derivedFrom: options.derivedFrom }
        : listed ? { derivedFrom: listed.path } : {}),
    }));
    const record = { ...parent, id, source, ...(listed ? { sourceAsset: listed.path } : {}),
      outputs: entries.map((entry) => entry.path), budgets,
      ...(views.length && { previews: views.map(({ file, body }) => ({ file, sha256: digest(body) })) }) };
    const next = { ...manifest, assets: [...manifest.assets, ...entries], imports: [...(manifest.imports ?? []), record] };
    if (manifest.assets.some((entry) => entry.path.toLowerCase().startsWith(prefix))) {
      throw new Error(`asset import already owns the output directory: ${prefix}`);
    }
    const manifestFile = manifestPath(pkg);
    const stagedManifest = path.join(staging, '.manifest');
    const stagedPreview = path.join(staging, '.preview');
    const backup = path.join(staging, '.previous-preview');
    writeFileSync(stagedManifest, json(next));
    writeFileSync(stagedPreview, previewSheet(next));
    const previousPreview = present(preview);
    if (previousPreview) {
      if (!previousPreview.isFile()) throw new Error('asset preview must be a regular file');
      linkSync(preview, backup);
    }
    const bundles = path.join(assetsDir, 'imported');
    ensureDirectory(bundles);
    const dir = path.join(bundles, id);
    const viewDir = path.join(path.dirname(preview), id);
    let madeViewDir = false;
    mkdirSync(dir); // No replacement, including unlisted files or symbolic links.
    try {
      for (const { filename, body } of outputs) writeFileSync(path.join(dir, filename), body, { flag: 'wx' });
      if (views.length) {
        mkdirSync(viewDir);
        madeViewDir = true;
        for (const { file, body } of views) writeFileSync(path.join(viewDir, file), body, { flag: 'wx' });
      }
      renameSync(stagedPreview, preview);
      try { renameSync(stagedManifest, manifestFile); } catch (error) {
        if (previousPreview) renameSync(backup, preview);
        else unlinkSync(preview);
        throw error;
      }
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      if (madeViewDir) rmSync(viewDir, { recursive: true, force: true });
      throw error;
    }
    return { id, reused: false, entries, preview, budgets,
      ...(views.length && { previews: views.map(({ file }) => path.join(viewDir, file)) }) };
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}

/**
 * Convert a local source into runtime assets. See harness/skills/ga-assets for recipes and provenance.
 * Identical input bytes, provenance and recipe reuse the owned bundle.
 */
export async function importAsset(pkg, options = {}) {
  if (!text(options.source)) throw new Error('asset import needs the path of a local source file');
  const input = path.resolve(options.source);
  const ext = path.extname(input).toLowerCase();
  const kind = options.kind ?? (Object.hasOwn(IMAGES, ext) ? options.grid ? 'atlas' : 'sprite' : ext === '.glb' ? 'model' :
    Object.hasOwn(AUDIO, ext) ? 'audio' : undefined);
  const raster = kind === 'atlas' || kind === 'sprite';
  if (!(raster && Object.hasOwn(IMAGES, ext)) && !(kind === 'model' && ext === '.glb') &&
      !(kind === 'audio' && Object.hasOwn(AUDIO, ext))) {
    throw new Error('expected a PNG/WebP atlas or sprite, GLB model, or supported audio file');
  }
  if (options.fromGen && !raster) throw new Error('--from-gen only accepts PNG or WebP images');
  const body = regularFile(input);
  if (raster) validateRaster(body, ext);
  const assetsDir = pkg.path('game', 'assets');
  if ((present(pkg.path('game')) && !present(pkg.path('game')).isDirectory()) ||
      (present(assetsDir) && !present(assetsDir).isDirectory())) {
    throw new Error('game and assets directories cannot be symbolic links');
  }
  const initial = readState(pkg);
  const listed = lookupListedSource(pkg, input, initial.assets, assetsDir);
  const listedHash = listed?.sha256 ?? listed?.source.sha256;
  if (listedHash && digest(body) !== listedHash) throw new Error('listed source asset has changed on disk');
  const source = provenance(pkg, options, listed);
  const recipe = importRecipe(pkg, options.recipe, kind, options.grid);
  const resources = kind === 'model' ? modelResources(input, recipe.resources ?? {}) : undefined;
  for (const [uri, bytes] of resources ?? []) {
    const resource = lookupListedSource(pkg, path.join(path.dirname(input), uri), initial.assets, assetsDir);
    if (resource && (resource.source.license !== source.license || resource.source.author !== source.author ||
        (resource.sha256 ?? resource.source.sha256 ?? digest(bytes)) !== digest(bytes))) {
      throw new Error(`listed GLB image must match its manifest source and model rights: ${uri}`);
    }
  }
  const profiles = platformBudgets(pkg, recipe);
  const basename = path.basename(input);
  const name = options.name ?? (path.basename(basename, path.extname(basename)).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'asset');
  if (!slug(name)) throw new Error('import name must be a safe lowercase slug');
  const parent = { name, kind, file: basename, bytes: body.length, sha256: digest(body), recipe,
    ...(raster && recipe.art ? { artKitSha256: digest(artKit) } : {}) };
  const id = `${name}-${digest(json(stable({
    version: kind === 'model' ? 2 : 1, parent, source, sourceAsset: listed?.path, anchor: !!options.anchor,
    derivedFrom: options.derivedFrom, ...(profiles && { profiles }),
  }))).slice(0, 16)}`;

  const qa = pkg.path('qa');
  const previewDir = path.join(qa, 'asset-import');
  const preview = path.join(previewDir, 'index.html');
  if (present(qa) && !present(qa).isDirectory() || present(previewDir) && !present(previewDir).isDirectory()) {
    throw new Error('asset preview directories cannot be symbolic links');
  }
  if (options.fromGen && !options.anchor) heroLineage(pkg, initial.assets, { ...options, kind });
  const repeat = verifiedRepeat(pkg, initial, id, preview);
  if (repeat) return repeat;
  if (options.fromGen && options.anchor) heroLineage(pkg, initial.assets, { ...options, kind });
  ensureDirectory(qa);
  ensureDirectory(previewDir);
  const staging = mkdtempSync(path.join(previewDir, '.stage-'));
  try {
    let converted;
    if (raster) converted = await importRaster(body, IMAGES[ext], kind, recipe);
    else if (kind === 'model') converted = await importModel(body, recipe, resources);
    else converted = await importAudio(staging, body, AUDIO[ext], recipe);
    const budgets = auditBudgets(converted, profiles);
    const views = converted.render ? await converted.render() : [];
    return publish(pkg, { staging, id, assetsDir, preview, parent: { ...parent, ...converted.parent },
      outputs: converted.outputs, views, budgets, source, options: { ...options, kind }, input, listed });
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
