// Pure rules. Grid positions and outcomes are JSON state; the view owns the camera and effects.
(() => {
  const rooms = [
    { id: 'approach', row: 7, start: 5, direction: 1, count: 6, tripLimit: 7 },
    { id: 'yard', row: 14, start: 15, direction: -1, count: 7, tripLimit: 4 },
    { id: 'summit', row: 21, start: 3, direction: 1, count: 9, tripLimit: 1 },
  ];
  const total = rooms.reduce((sum, room) => sum + room.count, 0);
  const maxTurns = 48;

  function stations() {
    return rooms.flatMap(({ row, start, direction, count }, room) =>
      Array.from({ length: count }, (_, i) => ({ col: start + direction * i * 2, row, direction, room })));
  }

  function currentBay(S) { return S.bays[Math.min(S.done, total - 1)]; }

  function status(S) {
    if (S.done === total) return 'won';
    return S.failed || S.turn >= S.maxTurns ? 'lost' : 'playing';
  }

  window.GAME_RULES = {
    init(seed, t) {
      const bays = stations();
      const { col, row } = bays[0];
      return {
        map: { cols: 28, rows: 29, size: 80 }, bays, aligned: bays.map(() => t.int(0, 1)),
        done: 0, trips: 0, maxTurns, phaseIndex: 0, failed: false, history: [], events: [],
        player: { col: col - 1, row: row + 1 },
        keeper: { col: col - 2, row: row - 2, line: 'keeper.start' },
      };
    },

    actions() {
      return [
        { id: 'upper', at: 'upper', type: 'latch', side: 0 },
        { id: 'lower', at: 'lower', type: 'latch', side: 1 },
        { id: 'talk', at: 'keeper' },
        { id: 'wait', idle: true },
      ];
    },

    apply(S, action) {
      S.events = [];
      if (action.id === 'talk') {
        S.keeper.line = S.aligned[S.done] === 0 ? 'keeper.upper' : 'keeper.lower';
        return;
      }
      if (action.id === 'wait') return;

      const bay = currentBay(S);
      const linked = action.side === S.aligned[S.done];
      S.history.push({ side: action.side, linked });
      S.player = { col: bay.col, row: bay.row + (action.side === 0 ? -1 : 1) };
      S.keeper.line = linked ? 'keeper.linked' : 'keeper.bypass';

      const tripLimit = S.tripLimits?.[S.phaseIndex] ?? rooms[S.phaseIndex].tripLimit;
      if (!linked && ++S.trips >= tripLimit) {
        S.failed = true;
        S.keeper.line = 'keeper.failed';
        return;
      }

      S.done++;
      const next = currentBay(S);
      if (S.done === total || next.room !== bay.room) {
        S.events.push({ kind: 'commission', col: S.player.col, row: S.player.row });
        S.keeper.line = S.done === total ? 'keeper.won' : 'keeper.next';
        S.trips = 0;
        S.phaseIndex = next.room;
      }
      S.keeper.col = next.col - 2 * next.direction;
      S.keeper.row = next.row - 2;
    },

    status,
    progress(S) { return S.done / total; },
    tags(S, action) {
      if (!('side' in action)) return [];
      return [action.side === S.aligned[S.done] ? 'K1:follow' : 'K1:violate'];
    },
    phase(S) { return rooms[S.phaseIndex].id; },

    env: {
      observe(S) {
        const contacts = (perpendicular) => perpendicular
          ? [{ x: 0, y: -1 }, { x: 0, y: 1 }]
          : [{ x: -1, y: 0 }, { x: 1, y: 0 }];
        const playing = status(S) === 'playing';
        const expected = S.aligned[S.done];
        return {
          phase: rooms[S.phaseIndex].id, completed: S.done, capacity: total,
          charge: Math.max(0, S.maxTurns - S.turn),
          tripsLeft: Math.max(0, (S.tripLimits?.[S.phaseIndex] ?? rooms[S.phaseIndex].tripLimit) - S.trips),
          sockets: playing ? contacts(false) : [],
          upper: playing ? contacts(expected !== 0) : [],
          lower: playing ? contacts(expected !== 1) : [],
        };
      },
      task({ difficulty }, random) {
        return {
          maxTurns: [48, 34, 26][difficulty - 1] - Math.floor(random() * 3),
          tripLimits: [[7, 7, 6], [5, 3, 1], [2, 1, 1]][difficulty - 1],
        };
      },
      setup(S, { spec }) {
        S.maxTurns = spec.maxTurns;
        S.tripLimits = spec.tripLimits;
      },
      verify(S) {
        const outcome = status(S);
        const success = outcome === 'won';
        return { success, outcome, score: S.done / total,
          metrics: { connectedBays: S.history.filter((bay) => bay.linked).length, turns: S.turn } };
      },
      counterfactual(S) {
        const variants = [{ ...S, seed: (S.seed ^ 1) >>> 0 }, { ...S, _rng: (S._rng ^ 1) >>> 0 }];
        // A failed latch records the current bay. A timeout can seal it without a visit.
        const firstSealed = S.done + Number(status(S) === 'playing' || S.failed);
        if (firstSealed < total) variants.push({
          ...S, aligned: S.aligned.map((side, i) => i < firstSealed ? side : side ^ 1),
        });
        return variants;
      },
    },
  };
})();
