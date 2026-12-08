import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { checkManifest } from '../lib/assets.mjs';
import { loadEnv } from '../lib/env.mjs';
import { tableProblems } from '../lib/i18n.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';
import { buildDialogueRules, compileDialogue } from '../../skills/ga-narrative/tools/compile-dialogue.mjs';
import { setupBakery } from './fixtures/dialogue-bakery/setup.mjs';

const read = (file) => readFile(file, 'utf8');
const readJson = async (file) => JSON.parse(await read(file));

async function mount(t) {
  const dir = await setupBakery();
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

const routes = [
  { actions: ['mix', 'bake'], holder: 'nell', memory: null, line: 'nell_ticket', ticks: 3 },
  { actions: ['try-oven', 'mix', 'bake'], holder: 'ben', memory: 'tried_oven', line: 'ben_remembers', ticks: 1 },
  { actions: ['wait', 'mix', 'bake'], holder: 'mia', memory: 'stayed_quiet', line: 'mia_remembers', ticks: 2 },
];

function checkHatch(frame, route) {
  const { story } = frame;
  assert.equal(story.scene, 'hatch');
  assert.deepEqual(story.inventory, { ticket: route.holder, loaf: 'nell' });
  assert.deepEqual(story.memory, {
    ben: { tried_oven: route.memory === 'tried_oven' }, mia: { stayed_quiet: route.memory === 'stayed_quiet' },
  });
  assert.equal(story.variables.ticks, route.ticks);
  assert.deepEqual(story.lines.map(({ key, speaker }) => [key, speaker]), [[`dialogue.line.${route.line}`, route.holder]]);
  assert.deepEqual(story.choices.map(({ id }) => id), [`check-${route.holder}`, 'wait']);
  assert.equal(story.choices[1].idle, true);
}

test('persistent Ink builds reproducibly and validates scene syntax, translations and state metadata', async (t) => {
  const dir = await mount(t);
  const game = path.join(dir, 'game');
  const [source, config, casting, en, zh] = await Promise.all([
    read(path.join(game, 'data/dialogue.ink')), readJson(path.join(game, 'data/dialogue-runtime.json')),
    readJson(path.join(game, 'data/dialogue-casting.json')), readJson(path.join(game, 'i18n/en.json')),
    readJson(path.join(game, 'i18n/zh-CN.json')),
  ]);
  const tables = { en, 'zh-CN': zh };
  const compile = (ink, options = config) => compileDialogue(ink, tables, casting, options);
  assert.deepEqual(compile(source).runtime, { ...config, actors: ['ben', 'mia', 'nell'] });
  assert.throws(() => compile(source, { ...config, start: 'missing' }), /declared start knot/);
  assert.throws(() => compile(source, { ...config, items: { ticket: 'mixed' } }), /owner variable/);
  assert.throws(() => compile(source, { ...config, memory: { mia: ['ticks'] } }), /must be a boolean/);
  assert.throws(() => compile(source.replace('-> bench', '-> missing')), /missing/i);
  assert.throws(() => compile(source.replace('scene.bench', 'scene bench')), /localized line/);
  assert.throws(() => compile(source.replace('# action:mix] -> first_mix', '# action:bad] -> first_mix')), /conflicting metadata/);
  delete zh['dialogue.line.ben_remembers'];
  assert.throws(() => compile(source), /zh-CN: missing dialogue translations: dialogue.line.ben_remembers/);
  assert.deepEqual(tableProblems(loadPackage(dir)), []);
  assert.deepEqual(checkManifest(loadPackage(dir)).problems, []);
  await buildDialogueRules(dir, { check: true });
  const compiled = path.join(game, 'rules.js');
  const original = await read(compiled);
  await buildDialogueRules(dir);
  assert.equal(await read(compiled), original);
  await writeFile(compiled, 'stale\n');
  await assert.rejects(buildDialogueRules(dir, { check: true }), /out of date/);
  assert.equal(await read(compiled), 'stale\n');
});

test('Node environment restores every ticket route and preserves the pending deadline', async (t) => {
  const env = await loadEnv(await mount(t));
  t.after(() => env.close());
  for (const route of routes) {
    env.reset(1);
    assert.equal(env.api.step('bake'), false);
    assert.deepEqual(env.api.actionTags('mix'), ['K1:follow']);
    assert.deepEqual(env.api.actionTags('try-oven'), ['K1:violate']);
    for (const id of route.actions) {
      env.step({ action: id });
      if (id === 'wait') assert.deepEqual(env.api.state().story.lines, []);
    }
    checkHatch(env.api.state(), route);
    const saved = JSON.parse(JSON.stringify(env.snapshot()));
    assert.equal(env.api.step(`check-${route.holder === 'mia' ? 'ben' : 'mia'}`), false);
    const rival = routes.find(({ holder }) => holder !== route.holder);
    env.reset(1);
    for (const id of rival.actions) env.step({ action: id });
    assert.equal(env.api.state().story.inventory.ticket, rival.holder);
    env.restore(saved);
    assert.deepEqual(env.snapshot(), saved);
    const id = `check-${route.holder}`;
    assert.equal(env.step({ action: id }).status, 'won');
    assert.deepEqual(env.verify(), { success: true, outcome: 'won', score: 1 });
    assert.deepEqual(env.api.state().story.inventory, { ticket: route.holder, loaf: 'mia' });
    const finished = env.snapshot();
    env.restore(saved);
    assert.equal(env.step({ action: id }).status, 'won');
    assert.deepEqual(env.snapshot(), finished);
  }
  for (const [split, seed] of [['train', 1001], ['heldout', 2001]]) {
    const deadlines = [0, 1, 2].map((difficulty) => env.reset({ seed, split, difficulty }).observation.ticks);
    assert.ok(deadlines[0] > deadlines[1] && deadlines[1] > deadlines[2]);
    assert.throws(() => env.reset({ seed, split: split === 'train' ? 'heldout' : 'train' }), /outside split/);
  }
  env.reset(1);
  for (const id of ['try-oven', 'mix', 'bake']) env.step({ action: id });
  assert.deepEqual(env.leakCheck(), { pass: true, variants: 1, leaks: [] });
  const beforeGrace = env.snapshot();
  assert.equal(env.step({ action: 'wait' }).status, 'lost');
  assert.deepEqual(env.verify(), { success: false, outcome: 'lost', score: 0 });
  assert.deepEqual(env.api.state().story.inventory, { ticket: 'ben', loaf: 'nell' });
  env.restore({ ...beforeGrace, state: { ...beforeGrace.state, courtesyHold: true } });
  assert.equal(env.step({ action: 'wait' }).status, 'playing');
  assert.deepEqual(env.observe().heard, ['dialogue.line.mia_grace']);
  assert.equal(env.step({ action: 'wait' }).status, 'lost');
});

test('invalid story transitions fail without stepping the shared kernel', async (t) => {
  const dir = await mount(t);
  const file = path.join(dir, 'game/data/dialogue.ink');
  const source = await read(file);
  await writeFile(file, source.replace('~ ticket_owner = "ben"', '~ ticket_owner = "missing"')
    .replace('=== bench_wait ===\n~ ticks = ticks - 1\n-> bench', '=== bench_wait ===\n-> bench_wait'));
  await buildDialogueRules(dir);
  const env = await loadEnv(dir);
  t.after(() => env.close());
  env.reset(1);
  const opening = env.snapshot();
  assert.throws(() => env.step({ action: 'try-oven' }), /Unknown owner of Ink item ticket/);
  assert.deepEqual(env.snapshot(), opening);
  env.step({ action: 'mix' });
  const mixed = env.snapshot();
  assert.throws(() => env.step({ action: 'wait' }), /exceeded 20000 instructions/);
  assert.deepEqual(env.snapshot(), mixed);
  env.restore({ ...mixed, state: { ...mixed.state, story: { ...mixed.state.story, program: 'other' } } });
  assert.throws(() => env.step({ action: 'bake' }), /different program or format/);
});

test('The verification browser clicks and save files replay the same Ink story in both languages and layouts', { timeout: 120000 }, async (t) => {
  const dir = await mount(t);
  const env = await loadEnv(dir);
  t.after(() => env.close());
  const server = await serve(dir);
  t.after(() => server.close());
  const browser = await openBrowser();
  t.after(() => browser.close());
  const pkg = loadPackage(dir);
  const shots = process.env.GA_DIALOGUE_SHOTS_DIR && path.resolve(process.env.GA_DIALOGUE_SHOTS_DIR);
  if (shots) await mkdir(shots, { recursive: true });
  const witness = [];

  for (const lang of ['en', 'zh-CN']) {
    const strings = await readJson(path.join(dir, 'game/i18n', `${lang}.json`));
    for (const [device, viewport] of Object.entries({ desktop: pkg.viewport, phone: { width: 390, height: 844 } })) {
      const { page, context, apiReady, httpStatus, errors, readinessError } = await openGame(browser, pkg, server.base, {
        lang, viewport, seed: 1, fast: false,
      });
      try {
        assert.equal(httpStatus, 200);
        assert.equal(apiReady, true, readinessError ?? errors.join('\n'));
        const state = () => page.evaluate(() => window.__GA__.state());
        const browserSnapshot = () => page.evaluate(() => window.__GA__.snapshot());
        const reset = () => page.evaluate(() => window.__GA__.reset(1));
        const restore = (snapshot) => page.evaluate((snap) => window.__GA__.restore(snap), snapshot);
        const getAction = (id) => page.locator(`[data-ga-action="${id}"]`);
        const subtitle = page.locator('[data-ga-life-line]');
        const checkLayout = async () => {
          const violations = await page.evaluate(() => {
            const items = [...document.querySelectorAll('h1, #clock, #speech, #result, button')]
              .filter((element) => element.getClientRects().length);
            return items.filter((element) => {
              const b = element.getBoundingClientRect();
              return b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5;
            }).map((element) => element.textContent);
          });
          assert.deepEqual(violations, []);
        };
        const shot = async (name) => {
          await checkLayout();
          if (shots) await page.screenshot({ path: path.join(shots, `${device}-${lang}-${name}.png`) });
        };
        const click = async (id) => {
          assert.ok(await getAction(id).getAttribute('data-ga-world-object'));
          await getAction(id).click();
          env.step({ action: id });
          assert.deepEqual(await state(), env.api.state());
          return env.hash();
        };

        env.reset(1);
        assert.deepEqual(await state(), env.api.state());
        assert.equal(await subtitle.textContent(), strings['dialogue.line.ben_oven']);
        await shot('opening');
        await page.locator('[data-ga-dialogue-next]').click();
        assert.equal(await subtitle.textContent(), strings['dialogue.line.nell_flour']);
        await page.locator('#save').click();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('#load:enabled').click();
        assert.equal(await subtitle.textContent(), strings['dialogue.line.nell_flour']);
        assert.deepEqual(await state(), env.api.state());
        await page.locator('[data-ga-dialogue-skip]').click();
        assert.equal(await subtitle.isVisible(), false);

        for (const route of routes) {
          env.reset(1);
          await reset();
          const hashes = [];
          for (const id of route.actions) {
            hashes.push(await click(id));
            if (id === 'wait') assert.equal(await subtitle.isVisible(), false);
          }
          checkHatch(await state(), route);
          const label = `dialogue.choice.check_${route.holder}`;
          const key = `dialogue.line.${route.line}`;
          const handoff = `check-${route.holder}`;
          assert.equal(await subtitle.textContent(), strings[key]);
          assert.equal(await getAction(handoff).textContent(), strings[label]);
          assert.equal(await page.locator('#speech').getAttribute('data-speaker'), route.holder);
          const browserSave = await browserSnapshot();
          const nodeSave = env.snapshot();
          assert.deepEqual(browserSave, nodeSave.state);

          if (route.holder === 'ben') {
            await shot('hatch');
            await page.locator('[data-ga-locale-switch]').click();
            const alt = lang === 'en' ? 'zh-CN' : 'en';
            assert.equal(await page.locator('html').getAttribute('lang'), alt);
            const altStrings = await readJson(path.join(dir, 'game/i18n', `${alt}.json`));
            assert.equal(await subtitle.textContent(), altStrings[key]);
            assert.deepEqual(await state(), browserSave);
            await page.locator('[data-ga-locale-switch]').click();
          }

          env.reset(2);
          env.restore({ ...nodeSave, state: browserSave });
          await reset();
          await restore(nodeSave.state);
          assert.equal(await getAction(handoff).textContent(), strings[label]);
          hashes.push(await click(handoff));
          assert.equal(await page.locator('#result strong').textContent(), strings.won);
          assert.equal(env.verify().success, true);
          if (route.holder === 'ben') {
            if (shots) await page.waitForTimeout(740);
            await shot('served');
          }
          witness.push({ lang, device, actions: [...route.actions, handoff], hashes, ticketOwner: route.holder,
            reaction: key, loafOwner: (await state()).story.inventory.loaf, result: env.verify() });
        }
        env.reset(1);
        await reset();
        for (let i = 0; i < 5; i++) await click('wait');
        assert.equal(await page.locator('#result strong').textContent(), strings.lost);
        assert.equal(env.verify().success, false);
        await shot('closed');
        await page.locator('#result button').click();
        env.reset(1);
        assert.deepEqual(await state(), env.api.state());
        if (lang === 'en' && device === 'desktop') {
          const frames = () => page.evaluate(async () => {
            const canvas = document.querySelector('#bakery');
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const first = canvas.toDataURL();
            await new Promise((resolve) => setTimeout(resolve, 160));
            return [first, canvas.toDataURL()];
          });
          const [ordinaryFirst, ordinaryLast] = await frames();
          assert.notEqual(ordinaryFirst, ordinaryLast);
          await page.emulateMedia({ reducedMotion: 'reduce' });
          const [reducedFirst, reducedLast] = await frames();
          assert.equal(reducedFirst, reducedLast);
        }
        assert.deepEqual(errors, []);
        t.diagnostic(`${device} ${lang}: 3 merged routes, 1 loss, cross-host restore, browser reload and restart matched`);
      } finally {
        await context.close();
      }
    }
  }
  for (const route of routes) {
    const hashes = witness.filter(({ ticketOwner }) => ticketOwner === route.holder).map((row) => row.hashes);
    assert.equal(hashes.length, 4);
    assert.ok(hashes.every((row) => JSON.stringify(row) === JSON.stringify(hashes[0])));
  }
  if (shots) await writeFile(path.join(shots, 'browser-replays.json'), JSON.stringify(witness, null, 2) + '\n');
});
