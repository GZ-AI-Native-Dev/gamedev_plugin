import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { i18n } from './i18n-fixture.mjs';

function switchFixture(root, reset) {
  const html = path.join(root, 'game', 'index.html');
  const code = readFileSync(html, 'utf8').replace("const LANG =", "let LANG =")
    .replace('<div id="acts"></div>', '<div id="acts"></div><button style="position:fixed;top:90px;right:20px" data-ga-locale-switch>↔</button>')
    .replace('</script>', `
      document.documentElement.lang = LANG;
      document.querySelector('[data-ga-locale-switch]').onclick = () => {
        LANG = LANG === 'en' ? 'zh-CN' : 'en';
        document.documentElement.lang = LANG;
        ${reset ? 'reset(S.seed);' : ''}
        draw();
      };
      </script>`);
  writeFileSync(html, code);
}

test('a visual language switch preserves the in-progress route and redraws its locale', (t) => {
  const result = i18n(t, 'i18n-good', (root) => switchFixture(root, false));
  assert.equal(result.status, 'PASS', result.summary);
  assert.equal(result.details.samples['1001/informed/phone/en'].languageSwitch.preserved, true);
  assert.ok(result.details.samples['1001/informed/phone/en'].shots.some(({ status, file }) => status === 'won' && file));
});

test('fresh Action RPG passes the bilingual replay and shows feedback for movement', (t) => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'ga-action-i18n-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'action-rpg');
  const cli = 'harness/cli/ga.mjs';
  execFileSync(process.execPath, [cli, 'init', root, '--template', 'action-rpg',
    '--id', 'action-rpg', '--title', 'Vent Service']);
  for (const lang of ['en', 'zh-CN']) {
    const table = JSON.parse(readFileSync(path.join(root, 'game', 'i18n', lang + '.json'), 'utf8'));
    assert.ok(table.moved.trim(), lang);
  }
  const result = spawnSync(process.execPath, [cli, 'verify', root, '--only', 'i18n', '--trusted-package',
    '--evidence-dir', path.join(tmp, 'evidence'), '--json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const { i18n: replay } = JSON.parse(result.stdout).suites;
  assert.equal(replay.status, 'PASS');
  assert.deepEqual(replay.details.samples['1001/informed/phone/en'].languageSwitch,
    { from: 'en', to: 'zh-CN', preserved: true, translated: true });
});

test('a visual language switch which resets the run fails', (t) => {
  const result = i18n(t, 'i18n-good', (root) => switchFixture(root, true));
  assert.equal(result.status, 'FAIL');
  assert.match(result.summary, /switch did not preserve/);
});

function switchLabelFixture(root, { english = '中文', marked = true, optedIn = true, stray = false } = {}) {
  switchFixture(root, false);
  const manifestFile = path.join(root, 'ga.json');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  if (optedIn) manifest.i18n.switchKeys = ['lang.switch'];
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const tables = {};
  for (const [lang, label] of Object.entries({ 'zh-CN': 'English', en: english })) {
    const file = path.join(root, 'game/i18n', lang + '.json');
    const table = JSON.parse(readFileSync(file, 'utf8'));
    table['lang.switch'] = label;
    if (stray) table['other.label'] = lang === 'en' ? '中文' : '其他';
    writeFileSync(file, JSON.stringify(table));
    tables[lang] = table;
  }
  const html = path.join(root, 'game/index.html');
  const selector = marked ? '[data-ga-locale-switch]' : '#locale';
  writeFileSync(html, readFileSync(html, 'utf8')
    .replace(' data-ga-locale-switch>↔', marked ? '$&' : ' id="locale">↔')
    .replaceAll("'[data-ga-locale-switch]'", JSON.stringify(selector))
    .replace(/^const TABLES = .*;$/m, 'const TABLES = ' + JSON.stringify(tables) + ';')
    .replace('function draw(){', 'function draw(){ document.querySelector(' + JSON.stringify(selector) +
      ').textContent = TABLES[LANG]["lang.switch"];'));
}

test('an opted-in English table label passes only on a visible marked switch', (t) => {
  // Eight characters ensure this also exercises the rendered Chinese-text count.
  for (const english of ['中文', '切换至简体中文项']) {
    const result = i18n(t, 'i18n-good', (root) => switchLabelFixture(root, { english }));
    assert.equal(result.status, 'PASS', result.summary);
    assert.ok(result.details.samples['1001/informed/phone/en'].shots.some(({ switchLabels, cjk }) =>
      switchLabels?.includes(english) && cjk === 0));
  }
});

test('a short opted-in English table label without the marked switch fails', (t) => {
  const result = i18n(t, 'i18n-good', (root) => switchLabelFixture(root, { marked: false }));
  assert.equal(result.status, 'FAIL');
  assert.match(result.details.problems.join('\n'), /lang\.switch.*without a visible matching data-ga-locale-switch label/);
});

test('English table CJK outside the bounded switch exception still fails', (t) => {
  for (const options of [
    { english: '这是一个拼字的完整句子', failedKey: 'lang.switch' },
    { optedIn: false, failedKey: 'lang.switch' },
    { stray: true, failedKey: 'other.label' },
  ]) {
    const result = i18n(t, 'i18n-good', (root) => switchLabelFixture(root, options));
    assert.equal(result.status, 'FAIL');
    assert.ok(result.summary.includes('en table has Chinese text') && result.summary.includes(options.failedKey), result.summary);
  }
});

test('phone-only ending text clipping fails the matched replay', (t) => {
  const result = i18n(t, 'i18n-good', (root) => {
    const html = path.join(root, 'game', 'index.html');
    const code = readFileSync(html, 'utf8')
      .replace('</style>', '@media(max-width:400px){#hud.ended{width:34px;overflow:hidden;white-space:nowrap}}</style>')
      .replace("document.getElementById('hud').textContent", "document.getElementById('hud').classList.toggle('ended', status() !== 'playing'); document.getElementById('hud').textContent");
    writeFileSync(html, code);
  });
  assert.equal(result.status, 'FAIL');
  assert.match(result.details.problems.join('\n'), /phone.*clips/);
});
