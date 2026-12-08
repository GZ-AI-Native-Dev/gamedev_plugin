import { readFileSync } from 'node:fs';
import { pseudoLocaleTable } from '../../../cli/lib/i18n.mjs';

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('Usage: node harness/skills/ga-localization/scripts/pseudo.mjs <en.json>');
  process.exitCode = 2;
} else {
  try {
    const table = JSON.parse(readFileSync(args[0], 'utf8'));
    if (!table || typeof table !== 'object' || Array.isArray(table)) throw new Error('Expected a locale table object');
    console.log(JSON.stringify(pseudoLocaleTable(table), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
