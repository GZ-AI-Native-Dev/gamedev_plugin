import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync,
  rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { packagePath, readCatalogConfig, readRegistry, registryAdmission, registryShapeProblems } from '../harness/cli/lib/registry.mjs';
import { gameReady } from '../harness/cli/lib/runtime.mjs';
import { buildCatalog as buildModCatalog } from '../harness/cli/lib/mod/catalog.mjs';
import { fetchStandalone } from '../.github/verify-games.mjs';
import { GIF_BUDGET } from '../harness/cli/lib/pack-gif.mjs';
import { catalogModule, gameHeaders, hubHeaders, launch, localeConfig, safeHeaders } from './policy.mjs';
import { catalogCard, catalogData, catalogHistory, catalogSettings, discoverLaunch, launchGameHeaders,
  lobbyCatalogFallback } from './launch-catalog.mjs';

// Weather reads the landscape pixels to crop its painted rows. Keeping the
// other art as ordinary files avoids an unnecessary second copy in the ZIP.
const canvasReadbackImages = new Map([['weather', ['assets/art/landscape.png']]]);

const root = fileURLToPath(new URL('../', import.meta.url));
const [destination, source = root] = process.argv.slice(2);
if (!destination) throw new Error('usage: node gamehub/build.mjs <new-output-directory> [registry-root]');
const output = path.resolve(destination);
const input = realpathSync(source);
if (existsSync(output)) throw new Error('choose an unused output directory');

function publicOrigins() {
  const site = process.env.GA_HUB_ORIGIN;
  const domain = process.env.GA_GAME_DOMAIN;
  if (!site && !domain) return null;
  if (!site || !domain) throw new Error('Set both GA_HUB_ORIGIN and GA_GAME_DOMAIN for playable deployment');
  const url = new URL(site);
  if (url.protocol !== 'https:' || site !== url.origin || url.port ||
    !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(url.hostname) || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) {
    throw new Error('Set GA_HUB_ORIGIN to an HTTPS origin and GA_GAME_DOMAIN to a distinct DNS domain');
  }
  const [hubTld, hubLabel] = url.hostname.split('.').reverse();
  const [gameTld, gameLabel] = domain.split('.').reverse();
  if (hubTld === gameTld && hubLabel === gameLabel) throw new Error('Use separate sites for the Hub and games');
  return { site, domain };
}

