import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { copySuite } from '../lib/copy.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixtures = new URL('./fixtures/', import.meta.url);
let browser;
before(async () => { browser = await openBrowser(); });
after(async () => browser?.close());

async function run(name, t, mutate) {
  const source = new URL(`${name}/`, fixtures);
  let root = fileURLToPath(source);
  if (mutate) {
    root = mkdtempSync(path.join(os.tmpdir(), 'ga-copy-test-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    cpSync(source, root, { recursive: true });
    mutate(root);
  }
  const pkg = loadPackage(root);
  const server = await serve(root);
  try {
    const result = await copySuite({ browser, pkg, base: server.base });
    t.diagnostic(`${result.status} ${result.summary}`);
    return result;
  } finally { await server.close(); }
}

test('copy accepts short localized titles, subtitle and goal', async (t) => {
  const result = await run('firstlook-clear', t);
  assert.equal(result.status, 'PASS');
  for (const lang of ['en', 'zh-CN']) {
    assert.ok(result.details.locales[lang].sampledFrames >= 120);
    assert.deepEqual(result.details.locales[lang].unexplained, {});
  }
});

test('copy rejects opaque words in both live openings', async (t) => {
  const result = await run('firstlook-riddle', t);
  assert.equal(result.status, 'FAIL');
  assert.ok(result.details.locales.en.jargonDensity > 0.08);
  assert.ok(result.details.locales['zh-CN'].jargonDensity > 0.08);
  assert.equal(result.details.locales.en.unexplained['tide-power'], 0);
  assert.equal(result.details.locales['zh-CN'].unexplained['潮能'], 0);
});

test('copy catches long and dense sentences in both locale tables', async (t) => {
  const result = await run('firstlook-clear', t, (root) => {
    const mutation = JSON.parse(readFileSync(new URL('copy-dense/mutation.json', fixtures)));
    for (const [lang, replacements] of Object.entries(mutation)) {
      const file = path.join(root, 'game', 'i18n', `${lang}.json`);
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), ...replacements }));
    }
  });
  assert.equal(result.status, 'FAIL');
  assert.match(result.details.problems.join('\n'), /en: sentence exceeds 25 words/);
  assert.match(result.details.problems.join('\n'), /en: sentence reads above the plain-language limit/);
  assert.match(result.details.problems.join('\n'), /zh-CN: sentence exceeds 40 characters/);
});

test('copy checks timed text for an unexplained declared term even on the idle path', async (t) => {
  const result = await run('firstlook-clear', t, (root) => {
    const manifest = path.join(root, 'ga.json');
    const game = JSON.parse(readFileSync(manifest));
    game.copy = { terms: { en: ['Moorbit'], 'zh-CN': ['泊环'] } };
    writeFileSync(manifest, JSON.stringify(game));
    const entry = path.join(root, game.entry);
    const source = readFileSync(entry, 'utf8');
    writeFileSync(entry, source.replace('  render();\n</script>', `  render();
      setTimeout(() => {
        if (beat === 0) query('[data-ga-goal]').textContent = lang === 'en' ? 'Find the Moorbit.' : '找到泊环。';
      }, 12000);
    </script>`));
  });
  assert.equal(result.status, 'FAIL');
  assert.equal(result.details.locales.en.unexplained.moorbit, 12000);
  assert.equal(result.details.locales['zh-CN'].unexplained['泊环'], 12000);
});

test('copy allows a rare name shown on the world object where it first appears', async (t) => {
  const result = await run('firstlook-clear', t, (root) => {
    const manifest = path.join(root, 'ga.json');
    const game = JSON.parse(readFileSync(manifest));
    game.copy = { terms: { en: ['Moorbit'], 'zh-CN': ['泊环'] } };
    writeFileSync(manifest, JSON.stringify(game));
    const entry = path.join(root, game.entry);
    const source = readFileSync(entry, 'utf8');
    writeFileSync(entry, source.replace('  render();\n</script>', `  render();
      const part = document.createElement('p');
      part.dataset.gaWorldObject = '';
      part.dataset.gaIntroduces = lang === 'en' ? 'Moorbit' : '泊环';
      part.textContent = lang === 'en' ? 'The Moorbit holds the rope.' : '泊环拴住缆绳。';
      part.style.cssText = 'position:absolute;left:10%;top:70%;color:white';
      query('main').append(part);
    </script>`));
  });
  assert.equal(result.status, 'PASS');
  assert.equal(result.details.locales.en.knownTermCounts.moorbit, 1);
  assert.equal(result.details.locales['zh-CN'].knownTermCounts['泊环'], 1);
});

test('copy checks the line shown after the next prompted action', async (t) => {
  const result = await run('firstlook-clear', t, (root) => {
    const manifest = path.join(root, 'ga.json');
    const game = JSON.parse(readFileSync(manifest));
    game.copy = { terms: { en: ['Moorbit'], 'zh-CN': ['泊环'] } };
    writeFileSync(manifest, JSON.stringify(game));
    for (const [lang, win] of [['en', 'The Moorbit held.'], ['zh-CN', '泊环撑住了。']]) {
      const table = path.join(root, 'game', 'i18n', `${lang}.json`);
      writeFileSync(table, JSON.stringify({ ...JSON.parse(readFileSync(table)), won: win }));
    }
  });
  assert.equal(result.status, 'FAIL');
  assert.equal(result.details.locales.en.unexplained.moorbit, 250);
  assert.equal(result.details.locales['zh-CN'].unexplained['泊环'], 250);
});
