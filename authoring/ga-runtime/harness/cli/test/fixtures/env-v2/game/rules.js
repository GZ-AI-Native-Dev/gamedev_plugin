window.GAME_RULES = {
  init: () => ({ ticks: 0, count: 0, moves: {}, lastInput: null, target: 3, asymmetric: false }),
  actions: () => [{ id: 'send' }, { id: 'wait', idle: true }],
  apply: (s) => { s.count++; },
  status: (s) => s.count >= s.target ? 'won' : 'playing',
  progress: (s) => s.count / s.target,
  env: {
    observe: (s) => ({ count: s.count, ticks: s.ticks }),
    task: ({ scenario, difficulty }) => ({ asymmetric: scenario === 'asymmetric', target: difficulty + 2 }),
    setup: (s, task) => Object.assign(s, task.spec),
    advanceTicks(s, ticks) { s.ticks += ticks; },
    inputAtTick(s, moves, tick) {
      s.count++;
      s.moves = moves;
      s.lastInput = tick;
    },
    seatStatus(s, seat) { return s.asymmetric && seat === 'left' && s.count > 0 ? 'lost' : window.GAME_RULES.status(s); },
    reward(s, seat) { return Object.hasOwn(s.moves, seat) ? (seat === 'left' ? -1 : 2) : 0; },
    verify(s, seat) {
      const outcome = this.seatStatus(s, seat);
      return { success: outcome === 'won', outcome, score: s.count };
    },
    counterfactual: (s) => [{ ...s, seed: 123 }],
  },
};
