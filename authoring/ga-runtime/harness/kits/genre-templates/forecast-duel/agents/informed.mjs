// Reads the public instrument reports. This file never receives the simulation snapshot.
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url), 'utf8'));
const choices = ['sun', 'cloud', 'rain', 'storm', 'fog'];
const directions = ['cooler', 'same', 'warmer'];
const chance = (weights, index) => weights[index] / weights.reduce((sum, value) => sum + value, 0);

export function act({ observation: o, legal }) {
  if (o.stage === 'temp') {
    const call = o.trend === 'same' ? 'wait' : 'temp-' + o.trend;
    return legal.some(({ id }) => id === call) ? call : 'wait';
  }
  const tier = config.tiers[o.tier];
  const today = choices.indexOf(o.todayOutcome);
  const candidates = choices.map((_, actual) => {
    const prior = chance(config.transitions[today], actual);
    return config.channels.reduce((probability, channel, i) => {
      if (o.signals[i] === -1) return probability;
      const read = channel.codes.indexOf(o.signals[i]);
      const accuracy = tier.accuracy[i];
      return probability * ((read === actual ? accuracy : 0) + (1 - accuracy) * chance(channel.confusion[actual], read));
    }, prior);
  });

  let best = 'wait';
  let bestValue = -Infinity;
  const trend = directions.indexOf(o.pennant);
  const multiplier = o.bigDay ? 2 : 1;
  for (const { id } of legal) {
    if (!id.startsWith('fly-')) continue;
    const pick = choices.indexOf(id.slice(4));
    const value = candidates.reduce((sum, probability, actual) => {
      const points = (config.outcomeScore[pick][actual] + config.trendScore[trend][directions.indexOf(o.trend)]) * multiplier;
      let trust = Math.min(config.trustCap, Math.max(0, o.trust + points));
      if (!tier.practice && config.classes[pick] !== config.classes[actual]) trust = Math.floor(trust / 2);
      return sum + probability * (trust + (pick === actual ? 0.5 : 0));
    }, 0);
    if (value > bestValue) {
      best = id;
      bestValue = value;
    }
  }
  return best;
}
