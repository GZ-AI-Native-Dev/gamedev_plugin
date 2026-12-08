import assert from 'node:assert/strict';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';

import { compileDialogue, buildDialogueRules } from '../../skills/ga-narrative/tools/compile-dialogue.mjs';
import { makeDialogueVoice } from '../../skills/ga-build/kit/life/dialogue.js';
import { checkManifest } from '../lib/assets.mjs';
import { loadEnv } from '../lib/env.mjs';
import { tableProblems } from '../lib/i18n.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const fixture = path.join(import.meta.dirname, 'fixtures/dialogue-dock');
const read = (file) => readFile(file, 'utf8');
const json = async (name) => JSON.parse(await read(path.join(fixture, 'game', name)));

async function mount(t) {
  const scratch = path.join(root, '.ga-tmp');
  await mkdir(scratch, { recursive: true });
  const dir = await mkdtemp(path.join(scratch, 'dialogue-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  await mkdir(path.join(dir, 'game/life'));
  for (const name of ['stage.js', 'dialogue.js']) {
    await copyFile(path.join(root, 'harness/skills/ga-build/kit/life', name), path.join(dir, 'game/life', name));
  }
  await copyFile(path.join(root, 'harness/kits/engine-templates/scene/game/ga-kernel.js'), path.join(dir, 'game/ga-kernel.js'));
  await buildDialogueRules(dir);
  return dir;
}

test('Ink compiler enforces script metadata and catches translations in every branch', async () => {
  const [source, en, zh, casting] = await Promise.all([
    read(path.join(fixture, 'game/data/dialogue.ink')),
    json('i18n/en.json'), json('i18n/zh-CN.json'), json('data/dialogue-casting.json'),
  ]);
  const tables = { en, 'zh-CN': zh };
  const compile = (input) => compileDialogue(input, tables, casting);
  const result = compile(source);
  assert.deepEqual(result.knots, ['dock', 'sheltered', 'snagged', 'catch']);
  assert.deepEqual(result.variables, ['slack']);
  assert.deepEqual(compile(source), result);
  assert.throws(() => compile(source.replace('expression:grin', 'expression:fake')), /unknown portrait expression jun.fake/);
  assert.throws(() => compile(source.replace('speaker:jun', 'speaker:nobody')), /unknown speaker nobody/);
  assert.throws(() => compile(source.replace(' # action:cast-now', '')), /tagged choice/);
  assert.throws(() => compile(source.replace('not slack:', 'unknown_condition:')), /unknown_condition/i);
  assert.throws(() => compile(source.replace('-> DONE', '-> dock')), /expected a knot/);
  assert.throws(() => compile(source.replace('dialogue.line.jun_rush', 'You there!')), /localized line/);
  delete zh['dialogue.choice.shelter'];
  delete en['dialogue.line.mei_slack'];
  assert.throws(() => compile(source), /zh-CN: missing dialogue translations: dialogue.choice.shelter/);
  zh['dialogue.choice.shelter'] = '去避流湾';
  assert.throws(() => compile(source), /en: missing dialogue translations: dialogue.line.mei_slack/);
  assert.throws(() => compileDialogue(source, { en }, casting), /zh-CN: missing dialogue translations/);
});

test('dialogue rules build is deterministic and checks shipped bytes without rewriting', async (t) => {
  const dir = await mount(t);
  assert.deepEqual(tableProblems(loadPackage(dir)), []);
  assert.deepEqual(checkManifest(loadPackage(dir)).problems, []);
  await buildDialogueRules(dir, { check: true });
  const rules = path.join(dir, 'game/rules.js');
  const original = await read(rules);
  await buildDialogueRules(dir);
  assert.equal(await read(rules), original);
  await writeFile(rules, 'stale\n');
  await assert.rejects(buildDialogueRules(dir, { check: true }), /game\/rules.js is out of date/);
  assert.equal(await read(rules), 'stale\n');
});

test('voice uses the matching locale and cast, prefers recorded clips, and cancels stale fallbacks', async () => {
  const casting = await json('data/dialogue-casting.json');
  const said = [];
  const voices = [{ lang: 'en-US', name: 'Samantha' }, { lang: 'zh-CN', name: 'Tingting' }];
  let cancellations = 0;
  let pauses = 0;
  let failPlay;
  const voice = makeDialogueVoice({
    casting,
    synthesis: { getVoices: () => voices, speak: (line) => said.push(line), cancel: () => cancellations++ },
    Utterance: class { constructor(text) { this.text = text; } },
    clips: { en: { 'dialogue.line.jun_rush': 'assets/rush.ogg' } },
    makeAudio(pathname) {
      assert.equal(pathname, 'assets/rush.ogg');
      return {
        play: () => new Promise((_resolve, reject) => { failPlay = reject; }),
        pause: () => pauses++,
      };
    },
  });
  const line = { speaker: 'jun', key: 'dialogue.line.jun_rush' };
  voice.play(line, 'en', 'Current or no current, I’m going first.');
  assert.deepEqual(said, []);
  voice.stop();
  failPlay(new Error('stale request'));
  await Promise.resolve();
  assert.equal(pauses, 1);
  assert.deepEqual(said, []);
  voice.play(line, 'en', 'Current or no current, I’m going first.');
  failPlay(new Error('missing clip'));
  await Promise.resolve();
  assert.equal(said[0].voice, voices[0]);
  assert.equal(said[0].text, 'Current or no current, I’m going first.');
  voice.play(line, 'zh-CN', '管它水急不急，我先来。');
  assert.equal(said[1].voice, voices[1]);
  assert.equal(said[1].rate, 1.04);
  assert.equal(said[1].text, '管它水急不急，我先来。');
  assert.equal(cancellations, 1);
});

test('live H2 subtitles, expressions and choices replay across the verification browser locales and ga env', { timeout: 60000 }, async (t) => {
  const dir = await mount(t);
  const env = await loadEnv(dir);
  t.after(() => env.close());
  const server = await serve(dir);
  t.after(() => server.close());
  const browser = await openBrowser();
  t.after(() => browser.close());
  const pkg = loadPackage(dir);

  for (const lang of ['en', 'zh-CN']) {
    const viewport = lang === 'en' ? pkg.viewport : { width: 390, height: 844 };
    const table = await json(`i18n/${lang}.json`);
    const { page, context, apiReady, errors, readinessError } = await openGame(browser, pkg, server.base, { lang, viewport });
    try {
      assert.equal(apiReady, true, readinessError ?? errors.join('\n'));
      const bubble = page.locator('#speech');
      const line = bubble.locator('[data-ga-life-line]');
      const action = (id) => page.locator(`[data-ga-action="${id}"]`);
      async function subtitle(key, speaker, expression) {
        await bubble.locator(`[data-expression="${expression}"]`).waitFor({ state: 'visible' });
        assert.equal(await line.textContent(), table[key]);
        assert.equal(await bubble.getAttribute('data-speaker'), speaker);
        await fitsViewport(viewport.width);
      }
      async function fitsViewport(width) {
        await page.waitForFunction((viewportWidth) => {
          const bubble = document.querySelector('#speech');
          const box = bubble.getBoundingClientRect();
          return !bubble.hidden && box.left >= 0 && box.right <= viewportWidth;
        }, width);
      }
      const state = () => page.evaluate(() => window.__GA__.state());
      env.reset(1);
      assert.deepEqual(await state(), env.api.state());
      await subtitle('dialogue.line.jun_rush', 'jun', 'grin');
      const alternate = lang === 'en' ? { width: 390, height: 844 } : pkg.viewport;
      await page.setViewportSize(alternate);
      await fitsViewport(alternate.width);
      await page.setViewportSize(viewport);
      await bubble.locator('[data-ga-dialogue-next]').click();
      await subtitle('dialogue.line.mei_pull', 'mei', 'watchful');
      await bubble.locator('[data-ga-dialogue-skip]').click();
      await bubble.waitFor({ state: 'hidden' });
      assert.deepEqual(await state(), env.api.state());
      assert.equal(await action('take-shelter').textContent(), table['dialogue.choice.shelter']);
      assert.deepEqual(env.api.actionTags('take-shelter'), ['K1:follow']);
      assert.deepEqual(env.api.actionTags('cast-now'), ['K1:violate']);

      const browserSnapshot = await page.evaluate(() => window.__GA__.snapshot());
      const headlessSnapshot = env.snapshot();
      await action('cast-now').click();
      assert.equal(env.step({ action: 'cast-now' }).status, 'lost');
      assert.deepEqual(await state(), env.api.state());
      await subtitle('dialogue.line.jun_snagged', 'jun', 'sheepish');

      await page.evaluate((snap) => window.__GA__.restore(snap), browserSnapshot);
      env.restore(headlessSnapshot);
      const trace = [];
      for (const id of ['take-shelter', 'set-net']) {
        await action(id).click();
        const frame = env.step({ action: id });
        assert.deepEqual(await state(), env.api.state());
        trace.push(frame.status);
      }
      assert.deepEqual(trace, ['playing', 'won']);
      await subtitle('dialogue.line.mei_catch', 'mei', 'smile');
      assert.equal(env.verify().success, true);

      await page.evaluate(() => window.__GA__.reset(1));
      env.reset(1);
      for (let i = 0; i < 3; i++) {
        await action('wait').click();
        env.step({ action: 'wait' });
      }
      assert.equal(await action('take-shelter').count(), 0);
      await bubble.locator('[data-ga-dialogue-next]').click();
      await subtitle('dialogue.line.mei_slack', 'mei', 'watchful');
      assert.deepEqual(await state(), env.api.state());
      assert.deepEqual(env.api.actionTags('cast-now'), ['K1:follow']);
      assert.deepEqual(errors, []);
      t.diagnostic(`${lang}: choice legality, three branches, UI skip and restore match headless rules`);
    } finally {
      await context.close();
    }
  }
  for (const [split, seed] of [['train', 1002], ['heldout', 2002]]) {
    assert.equal(env.reset({ split, seed, difficulty: 1 }).observation.slack, true);
    assert.equal(env.reset({ split, seed, difficulty: 2 }).observation.slack, false);
  }
});
