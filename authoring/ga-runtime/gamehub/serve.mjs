import { createServer } from 'node:http';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { openPackageFile } from '../harness/cli/lib/runtime.mjs';
import { readCatalogConfig, registryAdmission } from '../harness/cli/lib/registry.mjs';
import { catalogModule, gameHeaders, hubHeaders, launch, localeConfig } from './policy.mjs';
import { buildCatalog as buildModCatalog } from '../harness/cli/lib/mod/catalog.mjs';
import { catalogCard, catalogData, catalogHistory, catalogSettings, discoverLaunch, launchGameHeaders,
  lobbyCatalogFallback } from './launch-catalog.mjs';

const harnessRoot = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const files = new Set(['hub.css', 'hub.mjs', 'strings.mjs', 'play.mjs', 'README.md', 'media.json']);
const types = new Map(Object.entries({
  '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.md': 'text/plain', '.txt': 'text/plain', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
}));
const passive = /\.(?:webp|png|jpe?g|gif|avif|mp4|webm|woff2|txt)$/i;
const splitPath = (file) => file.split('/');
async function regularJson(directory, relative) {
  const { handle } = await openPackageFile(directory, splitPath(relative));
  try {
    return JSON.parse(await handle.readFile('utf8'));
  } finally {
    await handle.close();
  }
}

function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server.address().port));
  });
}

function handler(host, get) {
  return async (req, res) => {
    if (req.headers.host !== `${host}:${req.socket.localPort}`) return res.writeHead(400).end();
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    try {
      const route = req.url.split('?')[0];
      if (!route.startsWith('/') || route.startsWith('//')) return res.writeHead(400).end();
      return await get(req, res, route);
    } catch {
      if (!res.headersSent && !res.destroyed) res.writeHead(404).end();
    }
  };
}

