import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { localizationDiagnostics, pseudoLocaleTable, tableProblems } from '../lib/i18n.mjs';

function tables(t, translations, glossary) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-locale-tables-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const i18n = { locales: Object.keys(translations), default: 'en', dir: 'strings' };
  mkdirSync(path.join(root, 'strings'));
  for (const [lang, table] of Object.entries(translations)) {
    writeFileSync(path.join(root, 'strings', `${lang}.json`), JSON.stringify(table));
  }
  if (glossary) {
    i18n.glossary = 'glossary.json';
    writeFileSync(path.join(root, i18n.glossary), JSON.stringify(glossary));
  }
  return { root, manifest: { i18n }, path: (...parts) => path.join(root, ...parts) };
}

test('pseudo-locale expands strings without changing the table shape or runtime tokens', () => {
  const base = JSON.parse('{"entries":[{"line":"<b>{name}</b> caught {{fish.count}} &amp; ran."}, "{amount}", "12 + 4", 42, true, null], "__proto__":"Prototype"}');
  const pseudo = pseudoLocaleTable(base);
  assert.deepEqual(Object.keys(pseudo), Object.keys(base));
  assert.match(pseudo.entries[0].line, /^⟦<b>\{name\}<\/b> çáüghtː+ \{\{fish.count\}\} &amp; ráñː+\.⟧$/u);
  assert.ok(pseudo.entries[0].line.length > base.entries[0].line.length);
  assert.deepEqual(pseudo.entries.slice(1), base.entries.slice(1));
  assert.match(pseudo.__proto__, /^⟦/u);
  assert.equal(base.__proto__, 'Prototype');
});

test('untranslated diagnostics find same-key copies and Latin-only Chinese copy, with narrow shared exceptions', (t) => {
  const pkg = tables(t, {
    en: { caption: ['Reel it in', 'Shop now'], model: 'ZX-90 Pro', numbers: '100', value: '{score}' },
    'zh-CN': { caption: [' Ｒｅｅｌ   it in ', 'Still in English'], model: 'ZX-90 Pro', numbers: '100', value: '{score}' },
    fr: { caption: ['Ramenez la ligne', 'Shop now'], model: 'R90 Pro', numbers: '100', value: '{score}' },
  }, { shared: { '/model': { locales: ['en', 'zh-CN'], reason: 'Manufacturer model name' } } });
  assert.deepEqual(tableProblems(pkg), []);
  assert.deepEqual(localizationDiagnostics(pkg).untranslated, [
    { kind: 'identical', key: '/caption/0', locales: ['en', 'zh-CN'] },
    { kind: 'identical', key: '/caption/1', locales: ['en', 'fr'] },
    { kind: 'latin-only', key: '/caption/0', locales: ['zh-CN'] },
    { kind: 'latin-only', key: '/caption/1', locales: ['zh-CN'] },
  ]);
});

test('glossary validates declared keys, inflections, word boundaries and forbidden forms', (t) => {
  const pkg = tables(t, {
    en: { 'gear/name~': ['Floats', 'Floating free', 'Float or bobber'], caption: 'No term needed here' },
    'zh-CN': { 'gear/name~': ['浮漂', '盯住浮漂', '鱼漂'], caption: '不用术语' },
  }, { terms: { float: {
    keys: ['/gear~1name~0/0', '/gear~1name~0/1', '/gear~1name~0/2', '/missing'],
    locales: { en: { preferred: 'float', variants: ['floats'], avoid: ['bobber'] }, 'zh-CN': { preferred: '浮漂', avoid: ['鱼漂'] } },
  } } });
  const { glossary } = localizationDiagnostics(pkg);
  assert.equal(glossary.findings.length, 5);
  assert.ok(glossary.findings.some(({ lang, key }) => lang === 'en' && key === '/gear~1name~0/1'));
  assert.ok(glossary.findings.some(({ lang, message }) => lang === 'en' && message.includes('Found “bobber”')));
  assert.ok(glossary.findings.some(({ lang, message }) => lang === 'zh-CN' && message.includes('Found “鱼漂”')));
  assert.equal(glossary.findings.filter(({ key }) => key === '/missing').length, 2);
  assert.deepEqual(tableProblems(pkg), []);
  pkg.manifest.i18n.glossary = '../glossary.json';
  assert.match(localizationDiagnostics(pkg).glossary.findings[0].message, /package-relative/);
});

test('reading hints use distinct locale measures and leave short labels ungraded', (t) => {
  const pkg = tables(t, {
    en: { short: 'Reel in', long: 'Uncharacteristically '.repeat(26), token: '{a.b}' },
    'zh-CN': { short: '收线', long: '先把手头这批货放上架，再看看冷柜里还剩多少牛奶。'.repeat(2).replace('。', '，'), token: '{a.b}' },
    fr: { short: 'Ramenez', long: 'Les poissons sont ici.', token: '{a.b}' },
  });
  const { reading } = localizationDiagnostics(pkg);
  assert.deepEqual(reading.en.findings.map(({ key }) => key), ['/long']);
  assert.equal(reading.en.longest, 26);
  assert.ok(reading.en.maxScore > 9);
  assert.deepEqual(reading['zh-CN'].findings.map(({ key }) => key), ['/long']);
  assert.ok(reading['zh-CN'].longest > 40);
  assert.match(reading['zh-CN'].metric, /Han characters/);
  assert.equal(reading.fr.longest, 4);
  assert.equal(reading.fr.metric, null);
  assert.equal(reading.fr.maxScore, null);
});
