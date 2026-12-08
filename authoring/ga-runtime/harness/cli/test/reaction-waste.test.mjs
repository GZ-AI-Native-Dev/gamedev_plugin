import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../lib/env.mjs';

test('Reaction counts a discarded batch once when the customer walks out', async (t) => {
  const dir = fileURLToPath(new URL('../../../games/reaction/', import.meta.url));
  const env = await loadEnv(dir);
  t.after(() => env.close());

  for (const difficulty of [1, 2]) {
    const initial = env.reset({ seed: 400000, split: 'heldout', difficulty });
    const step = (action) => env.step({ action });
    step('pour-0');
    let view;
    for (let i = 1; i < initial.observation.patience; i++) view = step('wait');
    const { state } = env.snapshot();
    assert.equal(state.last, 'walkout');
    assert.equal(state.events.find(({ kind }) => kind === 'walkout').lost, 1);
    assert.equal(state.wasted, 1);
    if (difficulty === 2) {
      assert.equal(view.observation.order, 1);
      const remaining = view.observation.patience;
      for (let i = 0; i < remaining; i++) view = step('wait');
      assert.equal(env.snapshot().state.events.find(({ kind }) => kind === 'walkout').lost, 0);
    }
    assert.equal(view.outcomes.player.metrics.wasted, 1);
  }
});
