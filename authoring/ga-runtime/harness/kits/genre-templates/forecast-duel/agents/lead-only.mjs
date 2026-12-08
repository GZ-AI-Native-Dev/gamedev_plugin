// Lower-information comparison. Ignores the cross-check, the report and asymmetric losses.
import { readFileSync } from 'node:fs';

const { channels } = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url), 'utf8'));
const calls = ['fly-sun', 'fly-cloud', 'fly-rain', 'fly-storm', 'fly-fog'];

export function act({ observation, legal }) {
  const call = observation.stage === 'temp' ? 'wait' : calls[channels[0].codes.indexOf(observation.signals[0])];
  return legal.some(({ id }) => id === call) ? call : 'wait';
}
