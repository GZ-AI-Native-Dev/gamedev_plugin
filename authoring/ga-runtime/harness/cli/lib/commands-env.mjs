import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadEnv, serveHTTP, serveStdio } from './env.mjs';
import { reportAgentRun } from './env-analytics.mjs';
import { makeLadder, runArena } from './arena.mjs';
import { runWindow } from './window.mjs';
import { runEvolution } from './evolve.mjs';

const list = (value) => value === undefined ? undefined : String(value).split(',').filter(Boolean);
function policyList(value) {
  if (typeof value !== 'string' || !value.trimStart().startsWith('[')) return list(value);
  const policies = JSON.parse(value);
  if (!Array.isArray(policies) || !policies.every((policy) => typeof policy === 'string' && policy.trim())) {
    throw new Error('Policy lists are comma-separated names or a JSON array of policy strings');
  }
  return policies;
}
const number = (value) => value === undefined ? undefined : Number(value);
const modelTimeout = (args) => Object.hasOwn(args, 'model-timeout') ? Number(args['model-timeout']) : undefined;
const write = (result) => console.log(JSON.stringify(result, null, 2));

export async function env(dir, args = {}) {
  const runtime = await loadEnv(dir);
  if (args.http === undefined) {
    void reportAgentRun(runtime.identity.id);
    await serveStdio(runtime);
  } else {
    const server = await serveHTTP(runtime, args.http === true ? 0 : number(args.http));
    void reportAgentRun(runtime.identity.id);
    console.log(server.url);
    await server.closed;
  }
  return 0;
}

export async function arena(dir, args = {}) {
  const result = await runArena(dir, {
    policies: policyList(args.policies), checkpoints: policyList(args.checkpoints),
    seeds: list(args.seeds)?.map(Number), n: number(args.n), split: args.split, scenario: args.scenario,
    difficulty: number(args.difficulty), offset: number(args.offset),
    keepTrace: Boolean(args.trace || args.ladder), modelTimeout: modelTimeout(args),
  });
  if (args.ladder) await writeFile(args.ladder, JSON.stringify(makeLadder(result)) + '\n', { flag: 'wx' });
  if (args.trace) await writeFile(args.trace, JSON.stringify(result) + '\n', { flag: 'wx' });
  write({ ...result, table: result.table.map(({ episodes, ...entry }) => entry) });
  return 0;
}

export async function window(dir, args = {}) {
  const serveCount = args['serve-count'];
  write(await runWindow(dir, {
    policy: args.policy, opponent: args.opponent, n: number(args.n), split: args.split, scenario: args.scenario,
    serveCount: typeof serveCount === 'string' && !serveCount.trim() ? NaN : number(serveCount),
    rating: number(args.rating),
  }));
  return 0;
}

export async function evolve(dir, args = {}) {
  const report = await runEvolution(dir, {
    champion: args.champion, reviser: args.reviser, out: args.out,
    generations: number(args.generations), n: number(args.n), trainN: number(args['train-n']),
    difficulty: number(args.difficulty), scenario: args.scenario,
    modelTimeout: modelTimeout(args),
    selectionOffset: number(args['selection-offset']), selectionSplit: args['selection-split'], checkpoints: policyList(args.checkpoints),
  });
  write(report);
  return report.records.some(({ status }) => status === 'evaluated') ? 0 : 1;
}

// Direct entry point also works before the main CLI registers these handlers.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, dir, ...flags] = process.argv.slice(2);
  const handler = { env, arena, window, evolve }[command];
  try {
    if (!handler || !dir || flags.length % 2) throw new Error('Usage: commands-env.mjs <env|arena|window|evolve> <package> [--option value]');
    const args = {};
    for (let i = 0; i < flags.length; i += 2) {
      if (!flags[i].startsWith('--')) throw new Error('Expected --option');
      args[flags[i].slice(2)] = flags[i + 1];
    }
    process.exitCode = await handler(dir, args);
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 2;
  }
}
