import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const fixtures = fileURLToPath(new URL('.', import.meta.url));
const toyVariants = [
  'mut-easy', 'mut-noclick', 'mut-notags', 'mut-nowinter',
  'mut-random', 'mut-reader', 'mut-revplan', 'mut-timer',
];
const marketVariants = ['env-market-duo', 'env-market-ladder'];
const sharedMarketFiles = [
  'design/knowledge.json', 'design/levels.json', 'requirements.json',
  'game/ga-kernel.js', 'game/rules.js',
];

export function materializeFixture(name, destination) {
  if (!toyVariants.includes(name) && !marketVariants.includes(name)) {
    throw new Error(`Unknown fixture variant: ${name}`);
  }
  mkdirSync(destination);
  if (toyVariants.includes(name)) {
    cpSync(path.join(fixtures, 'toy'), destination, { recursive: true });
  }
  cpSync(path.join(fixtures, name), destination, { recursive: true });
  if (!marketVariants.includes(name)) return;

  const base = path.join(fixtures, 'env-market');
  const copy = (source, target = source) => {
    const file = path.join(destination, target);
    mkdirSync(path.dirname(file), { recursive: true });
    cpSync(path.join(base, source), file);
  };
  for (const file of sharedMarketFiles) copy(file);
  if (name === 'env-market-duo') {
    copy('agents/informed.mjs', 'game/informed.mjs');
  } else {
    copy('agents/informed.mjs');
    copy('agents/informed.mjs', 'game/informed.js');
    copy('agents/reviser.mjs');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, destination, ...extra] = process.argv.slice(2);
  if (!destination || extra.length) {
    console.error('Usage: node harness/cli/test/fixtures/materialize.mjs <variant> <new-directory>');
    process.exitCode = 2;
  } else {
    materializeFixture(name, destination);
  }
}
