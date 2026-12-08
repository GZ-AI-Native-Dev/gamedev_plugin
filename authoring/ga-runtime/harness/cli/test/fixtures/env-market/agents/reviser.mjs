import { readFile } from 'node:fs/promises';

// A scripted revision for exercising the full loop without a model call.
export async function revise({ incumbent, training }) {
  const trial = training[0];
  const sawLargeDelivery = trial.examples.some((episode) => episode.decisions
    .some(({ decisions }) => decisions.player.move === 'crate-full'));
  if (sawLargeDelivery && trial.rate < 0.5) {
    return { language: 'js', source: await readFile(new URL('informed.mjs', import.meta.url), 'utf8') };
  }
  return { language: 'js', source: incumbent.source };
}
