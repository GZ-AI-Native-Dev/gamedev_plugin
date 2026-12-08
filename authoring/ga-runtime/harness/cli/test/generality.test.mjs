import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { copySuite } from '../lib/copy.mjs';
import { i18nSuite } from '../lib/i18n.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));

async function fixture(t, { locale = 'en', i18n = { locales: [locale], default: locale }, ...options } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'ga-generality-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL('fixtures/firstlook-clear/', import.meta.url), root, { recursive: true });
  const config = path.join(root, 'ga.json'), entry = path.join(root, 'game/index.html');
  const manifest = { ...JSON.parse(await readFile(config, 'utf8')), ...options,
    i18n: i18n === null ? undefined : i18n };
  const source = await readFile(entry, 'utf8');
  await writeFile(entry, source.replace('lang="zh-CN"', `lang="${locale}"`)
    .replace('<title>Canal fixture</title>', '<title>Canal fixture</title><link rel="icon" href="data:,">')
    .replace('version: 1, legalActions:', 'version: 1, progress: () => beat / 2, legalActions:')
    .replace("new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh-CN'", JSON.stringify(locale)));
  const save = () => writeFile(config, JSON.stringify(manifest));
  await save();
  return { root, entry, manifest, save };
}

async function verify(root, only, ...args) {
  const result = await exec(process.execPath, [cli, 'verify', root, '--only', only, '--json', ...args])
    .then(({ stdout }) => ({ stdout, code: 0 }), (error) => error);
  assert.ok([0, 1].includes(result.code), result.stderr);
  return JSON.parse(result.stdout);
}

test('ja-only passes locale replay and copy, with one portrait desktop and no phone', async (t) => {
  const { root } = await fixture(t, { locale: 'ja', platforms: ['desktop'], orientation: 'portrait' });
  await writeFile(path.join(root, 'game/i18n/ja.json'), JSON.stringify({
    title: '水門', subtitle: '小船を案内しよう。', goal: '貨物船を水門の先へ送ろう。',
    raise: '水門を上げる', raisePrompt: '水門を上げよう。', move: '船を動かす',
    movePrompt: '船を進めよう。', raised: '水門が開いた。', won: '船が通った。',
  }));
  const pkg = loadPackage(root);
  const server = await serve(root);
  const browser = await openBrowser();
  try {
    const ctx = { pkg, browser, base: server.base };
    const result = await i18nSuite(ctx);
    assert.equal(result.status, 'PASS', result.summary);
    assert.equal(result.details.profiles.phone.status, 'NOT_APPLICABLE');
    const { width, height } = result.details.profiles.desktop.viewport;
    assert.deepEqual([width, height], [800, 1280]);
    const copy = await copySuite(ctx);
    assert.equal(copy.status, 'PASS', copy.summary);
    assert.deepEqual(Object.keys(copy.details.locales), ['ja']);
    assert.ok(copy.details.locales.ja.estimatedLongestLineSeconds > 0);
  } finally {
    await browser.close();
    await server.close();
  }
});

test('en-only passes locally, portfolio needs both languages, an unshipped fr fails', async (t) => {
  const { root, manifest, save } = await fixture(t, { platforms: ['desktop'] });
  const normal = await verify(root, 'i18n');
  assert.equal(normal.status, 'PASS', normal.suites.i18n.summary);
  const portfolio = await verify(root, 'i18n', '--profile', 'portfolio');
  assert.equal(portfolio.status, 'FAIL');
  assert.match(portfolio.suites.i18n.summary, /requires both en and zh-CN/);

  manifest.i18n.locales.push('fr');
  await save();
  const missing = await verify(root, 'i18n,copy');
  assert.equal(missing.status, 'FAIL');
  assert.match(missing.suites.i18n.summary, /missing locale table game\/i18n\/fr.json/);
  assert.equal(missing.suites.copy.status, 'FAIL');
});

test('an undeclared game infers only its opening locale and still catches a broken phone', async (t) => {
  const { root, entry, manifest, save } = await fixture(t, { i18n: null });
  const source = await readFile(entry, 'utf8');
  await writeFile(entry, source.replace('document.documentElement.lang = lang;',
    "document.documentElement.lang = innerWidth < 500 ? 'fr' : lang;"));
  assert.deepEqual(loadPackage(root).languages.locales, ['en']);
  const both = await verify(root, 'i18n');
  assert.equal(both.status, 'FAIL');
  assert.equal(both.suites.i18n.details.profiles.desktop.status, 'PASS');
  assert.equal(both.suites.i18n.details.profiles.phone.status, 'FAIL');
  assert.match(both.suites.i18n.summary, /phone\/en: expected document language en/);

  manifest.platforms = ['desktop'];
  await save();
  const desktop = await verify(root, 'i18n');
  assert.equal(desktop.status, 'PASS', desktop.suites.i18n.summary);
  assert.equal(desktop.suites.i18n.details.profiles.phone.status, 'NOT_APPLICABLE');
});

