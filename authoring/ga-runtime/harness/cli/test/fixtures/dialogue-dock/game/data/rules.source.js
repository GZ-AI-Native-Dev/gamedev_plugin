const actions = {
  'cast-now': { type: 'cast-now', label: 'dialogue.choice.cast_now' },
  'take-shelter': { type: 'take-shelter', label: 'dialogue.choice.shelter' },
  'set-net': { type: 'set-net', label: 'dialogue.choice.set_net' },
};

function describe(state) {
  return dialogue(state.knot, { slack: state.slack });
}

const rules = {
  init: (seed) => ({ knot: 'dock', slack: seed % 2 === 0, nets: 1, waits: 0 }),
  dialogue: describe,
  actions(state) {
    return [
      ...describe(state).choices.map(({ id, key }) => {
        if (!Object.hasOwn(actions, id) || actions[id].label !== key) {
          throw new Error(`Unknown or mismatched rule action ${id}`);
        }
        return { id, ...actions[id] };
      }),
      { id: 'wait', type: 'wait', idle: true },
    ];
  },
  apply(state, action) {
    if (action.id === 'take-shelter') {
      state.knot = 'sheltered';
    } else if (action.id === 'cast-now' || action.id === 'set-net') {
      const catches = state.slack || state.knot === 'sheltered';
      state.nets = catches ? 1 : 0;
      state.knot = catches ? 'catch' : 'snagged';
    } else if (action.id === 'wait') {
      state.waits++;
      if (state.waits >= 3) state.slack = true;
    }
  },
  tags(state, action) {
    if (action.id === 'cast-now') return [state.slack ? 'K1:follow' : 'K1:violate'];
    if (action.id === 'take-shelter' || action.id === 'set-net') return ['K1:follow'];
    return [];
  },
  status: ({ knot }) => knot === 'catch' ? 'won' : knot === 'snagged' ? 'lost' : 'playing',
  phase: ({ knot }) => knot,
  progress: ({ knot }) => ({ dock: 0, sheltered: 0.5, catch: 1, snagged: 0 })[knot],
  env: {
    observe: ({ knot, slack, nets }) => ({ knot, slack, nets }),
    task: ({ seed, difficulty }) => ({ slack: difficulty === 1 && seed % 2 === 0 }),
    setup: (state, task) => { state.slack = task.spec.slack; },
    verify: ({ knot }) => ({
      success: knot === 'catch', outcome: knot === 'catch' ? 'won' : 'lost', score: Number(knot === 'catch'),
    }),
  },
};
window.GAME_RULES = rules;
