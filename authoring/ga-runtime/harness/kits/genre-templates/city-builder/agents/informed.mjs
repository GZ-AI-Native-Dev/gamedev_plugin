import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { chooseAction } from './policy.mjs';

const window = {};
runInNewContext(readFileSync(new URL('../game/rules.js', import.meta.url), 'utf8'), { window });
export const act = (view) => chooseAction(window.GAME_RULES, view);
