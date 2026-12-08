import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { stageSiblings } from '../../../.github/verify-games.mjs';
import { catalogHistory } from '../../../gamehub/launch-catalog.mjs';
import { serveHub } from '../../../gamehub/serve.mjs';
import { playableIdentity } from '../lib/blind.mjs';
import { detachedEvidenceDigest, evidenceSet, packageDigest, portfolioPeers, verificationPlan } from '../lib/registry.mjs';

const buildScript = fileURLToPath(new URL('../../../gamehub/build.mjs', import.meta.url));
const catalogue = JSON.parse(readFileSync(new URL('./fixtures/diff-catalogue/manifests.json', import.meta.url))).original.catalogue;

function workspace(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'ga-hub-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('the isolated verifier discovers a staged first-party peer', (t) => {
  const root = workspace(t);
  const candidate = { id: 'candidate' };
  const peer = { id: 'first-party', catalogue };
  stageSiblings([
    { name: candidate.id, manifest: candidate },
    { name: peer.id, manifest: peer },
  ], candidate.id, root);

  const candidateRoot = path.join(root, 'games/.candidate');
  assert.ok(statSync(candidateRoot).isDirectory());
  assert.equal(existsSync(path.join(root, 'games', candidate.id)), false);
  assert.deepEqual(portfolioPeers({ root: candidateRoot, manifest: candidate }), [
    { name: peer.id, manifest: peer, dir: realpathSync(path.join(root, 'games', peer.id)) },
  ]);
});

function build(output, source, settings = {}) {
  return spawnSync(process.execPath, [buildScript, output, source], {
    encoding: 'utf8',
    env: { ...process.env, GA_AGX_ORIGIN: '', GA_HUB_ORIGIN: '', GA_HUB_SITE_URL: '', GA_GAME_DOMAIN: '', GA_HUB_STATS: '',
      GA_HUB_REPO: '', GA_HUB_CATALOG_FALLBACK: '', ...settings },
  });
}

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const catalog = async (out) => (await import(pathToFileURL(path.join(out, 'site/hub/catalog-data.mjs')))).catalog;
const connect = (csp) => csp.split('; ').find((rule) => rule.startsWith('connect-src '));

function addGame(root, { privateTable = false, gameFiles = {} } = {}) {
  const entry = {
    id: 'hub-fixture', title: 'Hub fixture', subject: 'Fishing', genre: 'Timing', engine: 'canvas',
    version: '1.0.0', entry: 'game/index.html', cover: 'game/assets/cover.png',
    source: { kind: 'in-repo', path: 'games/hub-fixture' }, contributors: [{ name: 'Test' }],
    license: { code: 'MIT', file: 'LICENSE' }, capabilities: ['timing'],
    verification: { report: 'qa/verification.json', level: 'auto' }, contentRating: 'everyone', original: true,
  };
  const dir = path.join(root, entry.source.path);
  const evidenceDir = path.join(root, '.ga-tmp', 'release-evidence', entry.id);
  function write(name, value) {
    const file = path.join(name.startsWith('qa/') ? evidenceDir : dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
  }
  const manifest = {
    ...entry, i18n: { locales: ['en', 'zh-CN'], default: 'en' }, catalogue,
    env: { capabilities: [{ id: 'timing' }] },
  };
  write('ga.json', manifest);
  write('game/index.html', '<!doctype html><title>Hub test fixture</title><button>Cast</button><script src="main.js"></script>');
  write('game/main.js', `fetch('i18n/' + (new URLSearchParams(location.search).get('lang') || 'en') + '.json')
    .then((response) => response.json()).then((data) => {
      window.__GA__ = { version: 1, state: () => data, step: () => {} };
    });`);
  write('game/i18n/en.json', { title: 'Hub fixture' });
  write('game/i18n/zh-CN.json', { ui: { title: '大厅测试' } });
  write('game/assets/cover.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a92sAAAAASUVORK5CYII=', 'base64'));
  write('game/assets/manifest.json', { assets: [{ path: 'cover.png', kind: 'background', source: { kind: 'made', license: 'CC0-1.0' } }] });
  for (const [file, contents] of Object.entries(gameFiles)) write(`game/${file}`, contents);
  write('LICENSE', 'Test fixture notice');
  if (privateTable) {
    write('design/private/table.json', { threshold: 72 });
    write('requirements.json', { ruleSources: [{
      id: 'owner-table', publisher: 'Owner', file: 'design/private/table.json',
      version: '3', summary: 'Case limits', scope: 'private',
    }] });
  }
  // Publication requires a current play-first decision (harness/cli/lib/registry.mjs).
  write('qa/acceptance.json', {
    version: 1, buildDigest: playableIdentity(dir, manifest).digest,
    grades: { stability: 'S', playability: 'A', visuals: 'B', interactionFeedback: 'A' },
    visualReview: { reviewer: 'visual-reviewer', verdict: 'pass' },
    ownerAcceptance: { owner: 'fixture-owner', verdict: 'pass' },
  });
  entry.digest = packageDigest(dir);
  const plan = verificationPlan(manifest, { portfolio: true });
  // Registry-shaped test data for integration, without a published game or a verification run.
  write(entry.verification.report, {
    version: 1, game: entry.id, gameVersion: entry.version, at: '2026-12-02T00:00:00Z',
    status: 'PASS', scope: 'full', profile: 'portfolio', level: 'auto', digest: entry.digest, buildDigest: playableIdentity(dir, manifest).digest,
    evidenceDigest: detachedEvidenceDigest(evidenceDir),
    evidenceSet: evidenceSet(plan, playableIdentity(dir, manifest).digest),
    suites: Object.fromEntries(plan.machineNames.map((gate) => [gate, { status: 'PASS' }])),
    community: { art: 'PASS', spec: 'PASS' },
  });
  writeFileSync(path.join(root, 'registry.json'), JSON.stringify({ version: 1, games: [entry] }));
}

