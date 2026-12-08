// GA-STARTER-SAMPLE — replace these rules with the game's own rules.
(() => {
  const arrivals = 24;
  const capacities = [[3], [2, 3, 4], [2, 4]];
  const beats = ['batch-a', 'batch-b', 'batch-c'];
  const leg = (turn) => Math.min(2, Math.floor(turn / 8));
  const availableCapacities = (turn) => capacities[leg(turn)];
  const actions = [{ id: 'left' }, { id: 'right' }, { id: 'wait', idle: true }];
  const current = (s) => s.queue[Math.min(s.turn, arrivals - 1)];
  const fits = (s) => current(s).size <= current(s).capacity;
  const outcome = (s) => s.turn < arrivals ? 'playing' : s.delivered >= s.target ? 'won' : 'lost';

  window.GAME_RULES = {
    init(_seed, random) {
      return {
        queue: Array.from({ length: arrivals }, (_, turn) => ({
          capacity: random.pick(availableCapacities(turn)), size: random.int(2, 5),
        })),
        target: 20, delivered: 0, lastAction: '', lastResult: '',
        variation: 0,
      };
    },
    actions: () => actions,
    apply(s, action) {
      const success = action.id === (fits(s) ? 'left' : 'right');
      if (success) s.delivered++;
      s.lastAction = action.id;
      s.lastResult = success ? 'clear' : action.id === 'wait' ? 'missed' : fits(s) ? 'rejected' : 'oversize';
      s.variation = availableCapacities(s.turn + 1).reduce((sum, capacity) => sum + Math.abs(capacity - 3), 0) / availableCapacities(s.turn + 1).length;
    },
    status: outcome,
    progress: (s) => s.delivered / s.target,
    phase: (s) => beats[leg(s.turn)],
    tags(s, action) {
      return action.id === 'wait' ? [] : [action.id === (fits(s) ? 'left' : 'right') ? 'K1:follow' : 'K1:violate'];
    },
    env: {
      observe(s) {
        return { ...current(s), turn: s.turn, target: s.target, delivered: s.delivered };
      },
      task({ difficulty }, random) {
        return { target: [7, 12, 17][difficulty - 1], initialCapacity: 2 + Math.floor(random() * 3) };
      },
      setup(s, { spec }) {
        s.target = spec.target;
        s.queue[0].capacity = spec.initialCapacity;
      },
      verify(s) {
        return { success: outcome(s) === 'won', outcome: outcome(s), score: s.delivered };
      },
      counterfactual(s) {
        const queue = s.queue.map((piece, i) => i <= s.turn ? piece : { capacity: piece.capacity, size: 7 - piece.size });
        return [{ ...s, queue }, { ...s, _rng: (s._rng ^ 1) >>> 0 }, { ...s, seed: (s.seed ^ 1) >>> 0 }];
      },
    },
  };
})();
