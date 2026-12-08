// Minimal bench-job rules for the verifier example.
(function () {
  const voltage = 6;
  const jobs = [
    { resistors: [60, 60], minMa: 150, maxMa: 250 },
    { resistors: [120, 120], minMa: 50, maxMa: 100 },
    { resistors: [30, 30], minMa: 50, maxMa: 100 },
    { resistors: [60, 120], minMa: 150, maxMa: 170 },
  ];

  function resistance(layout, [first, second]) {
    if (layout === 'series') return first + second;
    return 1 / (1 / first + 1 / second);
  }

  function currentFor(state, layout) {
    return 1000 * voltage / resistance(layout, state.resistors);
  }

  function inRange(state, currentMa) {
    return currentMa >= state.minMa && currentMa <= state.maxMa;
  }

  window.GAME_RULES = {
    init(seed) {
      return { ...jobs[(seed - 1) % jobs.length], currentMa: null };
    },
    actions() {
      return [{ id: 'series' }, { id: 'parallel' }, { id: 'wait', idle: true }];
    },
    apply(state, action) {
      if (!action.idle) state.currentMa = currentFor(state, action.id);
    },
    status(state) {
      if (state.currentMa === null) return 'playing';
      return inRange(state, state.currentMa) ? 'won' : 'lost';
    },
    progress(state) {
      return Number(state.currentMa !== null);
    },
    tags(state, action) {
      if (action.idle) return [];
      return [inRange(state, currentFor(state, action.id)) ? 'K1:follow' : 'K1:violate'];
    },
  };
})();
