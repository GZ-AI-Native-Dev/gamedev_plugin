import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { openPolicy } from '../lib/arena.mjs';
import { loadEnv, seededRandom } from '../lib/env.mjs';
import { browserParity } from '../lib/envgate.mjs';
import { loadPackage, openGame, serve } from '../lib/runtime.mjs';
import { candidates, randomMove } from '../../agent-api/baselines/policy.mjs';
import { workerBrowser } from './worker-browser.mjs';

const getBrowser = workerBrowser();

const fixture = new URL('fixtures/env-v2/', import.meta.url);
const task = { seed: 21, split: 'heldout', difficulty: 1, scenario: 'asymmetric' };
const send = { id: 'send', params: { chips: [1, 3], word: 'go' } };

async function materialize(cleanup) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-v2-'));
  cleanup(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  await cp(new URL('fixtures/env-market/game/ga-kernel.js', import.meta.url), path.join(dir, 'game/ga-kernel.js'));
  await cp(new URL('../../agent-api/js/env-runtime.mjs', import.meta.url), path.join(dir, 'game/env-runtime.mjs'));
  return dir;
}

let immutableFixture;
let removeImmutableFixture;
after(() => removeImmutableFixture?.());
const readOnlyFixture = () => immutableFixture ??= materialize((cleanup) => {
  removeImmutableFixture = cleanup;
});

test('v2 distinguishes an early seat ending, a cutoff and a natural result', async (t) => {
  const dir = await readOnlyFixture();
  const env = await loadEnv(dir);
  t.after(() => env.close());
  env.reset(task);
  assert.throws(() => env.step({ moves: { left: send } }), /one move per active seat/);
  assert.throws(() => env.step({ moves: { left: send, right: send }, tick: 2 }), /Invalid step tick/);
  assert.throws(() => env.step({ moves: { left: { id: 'send', params: { chips: [], word: '' } }, right: send } }), /array length/);
  assert.throws(() => env.step({ moves: { left: { id: 'send', params: { chips: [1, 2], word: '' } }, right: send } }), /text space/);
  assert.equal(env.snapshot().tick, 0);
  const first = env.step({ moves: { left: send, right: send } });
  assert.deepEqual(first.active, ['right']);
  assert.deepEqual(first.rewards, { left: -1, right: 2 });
  assert.equal(first.statuses.left.terminated, true);
  assert.equal(first.terminated, false);
  const saved = env.snapshot();
  const cutoff = env.step({ moves: { right: 'wait' }, tick: 3, advanceTicks: 3 });
  assert.equal(cutoff.tick, 4);
  assert.equal(env.snapshot().state.lastInput, 3);
  assert.equal(cutoff.terminated, false);
  assert.equal(cutoff.truncated, true);
  assert.equal(cutoff.statuses.left.truncated, false);
  assert.equal(cutoff.statuses.right.reason, 'time_limit');
  assert.deepEqual(cutoff.rewards, { left: 0, right: 2 });
  assert.equal(cutoff.outcomes.right, null);
  assert.throws(() => env.step({ moves: { right: 'wait' } }), /ended/);
  assert.equal(env.restore(saved).tick, 1);
  env.step({ moves: { right: 'wait' }, advanceTicks: 2 });
  const ended = env.step({ moves: { right: 'wait' } });
  assert.equal(ended.tick, 4);
  assert.equal(ended.terminated, true);
  assert.equal(ended.truncated, false);
  assert.equal(ended.statuses.right.status, 'won');
  assert.equal(ended.outcomes.right.success, true);
});

