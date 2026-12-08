import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkContent, serveEditor } from '../lib/editor/index.mjs';
import { openBrowser } from '../lib/runtime.mjs';

const fixture = new URL('./fixtures/editor-yard/', import.meta.url);
const levels = 'design/levels.json';
const city = 'game/data/content.json';
const strategy = 'game/data/content/strategy.json';

async function start(t, options) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-editor-test-'));
  await cp(fixture, root, { recursive: true });
  const editor = await serveEditor(root, options);
  t.after(async () => {
    await editor.close();
    await rm(root, { recursive: true, force: true });
  });
  const get = () => fetch(editor.base + '/api/workspace').then((response) => response.json());
  const read = (id) => readFile(path.join(root, id), 'utf8');
  async function post(route, draft, origin = editor.base) {
    const response = await fetch(editor.base + '/api/' + route, {
      method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(draft),
    });
    return { status: response.status, result: await response.json() };
  }
  const state = await get();
  const document = (id) => state.documents.find((doc) => doc.id === id);
  return { root, editor, state, document, get, post, read };
}

const change = (doc, edit) => {
  const data = JSON.parse(doc.text);
  edit(data);
  return { id: doc.id, revision: doc.revision, text: JSON.stringify(data, null, 2) + '\n' };
};

test('editor loads and validates levels and content packs with the same check as agents', async (t) => {
  const { root, state, document, post, read } = await start(t);
  assert.deepEqual(state.documents.map(({ id }) => id), [levels, city, strategy]);
  assert.deepEqual(await checkContent(root), {
    ok: true, files: [levels, city, strategy].map((id) => ({ id, problems: [] })),
  });

  const invalidLevels = change(document(levels), (data) => {
    data.beats[0].intendedDifficulty = 6;
    data.mortalityCohorts = [];
  });
  const initialLevels = await read(levels);
  const blocked = await post('save', invalidLevels);
  assert.equal(blocked.status, 422);
  assert.match(blocked.result.problems.join('\n'), /cannot combine turnPressure and mortalityCohorts/);
  assert.match(blocked.result.problems.join('\n'), /intendedDifficulty must be ≤ 5/);
  assert.equal(await read(levels), initialLevels);
  const unmeasurable = await post('difficulty', invalidLevels);
  assert.equal(unmeasurable.status, 422);
  assert.match(unmeasurable.result.error, /Fix level validation errors/);

  const dangling = change(document(city), (data) => { data.hazards[0].tiles = ['unknown']; });
  assert.match((await post('inspect', dangling)).result.problems.join('\n'), /references unknown terrainTiles ID unknown/);

  const invalidCity = change(document(city), (data) => {
    data.policies.push({ ...data.policies[0], id: 'costly', cost: data.policies[0].cost + 1 });
    data.terrainTiles.push({ ...data.terrainTiles[0], id: 'island', x: 99 });
  });
  const inspected = await post('inspect', invalidCity);
  assert.equal(inspected.status, 200);
  assert.equal(inspected.result.ok, false);
  for (const expected of [/island is unreachable/, /costly is dominated by levee/]) {
    assert.match(inspected.result.problems.join('\n'), expected);
  }

  const invalidStrategy = change(document(strategy), (data) => {
    data.techs.find((row) => row.id === 'weights').requires = ['provincial-office'];
  });
  const cyclic = await post('inspect', invalidStrategy);
  assert.match(cyclic.result.problems.join('\n'), /dependency cycle/);

  await writeFile(path.join(root, city), invalidCity.text);
  const checked = await checkContent(root);
  assert.equal(checked.ok, false);
  assert.deepEqual(checked.files.find(({ id }) => id === city).problems, inspected.result.problems);
});

