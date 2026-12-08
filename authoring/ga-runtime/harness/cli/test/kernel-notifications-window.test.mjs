import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { runWindow } from '../lib/window.mjs';

const kernelFile = new URL('../../kits/genre-templates/_shared/ga-kernel.js', import.meta.url);

test('quiet kernel suppresses speculative callbacks and restores delivery after errors', async (t) => {
  const window = {};
  vm.runInNewContext(await readFile(kernelFile, 'utf8'), { window });
  const K = window.GAKernel({
    init: () => ({ roll: 0 }), actions: () => [{ id: 'roll' }],
    apply: (state, action, tools) => { state.roll = tools.rand(); }, status: () => 'playing',
  });
  const api = K.api, events = [];
  K.on((event) => events.push(event));
  api.reset(7);
  const start = api.snapshot();
  const simulated = api.withoutNotifications(() => {
    api.withoutNotifications(() => api.step('roll'));
    const end = api.snapshot();
    api.restore(start);
    return end;
  });
  assert.deepEqual(events, ['reset']);
  assert.deepEqual(api.snapshot(), start);
  assert.throws(() => api.withoutNotifications(() => { throw new Error('search interrupted'); }), /interrupted/);
  api.step('roll');
  assert.deepEqual(api.snapshot(), simulated);
  api.restore(start);
  assert.deepEqual(events, ['reset', 'step', 'restore']);
  t.diagnostic(`notifications: ${events.join(', ')}`);
});

test('ga window uses the package informed policy even when its choices lead to losses', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'ga-policy-window-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixture = new URL('fixtures/envw-shape/', import.meta.url);
  const game = path.join(root, 'game');
  await mkdir(game);
  const manifest = JSON.parse(await readFile(new URL('ga.json', fixture), 'utf8'));
  manifest.baselines = { informed: 'informed.mjs' };
  manifest.env.actionSpace.forfeit = {};
  const rules = (await readFile(new URL('rules.js', fixture), 'utf8'))
    .replace('[0.65, 0.35, 0]', '[1, 1, 0]')
    .replace("actions: () => [{ id: 'close' }]", "actions: () => [{ id: 'close' }, { id: 'forfeit' }]")
    .replace("    if (action.params.latch", "    if (action.id === 'forfeit') { s.outcome = 'lost'; return; }\n    if (action.params.latch");
  await Promise.all([
    writeFile(path.join(root, 'ga.json'), JSON.stringify(manifest)),
    writeFile(path.join(game, 'rules.js'), rules),
    copyFile(kernelFile, path.join(game, 'ga-kernel.js')),
  ]);
  for (const [action, expected] of [
    ["{ id: 'close', params: { latch: 'flush' } }", [0, 4, 4]],
    ["'forfeit'", [0, 0, 0]],
  ]) {
    await writeFile(path.join(root, manifest.baselines.informed), `export function act() { return ${action}; }\n`);
    const result = await runWindow(root, { n: 4, split: 'heldout', serveCount: 0 });
    const wins = result.curve.map(({ wins }) => wins);
    t.diagnostic(`policy ${action}: ${wins.join(', ')}`);
    assert.deepEqual(wins, expected);
  }
});
