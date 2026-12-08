import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintLevelCatalog } from '../lib/content.mjs';
import { checkContent, serveEditor } from '../lib/editor/index.mjs';
import { openBrowser } from '../lib/runtime.mjs';
import { destinations, reset, sail } from './fixtures/level-harbor/game/rules.mjs';

const fixture = new URL('./fixtures/level-harbor/', import.meta.url);
const catalogPath = 'game/data/levels.json';
const catalog = JSON.parse(await readFile(new URL(catalogPath, fixture), 'utf8'));

const lint = (edit, lang) => {
  const data = structuredClone(catalog);
  edit(data.levels);
  return lintLevelCatalog(data, { lang });
};

test('route lint follows link direction, tolerates cycles, and agrees with replayed rules', () => {
  assert.deepEqual(lintLevelCatalog(catalog), { ok: true, problems: [] });
  const [first, second] = catalog.levels;
  const original = reset(first);
  assert.equal(sail(first, original, first.goal), original);
  assert.deepEqual(destinations(first, original), ['buoy']);
  const arrival = sail(first, sail(first, original, 'buoy'), first.goal);
  assert.equal(arrival.won, true);
  assert.deepEqual(destinations(first, arrival), []);
  assert.deepEqual(Object.keys(sail(second, reset(second), 'buoy')).sort(), ['point', 'visits', 'won']);
  const unreachable = lint(([level]) => { level.links[1] = { from: 'jetty', to: 'buoy' }; });
  assert.equal(unreachable.ok, false);
  assert.match(unreachable.problems.join('\n'), /cannot reach jetty from boathouse/);
});

test('lint catches broken endpoints, overlapping points, duplicate links, and malformed rows', () => {
  const result = lint(([level]) => {
    level.links.push({ from: 'boathouse', to: 'buoy' }, { from: 'lost', to: 'jetty' }, { from: 'buoy', to: 'buoy' });
    level.nodes.push(structuredClone(level.nodes[0]), { id: 'overlap', x: 1, y: 3 }, { id: 'off-map', x: 8, y: 5 });
    level.goal = 'unknown';
  });
  for (const expected of [/different ID/, /overlap to an empty square/, /off-map inside/, /only one path/,
    /points to a missing/, /different point/, /Choose a goal point/]) {
    assert.match(result.problems.join('\n'), expected);
  }
  assert.equal(lint((levels) => { levels[0] = null; }).ok, false);
  assert.equal(lintLevelCatalog(null).ok, false);
});

test('lint steps up mainline difficulty, counts early ideas, and allows breathers and optional challenges', () => {
  const result = lint(([first, second]) => {
    first.kind = 'test';
    first.newConcepts.push('Steer by stars');
    second.intendedDifficulty = 4;
    second.newConcepts.push('Use a compass');
  });
  assert.equal(result.ok, false);
  assert.match(result.problems.join('\n'), /first required level a safe introduction/);
  assert.match(result.problems.join('\n'), /Difficulty jumps from 1 to 4/);
  assert.equal(result.problems.filter((problem) => problem.includes('at most one new idea')).length, 2);
  assert.equal(lint((levels) => {
    levels.splice(2, 0, { ...levels[1], id: 'breather', intendedDifficulty: 2, kind: 'rest', newConcepts: [] });
    levels.splice(1, 0, { ...levels[2], id: 'bonus', intendedDifficulty: 5, optional: true });
  }).ok, true);
  assert.match(lint(([first]) => { first.links = []; }, 'zh-CN').problems.join('\n'), /从 boathouse 到不了 jetty/);
});

test('ga content check discovers the playable catalog and the standalone lint reports failures', async () => {
  const root = fileURLToPath(fixture);
  const valid = await checkContent(root);
  assert.deepEqual(valid.files.map(({ id }) => id), ['design/levels.json', catalogPath]);
  assert.equal(valid.ok, true);
  const cli = fileURLToPath(new URL('../lib/content.mjs', import.meta.url));
  const invalid = spawnSync(process.execPath, [cli, 'lint', path.join(root, 'design/levels.json')], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /add at least one level/);
});

