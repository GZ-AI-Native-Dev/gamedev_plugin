import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { i18n } from './i18n-fixture.mjs';
import { PSEUDO_LOCALE, pseudoLocaleTable } from '../lib/i18n.mjs';

function extendedFixture(root, { third = false, clip = false }) {
  const manifestFile = path.join(root, 'ga.json');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  manifest.i18n.pseudo = true;
  const localeFile = (lang) => path.join(root, 'game', 'i18n', `${lang}.json`);
  const english = JSON.parse(readFileSync(localeFile('en'), 'utf8'));
  writeFileSync(localeFile(PSEUDO_LOCALE), JSON.stringify(pseudoLocaleTable(english)));
  if (third) {
    manifest.i18n.locales.push('fr');
    writeFileSync(localeFile('fr'), JSON.stringify({
      hud: 'Jour {day}/20 · Réserve {grain} · Champ {field} · {status}',
      act: { rest: 'Repos', plant: 'Semer 2', harvest: 'Récolter' },
      status: { playing: 'En cours', won: 'Récolte réussie', lost: 'Réserve vide' },
    }));
  }
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const html = path.join(root, 'game', 'index.html');
  let code = readFileSync(html, 'utf8')
    .replace('<script>', '<script type="module">')
    .replace(/^const TABLES = .*;$/m, `document.documentElement.lang = LANG;
const TABLES = { [LANG]: await fetch(\`./i18n/\${LANG}.json\`).then(res => res.json()) };`)
    .replace('#acts{position:fixed;left:24px;bottom:24px}', '#acts{position:fixed;left:24px;right:24px;bottom:24px}');
  if (clip) code = code.replace('</style>',
    '@media(max-width:400px){html:lang(en-XA) #hud{max-width:80px;overflow:hidden;white-space:nowrap}}</style>');
  writeFileSync(html, code);
}

test('declared extra locales and the generated pseudo table replay through a real ending', (t) => {
  const result = i18n(t, 'i18n-good', (root) => extendedFixture(root, { third: true }));
  assert.equal(result.status, 'PASS', result.summary);
  assert.ok(result.details.samples['1001/informed/phone/fr'].shots.some(({ lang, status }) => lang === 'fr' && status === 'won'));
  const pseudo = result.details.diagnostics.pseudo;
  assert.equal(pseudo.status, 'PASS', pseudo.problems.join('\n'));
  assert.ok(pseudo.samples[`1001/informed/phone/${PSEUDO_LOCALE}`].shots.some(({ pseudoText, status }) => pseudoText && status === 'won'));
  assert.equal(result.details.diagnostics.reading.fr.metric, null);
});

test('pseudo-only clipping is reported without changing the release-locale result', (t) => {
  const result = i18n(t, 'i18n-good', (root) => extendedFixture(root, { clip: true }));
  assert.equal(result.status, 'PASS', result.summary);
  const pseudo = result.details.diagnostics.pseudo;
  assert.equal(pseudo.status, 'FAIL');
  assert.match(pseudo.problems.join('\n'), /phone\/en-XA.*clips/u);
});

function declaredFixture(root, locales) {
  const file = path.join(root, 'ga.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifest.i18n = { locales, default: locales[0] };
  writeFileSync(file, JSON.stringify(manifest));
  const tables = {
    fr: { hud: 'Jour {day} · {grain}/{field} · {status}', act: { rest: 'Repos', plant: 'Semer', harvest: 'Récolter' },
      status: { playing: 'En cours', won: 'Récolte', lost: 'Pénurie' } },
    ar: { hud: 'يوم {day} · {grain}/{field} · {status}', act: { rest: 'انتظر', plant: 'ازرع', harvest: 'احصد' },
      status: { playing: 'مستمر', won: 'نجاح', lost: 'خسارة' } },
    en: JSON.parse(readFileSync(path.join(root, 'game/i18n/en.json'), 'utf8')),
  };
  for (const lang of locales) writeFileSync(path.join(root, 'game/i18n', `${lang}.json`), JSON.stringify(tables[lang]));
  const html = path.join(root, 'game/index.html');
  let code = readFileSync(html, 'utf8')
    .replace("const LANG = (P.get('lang')||'zh-CN');", `const LANGUAGES = ${JSON.stringify(locales)};
let LANG = LANGUAGES.includes(P.get('lang')) ? P.get('lang') : LANGUAGES[0];
document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';`)
    .replace(/^const TABLES = .*;$/m, `const TABLES = ${JSON.stringify(tables)};`)
    .replace('#acts{position:fixed;left:24px;bottom:24px}', '#acts{position:fixed;left:24px;right:24px;bottom:24px}');
  if (locales.length > 1) {
    code = code.replace('<div id="acts">', '<button data-ga-locale-switch style="position:fixed;top:90px;right:20px">↔</button><div id="acts">')
      .replace('</script>', `document.querySelector('[data-ga-locale-switch]').onclick = () => {
        LANG = LANG === 'ar' ? 'en' : 'ar';
        document.documentElement.lang = LANG;
        document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
        draw();
      };</script>`);
  }
  writeFileSync(html, code);
}

test('French-only package uses French for default and all sampled frames', (t) => {
  const report = i18n(t, 'i18n-good', (root) => declaredFixture(root, ['fr']));
  assert.equal(report.status, 'PASS', report.summary);
  assert.ok(Object.keys(report.details.samples).every((key) => key.endsWith('/fr')));
});

test('Arabic and English switch an in-progress replay without changing rules state', (t) => {
  const report = i18n(t, 'i18n-good', (root) => declaredFixture(root, ['ar', 'en']));
  assert.equal(report.status, 'PASS', report.summary);
  assert.deepEqual(report.details.samples['1001/informed/phone/ar'].languageSwitch,
    { from: 'ar', to: 'en', preserved: true, translated: true });
  assert.deepEqual(report.details.samples['1001/informed/phone/en'].languageSwitch,
    { from: 'en', to: 'ar', preserved: true, translated: true });
});
