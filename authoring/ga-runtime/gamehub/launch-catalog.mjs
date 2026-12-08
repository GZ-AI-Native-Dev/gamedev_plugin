import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { contributorProblems, readCatalogConfig } from '../harness/cli/lib/registry.mjs';
import { openPackageFile } from '../harness/cli/lib/runtime.mjs';
import { ruleSourceProblems } from '../harness/skills/ga-domain/rule-sources.mjs';
import { entryPattern, gameHeaders, listing, localeConfig, statsOrigin } from './policy.mjs';
import copy from './launch-copy.mjs';

const locales = ['en', 'zh-CN'];
const firstText = (...values) => values.find((value) => typeof value === 'string' && value.trim())?.trim();
const digest = (value) => `'sha256-${createHash('sha256').update(value).digest('base64')}'`;
const date = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
const newest = (...dates) => dates.filter(Boolean).sort().at(-1) ?? null;
const defaultCatalogFallback = './catalog-fallback.json';

function httpsUrl(value, variable) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !/[\\\s]/.test(value)) return url;
  } catch {}
  throw new Error(`${variable} must be an HTTPS URL without credentials`);
}

export function catalogSettings(env = process.env, config = {}) {
  const stats = statsOrigin(env.GA_HUB_STATS);
  const repoUrl = httpsUrl(env.GA_HUB_REPO || 'https://github.com/HKUDS/Game-Anything', 'GA_HUB_REPO');
  if (/[?#]/.test(repoUrl.href)) throw new Error('GA_HUB_REPO must be a repository URL without a query or fragment');
  const repo = repoUrl.href.replace(/\/$/, '');
  const fallback = env.GA_HUB_CATALOG_FALLBACK || defaultCatalogFallback;
  const catalogFallback = /^(?:\.\/|\/)(?!\/)[a-zA-Z0-9_./-]+\.json$/.test(fallback) &&
    !fallback.split('/').includes('..') ? fallback : httpsUrl(fallback, 'GA_HUB_CATALOG_FALLBACK').href;
  return { catalogFallback, meta: {
      featured: config.featured ?? null, name: 'GameHub', updated: null, repo, submit: `${repo}/blob/main/CONTRIBUTING.md`, stats } };
}

export function lobbyCatalogFallback(html, url) {
  const content = url.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  const meta = `<meta name="gamehub-catalog-fallback" content="${content}">`;
  const placeholder = /<meta name="gamehub-catalog-fallback" content="[^"]*">/;
  return placeholder.test(html) ? html.replace(placeholder, () => meta) : html.replace('</head>', () => `  ${meta}\n</head>`);
}

export function catalogHistory(root, registry = [], git = (...args) => {
  const result = spawnSync('git', ['-C', root, '--literal-pathspecs', ...args], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout.trim() : '';
}) {
  // A package or fixture nested in another repository is not its own catalog checkout.
  const inGit = git('rev-parse', '--show-toplevel') === root;
  const history = inGit ? git('log', '--first-parent', '--format=%cs %H', '--', 'registry.json') : '';
  const rows = history ? history.split('\n') : [];
  const registered = new Map();
  if (registry.length && rows.length) {
    let snapshot = registrySnapshot(rows[0]);
    const pending = new Set(registry.map(({ id }) => id).filter((id) => snapshot.has(id)));
    for (let index = 0; pending.size && index < rows.length; index++) {
      const previous = rows[index + 1] ? registrySnapshot(rows[index + 1]) : new Map();
      for (const id of pending) {
        if (isDeepStrictEqual(snapshot.get(id), previous.get(id))) continue;
        registered.set(id, date(rows[index].split(' ')[0]));
        pending.delete(id);
      }
      snapshot = previous;
    }
  }
  return {
    registryUpdated: date(rows[0]?.split(' ')[0]),
    gameUpdated(id, source) {
      const packageDate = inGit && source?.kind !== 'standalone' ?
        date(git('log', '-1', '--format=%cs', '--', source?.path ?? `games/${id}`)) : null;
      return newest(packageDate, registered.get(id));
    },
  };

  function registrySnapshot(line) {
    const sha = line.split(' ')[1];
    try {
      return new Map(JSON.parse(git('show', `${sha}:registry.json`)).games.map((entry) => [entry.id, entry]));
    } catch {
      return new Map();
    }
  }
}

export function catalogData(games, meta, history) {
  return { meta: { ...meta, updated: newest(history.registryUpdated, ...games.map(({ updated }) => updated)) }, games };
}

function credits(manifest, registration, repo) {
  if (registration) return registration.contributors;
  if (manifest.contributors === undefined) return [{ name: 'Game-Anything Team', url: repo }];
  const problems = contributorProblems(manifest.contributors);
  if (problems.length) throw new Error(problems.join('; '));
  return manifest.contributors;
}

function gameGenre(manifest, languages) {
  const genre = manifest.genre;
  if (typeof genre === 'string') {
    const locale = languages.locales.includes('en') ? 'en' : languages.defaultLocale;
    return firstText(genre) ? { [locale]: genre.trim() } : null;
  }
  const en = firstText(genre?.en);
  const zh = firstText(genre?.['zh-CN']);
  return en && zh ? { en, 'zh-CN': zh } : null;
}

export function catalogCard(manifest, table, languages, { entry = manifest, registration, repo, updated,
  cover = null, playable = false } = {}) {
  return {
    ...listing(entry, table, cover, languages),
    ...localCopy(manifest, table, registration),
    covers: Object.fromEntries(locales.map((locale) => [locale, {
      wide: cover ? { url: cover, titled: false } : null, portrait: null,
    }])),
    clip: null,
    documents: [],
    playable,
    download: null,
    contributors: credits(manifest, registration, repo),
    community: Boolean(registration),
    updated,
    genre: gameGenre(manifest, languages),
  };
}

async function read(directory, file) {
  const { handle } = await openPackageFile(directory, file.split('/'));
  try {
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

async function present(directory, file) {
  try {
    const { handle, size } = await openPackageFile(directory, file.split('/'));
    await handle.close();
    return size > 0;
  } catch {
    return false;
  }
}

async function media(directory, id, discovered) {
  async function pick(names) {
    for (const name of names) {
      const file = `store/${name}`;
      if (!await present(directory, file)) continue;
      discovered.add(file);
      return `./catalog/${id}/${file}`;
    }
    return null;
  }

  // Cards show the untitled key art and the page sets the title. Packed covers stay for store listings.
  async function cover(locale, ratio) {
    const art = await pick([`keyart-${ratio}.webp`, `keyart-${ratio}.png`, `keyart-${ratio}.jpg`]);
    return art ? { url: art, titled: false } : null;
  }

  const covers = Object.fromEntries(await Promise.all(locales.map(async (locale) => [locale, {
    wide: await cover(locale, '16x9'),
    portrait: await cover(locale, '3x4'),
  }])));
  return { covers, clip: await pick(['play.webp', 'play.gif']) };
}

function localCopy(manifest, table, registration) {
  const fallback = Object.hasOwn(copy, manifest.id) ? copy[manifest.id] : {};
  const domain = {};
  const pitch = {};
  for (const locale of locales) {
    const strings = table[locale];
    const localized = manifest.i18n?.copy?.[locale];
    const english = locale === 'en';
    domain[locale] = firstText(localized?.domain, manifest.domain?.[locale], strings?.domain,
      english ? manifest.domain : manifest.domainZh, english ? manifest.subject : fallback.domain,
      locale === (manifest.i18n?.default ?? 'en') ? registration?.domain ?? registration?.subject : undefined) ?? null;
    pitch[locale] = firstText(localized?.pitch, manifest.pitch?.[locale], manifest.tagline?.[locale],
      english ? manifest.pitch : manifest.pitchZh, english ? manifest.tagline : manifest.taglineZh,
      english ? manifest.subtitle : manifest.subtitleZh, strings?.pitch, strings?.['brief.pitch'],
      fallback.pitch?.[locale], strings?.subtitle, english ? manifest.knowledgeGoal : manifest.knowledgeGoalZh) ?? null;
  }
  return { domain, pitch };
}

async function launchPackage(directory, id, { publicRelease, warn, repo, history }) {
  const manifest = JSON.parse(await read(directory, 'ga.json'));
  if (manifest.id !== id || typeof manifest.entry !== 'string' || !entryPattern.test(manifest.entry)) {
    throw new Error('manifest ID or game entry does not match the launch package');
  }
  const html = await read(directory, manifest.entry).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  let contract = null;
  try {
    contract = JSON.parse(await read(directory, 'requirements.json'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const problems = ruleSourceProblems(contract, { publicRelease });
  if (problems.length) throw new Error(problems.join('; '));
  const languages = localeConfig(manifest);
  const table = {};
  for (const [locale, file] of languages.files) {
    const strings = await read(directory, file).then(JSON.parse).catch(() => null);
    if (strings) table[locale] = strings;
  }
  if (typeof manifest.titleZh === 'string' && !table['zh-CN']?.title && !table['zh-CN']?.ui?.title) {
    table['zh-CN'] = { ...table['zh-CN'], title: manifest.titleZh };
  }

  const publicFiles = new Set();
  const artwork = await media(directory, id, publicFiles);
  const documents = [];
  for (const [kind, candidates] of [
    ['environment', ['env-card.md']],
    ['run', ['run-card.md', 'runcard.md', 'RUN.md']],
  ]) {
    for (const file of candidates) {
      if (!await present(directory, file)) continue;
      publicFiles.add(file);
      documents.push({ kind, url: `./catalog/${id}/${file}` });
      break;
    }
  }
  if (!artwork.covers.en.wide && !artwork.covers['zh-CN'].wide) warn(`${id}: no landscape cover yet`);
  const card = { ...catalogCard(manifest, table, languages, { repo, updated: history.gameUpdated(id) }), ...artwork, documents };
  return { game: manifest, directory, card, table, languages, publicFiles, html };
}

export async function discoverLaunch(root, { publicRelease = false, warn = console.warn,
  repo = catalogSettings().meta.repo, history = catalogHistory(root), config = readCatalogConfig(root), excluded = new Set() } = {}) {
  const found = [];
  if (!config.firstParty.length) return found;
  const packageRoot = path.join(root, 'games');
  const packages = await lstat(packageRoot).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  if (!packages?.isDirectory()) {
    warn('Skipping first-party games: games/ must be a real directory');
    return found;
  }
  for (const id of [...config.firstParty].sort()) {
    if (excluded.has(id)) continue;
    const directory = path.join(packageRoot, id);
    const info = await lstat(directory).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    const store = info?.isDirectory() && await lstat(path.join(directory, 'store')).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!store?.isDirectory()) continue;
    try {
      found.push(await launchPackage(directory, id, { publicRelease, warn, repo, history }));
    } catch (error) {
      warn(`Skipping launch game ${id}: ${error.message}`);
    }
  }
  return found;
}

// First-party entry pages currently use import maps and a few literal style attributes.
export function launchGameHeaders(hubOrigin, html) {
  const headers = gameHeaders(hubOrigin);
  const maps = [...new Set([...html.matchAll(/<script\s+type=["']importmap["']\s*>([\s\S]*?)<\/script>/gi)]
    .map((match) => digest(match[1].replace(/\r\n?/g, '\n'))))];
  const styles = [...new Set([...html.matchAll(/\sstyle=(["'])([^<>&]*?)\1/g)].map((match) => digest(match[2])))];
  const csp = headers['Content-Security-Policy'];
  headers['Content-Security-Policy'] = csp.replace("script-src 'self';", `script-src 'self'${maps.length ? ' ' + maps.join(' ') : ''};`) +
    (styles.length ? `; style-src-attr 'unsafe-hashes' ${styles.join(' ')}` : '');
  return headers;
}
