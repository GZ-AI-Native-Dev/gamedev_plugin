import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { chooseMatch, createRatingStore, expectedScore, replayChampion, scoreAgainst, stateHash, updateRating, validateLadder }
  from '../../skills/ga-environment/kit/human-ladder.js';
import { loadEnv } from '../lib/env.mjs';
import { openBrowser, serve } from '../lib/runtime.mjs';
import { materializeFixture } from './fixtures/materialize.mjs';

const directory = new URL('./fixtures/env-market-ladder/', import.meta.url);
const scratch = mkdtempSync(path.join(tmpdir(), 'ga-market-ladder-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
const packageDir = path.join(scratch, 'env-market-ladder');
materializeFixture('env-market-ladder', packageDir);
const read = (file) => readFile(new URL(file, directory), 'utf8');
const ladder = JSON.parse(await read('game/ladder.json'));
const identity = ladder.game;
const initial = { rating: 1000, uncertainty: 160, used: [] };
const decisionKey = (before) => {
  const store = before.shops.player;
  return before.day + ':' + (store.priced ? 'trade' : store.ordered ? 'price' : 'order');
};

test('rating updates by result, gains information, and persists once per task', () => {
  const win = updateRating(initial, 1200, 1);
  const loss = updateRating(initial, 1200, 0);
  const draw = updateRating(initial, 1000, 0.5);
  assert.ok(win.rating > initial.rating && loss.rating < initial.rating);
  assert.equal(draw.rating, initial.rating);
  assert.ok(draw.uncertainty < win.uncertainty && win.uncertainty < initial.uncertainty);
  assert.deepEqual([scoreAgainst(2, 1), scoreAgainst(2, 2), scoreAgainst(1, 2)], [1, 0.5, 0]);
  assert.throws(() => updateRating(initial, 1200, 0.25), /rating inputs/);

  const data = new Map();
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
  const store = createRatingStore(identity, { storage });
  const match = chooseMatch(ladder, store.read());
  const result = store.record(match, -999);
  const reloaded = createRatingStore(identity, { storage });
  assert.equal(result.recorded, true);
  assert.equal(result.points, 0);
  assert.deepEqual(reloaded.read(), { ...loss, used: result.profile.used });
  assert.equal(reloaded.record(match, 999).recorded, false);
  assert.deepEqual(reloaded.read(), result.profile);
  assert.deepEqual(createRatingStore({ ...identity, version: 'next' }, { storage }).read(), initial);

  const broken = createRatingStore(identity, {
    storage: { getItem: () => 'null', setItem: () => { throw new Error('Quota'); } },
  });
  assert.equal(broken.record(match, 999).profile.rating, win.rating);
  assert.equal(broken.record(match, 999).recorded, false);
});

test('matchmaking uses the shared band, favors its hard side, and needs a fresh paired seed', async () => {
  const manifest = JSON.parse(await read('ga.json'));
  assert.equal(validateLadder(ladder, manifest), ladder);
  const first = chooseMatch(ladder, initial);
  assert.equal(first.bot.name, 'informed');
  assert.equal(first.expected, expectedScore(1000, 1200));
  assert.equal(first.championTrace, first.trace);
  const next = chooseMatch(ladder, { ...initial, rating: 900 });
  assert.equal(next.bot.name, 'random');
  assert.equal(next.trace.initial.task.seed, next.championTrace.initial.task.seed);
  assert.deepEqual(next.trace.initial.state, next.championTrace.initial.state);
  assert.equal(chooseMatch(ladder, { ...initial, rating: 2000 }), null);
  assert.equal(chooseMatch(ladder, { ...initial, rating: 0 }), null);

  const store = createRatingStore(identity);
  const seeds = new Set();
  for (let i = 0; i < 8; i++) {
    const match = chooseMatch(ladder, store.read());
    const { seed } = match.trace.initial.task;
    assert.equal(seeds.has(seed), false);
    assert.ok(match.expected >= 0.2 && match.expected <= 0.8);
    seeds.add(seed);
    store.record(match, match.trace.outcomes.player.score);
  }
  assert.equal(chooseMatch(ladder, store.read()), null);

  const bad = structuredClone(ladder);
  bad.bots[0].traces[0].initial.task.split = 'heldout';
  assert.throws(() => validateLadder(bad, manifest), /showcase/);
  const copy = structuredClone(ladder);
  copy.bots[0].traces = copy.bots[0].traces.slice(0, 1);
  copy.bots[1].traces = copy.bots[1].traces.slice(1);
  assert.equal(chooseMatch(copy, { ...initial, rating: 900 }), null);
});

test('real arena decisions replay identically with tags, semantic comparisons and a verified score', async () => {
  const env = await loadEnv(packageDir);
  assert.deepEqual(identity, env.identity);
  const trace = ladder.bots.at(-1).traces[0];
  const world = {
    restore: () => env.restore(trace.initial),
    snapshot: env.api.snapshot,
    step: ({ player }) => env.step({ action: player }),
    verify: () => ({ player: env.verify('player') }),
  };
  env.restore(trace.initial);
  const human = { initial: env.api.snapshot(), decisions: [] };
  for (const move of ['crate-full', 'discount', 'open', 'open']) {
    const before = env.api.snapshot();
    const { tags } = env.step({ action: move });
    human.decisions.push({ before, move, tags: tags.player });
  }
  const replay = () => replayChampion({ trace, human, world, decisionKey });
  const first = replay();
  assert.deepEqual(replay(), first);
  assert.deepEqual(first.beats.map(({ after }) => stateHash(after)), trace.frames.map(({ hash }) => hash));
  assert.deepEqual(first.outcome, trace.outcomes);
  assert.equal(first.beats[0].highlight, false, 'neutral order differences stay unmarked');
  assert.equal(first.beats[0].player.move, 'crate-full');
  assert.equal(first.beats[1].highlight, true);
  assert.deepEqual(first.beats[1].knowledge, ['K2:follow', 'K2:violate']);
  const secondDayOrder = first.beats.find(({ before }) => before.day === 2);
  assert.equal(secondDayOrder.player.move, 'open');
  assert.ok(first.beats.filter(({ highlight }) => highlight).every(({ knowledge }) => knowledge.length));
  assert.ok(first.beats.filter(({ before }) => before.day > 2).every(({ highlight }) => !highlight));

  const changed = structuredClone(trace);
  changed.frames[0].hash = '0';
  assert.throws(() => replayChampion({ trace: changed, human, world, decisionKey }), /diverged at frame 1/);
  const invalidOutcome = structuredClone(trace);
  invalidOutcome.outcomes.player.score++;
  assert.throws(() => replayChampion({ trace: invalidOutcome, human, world, decisionKey }), /verifier/);
  assert.throws(() => replayChampion({
    trace, human: { ...human, initial: { ...human.initial, seed: 1 } }, world, decisionKey,
  }), /same starting state/);
});

test('browser rates a shop run and replays the same champion in the world in both locales', async (t) => {
  const server = await serve(packageDir);
  t.after(() => server.close());
  const browser = await openBrowser();
  t.after(() => browser.close());
  const recorded = ladder.bots.at(-1).traces[0];
  for (const [lang, viewport] of [['en', { width: 1280, height: 720 }], ['zh-CN', { width: 390, height: 844 }]]) {
    await t.test(lang, async () => {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(server.base + '/game/index.html?fast=1&lang=' + lang);
        await page.waitForFunction(() => window.__GA__);
        const state = () => page.evaluate(() => window.__GA__.state());
        assert.deepEqual(await state(), recorded.initial.state);
        assert.match(await page.locator('#rating').innerText(), /1000 ± 160/);
        const click = (id) => page.locator('[data-ga-action="' + id + '"]').click();
        await click('crate-full');
        await click('discount');
        let opens = 0;
        while (await page.locator('[data-ga-action="open"]').isVisible() && opens++ < 14) await click('open');
        assert.match(await page.locator('#receipt').innerText(), lang === 'en' ? /Lost/ : /负/);
        const terminal = await state();
        const ratingText = await page.locator('#rating').innerText();
        assert.match(ratingText, /969 ± 149/);

        await page.locator('#watch').click();
        const nextBeat = page.locator('#next');
        await nextBeat.click();
        assert.equal(await page.locator('.coach-mark').count(), 0);
        await nextBeat.click();
        assert.equal(await page.locator('#stage').getAttribute('data-replay-hash'), recorded.frames[1].hash);
        assert.deepEqual(await page.locator('.coach-mark').evaluateAll((markers) =>
          markers.map((marker) => marker.dataset.anchor)), ['register', 'sale-tag']);
        assert.match(await page.locator('.coach-mark.champion').innerText(), lang === 'en' ? /Champion/ : /冠军/);
        assert.deepEqual(await state(), terminal, 'replay leaves the human run intact');
        await page.locator('#pause').click();
        await page.waitForFunction((n) => Number(document.querySelector('#stage').dataset.replayFrame) === n,
          recorded.frames.length);
        assert.equal(await page.locator('#stage').getAttribute('data-replay-hash'), recorded.frames.at(-1).hash);
        assert.match(await page.locator('#receipt').innerText(), /\$236/);
        await page.locator('#leaveReplay').click();
        assert.deepEqual(await state(), terminal);
        assert.equal(await page.locator('#rating').innerText(), ratingText);

        await page.reload();
        await page.waitForFunction(() => window.__GA__);
        assert.notEqual((await state()).seed, recorded.initial.task.seed);
        assert.equal(await page.locator('#rating').innerText(), ratingText);

        await page.goto(server.base + '/game/index.html?seed=17&fast=1&lang=' + lang);
        await page.waitForFunction(() => window.__GA__);
        assert.equal((await state()).seed, 17);
        opens = 0;
        while (await page.locator('[data-ga-action="open"]').isVisible() && opens++ < 14) await click('open');
        await page.locator('#watch').click();
        await page.locator('#next').click();
        assert.equal(await page.locator('#stage').getAttribute('data-replay-frame'), '1');
        await page.locator('#leaveReplay').click();
        assert.equal(await page.locator('#rating').innerText(), ratingText);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});

test('the standalone fixture ships the same browser kit', async () => {
  assert.equal(await read('game/human-ladder.js'),
    await readFile(new URL('../../skills/ga-environment/kit/human-ladder.js', import.meta.url), 'utf8'));
});