test('browser places, moves and connects a point, sails the unsaved route, then saves and reloads it', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-level-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(fixture, root, { recursive: true });
  const editor = await serveEditor(root);
  const browser = await openBrowser();
  t.after(async () => { await browser.close(); await editor.close(); });
  const evidence = process.env.GA_LEVELS_EVIDENCE_DIR;
  if (evidence) await mkdir(evidence, { recursive: true });
  async function shot(page, name) {
    if (evidence) await page.screenshot({ path: path.join(evidence, name + '.png') });
  }
  const errors = [];
  let desktop;
  for (const [device, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    for (const lang of ['en', 'zh-CN']) {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce', isMobile: device === 'phone', hasTouch: device === 'phone' });
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(editor.base + '/?lang=' + lang);
      const testButton = page.getByRole('button', { name: lang === 'en' ? 'Test draft' : '试玩草稿' });
      await page.waitForFunction(() => !document.querySelector('#test-draft').disabled);
      assert.equal(await testButton.isVisible(), true);
      assert.equal(await page.locator('html').getAttribute('lang'), lang);
      const game = page.frameLocator('#world');
      assert.equal(await game.locator('h1').innerText(), lang === 'en' ? 'The east pier' : '东岸码头');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true);
      await shot(page, device + '-' + lang + '-opening');
      if (device === 'desktop' && lang === 'en') desktop = page;
      else await page.close();
    }
  }
  const page = desktop;
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const world = page.frameLocator('#world');
  const original = await readFile(path.join(root, catalogPath), 'utf8');
  await button(/Start, boathouse/).click();
  await button('Remove path boathouse → buoy').click();
  await page.getByText(/Players cannot reach jetty from boathouse/).waitFor();
  assert.equal(await button('Test draft').isDisabled(), true);
  assert.equal(await button('Review changes').isDisabled(), true);
  await button('Place point').click();
  const square = button('Column 3, row 3');
  await square.focus();
  await square.press('Enter');
  await button('Move point').click();
  await button('Column 3, row 2').click();
  await button('Connect path').click();
  await button(/buoy, Column 5/).click();
  await button(/Start, boathouse/).click();
  await button('Connect path').click();
  await button(/point-1, Column 3, row 2/).click();
  await button('Test draft').click();
  await page.getByText('Playing your draft').waitFor();
  assert.equal(await world.getByRole('button', { name: 'Sail to Channel buoy' }).isDisabled(), true);
  await world.getByRole('button', { name: 'Sail to Point 1' }).click();
  assert.equal(await world.locator('#position').innerText(), 'At Point 1');
  await page.locator('#preview').scrollIntoViewIfNeeded();
  await shot(page, 'desktop-en-mid-play');
  await world.getByRole('button', { name: 'Sail to Channel buoy' }).click();
  await world.getByRole('button', { name: 'Sail to East pier' }).click();
  await world.getByRole('heading', { name: 'Safely moored' }).waitFor();
  await shot(page, 'desktop-en-result');
  await world.getByRole('button', { name: 'Sail again' }).click();
  assert.equal(await world.locator('#position').innerText(), 'At Boathouse');
  assert.equal(await readFile(path.join(root, catalogPath), 'utf8'), original);

  await page.getByLabel('Language').selectOption('zh-CN');
  await page.getByRole('button', { name: '试玩草稿' }).click();
  await page.getByText('正在试玩草稿').waitFor();
  await world.getByRole('button', { name: '驶向点位 1' }).click();
  assert.equal(await world.locator('#position').innerText(), '当前位置：点位 1');
  await button('查看更改').click();
  assert.match(await page.locator('#diff').innerText(), /^\+.*point-1/m);
  await button('保存文件').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const [saved] = JSON.parse(await readFile(path.join(root, catalogPath), 'utf8')).levels;
  assert.deepEqual(saved.nodes.at(-1), { id: 'point-1', x: 2, y: 1 });
  assert.ok(saved.links.some(({ from, to }) => from === 'boathouse' && to === 'point-1'));
  await button('重新载入').click();
  await world.getByRole('button', { name: '驶向点位 1' }).click();
  assert.equal(await world.locator('#position').innerText(), '当前位置：点位 1');
  assert.deepEqual(errors, []);
});