const downloadOrigins = { GA_HUB_ORIGIN: 'https://hub.example.com', GA_GAME_DOMAIN: 'play.example.net' };

test('publishes a module graph with an import map, static JSON imports and top-level await', async (t) => {
  const root = workspace(t);
  const html = `<!doctype html><title>Module graph</title><button>Cast</button>
    <script defer src="boot.js"></script>
    <script type="importmap">{"imports":{"scene/":"./scene/"}}</script>
    <script type="module" src="scene/main.js"></script>`;
  addGame(root, { gameFiles: {
    'index.html': html,
    'boot.js': 'window.booted = true;',
    'scene/main.js': `import { marker } from 'scene/marker.js';
      import table from '../i18n/en.json' with { type: 'json' };
      export function title() { return 'Hub fixture'; }
      const { value } = await import('./late.js');
      if (!window.booted || marker !== table.title || value !== 42) throw new Error('incomplete module graph');
      window.__GA__ = { version: 1, state: () => value, step() {} };`,
    'scene/marker.js': `import { title } from './main.js'; export const marker = title();`,
    'scene/late.js': `const here = new URL('.', import.meta.url);
      if (!here.pathname.endsWith('/game/scene/')) throw new Error('module-relative URL changed');
      export const value = await Promise.resolve(42);`,
  } });
  const output = path.join(root, 'out');
  const result = build(output, root, downloadOrigins);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /hub-fixture: offline check passed \(\d+ bytes, bundled modules\)/);
  const [game] = await catalog(output);
  assert.ok(game.download);
  assert.equal(readFileSync(path.join(output, 'game-origins/hub-fixture/game/index.html'), 'utf8'), html);
});

test('publishes a classic boot script with a dynamic module import', async (t) => {
  const root = workspace(t);
  addGame(root, { gameFiles: {
    'index.html': '<!doctype html><script defer src="boot.js"></script><script defer src="prepare.js"></script>',
    'boot.js': `document.addEventListener('DOMContentLoaded', () => import('./main.js'));`,
    'prepare.js': 'window.prepared = true;',
    'main.js': `if (!window.prepared) throw new Error('classic boot ran too early');
      const value = await Promise.resolve(7);
      window.__GA__ = { version: 1, state: () => value, step() {} };`,
  } });
  const output = path.join(root, 'out');
  const result = build(output, root, downloadOrigins);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /hub-fixture: offline check passed \(\d+ bytes, bundled modules\)/);
  assert.ok((await catalog(output))[0].download);
});

