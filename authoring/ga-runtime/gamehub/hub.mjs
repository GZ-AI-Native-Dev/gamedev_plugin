import { element, lang, localized, setLanguage, t } from './strings.mjs';

setLanguage();
document.title = t.docTitle;
document.querySelector('meta[name="description"]').content = t.tagline;
for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t[node.dataset.copy];
document.querySelector('#brand-link').href = localized('./');

const byId = (id) => document.getElementById(id);
const narrow = matchMedia('(max-width: 640px)');
const hoverMotion = matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)');
const svgNS = 'http://www.w3.org/2000/svg';
const coverObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries, observer) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    target.src = target.dataset.src;
    delete target.dataset.src;
    observer.unobserve(target);
  }
}, { rootMargin: '380px 0px' }) : null;
const cards = [];
let stopActivePreview;
let stats = null;
let sortKey = 'picks';
let genreKey = null;

// ---------- small helpers ----------

const titleOf = (game) => game.titles?.[lang] ?? game.titles?.[game.defaultLocale] ?? game.id;
const localText = (value) => (typeof value === 'string' ? value : value?.[lang]) || '';

/** Allow same-origin relative URLs and absolute http(s) URLs only. */
function safeUrl(value, { external = false } = {}) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, location.href);
    if (url.protocol === 'https:') return url.href;
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol === 'http:' && (!external || url.origin === location.origin || loopback)) return url.href;
  } catch { /* fall through */ }
  return null;
}

function compact(n) {
  if (n < 1000) return String(n);
  const [unit, size] = n >= 1e6 ? ['M', 1e6] : ['K', 1e3];
  const value = n / size;
  return `${value >= 100 ? Math.round(value) : Number(value.toFixed(1))}${unit}`;
}

function megabytes(bytes) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  const mb = bytes / 1e6;
  return `${mb >= 10 ? Math.round(mb) : Number(mb.toFixed(1))} MB`;
}

const dateFormat = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const longDateFormat = new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
function dayOf(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}
function timeElement(value, format) {
  const date = dayOf(value);
  if (!date) return null;
  const node = element('time', format(date));
  node.dateTime = value;
  return node;
}
const shortDate = (date) => (date.getUTCFullYear() === new Date().getUTCFullYear() ? dateFormat : longDateFormat).format(date);

