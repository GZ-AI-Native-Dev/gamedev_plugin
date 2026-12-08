export function act({ observation: { capacity, size } }) {
  return size <= capacity ? 'left' : 'right';
}
