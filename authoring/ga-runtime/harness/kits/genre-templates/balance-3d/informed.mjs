import { readFileSync } from 'node:fs';

const { arms } = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url)));

export function act({ observation, legal }) {
  const loadTorque = observation.load.reduce((sum, { mass, arm }) => sum + mass * arm, 0);
  const difference = (id) => Math.abs(loadTorque - observation.counter * arms[Number(id.at(-1)) - 1]);
  return legal.filter(({ idle }) => !idle).sort((a, b) => difference(a.id) - difference(b.id))[0].id;
}
