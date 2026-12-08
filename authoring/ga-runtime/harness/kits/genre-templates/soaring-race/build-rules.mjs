import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { compileRules } from '../_shared/build-rules.mjs';
import { validateConfig } from './rules/validate.mjs';

const local = (name) => new URL(name, import.meta.url);
const read = (name) => readFileSync(local(name), 'utf8');
const config = JSON.parse(read('rules/default.json'));
validateConfig(config);
const common = '';
const domain = read('rules/domain.js');
const outputs = {
  'game/data/rules.json': JSON.stringify(config, null, 2) + '\n',
  'game/data/environment.source.txt': common,
  'game/data/domain.source.txt': domain,
  'game/rules.js': compileRules(config, common, domain),
};
for (const [name, body] of Object.entries(outputs)) {
  const file = local(name);
  if (process.argv.includes('--check')) {
    if (!existsSync(file) || read(name) !== body) {
      console.error(name + ' differs from the authored rule inputs');
      process.exitCode = 1;
    }
  } else writeFileSync(file, body);
}
