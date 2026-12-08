import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { MessageChannel } from 'node:worker_threads';
import { connectHTTP, connectStdio } from '../../agent-api/js/ga-env.mjs';
import { makeLadder, playEpisode, runArena, sampleTasks } from '../lib/arena.mjs';
import { runWindow } from '../lib/window.mjs';
import { loadEnv, serveHTTP, waitForWorkerReply } from '../lib/env.mjs';
import { runEvolution } from '../lib/evolve.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const MARKET = path.join(import.meta.dirname, 'fixtures/env-market');
const STARTER = path.join(ROOT, 'harness/kits/engine-templates/browser');
const TMP = path.join(ROOT, '.ga-tmp');
const exec = promisify(execFile);
const cli = path.join(ROOT, 'harness/cli/ga.mjs');

async function scratch(t) {
  await mkdir(TMP, { recursive: true });
  const dir = await mkdtemp(path.join(TMP, 'env-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function inBrowser(t, dir) {
  // The turn-based starter deliberately leaves the package-level genre and goal blank.
  const pkg = dir === STARTER
    ? { root: dir, manifest: { entry: 'game/index.html' }, viewport: { width: 1280, height: 720 } }
    : loadPackage(dir);
  const browser = await openBrowser();
  const server = await serve(pkg.root);
  t.after(async () => { await browser.close(); await server.close(); });
  const { page, apiReady, errors } = await openGame(browser, pkg, server.base, { seed: 17 });
  assert.equal(apiReady, true);
  assert.deepEqual(errors, []);
  return page;
}

test('The verification browser → Node traces match every hash on starter and market', async (t) => {
  for (const dir of [STARTER, MARKET]) {
    await t.test(path.basename(dir), async (inner) => {
      const page = await inBrowser(inner, dir);
      const env = await loadEnv(dir);
      const trace = await page.evaluate(() => {
        const api = window.__GA__, hash = window.__GA_AGENTS__.hash;
        api.reset(17);
        const initial = hash(api.state()), frames = [];
        for (let i = 0; i < 60 && api.status() === 'playing'; i++) {
          const actions = api.legalActions();
          const action = actions[i % 3 === 2 ? actions.length - 1 : i % actions.length];
          api.step(action.id);
          frames.push({ id: action.id, hash: hash(api.state()) });
        }
        return { initial, frames, status: api.status() };
      });
      env.reset(17);
      assert.equal(env.hash(), trace.initial);
      assert.ok(trace.frames.length >= 14);
      for (const [i, { id, hash }] of trace.frames.entries()) {
        env.step({ action: id });
        assert.equal(env.hash(), hash, 'step ' + (i + 1));
      }
      assert.equal(env.api.status(), trace.status);
      inner.diagnostic(trace.frames.length + ' browser steps matched');
    });
  }
});

test('round trip through JSON-lines and HTTP clients including the .py client VecEnv', async (t) => {
  const server = await serveHTTP(await loadEnv(MARKET));
  t.after(() => server.close());
  for (const client of [connectStdio(MARKET), connectHTTP(server.url)]) {
    try {
      const description = await client.describe();
      assert.equal(description.id, 'env-market');
      const starting = await client.reset({ seed: 100004, split: 'train', difficulty: 3 });
      assert.equal(starting.legal.length, 3);
      assert.deepEqual(await client.request('seats'), ['player']);
      assert.deepEqual(JSON.parse(await client.request('observe', { view: 'text' })), starting.observation);
      const [tool] = await client.request('tools');
      assert.equal(tool.function.name, 'act');
      assert.deepEqual(tool.function.parameters.properties.id.enum, starting.legal.map(({ id }) => id));
      assert.equal((await client.request('leak-check')).pass, true);
      const saved = await client.snapshot();
      const first = await client.step('crate-half');
      assert.equal(first.rewards.player, -30);
      assert.equal(first.observation.fresh, 6);
      assert.deepEqual(first.observation, await client.observe('player'));
      assert.deepEqual(first.legal, await client.legal('player'));
      await assert.rejects(client.step('crate-half'), /Illegal action/);
      assert.deepEqual(await client.restore(saved), starting);
      assert.deepEqual(await client.step('crate-half'), first);
    } finally { await client.close(); }
  }
  await server.closed;
  const output = await exec('python3', ['-B', '-c', `
from ga_env import VecEnv
with VecEnv(${JSON.stringify(MARKET)}, 2) as env:
    observations, infos = env.reset(seeds=[7, 9])
    assert [o["fresh"] for o in observations] == [0, 0]
    observations, rewards, done, truncated, _ = env.step(["crate-half", "crate-full"])
    assert [o["fresh"] for o in observations] == [6, 12]
    assert rewards == [-30, -60] and done == truncated == [False, False]
print("two workers passed")
`], { cwd: path.join(ROOT, 'harness/agent-api/python') });
  assert.equal(output.stdout.trim(), 'two workers passed');
});

test('simultaneous structured moves commit atomically after validation', async (t) => {
  const dir = await scratch(t);
  await mkdir(path.join(dir, 'game'));
  await copyFile(path.join(STARTER, 'game/ga-kernel.js'), path.join(dir, 'game/ga-kernel.js'));
  const number = { type: 'integer', minimum: 0, maximum: 5 };
  await writeFile(path.join(dir, 'ga.json'), JSON.stringify({
    id: 'sim', version: '1', env: {
      version: 1, capabilities: [{ id: 'sum' }],
      observationSpace: { type: 'object', properties: { score: number } },
      actionSpace: { bid: { params: { type: 'object', properties: { amount: number } } } },
      seats: { mode: 'simultaneous', ids: ['left', 'right'] },
    },
  }));
  await writeFile(path.join(dir, 'game/rules.js'), `
window.GAME_RULES = {
  init: () => ({ scores: { left: 0, right: 1 } }),
  actions: () => [{ id: "bid" }],
  apply() { throw new Error("expected the simultaneous hook"); },
  status: s => s.turn ? "won" : "playing",
  progress: s => s.turn,
  env: {
    observe: (s, seat) => ({ score: s.scores[seat] }),
    toText(observation, seat) { return seat + ' has ' + observation.score; },
    apply(s, moves) {
      for (const seat of Object.keys(moves)) s.scores[seat] = moves[seat].params.amount;
    },
    reward: (s, seat) => s.scores[seat],
    verify: (s, seat) => ({ score: s.scores[seat], success: s.scores[seat] > 2, outcome: s.scores[seat] > 2 ? "won" : "lost" }),
  },
};
`);
  const env = await loadEnv(dir);
  t.after(() => env.close());
  env.reset({ seed: 21 });
  assert.deepEqual(env.active(), ['left', 'right']);
  assert.equal(env.observe('right', 'text'), 'right has 1');
  assert.throws(() => env.observe('right', 'invalid'), /Unknown observation view/);
  assert.deepEqual(env.legal('left')[0].params.properties.amount, number);
  const [bidTool] = env.tools('left');
  const { parameters } = bidTool.function;
  assert.deepEqual(parameters.properties.id.enum, ['bid']);
  assert.deepEqual(parameters.allOf[0].then.required, ['params']);
  assert.deepEqual(parameters.allOf[0].then.properties.params.properties.amount, number);
  assert.deepEqual(parameters.allOf[0].then.properties.params.required, ['amount']);
  const saved = env.snapshot();
  const bid = (amount) => ({ id: 'bid', params: { amount } });
  assert.throws(() => env.step({ moves: { left: bid(4) } }), /one move/);
  assert.throws(() => env.step({ moves: { left: bid(4), right: bid(6) } }), /numeric space/);
  assert.deepEqual(env.snapshot(), saved);
  const result = env.step({ moves: { left: bid(4), right: bid(1) } });
  assert.equal(env.api.state().turn, 1);
  assert.deepEqual(result.rewards, { left: 4, right: 1 });
  assert.equal(result.outcomes.left.outcome, 'won');
  assert.deepEqual(env.tools('left'), []);
  assert.deepEqual(env.tools(undefined, false), [bidTool]);
  assert.equal(result.outcomes.right.outcome, 'lost');

  const reads = [];
  const observed = {
    ...env,
    active() { assert.fail('Arena should use the active seats in the reset and step responses'); },
    observe(seat) { reads.push(['observe', seat]); return env.observe(seat); },
    legal(seat) { reads.push(['legal', seat]); return env.legal(seat); },
    verify() { assert.fail('Arena should use the verifier result from the terminal step'); },
  };
  const policy = (score, amount) => ({ act(input) {
    assert.deepEqual(input, {
      observation: { score }, legal: [{ id: 'bid', params: { type: 'object', properties: { amount: number } } }],
    });
    return bid(amount);
  } });
  const episode = await playEpisode(observed, { seed: 21 }, [policy(0, 4), policy(1, 1)], { keepTrace: true });
  assert.deepEqual(reads, [['observe', 'right'], ['legal', 'right']]);
  assert.equal(episode.truncated, false);
  assert.equal(episode.steps, 1);
  assert.deepEqual(episode.outcomes, result.outcomes);
  assert.deepEqual(episode.returns, result.rewards);
  assert.deepEqual(episode.trace.frames[0].tags, result.tags);
  await assert.rejects(playEpisode(observed, { seed: 21 }, [policy(0, 4), policy(1, 6)]), /numeric space/);
  assert.deepEqual(env.snapshot(), saved);
});

test('market legal masks and observations withstand private counterfactuals', async (t) => {
  const env = await loadEnv(MARKET);
  env.reset({ seed: 100314, split: 'train', difficulty: 4, scenario: 'rival' });
  assert.equal(env.leakCheck().variants, 6);
  env.step({ action: 'crate-full', seat: 'player' });
  env.step({ action: 'premium', seat: 'player' });
  env.step({ action: 'open', seat: 'player' });
  assert.deepEqual(env.active(), ['rival']);
  assert.equal(env.observe('rival').fresh, 0);
  assert.equal(env.leakCheck().pass, true);
  const mutant = await scratch(t);
  await mkdir(path.join(mutant, 'game'));
  await copyFile(path.join(MARKET, 'ga.json'), path.join(mutant, 'ga.json'));
  await copyFile(path.join(MARKET, 'game/ga-kernel.js'), path.join(mutant, 'game/ga-kernel.js'));
  const rules = await readFile(path.join(MARKET, 'game/rules.js'), 'utf8');
  await writeFile(path.join(mutant, 'game/rules.js'), rules.replace('forecast: forecast(s)', 'forecast: forecast(s) + s.shocks[s.day - 1]'));
  const leaking = await loadEnv(mutant);
  leaking.reset({ seed: 100314, split: 'train', difficulty: 4 });
  assert.equal(leaking.leakCheck().pass, false);
  assert.throws(() => leaking.reset({ seed: 100314, split: 'heldout', difficulty: 4 }), /outside split/);
  await writeFile(path.join(mutant, 'game/rules.js'), rules.replace('return variants;',
    'variants.splice(1, 0, { state: s }); return variants;'));
  const unchanged = await loadEnv(mutant);
  unchanged.reset({ seed: 100314, split: 'train', difficulty: 4 });
  assert.throws(() => unchanged.leakCheck(), /counterfactual variant index 1 is unchanged/);
});

test('worker waits for its reply after a notification from the previous request', (t) => {
  const { port1, port2 } = new MessageChannel();
  t.after(() => { port1.close(); port2.close(); });
  const latch = new Int32Array(new SharedArrayBuffer(4));
  let wakes = 0;
  const wait = t.mock.method(Atomics, 'wait', () => {
    if (++wakes === 2) {
      port2.postMessage('current reply');
      Atomics.store(latch, 0, 1);
    }
    return 'ok';
  });
  assert.equal(waitForWorkerReply(port1, latch, 1000), 'current reply');
  assert.equal(wakes, 2);
  const [early, final] = wait.mock.calls;
  assert.ok(final.arguments[3] <= early.arguments[3], 'the early wake uses the same deadline');
  Atomics.store(latch, 0, 0);
  wait.mock.mockImplementation(() => 'timed-out');
  assert.equal(waitForWorkerReply(port1, latch, 1000), undefined);
});

test('worker keeps waiting when an earlier message sets the latch after the request cleared it', (t) => {
  const { port1, port2 } = new MessageChannel();
  t.after(() => { port1.close(); port2.close(); });
  const latch = new Int32Array(new SharedArrayBuffer(4));
  Atomics.store(latch, 0, 1);
  let wakes = 0;
  t.mock.method(Atomics, 'wait', () => {
    wakes += 1;
    port2.postMessage('reset reply');
    Atomics.store(latch, 0, 1);
    return 'ok';
  });
  assert.equal(waitForWorkerReply(port1, latch, 1000), 'reset reply');
  assert.equal(wakes, 1);
});

test('arena uses fixed seeds, holds out tasks, and swaps rival seats against checkpoints', async () => {
  const fixed = await runArena(MARKET, { seeds: [7, 11, 23], keepTrace: true });
  assert.deepEqual(fixed.tasks.map(({ seed }) => seed), [7, 11, 23]);
  assert.equal(fixed.table[0].episodes[0].trace.frames.at(-1).hash.length > 0, true);
  const rival = await runArena(MARKET, { n: 12, scenario: 'rival', checkpoints: ['idle'] });
  assert.equal(rival.seats, 2);
  assert.equal(rival.table.length, 3);
  assert.ok(rival.tasks.every(({ seed, split }) => seed >= 400000 && split === 'heldout'));
  assert.ok(rival.table[0].aRate > 0.5);
  assert.equal(rival.table[0].episodes.length, 12);
  const { outcomes, returns } = rival.table[0].episodes[0].forward;
  for (const [seat, result] of Object.entries(outcomes)) assert.equal(returns[seat], result.score);
  assert.notEqual(outcomes.player.score, outcomes.rival.score);
  assert.throws(() => makeLadder(fixed), /showcase/);
});

test('the .py client policy runs via arena, with an observation-only protocol', async (t) => {
  const dir = await scratch(t);
  const policy = path.join(dir, 'policy.py');
  await writeFile(policy, `import json, sys
for line in sys.stdin:
    row = json.loads(line)
    if row["op"] == "reset":
        print("null", flush=True)
    else:
        assert set(row) == {"op", "observation", "legal"}
        assert "seed" not in row["observation"]
        print(json.dumps(row["legal"][0]["id"]), flush=True)
`);
  const result = await runArena(MARKET, { policies: [policy], seeds: [23] });
  assert.equal(result.table[0].n, 1);
  assert.equal(result.table[0].episodes[0].truncated, false);
});

test('arena requires an explicit split for fixed seeds with difficulty or scenario', async () => {
  for (const [flag, value] of [['--difficulty', '3'], ['--scenario', 'rival']]) {
    await assert.rejects(exec(process.execPath, [cli, 'arena', MARKET, '--seeds', '42', flag, value]), {
      code: 2, stderr: /require --split when using --seeds/,
    });
  }
  const { stdout } = await exec(process.execPath, [cli, 'arena', MARKET,
    '--seeds', '400017', '--split', 'heldout', '--difficulty', '3']);
  assert.deepEqual(JSON.parse(stdout).tasks, [{ seed: 400017, split: 'heldout', difficulty: 3 }]);
});

test('window returns the measured window and serves fresh tasks', async () => {
  const curve = await runWindow(MARKET, { n: 48, serveCount: 5, rating: 1000 });
  assert.ok(curve.window.length > 0);
  assert.equal(curve.curve.length, 7);
  assert.ok(curve.window.every(({ rate }) => rate >= 0.2 && rate <= 0.8));
  assert.ok(curve.curve[0].rate > curve.curve.at(-1).rate);
  assert.ok(curve.bot.expectedHumanScore >= 0.2 && curve.bot.expectedHumanScore <= 0.8);
  assert.equal(curve.tasks.length, 5);
  const measured = sampleTasks(await loadEnv(MARKET), { split: 'train', difficulty: curve.selected, n: 48 });
  assert.ok(curve.tasks.every(({ seed, difficulty }) => difficulty === curve.selected
    && measured.every((task) => task.seed !== seed)));
});

test('window rejects invalid serve counts and accepts an explicit zero', async () => {
  const args = [cli, 'window', MARKET, '--n', '8', '--serve-count'];
  for (const value of ['invalid', '-1', '1.5', ' ']) {
    await assert.rejects(exec(process.execPath, [...args, value]), {
      code: 2, stderr: /--serve-count needs a nonnegative integer/,
    });
  }
  const { stdout } = await exec(process.execPath, [...args, '0']);
  assert.deepEqual(JSON.parse(stdout).tasks, []);
});

test('evolve promotes a genuine improvement and rejects an identical checkpoint', async (t) => {
  const dir = await scratch(t);
  const source = await readFile(path.join(MARKET, 'agents/informed.mjs'), 'utf8');
  const reviser = path.join(dir, 'reviser.mjs');
  await writeFile(reviser, `
export function revise({ training }) {
  if (training.some((sample) => sample.examples.some((episode) =>
    episode.decisions.some((frame) => 'state' in frame || 'hash' in frame)))) throw new Error('Private state in training evidence');
  return { language: 'js', source: ${JSON.stringify(source)} };
}
`);
  const out = path.join(dir, 'generations');
  const result = await runEvolution(MARKET, { reviser, out, generations: 2, n: 48, trainN: 6 });
  assert.deepEqual(result.records.map(({ status }) => status), ['evaluated', 'evaluated']);
  assert.equal(result.records[0].accepted, true, JSON.stringify(result.records[0]));
  assert.equal(result.records[1].accepted, false);
  assert.equal(result.records[1].delta, 0);
  assert.equal(result.league[0], 'random');
  assert.equal(result.champion, path.join(out, 'generation-1.mjs'));
  const lines = (await readFile(path.join(out, 'selection.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(lines.length, 3);
  assert.equal(lines[2].n, 48);
  assert.ok(lines[1].interval[0] > 0);
  // Promotion never looks at held-out seeds and never reuses a training task.
  assert.notEqual(lines[0].selectionSplit, 'heldout');
});

test('evolve exits nonzero when all generations fail and retains the selection log', async (t) => {
  const dir = await scratch(t);
  const reviser = path.join(dir, 'reviser.mjs');
  const out = path.join(dir, 'generations');
  await writeFile(reviser, 'export function revise() { throw new Error("Reviser failed"); }');
  await assert.rejects(exec(process.execPath, [cli, 'evolve', MARKET, '--reviser', reviser,
    '--out', out, '--generations', '1', '--n', '2', '--train-n', '2']), (error) => {
    assert.equal(error.code, 1, error.stderr);
    assert.deepEqual(JSON.parse(error.stdout).records, [
      { generation: 1, status: 'error', previous: 'random', accepted: false, reason: 'Reviser failed' },
    ]);
    return true;
  });
  const lines = (await readFile(path.join(out, 'selection.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(lines.at(-1).status, 'error');
  assert.equal(lines.at(-1).reason, 'Reviser failed');
});

test('host rewards reconcile to verified cash and saved trace restores in the verification browser', async (t) => {
  const env = await loadEnv(MARKET);
  const episode = await playEpisode(env, { seed: 400017, split: 'heldout', difficulty: 3 }, [
    { act: ({ legal }) => legal[0].id },
  ], { keepTrace: true });
  assert.equal(episode.returns.player, episode.outcomes.player.score);
  const page = await inBrowser(t, MARKET);
  const trace = episode.trace;
  const frames = await page.evaluate((record) => {
    const { __GA__: API, __GA_AGENTS__: { hash } } = window;
    API.restore(record.initial.state);
    return record.frames.map((frame) => {
      const { move } = frame.decisions.player;
      API.step(move);
      const stepped = hash(API.state());
      API.restore(frame.state);
      return [stepped, hash(API.state())];
    });
  }, trace);
  assert.deepEqual(frames, trace.frames.map(({ hash }) => [hash, hash]));
});

test('browser watches champion and rates a human challenge through the same rules', async (t) => {
  const page = await inBrowser(t, MARKET);
  await page.locator('#watch').click();
  await page.waitForFunction(() => document.querySelector('#receipt').textContent.startsWith('informed · $'));
  assert.equal(await page.evaluate(() => window.__GA__.status()), 'won');
  await page.locator('#challenge').click();
  await page.waitForFunction(() => window.__GA__.state().day === 1);
  assert.ok(await page.locator('[data-ga-action="crate-half"]').isVisible());
  for (let i = 0; i < 14 && await page.locator('[data-ga-action="open"]').isVisible(); i++) {
    await page.locator('[data-ga-action="open"]').click();
  }
  assert.match(await page.locator('#receipt').textContent(), /Lost/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('corner-market.rating.v1')));
  assert.ok(saved.rating < 1000 && saved.played === 1);
});
