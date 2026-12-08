export function act({ observation: { lane, waves } }) {
  const spark = waves[0]?.spark ?? lane;
  return spark < lane ? 'left' : spark > lane ? 'right' : 'wait';
}
