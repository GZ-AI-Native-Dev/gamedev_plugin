import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { playEpisode } from '../lib/arena.mjs';
import { loadEnv } from '../lib/env.mjs';
import { openBrowser, serve } from '../lib/runtime.mjs';
import { createAgentSeat, openSeatPolicy } from '../../skills/ga-environment/kit/agent-seat.mjs';
import { serveMarket } from './fixtures/env-market-duo/serve.mjs';
import { materializeFixture } from './fixtures/materialize.mjs';

const scratch = mkdtempSync(path.join(tmpdir(), 'ga-market-duo-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
const dir = path.join(scratch, 'env-market-duo');
materializeFixture('env-market-duo', dir);
const task = { seed: 700041, split: 'showcase', scenario: 'rival', difficulty: 3 };
const humanRecord = Array(14).fill('open');
const rivalRecord = Array.from({ length: 14 }, () => ['crate-full', 'discount', 'open']).flat();
function recorded(actions, seen = []) {
  let at = 0;
  return {
    act(input) {
      const action = actions[at++];
      assert.ok(input.legal.some(({ id }) => id === action), String(action));
      seen.push(input);
      return action;
    },
  };
}
async function playMixed(env, memorySize = 2) {
  env.reset(task);
  const input = [];
  const driver = createAgentSeat({ env, seat: 'rival', policy: recorded(rivalRecord, input), memorySize });
  try {
    for (const action of humanRecord) {
      driver.stepHuman('player', action);
      while (env.active()[0] === 'rival') await driver.stepAgent();
    }
    return { trace: driver.trace(), input };
  } finally { await driver.close(); }
}

test('a mixed recorded match replays exactly in the arena and either store can win using those moves', async (t) => {
  const env = await loadEnv(dir);
  t.after(() => env.close());
  const { trace, input } = await playMixed(env);
  assert.deepEqual(await playMixed(env), { trace, input });
  assert.equal(trace.frames.length, 56);
  assert.equal(input.length, 42);
  assert.deepEqual(input[0].memory, []);
  assert.deepEqual(input[3].memory.map(({ move }) => move), ['discount', 'open']);
  const replay = await playEpisode(env, task, [recorded(humanRecord), recorded(rivalRecord)], { keepTrace: true });
  assert.deepEqual(trace.frames.map(({ hash, rewards, tags }) => ({ hash, rewards, tags })),
    replay.trace.frames.map(({ hash, rewards, tags }) => ({ hash, rewards, tags })));
  assert.deepEqual(trace.outcomes, replay.outcomes);
  assert.equal(trace.outcomes.rival.outcome, 'won');
  const reverse = await playEpisode(env, task, [recorded(rivalRecord), recorded(humanRecord)]);
  assert.deepEqual(reverse.outcomes.player, trace.outcomes.rival);
  assert.deepEqual(reverse.outcomes.rival, trace.outcomes.player);
});

test('private history, shocks, future weather, RNG and seed stay out of rival policy inputs', async (t) => {
  const env = await loadEnv(dir);
  t.after(() => env.close());
  env.reset(task);
  env.step({ seat: 'player', action: 'open' });
  assert.equal(env.leakCheck().pass, true);
  const base = env.snapshot();
  const changed = structuredClone(base);
  const { state } = changed;
  state._rng++;
  state.shocks[0]++;
  state.weather[1] = state.weather[1] === 'rain' ? 'fair' : 'rain';
  Object.assign(state.shops.player, { fresh: 12, cash: 120, price: 14 });
  state.events.push({ kind: 'delivery', seat: 'player', at: 'dock-large' });
  // Verify hidden differences exist before comparing the inputs over two rival decisions.
  assert.notDeepEqual(state, base.state);
  const inputs = [];
  for (const snapshot of [base, changed]) {
    env.restore(snapshot);
    const seen = [];
    const driver = createAgentSeat({ env, seat: 'rival', policy: recorded(['crate-full', 'discount'], seen) });
    assert.throws(() => driver.stepHuman('player', 'open'), /inactive/);
    await driver.stepAgent();
    await driver.stepAgent();
    await driver.close();
    inputs.push(seen);
  }
  assert.deepEqual(...inputs);
  const [first, second] = inputs[0];
  assert.deepEqual(Object.keys(first), ['observation', 'legal', 'memory']);
  assert.deepEqual(first.observation, {
    day: 1, days: 14, weekday: base.state.weekStart, weather: 'fair', forecast: 8,
    cash: 180, fresh: 0, aged: 0, price: 11, sales: 0, waste: 0, rent: 29, target: 130, rival: true,
  });
  assert.deepEqual(second.memory, [{ observation: first.observation, move: 'crate-full' }]);
});

test('deadline, illegal intent and exhausted calls fall back through the legal mask', async (t) => {
  const env = await loadEnv(dir);
  t.after(() => env.close());
  await assert.rejects(openSeatPolicy('codex', { dir, env }), /allowModel/);
  await assert.rejects(openSeatPolicy('claude', { dir, env }), /allowModel/);
  await assert.rejects(openSeatPolicy('llm+provider:config.json', { dir, env, allowModel: true }), /explicitly/);
  env.reset(task);
  const policy = { act(input) {
    input.legal.push({ id: 'bogus' });
    input.observation.cash = -999;
    return 'bogus';
  } };
  const driver = createAgentSeat({ env, seat: 'rival', policy, fallback: () => 'crate-half', maxCalls: 1 });
  driver.stepHuman('player', 'open');
  await driver.stepAgent();
  await driver.stepAgent();
  const decisions = driver.trace().frames.slice(1).map(({ decisions }) => decisions.rival);
  assert.deepEqual(decisions.map(({ cause, move, call }) => [cause, move, call]),
    [['invalid-intent', 'crate-half', 1], ['call-budget', 'open', 1]]);
  assert.equal(decisions[0].observation.cash, 180);
  assert.deepEqual(decisions[1].memory[0].observation, decisions[0].observation);
  await driver.close();

  env.reset(task);
  let cancelled = false;
  let resolveLate;
  const slow = createAgentSeat({ env, seat: 'rival', timeoutMs: 15, fallback: () => 'crate-half',
    policy: { act(_input, { signal }) {
      signal.addEventListener('abort', () => { cancelled = true; });
      return new Promise((resolve) => { resolveLate = resolve; });
    } },
  });
  slow.stepHuman('player', 'open');
  const pending = slow.stepAgent();
  await assert.rejects(slow.stepAgent(), /inactive/);
  await pending;
  assert.equal(cancelled, true);
  resolveLate('crate-full');
  await slow.stepAgent();
  assert.deepEqual(slow.trace().frames.slice(1).map(({ decisions }) => decisions.rival.cause),
    ['timeout', 'policy-suspended']);
  assert.equal(env.active()[0], 'player');
  await slow.close();
});

test('browser plays a live two-shop match, stages the rival and reports the rules-verified winner', async () => {
  const app = await serveMarket(dir, { policyFactory: () => recorded(rivalRecord) });
  const staticServer = await serve(dir);
  let browser;
  try {
    browser = await openBrowser();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const url = new URL(app.url);
    const post = (body) => fetch(new URL('/live', url), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal((await post({ op: 'agent', match: 1, revision: 0 })).status, 422);
    assert.equal((await post({ op: 'human', action: 'open', match: 1, revision: 1 })).status, 409);
    // Watch the first stock and price changes before moving on to the final receipt.
    await page.goto(url.href);
    const open = page.locator('[data-ga-action="open"]');
    let finishDeliveryRead, finishPriceRead;
    const deliveryRead = new Promise((resolve) => { finishDeliveryRead = resolve; });
    const priceRead = new Promise((resolve) => { finishPriceRead = resolve; });
    const liveRoute = new URL('/live', url).href;
    const holdNextMove = async (route) => {
      const request = route.request().postDataJSON();
      // Keep each real transition on screen until we have read its bubble and shelf.
      if (request?.op === 'agent' && request.revision === 2) await deliveryRead;
      if (request?.op === 'agent' && request.revision === 3) await priceRead;
      await route.continue();
    };
    await page.route(liveRoute, holdNextMove);
    try {
      const tag = page.locator('#rival-tag');
      await open.click();
      const delivery = page.locator('#bubble[data-event=delivery]');
      await delivery.waitFor({ state: 'visible' });
      assert.match(await delivery.innerText(), /12 in!/);
      assert.match(await tag.innerText(), /\$11/);
      finishDeliveryRead();
      const price = page.locator('#bubble[data-event=price]');
      await price.waitFor({ state: 'visible' });
      assert.match(await price.innerText(), /\$8/);
      assert.match(await tag.innerText(), /\$8/);
      finishPriceRead();
      await open.waitFor({ state: 'visible' });
      assert.match(await tag.innerText(), /\$11/);
    } finally {
      finishDeliveryRead();
      finishPriceRead();
      await page.unroute(liveRoute, holdNextMove);
    }

    url.searchParams.set('fast', '1');
    await page.goto(url.href);
    for (let i = 1; i < 14; i++) await open.click();
    await page.locator('#ending').waitFor({ state: 'visible' });
    const trace = app.trace();
    assert.equal(trace.outcomes.rival.outcome, 'won');
    assert.equal(trace.frames.length, 56);
    assert.match(await page.locator('#result').innerText(), /Juniper Grocery/);
    const recap = await page.locator('#recap').innerText();
    assert.match(recap, /Received 12 crates/);
    assert.match(recap, /Set the tag to \$8/);
    const replay = await loadEnv(dir);
    try { assert.deepEqual(trace, (await playMixed(replay, 4)).trace); } finally { replay.close(); }
    await page.locator('#reopen').click();
    await open.waitFor({ state: 'visible' });
    assert.match(await page.locator('#day').innerText(), /Day 1 \/ 14/);
    assert.equal(app.trace().frames.length, 0);

    await page.setViewportSize({ width: 390, height: 844 });
    url.searchParams.set('lang', 'zh-CN');
    await page.goto(url.href);
    await open.waitFor({ state: 'visible' });
    assert.equal(await open.innerText(), '开柜营业');
    assert.equal(await page.locator('#rival-sign').innerText(), '杜松杂货铺');
    await page.goto(staticServer.base + '/game/index.html?lang=en&fast=1');
    await open.click();
    await open.waitFor({ state: 'visible' });
    assert.match(await page.locator('#day').innerText(), /Day 2 \/ 14/);
    assert.equal(await page.evaluate(() => window.__GA__.state().shops.rival.unitsSold > 0), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await staticServer.close();
    await app.close();
  }
});