test('publishes a canvas readback game that also fetches local JSON', async (t) => {
  const root = workspace(t);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWMwLDr5HwAEsAJsB+eA6wAAAABJRU5ErkJggg==';
  addGame(root, { gameFiles: {
    'assets/readback-image.png': Buffer.from(png, 'base64'),
    'assets/manifest.json': { assets: ['cover.png', 'readback-image.png'].map((path) => ({
      path, kind: 'background', source: { kind: 'made', license: 'CC0-1.0' },
    })) },
    'main.js': `(async () => {
      const data = await fetch('i18n/en.json').then((response) => response.json());
      const img = new Image();
      img.src = 'assets/readback-image.png?version=1';
      await img.decode();
      const canvas = document.createElement('canvas').getContext('2d');
      canvas.drawImage(img, 0, 0);
      const pixel = canvas.getImageData(0, 0, 1, 1).data;
      if (pixel.join(',') !== '49,114,201,255') throw new Error('wrong canvas pixels');
      window.__GA__ = { version: 1, state: () => data, step() {} };
    })();`,
  } });
  const output = path.join(root, 'out');
  const result = build(output, root, downloadOrigins);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /hub-fixture: offline check passed \(\d+ bytes, bundled local data, embedded canvas images\)/);
  assert.ok((await catalog(output))[0].download);
});

