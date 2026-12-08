import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

export function validateRules(config) {
  const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const valid = ['ND', 'SA', 'NC'].includes(config.restriction) &&
    integer(config.browserTier, 0, 2) && integer(config.returnTrust, 2, 8) &&
    integer(config.rushMax, 1, 4) &&
    Array.isArray(config.tiers) && config.tiers.length === 3 &&
    config.tiers.every(({ minutes, target, standby }, i) =>
      integer(minutes, 10, 30) && integer(target, 1, 18) && typeof standby === 'boolean' &&
      (!i || (target > config.tiers[i - 1].target && minutes < config.tiers[i - 1].minutes)));
  if (!valid) throw new TypeError('Expected a supported licence, bounded delays and three ordered release tiers');
}

export function compileRules(config, domain) {
  validateRules(config);
  return `// Built by build-rules.mjs from the selected rules table and domain source.\n(() => {\n  const config = ${JSON.stringify(config)};\n${domain}})();\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const output = new URL('./game/rules.js', import.meta.url);
  const expected = compileRules(JSON.parse(read('./game/data/rules.json')), read('./game/data/domain.source.txt'));
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== expected) {
      console.error('game/rules.js differs from the authored data and source');
      process.exitCode = 1;
    } else console.log('game/rules.js matches the authored data and source');
  } else writeFileSync(output, expected);
}
