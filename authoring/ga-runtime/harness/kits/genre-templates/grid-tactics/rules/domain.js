  const phases = ['opening', 'crossing', 'last-light'];
  const moves = Object.keys(vectors).map((id) => ({ id, type: 'move' }));
  const record = { id: 'record', type: 'record' };
  function expose(S, next) {
    S.board = next;
    S.team = [...next.start];
    S.part = 0;
    const choices = arrangements(next, S.team, 0, S.clearance, S.minimum);
    S.knownPressure = 1 - choices.filter(({ result }) => result === 'recorded').length / choices.length;
  }

  register({
    start(S, random) {
      const drawBoard = (pool) => {
        const lines = pool[Math.floor(random() * pool.length)];
        return parseBoard(lines, random() < .5, random() < .5);
      };
      S.target = config.targets[S.tier];
      S.clearance = config.clearance;
      S.minimum = config.minAngles[S.tier];
      S.reward = 0;
      S.results = [];
      S.lastMark = null;
      S.future = Array.from({ length: config.rounds - 1 }, (_, i) =>
        drawBoard(config.sectors[i < 2 ? 0 : i < 5 ? 1 : 2]));
      expose(S, parseBoard(config.opening));
      return S;
    },
    alternate(round) {
      const reflect = (cell) => index(width - 1 - column(cell), row(cell));
      return { terrain: round.terrain.map((_, cell) => round.terrain[reflect(cell)]),
        start: round.start.map(reflect), marker: reflect(round.marker), sweep: round.sweep.map(reflect) };
    },
    actions(S) {
      if (S.part === 2) return [record, wait];
      const choices = destinations(S.board, S.team, S.part);
      return [...moves.filter(({ id }) => Object.hasOwn(choices, id)), wait];
    },
    tags(S, a) {
      if (S.part < 2) {
        const at = destinations(S.board, S.team, S.part)[a.id];
        const clear = firstObstruction(S.board, at, S.clearance).cell < 0;
        if (!clear) return ['K1:violate'];
        const choices = arrangements(S.board, S.team, S.part, S.clearance, S.minimum)
          .filter((pair) => pair[S.part === 0 ? 'a' : 'b'] === a.id);
        if (choices.some(({ result }) => result === 'recorded')) return ['K1:follow', 'K2:follow'];
        return choices.some(({ result }) => result === 'narrow') ? ['K1:follow', 'K2:violate'] : ['K1:follow'];
      }
      if (a.id === wait.id) return [];
      const result = grade(S.board, S.team, S.clearance, S.minimum);
      if (result === 'narrow') return ['K2:violate'];
      return result === 'recorded' ? ['K1:follow', 'K2:follow'] : ['K1:violate'];
    },
    phase(S) { return phases[S.round < 3 ? 0 : S.round < 6 ? 1 : 2]; },
    advantage(S) {
      if (!S.part) return 0;
      const options = arrangements(S.board, S.team, S.part, S.clearance, S.minimum);
      if (options.some(({ result }) => result === 'recorded')) return S.part * .28;
      return options.some(({ result }) => result === 'narrow') ? .06 : 0;
    },
    observe(S) {
      const { round, good, bad, target, part, team, board, clearance, minimum, results } = S;
      return clone({ round, good, bad, target, part, team, board, clearance, minimum, results });
    },
    apply(S, a) {
      S.reward = 0;
      if (S.part < 2) {
        const from = S.team[S.part];
        const to = destinations(S.board, S.team, S.part)[a.id];
        S.team[S.part] = to;
        S.lastMark = { from, to, unit: S.part };
        S.part++;
        result(S, a.id, a.id === wait.id ? 'held' : 'moved', true);
        return;
      }
      const notice = a.id === wait.id ? 'skipped' : grade(S.board, S.team, S.clearance, S.minimum);
      const passed = notice === 'recorded';
      S.good += Number(passed);
      S.bad += Number(!passed);
      S.reward = passed ? 1 : 0;
      S.results.push(passed);
      S.lastMark = { from: S.board.sweep[0], to: S.board.sweep[1], unit: 2 };
      result(S, a.id, notice, passed);
      if (!passed) S.lastFailure = notice;
      S.round++;
      if (S.future.length) expose(S, S.future.shift());
    },
  });

  window.GAME_RULES.geometry = { column, row, width, height, destinations, firstObstruction, spread };
  window.GAME_RULES.env.reward = (S) => S.reward +
    (S.round === config.rounds ? (S.good >= S.target ? 1 : -1) : 0);
