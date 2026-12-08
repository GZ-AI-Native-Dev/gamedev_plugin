(() => {
  const IDs = ['a', 'b', 'c', 'd'];
  const actions = () => IDs.map((id) => ({ id }));
  const correct = (state, move) => move.id === state.gauges[state.turn];
  const apply = (state, move, seat) => { state.points[seat] += Number(correct(state, move)); };
  const success = (state, seat) => state.points[seat] >= state.required;
  const status = (state) => state.turn < state.gauges.length ? 'playing'
    : success(state, 'north') ? 'won' : 'lost';

  window.GAME_RULES = {
    init: () => ({ gauges: ['a', 'b', 'c'], points: { north: 0, south: 0 }, required: 2, paired: false }),
    actions,
    apply: (state, move) => apply(state, move, 'north'),
    status,
    progress: (state) => state.turn / state.gauges.length,
    tags(state, move) {
      const result = correct(state, move) ? 'follow' : 'violate';
      return [`K1:${result}`, ...(state.paired ? [`K2:${result}`] : []),
        ...(state.required === 3 && correct(state, move) ? ['K3:follow'] : [])];
    },
    env: {
      seats: (state) => state.paired ? ['north', 'south'] : ['north'],
      observe: (state) => ({ gauge: state.gauges[Math.min(state.turn, state.gauges.length - 1)] }),
      apply(state, moves) {
        for (const [seat, move] of Object.entries(moves)) apply(state, move, seat);
      },
      task: ({ difficulty, scenario }, random) => ({
        required: difficulty,
        paired: scenario === 'paired',
        gauges: Array.from({ length: 3 }, () => IDs[Math.floor(random() * IDs.length)]),
      }),
      setup: (state, task) => Object.assign(state, task.spec),
      verify: (state, seat) => ({
        success: success(state, seat), outcome: success(state, seat) ? 'won' : 'lost', score: state.points[seat],
      }),
    },
  };
})();
