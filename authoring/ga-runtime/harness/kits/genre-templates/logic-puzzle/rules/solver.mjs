// A wire's input index travels with the wire. A crossing swaps two adjacent outputs.
const MOVES = ['straight', 'cross-top', 'cross-bottom'];
const OPTIONS = [[], [0], [1], [0, 1], [2], [0, 2], [1, 2], [0, 1, 2]];
const IDENTITY = [0, 1, 2];

function connect(order, piece) {
  if (!piece) return order;
  const result = order.slice();
  [result[piece - 1], result[piece]] = [result[piece], result[piece - 1]];
  return result;
}

function trace(board, pieces) {
  const orders = [board.source];
  for (const piece of pieces) orders.push(connect(orders.at(-1), piece));
  return orders;
}

// Each printed witness is [socket (1-based), output lane, required input].
function inspect(board, pieces) {
  const orders = trace(board, pieces);
  return board.checks.flatMap(([socket, lane, want]) => {
    const order = orders[socket];
    if (!order) return [];
    return [{ socket, lane, want, actual: order[lane], ok: order[lane] === want }];
  });
}

function passes(board, pieces) {
  return pieces.length === board.slots.length &&
    pieces.every((piece, i) => OPTIONS[board.slots[i]].includes(piece)) &&
    inspect(board, pieces).every(({ ok }) => ok);
}

// Count completions in O(stages × 6 wire orders × 3 connectors). A whole prefix may
// already have failed a witness, even when its current wire order looks feasible.
function planner(board) {
  const bySocket = board.slots.map((_, i) => board.checks.filter(([socket]) => socket === i + 1));
  const memo = new Map();
  function count(index, order) {
    if (index === board.slots.length) return 1;
    const key = index * 27 + order[0] * 9 + order[1] * 3 + order[2];
    if (memo.has(key)) return memo.get(key);
    let total = 0;
    for (const piece of OPTIONS[board.slots[index]]) {
      const next = connect(order, piece);
      if (bySocket[index].every(([, lane, want]) => next[lane] === want)) {
        total += count(index + 1, next);
      }
    }
    memo.set(key, total);
    return total;
  }
  return (pieces) => {
    let order = board.source;
    for (const [i, piece] of pieces.entries()) {
      order = connect(order, piece);
      if (!bySocket[i].every(([, lane, want]) => order[lane] === want)) return 0;
    }
    return count(pieces.length, order);
  };
}

function advice(board, pieces) {
  const count = planner(board);
  const future = board.checks.filter(([socket]) => socket > pieces.length);
  const relevant = ([socket, lane, want]) => ({ socket, lane, want });
  if (!count(pieces)) {
    const failed = inspect(board, pieces).find(({ ok }) => !ok);
    if (failed) return { move: 'undo', witness: failed };
    const ordered = future.slice().sort(([a], [b]) => a - b);
    const conflict = ordered.find((_, i) => !planner({
      ...board, checks: [...board.checks.filter(([socket]) => socket <= pieces.length), ...ordered.slice(0, i + 1)],
    })(pieces));
    return { move: 'undo', witness: conflict && relevant(conflict) };
  }
  if (pieces.length === board.slots.length) return { move: 'test' };
  const piece = OPTIONS[board.slots[pieces.length]].find((item) => count([...pieces, item]));
  return { move: MOVES[piece], witness: future.length ? relevant(future[0]) : undefined };
}
export { MOVES, OPTIONS, IDENTITY, connect, trace, inspect, passes, planner, advice };