const origins = publicOrigins();
const base = process.env.GA_HUB_SITE_URL || origins?.site;
const siteUrl = base ? new URL(base) : null;
if (siteUrl && (siteUrl.origin !== origins?.site || siteUrl.username || siteUrl.password || /[?#]/.test(base))) {
  throw new Error('GA_HUB_SITE_URL must be an HTTPS site base URL on GA_HUB_ORIGIN');
}
const hubUrl = siteUrl && new URL('hub/', siteUrl.href.replace(/\/?$/, '/')).href;
const config = readCatalogConfig(input);
const { meta, catalogFallback } = catalogSettings(process.env, config);
const embed = process.env.GA_AGX_ORIGIN;
if (embed) {
  const url = new URL(embed);
  if (url.protocol !== 'https:' || url.origin !== embed) throw new Error('Set GA_AGX_ORIGIN to an HTTPS origin');
}
const registry = readRegistry(input);
const shapeProblems = registryShapeProblems(registry);
if (shapeProblems.length) throw new Error(shapeProblems.join('\n'));
const history = catalogHistory(input, registry.games);
const tmp = path.join(root, '.ga-tmp');
mkdirSync(tmp, { recursive: true });
const standaloneRoot = mkdtempSync(path.join(tmp, 'hub-sources-'));
try {
  for (const entry of registry.games) {
    if (entry.source?.kind === 'standalone') fetchStandalone(entry, standaloneRoot);
  }
  const verified = registryAdmission(input, { standaloneRoot, registry,
    evidenceRoot: process.env.GA_RELEASE_EVIDENCE_ROOT && path.resolve(process.env.GA_RELEASE_EVIDENCE_ROOT) });
  if (!verified.ok) throw new Error(verified.problems.join('\n'));
  await build();
} finally {
  rmSync(standaloneRoot, { recursive: true, force: true });
}

function copy(from, to) {
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function documentPolicy(html, headers) {
  const csp = headers['Content-Security-Policy'].replace(/; frame-ancestors [^;]+/, '');
  return html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`);
}

function offlineData(gameDir, entry, { images, previous, insertBeforeScripts }) {
  const html = readFileSync(entry, 'utf8');
  const data = Object.create(null);
  const types = { '.json': 'application/json', '.ogg': 'audio/ogg' };
  const imageTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml' };
  const base = pathToFileURL(gameDir + path.sep).pathname;
  for (const file of readdirSync(gameDir, { recursive: true })) {
    const ext = path.extname(file).toLowerCase();
    const relative = file.split(path.sep).join('/');
    const embedImage = images === true || (Array.isArray(images) && images.includes(relative));
    const type = types[ext] || (embedImage && imageTypes[ext]);
    if (!type || !lstatSync(path.join(gameDir, file)).isFile()) continue;
    const url = pathToFileURL(path.join(gameDir, file));
    const name = url.pathname.slice(base.length);
    data[name] = [type, readFileSync(url).toString('base64')];
  }
  if (!Object.keys(data).length) return false;
  const script = path.join(gameDir, 'ga-offline-data.js');
  const src = path.relative(path.dirname(entry), script).split(path.sep).join('/');
  const tag = `<script src="${src}"></script>`;
  const updated = previous ? html : insertBeforeScripts(html, tag);
  if (!previous && (html === updated || existsSync(script))) return false;
  writeFileSync(script, `(() => {
  const data = ${JSON.stringify(data)};
  const base = new URL('.', document.currentScript.src).href;
  const lookup = (url) => {
    url.search = url.hash = '';
    const key = url.href.slice(base.length);
    if (url.href.startsWith(base) && Object.hasOwn(data, key)) return data[key];
  };
  const fetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, document.baseURI);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const match = method.toUpperCase() === 'GET' && lookup(url);
    if (!match) return fetch(input, init);
    const [type, bytes] = match;
    return new Response(Uint8Array.from(atob(bytes), (char) => char.charCodeAt(0)),
      { headers: { 'Content-Type': type } });
  };
  ${images ? `
  // Local file URLs taint a canvas. Use the identical image bytes via data:.
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(value) {
      const match = lookup(new URL(value, document.baseURI));
      src.set.call(this, match?.[0].startsWith('image/') ? 'data:' + match[0] + ';base64,' + match[1] : value);
    },
  });
  ` : ''}
})();\n`);
  if (!previous) writeFileSync(entry, updated);
  return true;
}

async function verifyDownload(browser, archive, extracted, entry, languages) {
  rmSync(extracted, { recursive: true, force: true });
  execFileSync('unzip', ['-q', archive, '-d', extracted]);
  const archiveBase = pathToFileURL(realpathSync(extracted) + path.sep).href;
  const index = new URL('index.html', archiveBase);
  const entryUrl = new URL(entry, archiveBase);
  const locales = [null, ...languages.locales.filter((locale) => locale !== languages.defaultLocale)];
  for (const locale of locales) {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', locale: locale ?? languages.defaultLocale });
    const errors = [];
    const failedRequests = [];
    let page;
    try {
      page = await context.newPage();
      page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol === 'file:' && !url.href.startsWith(archiveBase)) {
          errors.push('requested a local file outside the archive');
        }
      });
      page.on('requestfailed', (request) => failedRequests.push(request.url()));
      index.search = locale ? new URLSearchParams({ lang: locale }).toString() : '';
      await page.goto(index.href, { waitUntil: 'commit', timeout: 10000 });
      await page.waitForURL((url) => url.protocol === 'file:' && url.pathname === entryUrl.pathname,
        { timeout: 10000 });
      if (!errors.length && !failedRequests.length) {
        await page.waitForFunction(gameReady, null, { timeout: 10000 });
        await delay(250);
      }
    } catch (error) {
      errors.push(error.message.split('\n')[0]);
    } finally {
      page?.removeAllListeners();
      await context.close();
    }
    if (errors.length || failedRequests.length) {
      return {
        reason: `${locale ?? languages.defaultLocale}: ${(errors[0] ?? `failed request ${failedRequests[0]}`)
          .replaceAll(archiveBase, 'file://<archive>/').replace(/\s+/g, ' ')}`,
        localData: failedRequests.some((request) => {
          const url = new URL(request);
          return url.protocol === 'file:' && /\.(?:json|ogg)$/i.test(url.pathname);
        }) || errors.some((message) => /^Fetch API cannot load file:\/\/\S+\.(?:json|ogg)\b/i.test(message)),
        taintedCanvas: errors.some((message) => /canvas has been tainted by cross-origin data/i.test(message)),
      };
    }
  }
  return null;
}

async function writeDownload(browser, { entry, packageDir, gameRoot, languages, registration }, hub) {
  const folder = mkdtempSync(path.join(tmpdir(), 'ga-hub-download-'));
  try {
    const staged = path.join(folder, 'package');
    const game = path.join(staged, 'game');
    cpSync(path.join(gameRoot, 'game'), game, { recursive: true });
    const packageLicense = path.join(packageDir, registration?.license.file ?? 'LICENSE');
    const license = registration || lstatSync(packageLicense, { throwIfNoEntry: false })?.isFile() ?
      packageLicense : path.join(root, 'LICENSE');
    copy(license, path.join(staged, 'LICENSE'));
    const packageNotices = path.join(packageDir, 'THIRD_PARTY_NOTICES.md');
    const notices = lstatSync(packageNotices, { throwIfNoEntry: false })?.isFile() ? packageNotices :
      registration ? null : path.join(root, 'THIRD_PARTY_NOTICES.md');
    const items = ['game', 'index.html', 'README.txt', 'LICENSE'];
    if (notices) {
      copy(notices, path.join(staged, 'THIRD_PARTY_NOTICES.md'));
      items.push('THIRD_PARTY_NOTICES.md');
    }
    const noticeFiles = [notices && 'THIRD_PARTY_NOTICES.md', 'game/assets/manifest.json', 'game/']
      .filter((name) => name && existsSync(path.join(staged, name))).join(', ');
    writeFileSync(path.join(staged, 'README.txt'), `GameHub · ${entry.id}

Extract the entire ZIP. Double-click index.html to play in a desktop browser that supports the offline package.
See LICENSE and check ${noticeFiles} for asset credits and third-party notices.
Back to GameHub: ${hubUrl}

请完整解压 ZIP，再双击 index.html，用支持本地文件的桌面浏览器离线游玩。
许可证见 LICENSE。素材署名和第三方声明请查阅 ${noticeFiles}。
返回游戏大厅：${hubUrl}
`);
    writeFileSync(path.join(staged, 'index.html'), `<!doctype html>
<meta charset="utf-8">
<title>${entry.id} · GameHub</title>
<script>location.replace(${JSON.stringify(entry.entry)} + location.search + location.hash);</script>
`);

    const archive = path.join(folder, 'game.zip');
    const extracted = path.join(folder, 'extracted');
    const stagedEntry = path.join(staged, entry.entry);
    const { bundleOfflineScripts, insertBeforeScripts } = await import('./offline/scripts.mjs');
    let bundled;
    try {
      bundled = await bundleOfflineScripts(game, stagedEntry);
    } catch (error) {
      console.warn(`${entry.id}: download unavailable (offline bundling failed) ${error.message}`);
      return null;
    }
    const check = () => {
      rmSync(archive, { force: true });
      execFileSync('zip', ['-qr', archive, ...items], { cwd: staged });
      return verifyDownload(browser, archive, extracted, entry.entry, languages);
    };
    let failure = await check();
    let usesOfflineData = false;
    let usesOfflineImages = false;
    if (failure?.localData || failure?.taintedCanvas) {
      const images = canvasReadbackImages.get(entry.id) || failure.taintedCanvas;
      usesOfflineData = offlineData(game, stagedEntry, { images, insertBeforeScripts });
      usesOfflineImages = usesOfflineData && Boolean(images);
      if (usesOfflineData) failure = await check();
    }
    if (failure?.taintedCanvas && !usesOfflineImages) {
      usesOfflineImages = offlineData(game, stagedEntry, { images: true, previous: usesOfflineData, insertBeforeScripts });
      if (usesOfflineImages) {
        usesOfflineData = true;
        failure = await check();
      }
    }
    if (failure) {
      console.warn(`${entry.id}: download unavailable (offline check failed, ${statSync(archive).size} candidate bytes) ${failure.reason}`);
      return null;
    }
    const bytes = statSync(archive).size;
    const downloads = path.join(hub, 'downloads');
    mkdirSync(downloads, { recursive: true });
    copyFileSync(archive, path.join(downloads, `${entry.id}.zip`));
    const changes = [bundled && 'bundled modules', usesOfflineData && 'bundled local data',
      usesOfflineImages && 'embedded canvas images'].filter(Boolean);
    console.log(`${entry.id}: offline check passed (${[bytes + ' bytes', ...changes].join(', ')})`);
    return { url: `./downloads/${entry.id}.zip`, bytes };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function build() {
  const site = path.join(output, 'site');
  const hub = path.join(site, 'hub');
  mkdirSync(path.join(output, 'game-origins'), { recursive: true });
  const launcherHeaders = { '/hub/*': hubHeaders(null, null, meta.stats) };
  if (embed) {
    launcherHeaders['/hub/'] = hubHeaders(null, embed, meta.stats);
    launcherHeaders['/hub/index.html'] = launcherHeaders['/hub/'];
  }
  const games = [];
  const downloads = new Map();
  let launchCount = 0;
  let originCount = 0;
  const playPage = readFileSync(path.join(root, 'gamehub/play.html'), 'utf8');

  function writeLaunch(entry, table, languages, packageDir, headers, { filter, registration } = {}) {
    const gameRoot = path.join(output, 'game-origins', entry.id);
    cpSync(path.join(packageDir, 'game'), path.join(gameRoot, 'game'), {
      recursive: true, errorOnExist: true, force: false, filter,
    });
    const origin = `https://${entry.id}.${origins.domain}`;
    const route = `/hub/play/${entry.id}/`;
    const target = path.join(site, route);
    writeJson(path.join(target, 'launch.json'), launch(entry, table, origin, languages, meta.stats));
    const policy = hubHeaders(origin, null, meta.stats);
    writeFileSync(path.join(target, 'index.html'), documentPolicy(playPage, policy));
    launcherHeaders[route] = policy;
    launcherHeaders[route + 'index.html'] = policy;
    writeJson(path.join(output, 'response-headers', `${entry.id}.json`), { '/game/*': headers });
    downloads.set(entry.id, { entry, packageDir, gameRoot, languages, registration });
    originCount++;
  }

  for (const entry of registry.games) {
    const packageDir = packagePath(entry, entry.source.kind === 'standalone' ? standaloneRoot : input);
    const catalog = path.join(hub, 'catalog', entry.id);
    const manifest = JSON.parse(readFileSync(path.join(packageDir, 'ga.json'), 'utf8'));
    const languages = localeConfig(manifest);
    const table = {};
    for (const [lang, file] of languages.files) {
      if (existsSync(path.join(packageDir, file))) table[lang] = JSON.parse(readFileSync(path.join(packageDir, file), 'utf8'));
    }
    copy(path.join(packageDir, entry.cover), path.join(catalog, entry.cover));
    if (origins) writeLaunch(entry, table, languages, packageDir, gameHeaders(origins.site), { registration: entry });
    games.push(catalogCard(manifest, table, languages, {
      entry, registration: entry, repo: meta.repo, updated: history.gameUpdated(entry.id, entry.source),
      cover: `./catalog/${entry.id}/${entry.cover}`, playable: Boolean(origins),
    }));
  }

  for (const row of await discoverLaunch(input, { publicRelease: true, repo: meta.repo, history, config,
    excluded: new Set(registry.games.map(({ id }) => id)) })) {
    const { game, directory, card, table, languages, publicFiles, html } = row;
    if (games.some((entry) => entry.id === game.id)) continue;
    const catalog = path.join(hub, 'catalog', game.id);
    const optimized = new Map();
    for (const file of publicFiles) {
      if (/^store\/(?:keyart-|cover-).+\.(?:png|jpe?g)$/.test(file)) {
        const outputFile = file.replace(/\.(?:png|jpe?g)$/, '.webp');
        const target = path.join(catalog, outputFile);
        mkdirSync(path.dirname(target), { recursive: true });
        try {
          await sharp(path.join(directory, file)).resize({
            width: file.includes('3x4') ? 480 : 960, withoutEnlargement: true,
          }).webp({ quality: 83 }).toFile(target);
          optimized.set(`./catalog/${game.id}/${file}`, `./catalog/${game.id}/${outputFile}`);
        } catch (error) {
          console.warn(`${game.id}: could not optimize ${file}: ${error.message}`);
          copy(path.join(directory, file), path.join(catalog, file));
        }
      } else {
        const source = path.join(directory, file);
        if (file.startsWith('store/play.') && statSync(source).size > GIF_BUDGET) {
          card.clip = await smallerClip(source, catalog, game.id);
        } else {
          copy(source, path.join(catalog, file));
        }
      }
    }
    for (const covers of Object.values(card.covers)) {
      for (const cover of Object.values(covers)) {
        if (optimized.has(cover?.url)) cover.url = optimized.get(cover.url);
      }
    }
    card.playable = Boolean(origins && html.trim());
    if (card.playable) writeLaunch(game, table, languages, directory, launchGameHeaders(origins.site, html), {
      filter(file) {
        const info = lstatSync(file);
        return info.isDirectory() || info.isFile();
      },
    });
    games.push(card);
    launchCount++;
  }
  for (const file of ['gamehub/hub.css', 'gamehub/hub.mjs', 'gamehub/play.mjs', 'gamehub/strings.mjs',
    'gamehub/README.md', 'gamehub/assets/instrument-serif-latin-400-normal.woff2']) {
    copy(path.join(root, file), path.join(hub, file.slice('gamehub/'.length)));
  }
  const lobby = readFileSync(path.join(root, 'gamehub/index.html'), 'utf8');
  writeFileSync(path.join(hub, 'index.html'), documentPolicy(lobbyCatalogFallback(lobby, catalogFallback), launcherHeaders['/hub/*']));
  for (const { id } of games) {
    for (const file of ['cover.webp', 'preview.mp4']) {
      const asset = path.join('gamehub/assets', id, file);
      if (lstatSync(path.join(root, asset), { throwIfNoEntry: false })?.isFile()) {
        copy(path.join(root, asset), path.join(hub, asset.slice('gamehub/'.length)));
      }
    }
  }
  copy(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(site, 'THIRD_PARTY_NOTICES.md'));
  if (downloads.size) {
    const browser = await chromium.launch({ headless: true, timeout: 30000 });
    try {
      for (const card of games) {
        if (downloads.has(card.id)) card.download = await writeDownload(browser, downloads.get(card.id), hub);
      }
    } finally {
      await browser.close();
    }
  }
  const catalog = catalogData(games, meta, history);
  writeJson(path.join(hub, 'catalog.json'), catalog);
  writeJson(path.join(hub, 'catalog-fallback.json'), catalog);
  // Mods for games players already own: only releases whose in-game run passed carry a download.
  const mods = buildModCatalog();
  for (const problem of mods.problems) console.warn(`mod release skipped: ${problem}`);
  writeJson(path.join(hub, 'mods.json'), mods.catalog);
  for (const { id, dir } of mods.releaseDirs) {
    copy(path.join(dir, 'player.zip'), path.join(hub, 'mod-downloads', id, 'player.zip'));
  }
  writeFileSync(path.join(hub, 'catalog-data.mjs'), catalogModule(games));
  writeJson(path.join(site, 'registry.json'), registry);
  writeJson(path.join(output, 'response-headers', 'hub.json'), { '/*': safeHeaders, ...launcherHeaders });
  if (!origins) console.log('Gallery-only build. Set GA_HUB_ORIGIN and GA_GAME_DOMAIN to export playable packages.');
  console.log(`Built ${games.length} games under ${hub} (${launchCount} launch gallery games, ${originCount} configured play origins)`);
}

async function smallerClip(source, catalog, id) {
  try {
    for (const width of [640, 480, 360]) {
      const bytes = await sharp(source, { animated: true }).resize({ width, withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 }).toBuffer();
      if (bytes.length > GIF_BUDGET) continue;
      const target = path.join(catalog, 'store', 'play.webp');
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      return `./catalog/${id}/store/play.webp`;
    }
  } catch (error) {
    console.warn(`${id}: could not optimize gameplay preview: ${error.message}`);
    return null;
  }
  console.warn(`${id}: gameplay preview exceeds ${GIF_BUDGET} bytes at gallery sizes`);
  return null;
}
