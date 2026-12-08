import { readFileSync } from 'node:fs';

const rules = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url)));

export function act({ observation: S, legal }) {
  if (S.mode === 'fight') {
    return S.pull >= 20 || S.tension + S.pull + 16 >= S.lineLimit ? 'yield' : 'reel';
  }
  if (S.mode === 'bite') return 'strike';
  if (S.mode === 'drift' && legal.some(({ id }) => id === 'mend')) return 'mend';
  if (S.mode !== 'ready') return 'wait';
  if (!S.casts) return 'cast';

  const localFish = rules.sites[S.spot];
  const spot = S.counts[localFish] >= S.target - 1 ? 1 - S.spot : S.spot;
  const fish = rules.sites[spot];
  const depth = fish || Number(S.light === 'glare');
  if (S.spot !== spot) return 'spot-' + spot;
  if (S.bait !== fish) return 'bait-' + fish;
  if (S.depth !== depth) return 'depth-' + depth;
  return 'cast';
}
