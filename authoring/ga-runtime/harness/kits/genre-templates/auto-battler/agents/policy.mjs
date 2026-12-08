import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const context = { window: {} };
runInNewContext(readFileSync(new URL('../game/rules.js', import.meta.url), 'utf8'), context);
export const chooseAction = ({ observation, legal }) => context.window.GAME_RULES.informed({ observation, legal });
