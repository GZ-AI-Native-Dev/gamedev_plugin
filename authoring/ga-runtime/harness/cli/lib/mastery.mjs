import { pairedInterval, playEpisode, sampleTasks } from './arena.mjs';
import { loadEnv, seededRandom } from './env.mjs';
import { trainWindowPolicies } from './envgate.mjs';
import { resolvePolicyTrust, withVerifiedPolicies } from './policy-trust.mjs';

const PAIRS = 64;
const SAMPLE_SEED = 519381;
const TRAIN_EPISODES = 12;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

export async function completedSample(env, task, policies, policySeed) {
  const episode = await playEpisode(env, task, policies, { policySeed });
  if (episode.truncated) {
    throw new Error(`Episode truncated at seed ${task.seed}, difficulty ${task.difficulty}`
      + (task.scenario === undefined ? '' : `, scenario ${task.scenario}`));
  }
  return episode;
}

/** Compare frozen early and late policies on identical held-out tasks and seat assignments. */
export async function mastery({ pkg, trustedPackage = false }) {
  let env;
  const ran = new Map();
  try {
    env = await loadEnv(pkg.root);
    const { manifest } = env;
    const declaration = manifest.env?.tasks;
    const declared = manifest.mastery?.checkpoints;
    const localInformed = manifest.baselines?.informed;
    const checkpoints = declared ?? ['random', localInformed ? 'informed' : 'trained'];
    if (!Array.isArray(checkpoints) || checkpoints.length < 2 || checkpoints.length > 5
      || !checkpoints.every((name) => typeof name === 'string' && name.length)) {
      throw new Error('mastery.checkpoints must list two to five frozen policies in chronological order');
    }
    const local = checkpoints.filter((name) => !['random', 'idle', 'trained'].includes(name));
    const trust = await resolvePolicyTrust(pkg, manifest, local, trustedPackage);
    const deferredPolicies = [...trust.deferred.values()];
    if (declared && deferredPolicies.length) {
      return { status: 'NOT_RUN', summary: trust.guidance, details: { checkpoints, deferredPolicies } };
    }
    if (deferredPolicies.length) checkpoints[1] = 'trained';
    const sample = (names, run) => withVerifiedPolicies(pkg, env, names, { allowed: trust.allowed, ran }, run);
    const scenario = manifest.mastery?.scenario ?? manifest.env?.capabilities?.[0]?.eval?.scenario
      ?? declaration?.scenarios?.[0];
    const difficulty = manifest.mastery?.difficulty ?? declaration?.defaultDifficulty;
    const tasks = sampleTasks(env, { split: 'heldout', n: PAIRS, sampleSeed: SAMPLE_SEED, scenario, difficulty });
    const opponentCount = (manifest.env?.seats?.ids?.length ?? 1) - 1;
    const stages = [];
    let trained;
    if (checkpoints.includes('trained')) {
      const { train, heldout } = declaration.splits;
      if (!train || (train.from <= heldout.to && heldout.from <= train.to)) {
        throw new Error('Mastery needs disjoint train and held-out seed ranges for the built-in trained policy');
      }
      const trainingTasks = sampleTasks(env, { split: 'train', n: Math.min(TRAIN_EPISODES, train.to - train.from + 1),
        sampleSeed: SAMPLE_SEED, scenario, difficulty });
      ({ informed: trained } = await trainWindowPolicies(env, trainingTasks, manifest.playtest?.maxSteps ?? 600));
    }

    await sample(Array(opponentCount).fill('random'), async (opponents) => {
      for (const name of checkpoints) {
        const measure = async ([policy]) => {
          const runs = [];
          for (const [index, task] of tasks.entries()) {
            env.reset(task);
            const seats = env.seats();
            const outcomes = [];
            for (const [seatIndex, seat] of seats.entries()) {
              const lineup = opponents.slice(0, seats.length - 1);
              lineup.splice(seatIndex, 0, policy);
              const episode = await completedSample(env, task, lineup, (0xa8c39e18 + index * 47) >>> 0);
              const { success, outcome, score } = episode.outcomes[seat];
              outcomes.push({ seat, success, outcome, score, steps: episode.steps });
            }
            runs.push({ ...task, success: mean(outcomes.map(({ success }) => Number(success))), outcomes });
          }
          stages.push({ policy: name, successRate: mean(runs.map(({ success }) => success)), runs });
        };
        if (name === 'trained') {
          let random;
          await measure([{
            reset(seed) { random = seededRandom(seed); },
            act({ legal }) { return trained.act(legal, random); },
          }]);
        } else await sample([name], measure);
      }
    });

    const comparison = pairedInterval(stages.at(-1).runs.map((run, index) => run.success - stages[0].runs[index].success));
    const improved = comparison.interval[0] > 0;
    const format = (value) => (value * 100).toFixed(1);
    const summary = `${format(stages[0].successRate)}% → ${format(stages.at(-1).successRate)}% verified success, `
      + `${comparison.n} held-out seeds, paired 95% interval [${comparison.interval.map(format).join(', ')}] pp`;
    const deferred = deferredPolicies[0]?.file;
    return { status: improved ? 'PASS' : deferred ? 'NOT_RUN' : 'FAIL',
      summary: summary + (deferred ? `; ${trust.guidance}` : ''),
      details: { scenario, difficulty, comparison, stages, deferredPolicy: deferred ?? null, deferredPolicies,
        trustedPolicies: [...ran.values()] } };
  } catch (error) {
    return { status: 'FAIL', summary: error.message, details: { trustedPolicies: [...ran.values()] } };
  } finally {
    env?.close();
  }
}
