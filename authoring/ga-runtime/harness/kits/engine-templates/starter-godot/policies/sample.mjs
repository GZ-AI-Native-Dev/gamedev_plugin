export function act({ observation }) {
  return observation.size <= observation.capacity ? 'left' : 'right';
}
