import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('.', import.meta.url));
const MiB = 1024 ** 2;

export async function materializeOverBudgetFixture(target) {
  await cp(source, target, { recursive: true });
  const bytes = Buffer.alloc(5 * MiB);
  // Repeatable, noisy bytes make a large transport body without a checked-in blob.
  let state = 194839;
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = state & 255;
  }
  await writeFile(path.join(target, 'game/heavy.bin'), bytes);
  await writeFile(path.join(target, 'game/heavy.js'), `/*${'x'.repeat(2 * MiB)}*/\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) throw new Error('Pass a new fixture directory.');
  await mkdir(target);
  await materializeOverBudgetFixture(target);
  console.log(path.resolve(target));
}
