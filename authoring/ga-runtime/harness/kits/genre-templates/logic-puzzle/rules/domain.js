  const PHASES = ['opening', 'transfer', 'dispatch'];
  const wait = { id: 'wait', type: 'wait', idle: true };
  const pick = (random, items) => items[Math.floor(random() * items.length)];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const planCache = new Map();

  function plan(board) {
    const key = JSON.stringify(board);
    if (!planCache.has(key)) {
      if (planCache.size >= 96) planCache.delete(planCache.keys().next().value);
      planCache.set(key, planner(board));
    }
    return planCache.get(key);
  }

  function generate(spec, random) {
    const source = pick(random, config.sources);
    const slots = Array.from({ length: spec.length }, () => pick(random, spec.masks));
    const planted = slots.map((mask) => pick(random, OPTIONS[mask]));
    const orders = trace({ source }, planted);
    const checks = spec.taps.flatMap(([socket, lanes]) =>
      lanes.map((lane) => [socket, lane, orders[socket][lane]]));
    return { source, slots, checks, limit: spec.limit };
  }

  function mechanics(S) {
    const board = S.boards[S.round];
    const n = S.pieces.length;
    S.target = S.boards.length;
    S.pressure = board.slots.slice(n).reduce((sum, mask) => sum + Math.log2(OPTIONS[mask].length), 0) /
      (config.campaign.length * Math.log2(3));
    return board;
  }

  function initial(boards) {
    const S = { boards, round: 0, pieces: [], spent: 0, good: 0, bad: 0, receipts: [],
      last: '', lastFailure: '', notice: '', events: [], ok: true };
    mechanics(S);
    return S;
  }

  function status(S) {
    if (S.receipts.length < S.boards.length) return 'playing';
    return S.boards.every((board, i) => passes(board, S.receipts[i])) ? 'won' : 'lost';
  }

  function actions(S) {
    const board = S.boards[S.round];
    const n = S.pieces.length;
    const choices = n < board.slots.length
      ? OPTIONS[board.slots[n]].map((piece) => ({ id: MOVES[piece], type: 'wire', piece }))
      : [{ id: 'test', type: 'check' }];
    if (n) choices.push({ id: 'undo', type: 'undo' });
    return [...choices, wait];
  }

  function apply(S, action) {
    const board = S.boards[S.round];
    const { id, piece } = action;
    S.spent++;
    S.last = id;
    S.ok = true;
    S.notice = '';
    if (id === 'undo') {
      S.pieces.pop();
      S.notice = 'removed';
    } else if (id === 'wait') {
      S.notice = 'held';
    } else if (id !== 'test') {
      S.pieces.push(piece);
      const fault = inspect(board, S.pieces).some(({ ok }) => !ok);
      S.ok = !fault;
      if (fault) S.notice = 'crossed';
      else if (S.pieces.length === board.slots.length) S.notice = 'ready';
    }
    if (id === 'test' || S.spent >= board.limit) {
      const passed = passes(board, S.pieces);
      S.receipts.push(S.pieces.slice());
      S.good += Number(passed);
      S.bad += Number(!passed);
      S.ok = passed;
      S.notice = passed ? 'paperPass' : S.pieces.length < board.slots.length ? 'ranOut' : 'paperFail';
      if (!passed) S.lastFailure = S.notice;
      if (S.round + 1 < S.boards.length) {
        S.round++;
        S.pieces = [];
        S.spent = 0;
      }
    }
    S.events = [S.notice || 'plugged'];
    mechanics(S);
  }

  function tags(S, { id, piece }) {
    const count = plan(S.boards[S.round]);
    const feasible = count(S.pieces) > 0;
    if (id === 'wait' || (id === 'undo' && feasible)) return ['pace:violate'];
    if (id === 'undo') return [];
    const success = id === 'test' ? feasible : count([...S.pieces, piece]) > 0;
    return [success ? 'K1:follow' : 'K1:violate'];
  }

  const observe = (S) => ({
    board: S.boards[S.round], pieces: S.pieces, left: S.boards[S.round].limit - S.spent,
    round: S.round, good: S.good, target: S.target,
  });

  window.GAME_RULES = {
    config, init: (_, { rand }) => initial([...clone(config.handmade), generate(config.campaign, rand)]),
    status, actions, apply, tags,
    phase: (S) => PHASES[S.round],
    progress(S) {
      const board = S.boards[S.round];
      const feasible = plan(board)(S.pieces) > 0;
      return (S.round + (feasible ? (S.pieces.length + 1) / (board.slots.length + 2) : 0)) / S.target;
    },
    view: { trace, inspect, advice },
    env: {
      observe,
      toText({ board, pieces, left }) {
        const wires = board.source.map((input) => 'ABC'[input]).join(' ');
        const taps = board.checks.map(([socket, lane, input]) =>
          `after bay ${socket}, lane ${lane + 1} needs signal ${'ABC'[input]}`).join('; ');
        const choices = board.slots.map((mask) => OPTIONS[mask].map((piece) => MOVES[piece]).join('/'));
        return `Inputs top to bottom: ${wires}. Bay choices: ${choices.join(', ')}. Read points: ${taps}. ` +
          `Installed: ${pieces.map((piece) => MOVES[piece]).join(', ') || 'none'}. ${left} operations left. ` +
          'Crossings swap two neighboring lanes. Test when all bays are filled.';
      },
      task({ difficulty }, random) {
        return { board: generate(config.training[difficulty], random) };
      },
      setup(S, task) {
        Object.assign(S, initial([clone(task.spec.board)]));
      },
      verify(S) {
        const passed = S.boards.filter((board, i) => S.receipts[i] && passes(board, S.receipts[i])).length;
        return { success: passed === S.boards.length, outcome: passed === S.boards.length ? 'won' : 'lost',
          score: passed, metrics: { passed, boards: S.boards.length, turns: S.turn } };
      },
      counterfactual(S) {
        const other = clone(S);
        other._rng ^= 0x1701;
        other.boards = other.boards.map((board, i) => i > S.round ? {
          ...board, source: board.source.map((input) => (input + 1) % IDENTITY.length),
          checks: board.checks.map(([socket, lane, input]) => [socket, lane, (input + 1) % IDENTITY.length]),
        } : board);
        return [other];
      },
    },
  };
