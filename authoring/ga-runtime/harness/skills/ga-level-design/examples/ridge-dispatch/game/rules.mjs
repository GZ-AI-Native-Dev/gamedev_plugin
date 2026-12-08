export function reset(level) {
  return { point: level.start, visits: [level.start], won: false };
}

export function destinations(level, state) {
  return state.won ? [] : level.links.filter(({ from }) => from === state.point).map(({ to }) => to);
}

export function walk(level, state, destination) {
  if (!destinations(level, state).includes(destination)) return state;
  return { point: destination, visits: [...state.visits, destination], won: destination === level.goal };
}