function json(req, res, data, headers) {
  res.writeHead(200, { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  return res.end(req.method === 'HEAD' ? undefined : JSON.stringify(data));
}

async function staticFile(req, res, directory, parts, headers) {
  const { file, handle, size } = await openPackageFile(directory, parts);
  try {
    const mime = types.get(path.extname(file).toLowerCase()) || 'application/octet-stream';
    let start = 0;
    let end = size - 1;
    const range = /^(audio|video)\//.test(mime) && req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      if (match[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end, Number(match[2]));
      } else {
        start = Math.max(0, size - Number(match[2]));
      }
      if (!Number.isSafeInteger(start) || start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    }
    res.writeHead(range ? 206 : 200, {
      ...headers,
      'Content-Type': mime,
      'Content-Length': Math.max(0, end - start + 1),
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    });
    if (req.method === 'HEAD' || !size) return res.end();
    await pipeline(handle.createReadStream({ start, end, autoClose: false }), res);
  } finally {
    await handle.close();
  }
}

export async function serveHub(port = 0, { root: workspace = process.cwd(), standaloneRoot, previewRegistry = 'registry.preview.json', env = process.env } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('usage: node gamehub/serve.mjs [port] [--root <workspace>]');
  const root = await realpath(workspace);
  const config = readCatalogConfig(root);
  const { meta, catalogFallback } = catalogSettings(env, config);
  const lobbyHeaders = hubHeaders(null, null, meta.stats);
  const { handle: lobbyFile } = await openPackageFile(harnessRoot, ['gamehub', 'index.html']);
  let lobby;
  try {
    lobby = lobbyCatalogFallback(await lobbyFile.readFile('utf8'), catalogFallback);
  } finally {
    await lobbyFile.close();
  }
  const previewFile = path.resolve(root, previewRegistry);
  if (path.basename(previewFile) === 'registry.json') throw new Error('use a separate registry file for previews');
  const previews = registryAdmission(path.dirname(previewFile), { name: path.basename(previewFile), preview: true });
  const community = registryAdmission(root, { standaloneRoot,
    evidenceRoot: process.env.GA_RELEASE_EVIDENCE_ROOT && path.resolve(process.env.GA_RELEASE_EVIDENCE_ROOT) });
  for (const problem of [...community.problems, ...previews.problems]) console.error(`Skipping listing: ${problem}`);
  const history = catalogHistory(root, community.entries.filter((entry) => entry?.id && entry.source));
  const accepted = community.accepted.map(({ entry }) => entry);
  const reserved = new Set(community.entries.map((entry) => entry?.id));
  const candidates = new Map();
  for (const { entry: game, directory, manifest } of previews.accepted) {
    if (!community.unreadable && !reserved.has(game.id)) candidates.set(game.id, { game, directory, manifest });
  }
  for (const { entry: game, directory } of community.accepted) candidates.set(game.id, { game, directory });
  const excluded = new Set([...reserved, ...previews.entries.map((entry) => entry?.id)]);
  const firstParty = community.unreadable ? [] :
    await discoverLaunch(root, { publicRelease: true, repo: meta.repo, history, config, excluded });
  for (const row of firstParty) {
    candidates.set(row.game.id, { ...row, launchGallery: true });
  }

  const catalog = new Map();
  const data = () => catalogData([...catalog.values()].map(({ card }) => card), meta, history);
  const hub = createServer(handler('localhost', async (req, res, route) => {
    if (route === '/') return res.writeHead(302, { Location: '/hub/' }).end();
    if (route === '/hub/' || route === '/hub/index.html') {
      res.writeHead(200, { ...lobbyHeaders, 'Content-Type': 'text/html', 'Content-Length': Buffer.byteLength(lobby) });
      return res.end(req.method === 'HEAD' ? undefined : lobby);
    }
    if (route === '/hub/catalog-data.mjs') {
      res.writeHead(200, { ...lobbyHeaders, 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : catalogModule(data().games));
    }
    if (route === '/hub/catalog.json' || route === '/hub/catalog-fallback.json') return json(req, res, data(), lobbyHeaders);
    if (route === '/registry.preview.json') return json(req, res, {
      version: 1, games: [...catalog.values()].map(({ game }) => game).filter((game) => game.preview === true),
    }, lobbyHeaders);
    if (route === '/registry.json') return json(req, res, { version: 1, games: accepted }, lobbyHeaders);
    if (route === '/hub/mods.json') return json(req, res, buildModCatalog().catalog, lobbyHeaders);
    const modFile = /^\/hub\/mod-downloads\/([a-z0-9-]+)\/(player\.zip)$/.exec(route);
    if (modFile) {
      const release = buildModCatalog().releaseDirs.find(({ id }) => id === modFile[1]);
      if (release) return staticFile(req, res, release.dir, [modFile[2]], lobbyHeaders);
    }
    const play = /^\/hub\/play\/([a-z0-9-]+)\/(launch\.json)?$/.exec(route);
    if (play && catalog.has(play[1])) {
      const { config, origin } = catalog.get(play[1]);
      if (!config) return res.writeHead(404).end();
      const headers = hubHeaders(origin, null, meta.stats);
      if (play[2]) return json(req, res, config, headers);
      return staticFile(req, res, harnessRoot, ['gamehub', 'play.html'], headers);
    }
    const entry = /^\/hub\/catalog\/([a-z0-9-]+)\/(.+)$/.exec(route);
    if (entry && catalog.has(entry[1])) {
      const { directory, publicFiles } = catalog.get(entry[1]);
      if (publicFiles.has(entry[2])) return staticFile(req, res, directory, splitPath(entry[2]), lobbyHeaders);
    }
    if (route === '/CONTRIBUTING.md' || route === '/hub/docs/COMMUNITY.md') {
      return staticFile(req, res, harnessRoot, splitPath(route.replace(/^\/hub\//, '/gamehub/').slice(1)), lobbyHeaders);
    }
    const hubFile = route.slice('/hub/'.length);
    if (route.startsWith('/hub/') && (files.has(hubFile) || (hubFile.startsWith('assets/') && passive.test(hubFile)))) {
      return staticFile(req, res, harnessRoot, ['gamehub', ...splitPath(hubFile)], lobbyHeaders);
    }
    return res.writeHead(404).end();
  }));

  const hubOrigin = `http://localhost:${await listen(hub, port)}`;
  const sources = [];
  try {
    for (const { game, directory, launchGallery, ...row } of candidates.values()) {
      if (launchGallery) {
        const { publicFiles, card, html, languages, table } = row;
        card.playable = Boolean(html.trim());
        if (!card.playable) {
          catalog.set(game.id, { game, card, directory, publicFiles });
          continue;
        }
        const origin = await serveGame(directory, launchGameHeaders(hubOrigin, html));
        catalog.set(game.id, { game, origin, config: launch(game, table, origin, languages, meta.stats), card, directory, publicFiles });
        continue;
      }
      const manifest = row.manifest ?? await regularJson(directory, 'ga.json');
      const publicFiles = new Set(['ga.json']);
      const cover = game.cover;
      if (typeof cover === 'string' && /^game\/assets\/.+\.(webp|png|jpe?g|avif)$/.test(cover)) publicFiles.add(cover);
      if (!game.preview) publicFiles.add(game.verification.report);
      const table = {};
      const languages = localeConfig(manifest);
      for (const [locale, file] of languages.files) {
        const data = await regularJson(directory, file).catch(() => null);
        if (!data) continue;
        table[locale] = data;
        publicFiles.add(file);
      }
      const origin = await serveGame(directory, gameHeaders(hubOrigin));
      const coverUrl = publicFiles.has(cover) ? `./catalog/${game.id}/${cover}` : null;
      catalog.set(game.id, {
        game, origin, config: launch(game, table, origin, languages, meta.stats),
        card: catalogCard(manifest, table, languages, {
          entry: game, registration: game.preview ? null : game, repo: meta.repo,
          updated: game.preview ? null : history.gameUpdated(game.id, game.source), cover: coverUrl, playable: true,
        }),
        directory, publicFiles,
      });
    }
    return {
      url: `${hubOrigin}/hub/`,
      count: sources.length,
      close: () => Promise.all([hub, ...sources].map((server) => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      }))),
    };
  } catch (error) {
    hub.close();
    for (const server of sources) server.close();
    throw error;
  }

  async function serveGame(directory, headers) {
    const server = createServer(handler('127.0.0.1', async (req, res, route) => {
      if (!route.startsWith('/game/')) return res.writeHead(404).end();
      return staticFile(req, res, directory, splitPath(route.slice(1)).map(decodeURIComponent), headers);
    }));
    const origin = `http://127.0.0.1:${await listen(server)}`;
    sources.push(server);
    return origin;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { root: { type: 'string' } },
  });
  if (positionals.length > 1) throw new Error('usage: node gamehub/serve.mjs [port] [--root <workspace>]');
  const hub = await serveHub(Number(positionals[0] ?? 0), values);
  console.log(hub.url);
  console.log(`${hub.count} isolated game origins`);
}