test('builds an embeddable empty lobby without games or a preview registry dependency', async (t) => {
  const root = workspace(t);
  const output = path.join(root, 'out');
  writeFileSync(path.join(root, 'registry.preview.json'), 'unreadable local preview data');
  const result = build(output, root, { GA_AGX_ORIGIN: 'https://agx.example.org' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(await catalog(output), []);
  const data = json(path.join(output, 'site/hub/catalog.json'));
  assert.deepEqual(data, {
    meta: {
      featured: null, name: 'GameHub', updated: null, repo: 'https://github.com/HKUDS/Game-Anything',
      submit: 'https://github.com/HKUDS/Game-Anything/blob/main/CONTRIBUTING.md', stats: null,
    },
    games: [],
  });
  assert.deepEqual(json(path.join(output, 'site/hub/catalog-fallback.json')), data);
  const html = readFileSync(path.join(output, 'site/hub/index.html'), 'utf8');
  assert.ok(html.includes(`id="guide-link" href="${data.meta.submit}"`));
  assert.ok(html.includes(`id="repo-link" href="${data.meta.repo}"`));
  assert.equal(existsSync(path.join(output, 'site/registry.preview.json')), false);
  const headers = json(path.join(output, 'response-headers/hub.json'));
  for (const route of ['/hub/', '/hub/index.html']) {
    assert.match(headers[route]['Content-Security-Policy'], /frame-ancestors https:\/\/agx\.example\.org; frame-src 'none'$/);
  }
  assert.match(headers['/hub/*']['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.equal(connect(headers['/hub/*']['Content-Security-Policy']), "connect-src 'self'");
});

test('builds a validated listing, cover and isolated launcher together', async (t) => {
  const root = workspace(t);
  addGame(root);
  const output = path.join(root, 'out');
  const settings = {
    GA_AGX_ORIGIN: 'https://agx.example.org', GA_HUB_ORIGIN: 'https://hub.example.com', GA_GAME_DOMAIN: 'play.example.net',
    GA_HUB_SITE_URL: 'https://hub.example.com/project',
    GA_HUB_STATS: 'https://stats.example.org', GA_HUB_REPO: 'https://github.com/example/ga-fork',
    GA_HUB_CATALOG_FALLBACK: 'https://stats.example.org/backup.json?a=one&b=two',
  };
  const gallery = path.join(root, 'gallery-only');
  const noOrigins = build(gallery, root);
  assert.equal(noOrigins.status, 0, noOrigins.stderr);
  assert.equal((await catalog(gallery))[0].playable, false);
  assert.equal(existsSync(path.join(gallery, 'site/hub/play/hub-fixture/launch.json')), false);
  const result = build(output, root, settings);
  assert.equal(result.status, 0, result.stderr);
  const [game] = await catalog(output);
  assert.deepEqual(game, {
    id: 'hub-fixture', titles: { en: 'Hub fixture', 'zh-CN': '大厅测试' }, defaultLocale: 'en',
    cover: './catalog/hub-fixture/game/assets/cover.png', preview: false,
    contributors: [{ name: 'Test' }], community: true, updated: null, genre: { en: 'Timing' },
    domain: { en: 'Fishing', 'zh-CN': null }, pitch: { en: null, 'zh-CN': null },
    clip: null, documents: [], playable: true,
    download: { url: './downloads/hub-fixture.zip', bytes: statSync(path.join(output, 'site/hub/downloads/hub-fixture.zip')).size },
    covers: Object.fromEntries(['en', 'zh-CN'].map((locale) => [locale, {
      wide: { url: './catalog/hub-fixture/game/assets/cover.png', titled: false }, portrait: null,
    }])),
  });
  const hub = path.join(output, 'site/hub');
  const archive = path.join(hub, game.download.url);
  const member = (file) => execFileSync('unzip', ['-p', archive, file], { encoding: 'utf8' });
  assert.match(result.stdout, /hub-fixture: offline check passed \(\d+ bytes, bundled local data\)/);
  assert.match(member('README.txt'), /https:\/\/hub\.example\.com\/project\/hub\//);
  assert.match(member('README.txt'), /双击 index\.html/);
  assert.match(member('index.html'), /game\/index\.html/);
  assert.match(member('game/index.html'), /ga-offline-data\.js/);
  assert.equal(member('LICENSE'), 'Test fixture notice');
  assert.doesNotMatch(execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }), /^qa\//m);
  const data = json(path.join(hub, 'catalog.json'));
  assert.deepEqual(data.games, [game]);
  assert.equal(data.meta.stats, settings.GA_HUB_STATS);
  assert.equal(data.meta.repo, settings.GA_HUB_REPO);
  assert.equal(data.meta.submit, settings.GA_HUB_REPO + '/blob/main/CONTRIBUTING.md');
  assert.match(readFileSync(path.join(hub, 'index.html'), 'utf8'), /<meta name="gamehub-catalog-fallback" content="https:\/\/stats\.example\.org\/backup\.json\?a=one&amp;b=two">/);
  assert.equal(existsSync(path.join(hub, game.cover)), true);
  assert.equal(existsSync(path.join(hub, 'catalog/hub-fixture/qa/verification.json')), false);
  assert.equal(existsSync(path.join(output, 'game-origins/hub-fixture/game/index.html')), true);
  assert.equal(json(path.join(hub, 'play/hub-fixture/launch.json')).entry, 'https://hub-fixture.play.example.net/game/index.html');
  assert.equal(json(path.join(hub, 'play/hub-fixture/launch.json')).stats, settings.GA_HUB_STATS);
  const headers = json(path.join(output, 'response-headers/hub.json'));
  assert.match(headers['/hub/play/hub-fixture/']['Content-Security-Policy'],
    /frame-ancestors 'none'; frame-src https:\/\/hub-fixture\.play\.example\.net$/);
  for (const route of ['/hub/*', '/hub/', '/hub/index.html', '/hub/play/hub-fixture/']) {
    assert.equal(connect(headers[route]['Content-Security-Policy']), "connect-src 'self' https://stats.example.org");
  }
  const gameHeaders = json(path.join(output, 'response-headers/hub-fixture.json'));
  assert.match(gameHeaders['/game/*']['Content-Security-Policy'], /frame-ancestors https:\/\/hub\.example\.com$/);
  assert.equal(connect(gameHeaders['/game/*']['Content-Security-Policy']), "connect-src 'self'");

  writeFileSync(path.join(root, 'games/hub-fixture/game/index.html'), 'Changed after recording evidence');
  const stale = build(path.join(root, 'stale'), root, settings);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /package digest mismatch/);
});

test('rejects stats paths, credentials, non-HTTPS URLs and policy tokens', async (t) => {
  const root = workspace(t);
  for (const value of ['https://stats.example.org/', 'http://stats.example.org', 'https://u@stats.example.org', 'https://stats.example.org;',
    "https://stats.example.org; connect-src *"]) {
    const result = build(path.join(root, 'out'), root, { GA_HUB_STATS: value });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /GA_HUB_STATS must be an HTTPS origin/);
  }
  await assert.rejects(serveHub(0, { root, env: { GA_HUB_STATS: 'https://stats.example.org/event' } }), /GA_HUB_STATS/);
});

test('dates each community row using its own Git history and preserves package dates', () => {
  const pond = { id: 'pond', title: 'Pond' };
  const lake = { id: 'lake', title: 'Lake' };
  const commits = [
    [lake, { ...pond, title: 'New Pond' }],
    [pond, lake],
    [lake],
  ];
  const git = (command, ...args) => {
    if (command === 'rev-parse') return '/repo';
    if (command === 'show') return JSON.stringify({ games: commits[Number(args[0].split(':')[0])] });
    if (args.includes('--first-parent')) return '2026-12-03 0\n2026-12-02 1\n2026-12-01 2';
    return args.at(-1) === 'games/lake' ? '2026-12-02' : '';
  };
  const history = catalogHistory('/repo', [pond, lake], git);
  assert.equal(history.gameUpdated('pond', { kind: 'standalone' }), '2026-12-03');
  assert.equal(history.gameUpdated('lake', { kind: 'standalone' }), '2026-12-01');
  assert.equal(history.gameUpdated('lake', { kind: 'in-repo', path: 'games/lake' }), '2026-12-02');
  assert.equal(history.gameUpdated('untracked'), null);
  assert.equal(catalogHistory('/scratch', [pond], git).gameUpdated('pond'), null);
});

test('trusted workspace serves arbitrary valid ID and all declared locales on an isolated origin', async (t) => {
  const root = workspace(t);
  const dir = path.join(root, 'prototypes', 'courtyard');
  mkdirSync(path.join(dir, 'game/i18n'), { recursive: true });
  const manifest = {
    id: 'courtyard', title: 'Courtyard', version: '1', entry: 'game/index.html',
    i18n: { locales: ['ar', 'en'], default: 'ar' },
  };
  writeFileSync(path.join(dir, 'ga.json'), JSON.stringify(manifest));
  writeFileSync(path.join(dir, 'game/index.html'), '<!doctype html><title>Courtyard</title>');
  writeFileSync(path.join(dir, 'game/i18n/ar.json'), JSON.stringify({ title: 'الفناء' }));
  writeFileSync(path.join(dir, 'game/i18n/en.json'), JSON.stringify({ title: 'Courtyard' }));
  symlinkSync(dir, path.join(root, 'symlink'));
  const record = { id: manifest.id, title: manifest.title, version: '1', entry: manifest.entry, preview: true };
  writeFileSync(path.join(root, 'registry.preview.json'), JSON.stringify({ version: 1, games: [
    { ...record, path: 'prototypes/courtyard' },
    { ...record, id: 'traversal', path: '../escape' },
    { ...record, id: 'loop', path: 'symlink' },
  ] }));
  const hub = await serveHub(0, { root });
  t.after(hub.close);
  const url = (route) => new URL(route, hub.url);
  assert.equal(hub.count, 1);
  const config = await fetch(url('play/courtyard/launch.json')).then((result) => result.json());
  assert.deepEqual(config.locales, ['ar', 'en']);
  assert.equal(config.defaultLocale, 'ar');
  assert.equal(config.titles.ar, 'الفناء');
  assert.equal((await fetch(url('catalog/courtyard/game/i18n/ar.json'))).status, 200);
  assert.equal((await fetch(url('play/traversal/launch.json'))).status, 404);
  assert.equal((await fetch(url('play/loop/launch.json'))).status, 404);
  const game = await fetch(config.entry);
  assert.equal(game.status, 200);
  assert.equal(new URL(config.entry).hostname, '127.0.0.1');
  assert.match(game.headers.get('content-security-policy'), /frame-ancestors http:\/\/localhost:/);
});

test('private source table blocks hub publication and stays out of its public registry', async (t) => {
  const root = workspace(t);
  addGame(root, { privateTable: true });
  const output = path.join(root, 'out');
  const result = build(output, root, { GA_HUB_ORIGIN: 'https://hub.example.com', GA_GAME_DOMAIN: 'play.example.net' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ruleSources\[0\] is private and cannot be distributed/);
  assert.ok(!existsSync(output));
  const hub = await serveHub(0, { root });
  t.after(hub.close);
  const registry = await fetch(new URL('/registry.json', hub.url)).then((res) => res.json());
  assert.deepEqual(registry.games, []);
});

test('ships launch packages, AI play guides and media, and withholds an erroring offline archive', async (t) => {
  const root = workspace(t);
  const write = (relative, contents) => {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, contents);
  };
  const manifest = {
    title: 'Showcase game', version: '1', entry: 'game/index.html',
    domain: { en: 'Evidence', 'zh-CN': '证据' },
    tagline: { en: 'Spot the clue.', 'zh-CN': '找出线索。' },
    i18n: { locales: ['en', 'zh-CN'], default: 'en' },
  };
  write('gamehub/catalog.config.json', JSON.stringify({ featured: 'objection',
    firstParty: ['objection', 'incoming', 'no-store', 'private-launch'] }));
  for (const id of ['objection', 'incoming', 'no-store', 'private-launch']) {
    write(`games/${id}/ga.json`, JSON.stringify({ ...manifest, id, ...(id === 'objection' ? {
      genre: { en: 'Reaction', 'zh-CN': '节奏' }, contributors: [{ name: 'Ada Lin', url: 'https://example.org/ada' }],
    } : {}) }));
    if (id !== 'incoming') write(`games/${id}/game/index.html`, '<!doctype html><script type="importmap">{}</script><script src="main.js"></script>');
    if (id !== 'no-store') mkdirSync(path.join(root, 'games', id, 'store'));
  }
  write('games/private-launch/requirements.json', JSON.stringify({ ruleSources: [
    { id: 'source', publisher: 'Owner', file: 'design/private.json', version: '1', summary: 'Private', scope: 'private' },
  ] }));
  write('games/objection/game/i18n/zh-CN.json', '{"title":"异议！"}');
  write('games/objection/game/main.js', `window.__GA__ = { version: 1, state: () => ({}), step: () => {} };
    console.error('offline fixture error');`);
  write('games/objection/store/hub-cover.en.webp', 'Packed cover fixture');
  write('games/objection/store/cover-3x4.zh-CN.webp', 'Packed portrait fixture');
  write('games/objection/store/keyart-16x9.webp', 'Untitled wide art fixture');
  write('games/objection/store/keyart-3x4.webp', 'Untitled portrait art fixture');
  write('games/objection/store/play.gif', 'GIF fixture');
  write('games/objection/store/play.webp', 'WebP fixture');
  write('games/objection/store/private.md', 'Must not be copied');
  write('games/objection/env-card.md', '# Environment');
  write('games/objection/RUN.md', '# Run');

  const output = path.join(root, 'out');
  const settings = { GA_HUB_ORIGIN: 'https://hub.example.com', GA_GAME_DOMAIN: 'play.example.net' };
  const result = build(output, root, settings);
  assert.equal(result.status, 0, result.stderr);
  const [incoming, objection] = await catalog(output);
  assert.deepEqual((await catalog(output)).map(({ id, playable }) => [id, playable]), [
    ['incoming', false], ['objection', true],
  ]);
  assert.equal(json(path.join(output, 'site/hub/catalog.json')).meta.featured, 'objection');
  assert.equal(incoming.download, null);
  assert.equal(objection.download, null);
  assert.match(result.stderr, /objection: download unavailable .*offline fixture error/);
  assert.equal(existsSync(path.join(output, 'site/hub/downloads/objection.zip')), false);
  assert.equal(incoming.clip, null);
  assert.equal(incoming.covers.en.wide, null);
  assert.equal(incoming.genre, null);
  assert.equal(incoming.updated, null);
  assert.deepEqual(incoming.contributors, [{ name: 'Game-Anything Team', url: 'https://github.com/HKUDS/Game-Anything' }]);
  assert.equal(objection.community, false);
  assert.deepEqual(objection.contributors, [{ name: 'Ada Lin', url: 'https://example.org/ada' }]);
  assert.deepEqual(objection.genre, { en: 'Reaction', 'zh-CN': '节奏' });
  assert.equal(objection.titles['zh-CN'], '异议！');
  assert.deepEqual(objection.domain, manifest.domain);
  assert.deepEqual(objection.pitch, manifest.tagline);
  // Displayed covers carry no title text: the untitled key art wins even when packed title covers exist.
  assert.deepEqual(objection.covers.en.wide, { url: './catalog/objection/store/keyart-16x9.webp', titled: false });
  assert.deepEqual(objection.covers['zh-CN'].portrait, { url: './catalog/objection/store/keyart-3x4.webp', titled: false });
  assert.equal(objection.clip, './catalog/objection/store/play.webp');
  assert.deepEqual(objection.documents.map(({ kind }) => kind), ['environment', 'run']);
  const site = path.join(output, 'site/hub');
  assert.equal(existsSync(path.join(site, 'catalog/objection/store/play.gif')), false);
  assert.equal(existsSync(path.join(site, 'catalog/objection/store/private.md')), false);
  for (const file of [objection.clip, objection.covers.en.wide.url, ...objection.documents.map(({ url }) => url)]) {
    assert.ok(existsSync(path.join(site, file)), file);
  }
  assert.match(json(path.join(output, 'response-headers/objection.json'))['/game/*']['Content-Security-Policy'],
    /script-src 'self' 'sha256-[^']+';/);

  const galleryOnly = path.join(root, 'gallery-only');
  const galleryResult = build(galleryOnly, root);
  assert.equal(galleryResult.status, 0, galleryResult.stderr);
  assert.equal((await catalog(galleryOnly)).find(({ id }) => id === 'objection').playable, false);

  for (const stats of [null, 'https://stats.example.org']) {
    const hub = await serveHub(0, { root, env: { GA_HUB_STATS: stats } });
    t.after(hub.close);
    const get = (part) => fetch(new URL(part, hub.url));
    const [page, launcher, response] = await Promise.all([get(''), get('play/objection/'), get('catalog.json')]);
    for (const res of [page, launcher, response]) {
      assert.equal(connect(res.headers.get('Content-Security-Policy')), stats ? `connect-src 'self' ${stats}` : "connect-src 'self'");
    }
    assert.match(await page.text(), /<meta name="gamehub-catalog-fallback" content="\.\/catalog-fallback\.json">/);
    const data = await response.json();
    assert.equal(data.meta.stats, stats);
    assert.deepEqual(data.games, [incoming, objection]);
    assert.deepEqual(await get('catalog-fallback.json').then((res) => res.json()), data);
    const config = await get('play/objection/launch.json').then((res) => res.json());
    assert.equal(config.id, 'objection');
    assert.equal(config.stats, stats);
    assert.equal(connect((await fetch(config.entry)).headers.get('Content-Security-Policy')), "connect-src 'self'");
    assert.equal((await get('play/incoming/launch.json')).status, 404);
    assert.equal(await get(objection.documents[0].url).then((res) => res.text()), '# Environment');
    assert.equal((await get('catalog/objection/store/private.md')).status, 404);
  }
});

test('a rejected community entry cannot fall through to a launch card or local preview', async (t) => {
  const root = workspace(t);
  addGame(root);
  const registryFile = path.join(root, 'registry.json');
  const registry = json(registryFile);
  const [entry] = registry.games;
  mkdirSync(path.join(root, 'gamehub'));
  mkdirSync(path.join(root, entry.source.path, 'store'));
  writeFileSync(path.join(root, 'gamehub/catalog.config.json'), JSON.stringify({ featured: entry.id, firstParty: [entry.id] }));
  writeFileSync(path.join(root, 'registry.preview.json'), JSON.stringify({ version: 1, games: [{
    id: entry.id, title: entry.title, entry: entry.entry, cover: entry.cover, version: entry.version,
    path: entry.source.path, preview: true,
  }] }));

  const output = path.join(root, 'gallery');
  const gallery = build(output, root);
  assert.equal(gallery.status, 0, gallery.stderr);
  const galleryJson = json(path.join(output, 'site/hub/catalog.json'));
  assert.deepEqual(galleryJson.games.map(({ id, community, playable }) => [id, community, playable]), [[entry.id, true, false]]);
  assert.match(gallery.stdout, /Gallery-only build/);
  const goodHub = await serveHub(0, { root });
  try {
    const accepted = await fetch(new URL('catalog.json', goodHub.url)).then((response) => response.json());
    assert.deepEqual(accepted.games.map(({ id, community, playable }) => [id, community, playable]), [[entry.id, true, true]]);
  } finally { await goodHub.close(); }

  entry.cover = 'game/assets/wrong.png';
  writeFileSync(registryFile, JSON.stringify(registry));
  const rejected = build(path.join(root, 'rejected'), root);
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /cover differs from ga.json/);
  const badHub = await serveHub(0, { root });
  try {
    const denied = await fetch(new URL('catalog.json', badHub.url)).then((response) => response.json());
    assert.deepEqual(denied.games, []);
    assert.equal((await fetch(new URL(`play/${entry.id}/launch.json`, badHub.url))).status, 404);
  } finally { await badHub.close(); }
});
