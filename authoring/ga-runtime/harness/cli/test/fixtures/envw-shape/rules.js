// Tests vary the chance of a successful closure independently of the legal
// parameter and the number of latches the task actually needs closed.
const thresholds = [0.65, 0.35, 0];
window.GAME_RULES = {
  init: () => ({ threshold: 0.5, draw: 0.25, remaining: 1, outcome: 'playing' }),
  actions: () => [{ id: 'close' }],
  apply(s, action) {
    if (action.params.latch !== 'flush') throw new Error('Expected the declared latch');
    if (--s.remaining === 0) s.outcome = s.draw < s.threshold ? 'won' : 'lost';
  },
  status: (s) => s.outcome,
  progress: (s) => Number(s.outcome === 'won'),
  env: {
    observe: (s) => ({ threshold: s.threshold, remaining: s.remaining }),
    task({ difficulty }, random) {
      return { tier: difficulty, draw: random() };
    },
    setup(s, { spec }) {
      Object.assign(s, { remaining: spec.tier + 1, draw: spec.draw, threshold: thresholds[spec.tier] });
    },
    verify(s) {
      const success = s.outcome === 'won';
      return { success, outcome: s.outcome, score: Number(success) };
    },
    counterfactual: (s) => [{ ...s, draw: 1 - s.draw }],
  },
};