test('editor reviews and atomically saves an exact draft, rejecting stale or unowned writes', async (t) => {
  const { root, state, document, get, post, read } = await start(t);
  const doc = document(levels);
  const edit = { ...doc, text: doc.text.replace('Supply the suburbs.', 'Supply the breakwater.') };
  const disk = await read(levels);
  const { result: before } = await post('inspect', edit);
  assert.equal(before.ok, true);
  assert.match(before.diff, /^--- a\/design\/levels\.json\n\+\+\+ b\/design\/levels\.json/m);
  assert.match(before.diff, /^-.*Supply the suburbs\./m);
  assert.match(before.diff, /^\+.*Supply the breakwater\./m);
  assert.equal(await read(levels), disk);

  assert.equal((await post('save', edit, new URL(state.previewUrl).origin)).status, 403);
  assert.equal((await post('save', { ...edit, id: 'design/../ga.json' })).status, 404);
  const saved = await post('save', edit);
  assert.equal(saved.status, 200);
  assert.equal(saved.result.diff, before.diff);
  assert.equal(await read(levels), edit.text);
  assert.notEqual(saved.result.revision, doc.revision);
  assert.equal((await post('save', edit)).status, 409);

  const current = (await get()).documents[0];
  await writeFile(path.join(root, levels), current.text + '\n');
  assert.equal((await post('save', { ...current, text: disk })).status, 409);
  assert.equal(await read(levels), current.text + '\n');

  await rm(path.join(root, city));
  await symlink(path.join(root, strategy), path.join(root, city));
  const sibling = await read(strategy);
  const rejected = await post('save', { ...document(city), text: document(city).text + '\n' });
  assert.ok(rejected.status >= 400);
  assert.equal(await read(strategy), sibling);
});

test('browser edits difficulty and places a tile in the running game before diff and save', async (t) => {
  const browser = await openBrowser();
  t.after(() => browser.close());
  const { editor, read } = await start(t, { browser });
  const page = await browser.newPage({ viewport: { width: 1320, height: 960 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(editor.base);
  const getText = (selector) => page.locator(selector).innerText();
  const campaign = page.locator('#tables');
  await campaign.selectOption('checkpoints');
  await page.locator('#records').selectOption('1');
  const band = page.getByRole('spinbutton', { name: 'Difficulty band', exact: true });
  await band.fill('4');
  await band.press('Tab');
  assert.match(await getText('#curve-data'), /Band 4/);

  const levelBefore = await read(levels);
  const [response] = await Promise.all([
    page.waitForResponse((res) => res.url() === editor.base + '/api/difficulty', { timeout: 60_000 }),
    page.getByRole('button', { name: 'Measure draft' }).click(),
  ]);
  const verdict = await response.json();
  assert.equal(response.status(), 200, verdict.error);
  assert.equal(verdict.status, 'PASS', verdict.summary);
  await page.waitForFunction(() => !document.getElementById('measure').disabled);
  assert.match(await getText('#curve-status'), /^PASS/);
  assert.match(await getText('#curve-data'), /30% \(12 entries\)/);
  assert.equal(await read(levels), levelBefore);

  const world = page.frameLocator('#world');
  await world.getByRole('button', { name: 'Haul freight' }).click();
  assert.match(await world.locator('output').innerText(), /Turn 1/);
  await page.getByRole('button', { name: 'content.json', exact: true }).click();
  await campaign.selectOption('terrainTiles');
  await page.getByRole('button', { name: 'Place', exact: true }).click();
  const canvas = world.locator('canvas[data-editor-picking]');
  await canvas.waitFor();
  const { width, height } = await canvas.evaluate((element) => element.getBoundingClientRect().toJSON());
  // Centre of game tile (1, 1), accounting for the CSS-scaled canvas.
  await canvas.click({ position: { x: width * 249 / 600, y: height * 212 / 310 } });
  await page.waitForFunction(() => document.querySelector('#fields input[type=number]').value === '1');
  assert.equal(await page.getByLabel('X', { exact: true }).inputValue(), '1');
  assert.equal(await page.getByLabel('Y', { exact: true }).inputValue(), '1');
  assert.equal(JSON.parse(await read(city)).terrainTiles[0].x, 0);

  await page.getByRole('button', { name: 'Review changes' }).click();
  assert.match(await getText('#diff'), /^\+\s+"x": 1,/m);
  await page.getByRole('button', { name: 'Save file' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const saved = JSON.parse(await read(city)).terrainTiles[0];
  assert.deepEqual([saved.x, saved.y], [1, 1]);
  assert.deepEqual(errors, []);
});
