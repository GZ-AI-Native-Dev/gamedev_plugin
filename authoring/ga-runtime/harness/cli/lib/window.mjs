import { evaluatePolicy, pairedMatch, sampleTasks } from './arena.mjs';
import { loadEnv } from './env.mjs';
import { UsageError } from './runtime.mjs';

export async function runWindow(dir, {
  policy = 'informed', opponent = 'informed', split = 'train', n = 48, scenario, serveCount = 8, rating,
} = {}) {
  if (!Number.isSafeInteger(serveCount) || serveCount < 0) {
    throw new UsageError('--serve-count needs a nonnegative integer');
  }
  const env = await loadEnv(dir);
  const difficulties = env.manifest.env?.tasks?.difficulties;
  if (!difficulties?.length) throw new Error('Environment declares no difficulty scale');
  const curve = [];
  for (const difficulty of difficulties) {
    const tasks = sampleTasks(env, { split, difficulty, scenario, n });
    env.reset(tasks[0]);
    if (env.seats().length === 1) {
      const { wins, rate, interval } = await evaluatePolicy(dir, env, policy, tasks);
      curve.push({ difficulty, n, wins, rate, interval });
    } else {
      const { episodes } = await pairedMatch(dir, env, policy, opponent, tasks);
      const wins = episodes.reduce((sum, { forward, reverse }) => sum
        + Number(Object.values(forward.outcomes)[0].success)
        + Number(Object.values(reverse.outcomes)[1].success), 0);
      const rate = wins / (2 * n);
      const width = Math.sqrt(Math.log(40) / (2 * n));
      const interval = [Math.max(0, rate - width), Math.min(1, rate + width)];
      curve.push({ difficulty, n, games: 2 * n, wins, rate, interval });
    }
  }
  const window = curve.filter(({ rate }) => rate >= 0.2 && rate <= 0.8);
  // Within the success window prefer tasks on which the policy still loses more often.
  const selected = [...window].sort((a, b) => Math.abs(a.rate - 0.4) - Math.abs(b.rate - 0.4))[0];
  const tasks = selected && serveCount ? sampleTasks(env, {
    split, difficulty: selected.difficulty, scenario, n: serveCount, offset: n,
  }) : [];
  const bots = env.manifest.env?.ladder ?? [];
  const bot = rating === undefined ? undefined : bots.map((entry) => ({
    ...entry, expectedHumanScore: 1 / (1 + 10 ** ((entry.rating - rating) / 400)),
  })).filter(({ expectedHumanScore }) => expectedHumanScore >= 0.2 && expectedHumanScore <= 0.8)
    .sort((a, b) => Math.abs(a.expectedHumanScore - 0.4) - Math.abs(b.expectedHumanScore - 0.4))[0];
  return { policy, split, curve, window, selected: selected?.difficulty ?? null, tasks,
    ...(curve.some((entry) => entry.games) ? { opponent } : {}), ...(bot ? { bot } : {}) };
}
