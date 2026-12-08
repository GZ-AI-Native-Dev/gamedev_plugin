import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  askModel, DEFAULT_MODEL_TIMEOUT, evaluatePolicy, openPolicy, pairedInterval, pairedMatch,
  sampleTasks, validateModelTimeout,
} from './arena.mjs';
import { isCommandHost, isModelHost } from './review-host.mjs';
import { loadEnv } from './env.mjs';

const MAX_MODEL_GROUPS = 3;
const MAX_MODEL_EXAMPLES = 3;
const MAX_MODEL_FRAMES = 6;
const EXAMPLE_BYTES = 4 * 1024;
const CAPABILITY_BYTES = 2 * 1024;
const INCUMBENT_BYTES = 8 * 1024;
const jsonBytes = (value) => Buffer.byteLength(JSON.stringify(value));

function withoutEpisodes(evaluation) {
  const { episodes, ...summary } = evaluation;
  return summary;
}

function trainingEvidence(evaluation) {
  return {
    ...withoutEpisodes(evaluation),
    examples: evaluation.episodes.slice(0, 6).map(({ trace, returns, outcomes }) => ({
      decisions: trace.frames.map(({ decisions, rewards }) => ({ decisions, rewards })),
      returns, outcomes,
    })),
  };
}

function summarizeExample({ decisions, returns, outcomes }) {
  const seat = Object.keys(outcomes)[0];
  const { success, outcome, score } = outcomes[seat];
  const frames = decisions.flatMap(({ decisions: bySeat, rewards }, index) => bySeat[seat]
    ? [{ step: index + 1, reward: rewards[seat], ...bySeat[seat] }] : []);
  const example = {
    steps: decisions.length, seatDecisions: frames.length, return: returns[seat], success, outcome, score, decisions: [],
  };
  const count = Math.min(frames.length, MAX_MODEL_FRAMES);
  // Give the terminal example priority when early frames carry unusually large observations.
  for (let i = count - 1; i >= 0; i--) {
    const index = Math.round(i * (frames.length - 1) / Math.max(1, count - 1));
    const sample = frames[index];
    example.decisions.unshift(sample);
    if (jsonBytes(example) > EXAMPLE_BYTES) {
      const { step, reward, move, legal } = sample;
      example.decisions[0] = { step, reward, move, legalIds: legal.slice(0, 12).map(({ id }) => id) };
      if (jsonBytes(example) > EXAMPLE_BYTES) example.decisions.shift();
    }
  }
  return example;
}

function revisionPrompt({ generation, capabilities, incumbent, training }) {
  const capabilitySample = [];
  for (const capability of capabilities.slice(0, 4)) {
    if (jsonBytes([...capabilitySample, capability]) <= CAPABILITY_BYTES) capabilitySample.push(capability);
  }
  if (jsonBytes(incumbent) > INCUMBENT_BYTES) {
    const { source, extension, builtin } = incumbent;
    incumbent = { extension, sourceOmitted: true,
      ...(source === undefined ? { builtin: builtin.slice(0, 1024) } : { source: source.slice(0, 1024) }) };
  }
  const groups = training.slice(0, MAX_MODEL_GROUPS).map(({ n, wins, rate, aRate, examples }) => ({
    n, wins, rate: rate ?? aRate, availableExamples: examples.length, examples: [],
  }));
  let remaining = MAX_MODEL_EXAMPLES;
  for (let episode = 0; episode < MAX_MODEL_EXAMPLES && remaining > 0; episode++) {
    for (const [index, group] of groups.entries()) {
      const example = training[index].examples[episode];
      if (!example) continue;
      group.examples.push(summarizeExample(example));
      if (--remaining === 0) break;
    }
  }
  return [
    'Write a new Game-Anything policy from the supplied training evidence.',
    'Use only the supplied evidence. Prefer Python. Return only JSON: {"language":"py" or "js","source":"..."} or {"language":"prompt","prompt":"...","memory":"...","host":"codex", "claude" or "command:<argv>"}.',
    'The .py JSONL process reads each request from stdin and writes one JSON response to stdout: null for reset and an action for act.',
    'JS uses ES module syntax: export function act({observation,legal}) and optionally export function reset(policySeed).',
    'The action is a JSON id string or {"id":"…","params":{…}}. Training examples show sampled steps from the incumbent seat; legalIds alone means that frame was shortened.',
    JSON.stringify({
      generation, capabilities: capabilitySample, omittedCapabilities: capabilities.length - capabilitySample.length,
      incumbent, training: groups, omittedTrainingGroups: training.length - groups.length,
    }),
  ].join('\n');
}

