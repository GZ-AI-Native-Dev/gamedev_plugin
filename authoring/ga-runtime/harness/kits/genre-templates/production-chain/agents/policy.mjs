import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../game/rules.js', import.meta.url), 'utf8');
const window = {};
runInNewContext(source, { window });

// The model takes only the currently visible contract and legal controls.
export const chooseAction = (view) => window.GAME_RULES.recommend(view);