test('the sole copy table supplies the default when the entry HTML has no language', async (t) => {
  const { root, entry } = await fixture(t, { i18n: null, platforms: ['desktop'] });
  await rm(path.join(root, 'game/i18n/zh-CN.json'));
  const source = await readFile(entry, 'utf8');
  await writeFile(entry, source.replace('<html lang="en">', '<html>'));
  assert.deepEqual(loadPackage(root).languages, { default: 'en', locales: ['en'] });
  const result = await verify(root, 'i18n,copy');
  assert.equal(result.status, 'PASS', result.suites.i18n.summary + ' / ' + result.suites.copy.summary);
});
test('an HTML language is sufficient for a game with inline copy and no locale table', async (t) => {
  const { root, entry } = await fixture(t, { i18n: null, platforms: ['desktop'] });
  const en = path.join(root, 'game/i18n/en.json');
  const table = await readFile(en, 'utf8');
  await rm(path.join(root, 'game/i18n'), { recursive: true });
  const source = await readFile(entry, 'utf8');
  await writeFile(entry, source.replace('await (await fetch(`i18n/${lang}.json`)).json()', table));
  const result = await verify(root, 'i18n,copy');
  assert.equal(result.status, 'PASS', result.suites.i18n.summary + ' / ' + result.suites.copy.summary);
});

test('missing claim declarations keep groundTruth and env required, only explicit false opts out', async (t) => {
  const { root, manifest, save } = await fixture(t);
  const missing = await verify(root, 'groundTruth,env');
  assert.equal(missing.status, 'FAIL');
  assert.match(missing.suites.groundTruth.summary, /knowledge.json is missing/);
  assert.notEqual(missing.suites.env.status, 'NOT_APPLICABLE');

  manifest.claims = { knowledge: false };
  await save();
  const knowledge = await verify(root, 'groundTruth');
  assert.equal(knowledge.status, 'PASS');
  assert.equal(knowledge.suites.groundTruth.status, 'NOT_APPLICABLE');
  assert.equal(knowledge.suites.groundTruth.summary, 'opted out in ga.json claims');

  const portfolioKnowledge = await verify(root, 'groundTruth', '--profile', 'portfolio');
  assert.equal(portfolioKnowledge.status, 'FAIL');
  assert.match(portfolioKnowledge.suites.groundTruth.summary, /portfolio requires claims.knowledge to be true/);

  manifest.claims = { agents: false };
  await save();
  const agents = await verify(root, 'determinism,env');
  assert.equal(agents.status, 'PASS');
  assert.ok(Object.values(agents.suites).every(({ status }) => status === 'NOT_APPLICABLE'));
  const portfolio = await verify(root, 'determinism,env', '--profile', 'portfolio');
  assert.equal(portfolio.status, 'FAIL');
  assert.match(portfolio.suites.env.summary, /portfolio requires claims.agents to be true/);
  const defaultKnowledge = await verify(root, 'groundTruth');
  assert.equal(defaultKnowledge.suites.groundTruth.status, 'FAIL');
});

test('text-driven non-spatial games receive explicit exceptions in the requested suite reports', async (t) => {
  const { root, manifest, save } = await fixture(t, { platforms: ['desktop'] });
  manifest.notext = { textDriven: true };
  manifest.world = { layout: 'non-spatial' };
  manifest.claims = { agents: false };
  await save();
  const report = await verify(root, 'notext,world,mastery,coverage');
  assert.equal(report.status, 'PASS');
  for (const [name, field] of Object.entries({ notext: 'notext.textDriven', world: 'world.layout' })) {
    assert.equal(report.suites[name].status, 'NOT_APPLICABLE');
    assert.ok(report.suites[name].summary.includes(field));
  }
  for (const name of ['mastery', 'coverage']) {
    assert.equal(report.suites[name].status, 'NOT_APPLICABLE');
    assert.equal(report.suites[name].details.claim, 'agents');
  }
});
