import { readFileSync } from 'node:fs';

const { cuts } = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url)));

export function act({ observation }) {
  const destination = cuts.filter((cut) => observation.size >= cut).length;
  return observation.command === destination && !observation.warmup ? 'wait' : 'bin-' + (destination + 1);
}
