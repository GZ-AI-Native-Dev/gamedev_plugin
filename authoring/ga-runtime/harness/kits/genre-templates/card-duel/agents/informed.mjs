import { readFileSync } from 'node:fs';
import { chooseAction } from '../game/policy.mjs';

const config = JSON.parse(readFileSync(new URL('../game/data/rules.json', import.meta.url), 'utf8'));
export const act = (view) => chooseAction(config, view);