export async function runEvolution(dir, {
  champion = 'random', reviser, out, generations = 1, n = 128, trainN = 16,
  difficulty, scenario, checkpoints = [], selectionOffset = 0, selectionSplit,
  modelTimeout = DEFAULT_MODEL_TIMEOUT,
} = {}) {
  validateModelTimeout(modelTimeout);
  if (!out || !reviser || !Number.isSafeInteger(generations) || generations < 1
    || !Number.isSafeInteger(selectionOffset) || selectionOffset < 0) {
    throw new Error('Specify a new output directory, reviser, generations and valid selection offset');
  }
  const env = await loadEnv(dir);
  // Promotion is decided on a selection fold that is disjoint from both the training tasks and the
  // held-out split, so held-out results stay an unbiased final measurement. Use the env's declared
  // `validation` split when it has one; otherwise a train fold after the training tasks.
  // Selecting on `heldout` must be asked for explicitly.
  const declared = env.manifest.env?.tasks?.splits || {};
  const split = selectionSplit || (declared.validation ? 'validation' : 'train');
  if (!declared[split]) throw new Error(`Unknown selection split ${split}`);
  const base = split === 'train' ? trainN : 0;
  // On `train`, reuse the training sample's shuffle so the selection slice continues after the
  // training slice of the same permutation: disjoint by construction.
  const sampleSeed = split === 'train' ? 349129 : 907133;
  const folds = Array.from({ length: generations }, (_, index) => sampleTasks(env, {
    split, difficulty, scenario, n, offset: base + selectionOffset + index * n, sampleSeed,
  }));
  const train = sampleTasks(env, { split: 'train', difficulty, scenario, n: trainN });
  const ranges = env.manifest.env.tasks.splits;
  if (ranges.train.to >= ranges.heldout.from && ranges.heldout.to >= ranges.train.from) {
    throw new Error('Training and held-out seed ranges overlap');
  }
  env.reset(train[0]);
  const seats = env.seats().length;
  if (seats > 2) throw new Error('Evolution supports one or two seats');
  const revise = typeof reviser === 'function' ? reviser
    : isModelHost(reviser)
      ? (data) => askModel(reviser, revisionPrompt(data), {
        timeout: modelTimeout, context: `revision generation ${data.generation}`,
      })
      : (await import(pathToFileURL(path.resolve(reviser)))).revise;
  if (typeof revise !== 'function') throw new Error('Reviser module must export revise(context)');
  const resolvedOut = path.resolve(out);
  await mkdir(resolvedOut);
  const records = [];
  let current = champion;
  const league = [...checkpoints];
  const log = (record) => writeFile(path.join(resolvedOut, 'selection.jsonl'), JSON.stringify(record) + '\n', { flag: 'a' });
  await log({
    kind: 'start', game: env.identity, champion, generations, n, selectionOffset, selectionSplit: split,
    difficulty: folds[0][0].difficulty, scenario, sampleSeed, familywiseConfidence: 0.95, modelTimeout,
  });
  for (let index = 0; index < generations; index++) {
    const generation = index + 1;
    try {
      const training = seats === 1
        ? [trainingEvidence(await evaluatePolicy(dir, env, current, train, { keepTrace: true, modelTimeout }))]
        : await Promise.all([...(league.length ? league : [current])].map(async (opponent) => {
          // Each concurrent match owns its kernel state.
          const trainingEnv = await loadEnv(dir);
          const match = await pairedMatch(dir, trainingEnv, current, opponent, train, { keepTrace: true, modelTimeout });
          return trainingEvidence({
            ...withoutEpisodes(match),
            episodes: match.episodes.map(({ forward }) => forward),
          });
        }));
      const sourcePath = current === 'informed' && env.manifest.baselines?.informed
        ? path.resolve(dir, env.manifest.baselines.informed) : current;
      const incumbent = !isModelHost(current) && /\.(mjs|cjs|js|py|prompt\.json)$/.test(sourcePath)
        ? { source: await readFile(sourcePath, 'utf8'), extension: path.extname(sourcePath) }
        : { builtin: current };
      const learning = { generation, capabilities: env.manifest.env.capabilities, incumbent, training };
      const proposal = await revise(learning);
      const ext = { js: '.mjs', py: '.py', prompt: '.prompt.json' }[proposal?.language];
      if (!ext) throw new Error('Reviser must supply a JS policy, .py policy or prompt policy');
      if (proposal.language === 'prompt') {
        const approvedCommand = !isCommandHost(proposal.host) || proposal.host === reviser || proposal.host === champion;
        if (typeof proposal.prompt !== 'string' || !isModelHost(proposal.host) || !approvedCommand
          || (proposal.memory !== undefined && typeof proposal.memory !== 'string')) {
          throw new Error('Prompt policy needs a prompt and an approved host, with optional memory');
        }
      } else if (typeof proposal.source !== 'string' || !proposal.source.trim()) {
        throw new Error('Policy source is empty');
      }
      const challenger = path.join(resolvedOut, 'generation-' + generation + ext);
      await writeFile(challenger, proposal.language === 'prompt' ? JSON.stringify(proposal, null, 2) + '\n' : proposal.source, { flag: 'wx' });
      // Reset exercises the real module import and JSONL protocol before selection spends any episodes.
      // Prompt policy configuration was validated above and has no process to load.
      if (proposal.language !== 'prompt') {
        const policy = await openPolicy(challenger, { dir, env });
        try {
          await policy.reset(0);
        } catch (error) {
          throw new Error('Policy load check failed: ' + error.message, { cause: error });
        } finally {
          await policy.close();
        }
      }
      const alpha = 0.05 / generations;
      const tasks = folds[index];
      let comparison;
      if (seats === 1) {
        const baseline = await evaluatePolicy(dir, env, current, tasks, { modelTimeout });
        const candidate = await evaluatePolicy(dir, env, challenger, tasks, { modelTimeout });
        const success = (episode) => Number(Object.values(episode.outcomes)[0].success);
        comparison = {
          champion: withoutEpisodes(baseline), challenger: withoutEpisodes(candidate),
          ...pairedInterval(candidate.episodes.map((e, i) => success(e) - success(baseline.episodes[i])), alpha),
        };
      } else {
        comparison = withoutEpisodes(await pairedMatch(dir, env, challenger, current, tasks, { alpha, modelTimeout }));
      }
      const accepted = comparison.interval[0] > 0;
      const record = {
        generation, status: 'evaluated', previous: current, proposal: challenger, split, accepted, ...comparison,
        reason: accepted ? 'Paired interval lies above zero' : 'Paired interval includes zero or favors the champion',
      };
      await log(record);
      records.push(record);
      if (accepted) { league.push(current); current = challenger; }
    } catch (error) {
      const record = { generation, status: 'error', previous: current, accepted: false, reason: error.message };
      await log(record);
      records.push(record);
    }
  }
  return { game: env.identity, champion: current, league, records };
}