function icon(kind) {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon icon-${kind}`);
  const paths = {
    play: ['M4.5 2.8v10.4L13 8z'],
    ai: ['M5 4.5h6a2.5 2.5 0 0 1 2.5 2.5v3A2.5 2.5 0 0 1 11 12.5H5A2.5 2.5 0 0 1 2.5 10V7A2.5 2.5 0 0 1 5 4.5z',
      'M8 4.5V2.2', 'M6 8.2v.6', 'M10 8.2v.6'],
    download: ['M8 2.5v7.5', 'M4.8 7l3.2 3.2L11.2 7', 'M3 13h10'],
  }[kind];
  for (const d of paths) {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// ---------- preview clip (hover on desktop, toggle everywhere) ----------

function preview(media, url, title) {
  const button = element('button', null, 'preview-toggle');
  button.type = 'button';
  const label = element('span', t.preview, 'preview-label');
  button.append(label);
  const status = element('span', '', 'visually-hidden');
  status.setAttribute('role', 'status');
  const clip = element('img', null, 'motion-preview');
  clip.alt = '';
  clip.decoding = 'async';
  clip.hidden = true;
  let active = false;
  let pinned = false;

  function setLabel(showing) {
    label.textContent = showing ? t.stopPreview : t.preview;
    button.setAttribute('aria-label', `${showing ? t.stopPreviewLabel : t.preview} · ${title}`);
    button.setAttribute('aria-pressed', String(showing));
  }

  function stop() {
    pinned = active = false;
    if (stopActivePreview === stop) stopActivePreview = null;
    clip.hidden = true;
    clip.removeAttribute('src');
    media.classList.remove('previewing');
    setLabel(false);
  }

  function start() {
    if (active) return;
    stopActivePreview?.();
    stopActivePreview = stop;
    active = true;
    status.textContent = '';
    clip.src = url;
    media.classList.add('previewing');
    setLabel(true);
  }

  setLabel(false);
  clip.addEventListener('load', () => { if (active) clip.hidden = false; });
  clip.addEventListener('error', () => {
    if (!active) return;
    stop();
    status.textContent = t.previewError;
  });
  media.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse' && hoverMotion.matches) start();
  });
  media.addEventListener('pointerleave', () => { if (!pinned) stop(); });
  button.addEventListener('click', () => {
    if (active) stop();
    else {
      start();
      pinned = true;
    }
  });
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && active) stop();
  });
  media.append(clip, button, status);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') stopActivePreview?.();
});

// ---------- cover art ----------

function artwork(game, title, featured) {
  const covers = game.covers?.[lang] ?? game.covers?.[game.defaultLocale];
  const wide = covers?.wide ?? (game.cover ? { url: game.cover, titled: false } : null);
  const portrait = covers?.portrait;
  const media = element('div', null, 'game-media');
  const image = element('img', null, 'cover');
  image.alt = '';
  image.loading = featured ? 'eager' : 'lazy';
  image.decoding = 'async';
  if (featured) image.fetchPriority = 'high';
  const label = element('span', title, 'cover-title');
  label.setAttribute('aria-hidden', 'true');
  const update = () => {
    const preferred = !featured && narrow.matches && portrait ? portrait : wide ?? portrait;
    const src = safeUrl(preferred?.url);
    media.classList.toggle('portrait', Boolean(portrait) && preferred === portrait);
    if (src) {
      if (featured || !coverObserver || image.hasAttribute('src')) {
        image.src = src;
      } else {
        image.dataset.src = src;
        coverObserver.observe(image);
      }
    }
    image.hidden = !src;
    label.hidden = Boolean(src);
  };
  image.addEventListener('error', () => {
    image.hidden = true;
    label.hidden = false;
  });
  media.append(image, label);
  const clip = safeUrl(game.clip);
  if (clip) preview(media, clip, title);
  if (portrait && !featured) narrow.addEventListener('change', update);
  update();
  return media;
}

// ---------- card parts ----------

function byline(game) {
  const people = (Array.isArray(game.contributors) ? game.contributors : [])
    .filter((person) => typeof person?.name === 'string' && person.name.trim());
  if (!people.length) return null;
  const line = element('p', null, 'byline');
  const first = people[0].name.trim();
  const avatar = element('span', [...first][0].toUpperCase(), `avatar tone-${[...first].reduce((sum, ch) => sum + ch.codePointAt(0), 0) % 5}`);
  avatar.setAttribute('aria-hidden', 'true');
  const names = element('span', null, 'names');
  names.append(element('span', `${t.by} `, 'by'));
  const shown = people.slice(0, 2);
  shown.forEach((person, index) => {
    if (index) names.append(t.and);
    const url = safeUrl(person.url, { external: true });
    const name = element(url ? 'a' : 'span', person.name.trim(), 'person');
    if (url) {
      name.href = url;
      name.target = '_blank';
      name.rel = 'noopener noreferrer';
    }
    names.append(name);
  });
  if (people.length > shown.length) names.append(t.more(people.length - shown.length));
  line.append(avatar, names);
  return line;
}

function kicker(game) {
  const row = element('p', null, 'kicker');
  if (game.community === true) row.append(element('span', t.community, 'badge community'));
  const genre = localText(game.genre);
  if (genre) row.append(element('span', genre, 'genre'));
  const domain = localText(game.domain);
  if (domain) {
    const short = domain.split(/:\s|：|\s\(/u, 1)[0];
    const node = element('span', short, 'domain');
    node.title = domain;
    row.append(node);
  }
  return row.childNodes.length ? row : null;
}

function countLine() {
  const line = element('ul', null, 'counts');
  line.hidden = true;
  return line;
}

function fillCounts(line, id) {
  line.replaceChildren();
  const entry = stats?.games?.[id];
  for (const [key, kind, words] of [['plays', 'play', t.plays], ['agentRuns', 'ai', t.runs], ['downloads', 'download', t.downloads]]) {
    const n = Number(entry?.[key]);
    if (!Number.isFinite(n) || n <= 0) continue;
    const item = element('li', null, `count count-${kind}`);
    item.append(icon(kind), words(compact(Math.round(n))));
    line.append(item);
  }
  line.hidden = !line.childNodes.length;
}

function actions(game, title, featured) {
  const row = element('div', null, 'actions');
  const playable = game.playable !== false;
  const play = element(playable ? 'a' : 'span', null, 'button primary play');
  if (playable) {
    play.append(icon('play'), t.play);
    play.href = localized(`./play/${encodeURIComponent(game.id)}/`, Object.hasOwn(game.titles ?? {}, lang) ? lang : game.defaultLocale);
    play.target = '_blank';
    play.rel = 'noopener noreferrer';
    play.setAttribute('aria-label', t.open(title));
  } else {
    play.textContent = t.playUnavailable;
    play.classList.add('unavailable');
  }
  row.append(play);

  const download = game.download && safeUrl(game.download.url);
  if (download) {
    const link = element('a', null, 'button quiet download');
    const bytes = Number(game.download.bytes);
    const size = Number.isFinite(bytes) && bytes > 0 ? megabytes(bytes) : null;
    link.append(icon('download'), element('span', t.download, 'download-word'));
    if (size) link.append(element('span', size, 'size'));
    link.href = download;
    link.setAttribute('download', '');
    link.setAttribute('aria-label', size ? t.downloadLabel(title, size) : `${t.download} · ${title}`);
    link.addEventListener('click', () => {
      const base = data?.meta?.stats;
      if (typeof base !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.id)) return;
      try {
        const origin = new URL(base);
        if (origin.protocol !== 'https:' || origin.origin !== base) return;
        void fetch(new URL('/event', origin), {
          method: 'POST', body: JSON.stringify({ game: game.id, kind: 'download' }),
          credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
          keepalive: true, signal: AbortSignal.timeout(1500),
        }).catch(() => {});
      } catch {}
    });
    row.append(link);
  }

  if (featured) {
    const doc = game.documents?.find(({ kind }) => kind === 'environment') ?? game.documents?.[0];
    const url = safeUrl(doc?.url);
    if (url) {
      const link = element('a', null, 'text-link ai-link');
      link.append(icon('ai'), t.agentLink);
      link.href = url;
      row.append(link);
    }
  }
  return row;
}

function card(game, featured = false) {
  const title = titleOf(game);
  const article = element('article', null, featured ? 'game featured' : 'game');
  article.dataset.game = game.id;
  const info = element('div', null, 'game-info');
  const heading = element(featured ? 'h2' : 'h3', title, 'game-title');
  heading.lang = Object.hasOwn(game.titles ?? {}, lang) ? lang : game.defaultLocale ?? lang;
  const top = kicker(game);
  if (top) info.append(top);
  info.append(heading);
  const pitch = localText(game.pitch);
  if (pitch) info.append(element('p', pitch, 'pitch'));
  if (game.preview) info.append(element('p', t.local, 'local-preview'));

  const meta = element('div', null, 'meta');
  const credit = byline(game);
  if (credit) meta.append(credit);
  const updated = timeElement(game.updated, (date) => t.updated(shortDate(date)));
  if (updated) {
    updated.className = 'updated';
    meta.append(updated);
  }
  if (meta.childNodes.length) info.append(meta);
  const counts = countLine();
  info.append(counts, actions(game, title, featured));

  article.append(artwork(game, title, featured), info);
  cards.push({ game, article, counts, featured });
  return article;
}

// ---------- shelf: sorting and genre filter ----------

const collator = new Intl.Collator(lang);
const sorters = {
  picks: () => 0,
  plays: (a, b) => (stats?.games?.[b.id]?.plays ?? 0) - (stats?.games?.[a.id]?.plays ?? 0),
  updated: (a, b) => String(b.updated ?? '').localeCompare(String(a.updated ?? '')),
  title: (a, b) => collator.compare(titleOf(a), titleOf(b)),
};

function pressedGroup(container, items, current, onPick) {
  container.replaceChildren(...items.map(([key, text]) => {
    const button = element('button', text, 'chip');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(key === current));
    button.addEventListener('click', () => {
      for (const other of container.children) other.setAttribute('aria-pressed', String(other === button));
      onPick(key);
    });
    return button;
  }));
}

function renderShelf(games) {
  const grid = byId('catalog');
  const order = games.map((game, index) => ({ game, index }))
    .sort((a, b) => sorters[sortKey](a.game, b.game) || a.index - b.index)
    .map(({ game }) => game);
  const shelfCards = cards.filter(({ featured }) => !featured);
  let shown = 0;
  for (const game of order) {
    const entry = shelfCards.find((item) => item.game === game);
    const visible = !genreKey || localText(game.genre) === genreKey;
    entry.article.hidden = !visible;
    if (visible) shown++;
    grid.append(entry.article);
  }
  byId('game-count').textContent = shown === games.length ? t.count(games.length) : t.filtered(shown, games.length);
}

function setupShelf(games) {
  const renderSorts = () => {
    const keys = ['picks', ...(stats ? ['plays'] : []), 'updated', 'title'];
    if (!keys.includes(sortKey)) sortKey = 'picks';
    pressedGroup(byId('sorter'), keys.map((key) => [key, t.sorts[key]]), sortKey, (key) => {
      sortKey = key;
      renderShelf(games);
    });
  };
  byId('sorter').setAttribute('aria-label', t.sortLabel);
  renderSorts();

  const tally = new Map();
  for (const game of games) {
    const genre = localText(game.genre);
    if (genre) tally.set(genre, (tally.get(genre) ?? 0) + 1);
  }
  const shared = [...tally].filter(([, n]) => n > 1).map(([genre]) => genre);
  if (shared.length) {
    const filter = byId('genre-filter');
    filter.setAttribute('aria-label', t.filterLabel);
    pressedGroup(filter, [[null, t.allGenres], ...shared.map((genre) => [genre, genre])], null, (key) => {
      genreKey = key;
      renderShelf(games);
    });
    filter.hidden = false;
  }
  byId('shelf-tools').hidden = games.length < 2;
  renderShelf(games);
  return renderSorts;
}

// ---------- site numbers ----------

function siteStats(games) {
  const list = byId('site-stats');
  list.setAttribute('aria-label', t.siteStats);
  const makers = new Set(games.flatMap((game) => (Array.isArray(game.contributors) ? game.contributors : [])
    .map((person) => (person?.url || person?.name || '').toLowerCase()).filter(Boolean)));
  const rows = [[games.length, t.statGames(games.length)]];
  if (makers.size) rows.push([makers.size, t.statMakers(makers.size)]);
  for (const [key, label] of [['plays', t.statPlays], ['agentRuns', t.statRuns], ['downloads', t.statDownloads]]) {
    const n = Number(stats?.totals?.[key]);
    if (Number.isFinite(n) && n > 0) rows.push([compact(Math.round(n)), label]);
  }
  list.replaceChildren(...rows.map(([value, label]) => {
    const group = element('div', null, 'stat');
    group.append(element('dt', label), element('dd', String(value)));
    return group;
  }));
  list.hidden = !games.length;
}

// ---------- AI players section ----------

function aiSection(games) {
  const documented = games.filter((game) => game.documents?.some(({ url }) => safeUrl(url)));
  if (!documented.length) return;
  const list = byId('ai-list');
  list.replaceChildren(...documented.map((game) => {
    const title = titleOf(game);
    const item = element('li', null, 'ai-item');
    item.dataset.game = game.id;
    const name = element('span', null, 'ai-name');
    const runs = element('span', null, 'ai-runs');
    name.append(element('span', title, 'ai-title'), runs);
    runs.hidden = true;
    const links = element('span', null, 'ai-links');
    for (const { kind, url } of game.documents) {
      const href = safeUrl(url);
      if (!href || !t[kind]) continue;
      const link = element('a', t[kind]);
      link.href = href;
      link.setAttribute('aria-label', `${title} · ${t[kind]}`);
      links.append(link);
    }
    item.append(name, links);
    return item;
  }));
  byId('ai').hidden = byId('ai-nav').hidden = false;
}

function fillAiRuns() {
  for (const item of byId('ai-list').children) {
    const runs = item.querySelector('.ai-runs');
    const n = Number(stats?.games?.[item.dataset.game]?.agentRuns);
    runs.replaceChildren();
    if (Number.isFinite(n) && n > 0) runs.append(icon('ai'), t.runs(compact(Math.round(n))));
    runs.hidden = !runs.childNodes.length;
  }
}

// ---------- data ----------

async function fetchJson(url, timeout = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-cache', credentials: 'omit' });
    if (!response.ok) throw new Error(`${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadCatalog() {
  const fallback = safeUrl(document.querySelector('meta[name="gamehub-catalog-fallback"]')?.content);
  for (const url of ['./catalog.json', fallback].filter(Boolean)) {
    try {
      const data = await fetchJson(url);
      if (Array.isArray(data?.games)) return { meta: data.meta ?? {}, games: data.games };
    } catch { /* try the next source */ }
  }
  try {
    // Builds made before catalog.json existed only ship the baked module.
    const { catalog } = await import('./catalog-data.mjs');
    if (Array.isArray(catalog)) return { meta: {}, games: catalog };
  } catch { /* no catalog at all */ }
  return null;
}

async function loadStats(base) {
  const origin = safeUrl(base, { external: true });
  if (!origin) return null;
  try {
    const data = await fetchJson(`${origin.replace(/\/+$/, '')}/stats`, 5000);
    const totals = data?.totals ?? {};
    const any = ['plays', 'agentRuns', 'downloads'].some((key) => Number(totals[key]) > 0) ||
      Object.values(data?.games ?? {}).some((row) => ['plays', 'agentRuns', 'downloads'].some((key) => Number(row?.[key]) > 0));
    return any ? data : null;
  } catch {
    return null;
  }
}

function applyMeta(meta) {
  if (typeof meta.name === 'string' && meta.name.trim()) {
    byId('brand-name').textContent = meta.name.trim();
    document.querySelector('.seal').textContent = [...meta.name.trim()][0].toUpperCase();
  }
  const submit = safeUrl(meta.submit, { external: true });
  if (submit) byId('guide-link').href = submit;
  const repo = safeUrl(meta.repo, { external: true });
  if (repo) byId('repo-link').href = repo;
  const updated = timeElement(meta.updated, (date) => t.catalogUpdated(longDateFormat.format(date)));
  if (updated) byId('catalog-updated').replaceChildren(updated);
}

byId('submission-checks').append(...t.checks.map((check) => element('li', check)));
byId('steps').append(...t.steps.map(([head, body]) => {
  const item = element('li');
  item.append(element('strong', head), element('span', body));
  return item;
}));

const data = await loadCatalog();
const status = byId('status');
if (!data) {
  status.textContent = t.loadError;
  status.classList.add('error');
} else {
  applyMeta(data.meta);
  const games = data.games.filter((game) => typeof game?.id === 'string' && game.titles);
  siteStats(games);
  if (!games.length) {
    status.textContent = t.empty;
  } else {
    status.hidden = true;
    const featured = games.find(({ id }) => id === data.meta?.featured) ?? null;
    if (featured) {
      byId('feature').append(card(featured, true));
      byId('spotlight').hidden = false;
    }
    byId('catalog').append(...games.map((game) => card(game)));
    byId('catalog').hidden = false;
    const renderSorts = setupShelf(games);
    aiSection(games);

    stats = await loadStats(data.meta.stats);
    if (stats) {
      for (const { game, counts } of cards) fillCounts(counts, game.id);
      siteStats(games);
      renderSorts();
      fillAiRuns();
    }
  }
}
