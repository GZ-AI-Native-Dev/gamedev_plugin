export function act({ observation: { sockets, upper } }) {
  return upper[0].x === sockets[0].x ? 'upper' : 'lower';
}
