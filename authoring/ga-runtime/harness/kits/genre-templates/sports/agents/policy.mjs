import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const context = createContext({ window: {} });
const rules = readFileSync(new URL('../game/rules.js', import.meta.url), 'utf8');
runInContext(rules, context);

// The solver receives only the arena view. No reset, state or future opponent cards.
export const chooseAction = ({ observation, legal }) => context.window.GAME_RULES.bestMove({ observation, legal });
