import assert from 'node:assert/strict';

export function replayBenchJob(env, seed, action) {
  const opening = env.reset({ seed });
  assert.ok(opening.legal.some(({ id }) => id === action), 'the bench action must be legal');
  const step = env.step({ action });
  assert.equal(step.terminated, true);
  return {
    currentMa: env.snapshot().state.currentMa,
    outcome: env.verify().outcome,
    tags: step.tags.player,
  };
}

export function checkParallelRule(env) {
  // Expected readings are worked by hand from the cited textbook §10.2. Ranges belong to the job tickets.
  const cases = [
    { seed: 1, action: 'parallel', currentMa: 200, outcome: 'won' },
    { seed: 1, action: 'series', currentMa: 50, outcome: 'lost' },
    { seed: 2, action: 'parallel', currentMa: 100, outcome: 'won' },
    { seed: 3, action: 'parallel', currentMa: 400, outcome: 'lost' },
    { seed: 3, action: 'series', currentMa: 100, outcome: 'won' },
    { seed: 4, action: 'parallel', currentMa: 150, outcome: 'won' },
  ];
  for (const { seed, action, currentMa, outcome } of cases) {
    const actual = replayBenchJob(env, seed, action);
    const context = `K1, seed ${seed}, ${action}`;
    assert.equal(actual.currentMa, currentMa, `${context}: expected ${currentMa} mA`);
    assert.equal(actual.outcome, outcome, `${context}: job result`);
    assert.deepEqual(actual.tags, [outcome === 'won' ? 'K1:follow' : 'K1:violate'], context);
  }
}
