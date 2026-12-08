import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const { act, reset } = await import(pathToFileURL(process.argv[2]));
if (typeof act !== 'function') throw new Error('Export act({observation, legal})');
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { op, ...input } = JSON.parse(line);
  const result = op === 'reset' ? (await reset?.(input.policySeed), null) : await act(input);
  process.stdout.write(JSON.stringify(result) + '\n');
}