test('arena random and baseline use the same legal text and variable array samples', async (t) => {
  const dir = await readOnlyFixture();
  const env = await loadEnv(dir);
  t.after(() => env.close());
  const policy = await openPolicy('random', { dir, env });
  const random = seededRandom(774);
  await policy.reset(774);
  const sizes = new Set(), words = new Set();
  for (let i = 0; i < 20; i++) {
    const { legal } = env.reset(task);
    const available = legal.filter(({ id }) => id === 'send');
    const move = await policy.act({ legal: available });
    assert.deepEqual(move, randomMove(available, random));
    sizes.add(move.params.chips.length);
    words.add(move.params.word);
    assert.doesNotThrow(() => env.step({ moves: { left: move, right: send } }));
    assert.ok(candidates(available).some(({ move }) => new Set(move.params.chips).size > 1));
  }
  assert.deepEqual([...sizes].sort(), [2, 3]);
  assert.ok(words.size > 10);
});

test('browser parity replays structured ticks and seats and catches a broken snapshot or dropped tick', async (t) => {
  const dir = await materialize((cleanup) => t.after(cleanup));
  const pkg = loadPackage(dir);
  const env = await loadEnv(dir);
  const server = await serve(dir);
  const browser = await getBrowser();
  try {
    for (const defect of ['none', 'restore', 'tick']) {
      const html = `<!doctype html><meta charset="utf-8"><script src="ga-kernel.js"></script><script src="rules.js"></script>
        <script type="module">
          import { createRuntime } from './env-runtime.mjs';
          const manifest = await fetch('../ga.json').then(res => res.json());
          const runtime = createRuntime(manifest, ${JSON.stringify(env.identity)}, window.GAKernel, window.GAME_RULES);
          runtime.reset(17);
          const hooks = { ...runtime };
          if (${JSON.stringify(defect)} === 'restore') hooks.restore = () => runtime.reset(17);
          if (${JSON.stringify(defect)} === 'tick') hooks.step = (envelope) => runtime.step({ ...envelope, tick: undefined });
          window.__GA__ = { ...runtime.api, env: hooks };
        </script>`;
      await writeFile(path.join(dir, 'game/index.html'), html);
      const game = await openGame(browser, pkg, server.base);
      try {
        assert.equal(game.agentReady, true, game.readinessError);
        const proof = await browserParity(game.page, env, 8);
        if (defect === 'none') {
          assert.deepEqual(proof.descriptor, task);
          assert.equal(proof.mismatchAt, -1);
          for (const name of ['structured', 'joint', 'timed', 'terminal', 'continuedAfterRestore']) assert.equal(proof[name], true);
        } else {
          assert.equal(proof.mismatchAt, 1);
          if (defect === 'restore') assert.equal(proof.phase, 'restore');
        }
      } finally { await game.context.close(); }
    }
  } finally { await server.close(); env.close(); }
});

test('legacy discrete browser actions still replay through v1', async (t) => {
  const dir = await materialize((cleanup) => t.after(cleanup));
  const manifest = JSON.parse(await readFile(path.join(dir, 'ga.json'), 'utf8'));
  manifest.env = { ...manifest.env, version: 1, actionSpace: { wait: {} } };
  delete manifest.env.clock;
  delete manifest.env.seats;
  const rules = (await readFile(path.join(dir, 'game/rules.js'), 'utf8'))
    .replace("{ id: 'send' }, ", "");
  await writeFile(path.join(dir, 'ga.json'), JSON.stringify(manifest));
  await writeFile(path.join(dir, 'game/rules.js'), rules);
  await writeFile(path.join(dir, 'game/index.html'), `<!doctype html><script src="ga-kernel.js"></script>
    <script src="rules.js"></script><script>
      window.__GA__ = window.GAKernel(window.GAME_RULES).api;
      window.__GA__.reset(17);
    </script>`);
  const env = await loadEnv(dir);
  const server = await serve(dir);
  const browser = await getBrowser();
  try {
    const game = await openGame(browser, loadPackage(dir), server.base);
    try {
      assert.equal(game.agentReady, true, game.readinessError);
      assert.deepEqual(await browserParity(game.page, env, 8), { steps: 3, mismatchAt: -1 });
    } finally { await game.context.close(); }
  } finally { await server.close(); env.close(); }
});
