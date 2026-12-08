const start = (seed, ticks = 5 + (seed % 2 === 0 ? 1 : 0)) => storyRuntime.start(seed, { ticks });
const status = ({ story }) => story.ended ? (story.variables.outcome === 1 ? 'won' : 'lost') : 'playing';

window.GAME_RULES = {
  init: (seed) => ({ story: start(seed), courtesyHold: seed % 2 === 0 }),
  actions: ({ story }) => story.choices,
  apply(state, action) {
    const holdHatch = state.courtesyHold && state.story.scene === 'hatch'
      && state.story.variables.ticks === 1 && action.id === 'wait';
    state.story = storyRuntime.choose(state.story, action.id, { hold_hatch: holdHatch });
    if (holdHatch) state.courtesyHold = false;
  },
  status,
  phase: ({ story }) => story.scene,
  progress: ({ story }) => {
    if (story.variables.outcome === 1) return 1;
    if (story.inventory.loaf) return 0.7;
    return story.variables.mixed ? 0.3 : 0;
  },
  tags: (_, { id }) => ({ mix: ['K1:follow'], 'try-oven': ['K1:violate'] })[id] ?? [],
  env: {
    observe: ({ story }) => ({
      scene: story.scene, ticks: story.variables.ticks, mixed: story.variables.mixed,
      ticket: story.inventory.ticket, loaf: story.inventory.loaf ?? 'none',
      heard: story.lines.map(({ key }) => key),
    }),
    task: ({ difficulty }, random) => ({
      ticks: [7, 5, 3][difficulty] + Number(random() >= 0.5), courtesyHold: random() >= 0.5,
    }),
    setup(state, task) {
      state.story = start(task.seed, task.spec.ticks);
      state.courtesyHold = task.spec.courtesyHold;
    },
    counterfactual: (state) => [{ ...state, courtesyHold: !state.courtesyHold }],
    verify(state) {
      const success = status(state) === 'won' && state.story.inventory.loaf === 'mia';
      return { success, outcome: status(state), score: Number(success) };
    },
  },
};
