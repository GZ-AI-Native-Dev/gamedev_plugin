import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { loadEnv, seededRandom, stateHash } from './env.mjs';
import { randomMove } from '../../agent-api/baselines/policy.mjs';
import { adapterEnvironment, isCommandHost, isModelHost, modelAttempt, modelHostAdapter } from './review-host.mjs';
import { UsageError } from './runtime.mjs';

const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
const TIMEOUT = 5000;
const MODEL_BACKOFF = 500;
export const DEFAULT_MODEL_TIMEOUT = 120_000;
export const MODEL_PROMPT_LIMIT = 24 * 1024;

export function validateModelTimeout(timeout) {
  requireThat(Number.isInteger(timeout) && timeout > 0 && timeout <= 2 ** 31 - 1,
    '--model-timeout must be a positive integer in milliseconds (up to 2147483647)');
}

export function sampleTasks(env, {
  split = 'heldout', difficulty, scenario, n = 40, offset = 0, sampleSeed = 349129,
} = {}) {
  const declaration = env.manifest.env?.tasks;
  const range = declaration?.splits?.[split];
  requireThat(range && Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(offset)
    && offset >= 0 && n + offset <= range.to - range.from + 1, 'Invalid task split or sample size');
  const chosenDifficulty = difficulty ?? declaration.defaultDifficulty;
  requireThat(declaration.difficulties.includes(chosenDifficulty), 'Unknown difficulty');
  // Take a slice of a seeded shuffle without materializing the unvisited range.
  const size = range.to - range.from + 1;
  const random = seededRandom(sampleSeed);
  const swapped = new Map();
  const tasks = [];
  for (let i = 0; i < offset + n; i++) {
    const j = i + Math.floor(random() * (size - i));
    const pick = swapped.get(j) ?? j;
    swapped.set(j, swapped.get(i) ?? i);
    swapped.delete(i);
    if (i >= offset) tasks.push({
      seed: range.from + pick, split, difficulty: chosenDifficulty,
      ...(scenario === undefined ? {} : { scenario }),
    });
  }
  return tasks;
}

export function winInterval(wins, n) {
  if (!n) return [0, 1];
  const p = wins / n;
  const z = 1.959963984540054;
  const w = z * z / n;
  const midpoint = (p + w / 2) / (1 + w);
  const radius = z * Math.sqrt((p * (1 - p) + w / 4) / n) / (1 + w);
  return [wins === 0 ? 0 : Math.max(0, midpoint - radius), wins === n ? 1 : Math.min(1, midpoint + radius)];
}

// Each element is a seed-level paired score difference in [-1, 1]. Hoeffding does not
// require normality or a nonzero sample variance. For seat swaps, the seed is still the unit.
export function pairedInterval(differences, alpha = 0.05) {
  const n = differences.length;
  requireThat(n > 0 && alpha > 0 && alpha < 1 && differences.every((x) => x >= -1 && x <= 1),
    'Invalid paired interval inputs');
  const delta = differences.reduce((sum, x) => sum + x, 0) / n;
  const width = Math.sqrt(2 * Math.log(2 / alpha) / n);
  return { n, delta, interval: [Math.max(-1, delta - width), Math.min(1, delta + width)], confidence: 1 - alpha };
}

const seatScore = (result) => result.outcome === 'draw' ? 0.5 : Number(result.outcome === 'won');

function legacyInformed(api, legal, random) {
  const saved = api.snapshot();
  try {
    const scored = legal.map(({ id }) => {
      api.restore(saved);
      api.step(id);
      const immediate = api.progress();
      for (let step = 0; step < 12 && api.status() === 'playing'; step++) {
        const available = api.legalActions();
        api.step(available[Math.floor(random() * available.length)]);
      }
      const status = api.status();
      const score = status === 'won' ? 2 : status === 'lost' ? -1 : api.progress();
      return { id, score: score + immediate * 0.5 };
    });
    return scored.sort((a, b) => b.score - a.score)[0].id;
  } finally { api.restore(saved); }
}

function builtin(name, env, policySeed) {
  const random = seededRandom(policySeed);
  return {
    act({ legal }) {
      if (name === 'random') return randomMove(legal, random);
      if (name === 'idle') return legal.find((action) => action.idle)?.id;
      if (env.manifest.env?.observationSpace) {
        throw new Error('Declare baselines.informed for a partially observable environment');
      }
      return legacyInformed(env.api, legal, random);
    },
  };
}

function childPolicy(command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let pending = null;
  let fault;
  const fail = (error) => {
    fault = error;
    pending?.reject(error);
  };
  child.on('error', fail);
  child.stdin.on('error', fail);
  child.on('exit', (code, signal) => fail(new Error('Policy process exited: ' + (signal || code))));
  lines.on('line', (line) => {
    if (!pending) { fail(new Error('Unsolicited policy response')); return; }
    try {
      requireThat(Buffer.byteLength(line) <= 64 * 1024, 'Policy response exceeds 64 KiB');
      pending.resolve(JSON.parse(line));
    } catch (error) { fail(error); }
  });
  function request(message) {
    if (fault) throw fault;
    requireThat(!pending, 'Policy already has an outstanding request');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        fail(new Error('Policy exceeded ' + TIMEOUT + ' ms'));
        child.kill();
      }, TIMEOUT);
      const finish = (callback) => (value) => {
        clearTimeout(timer);
        pending = null;
        callback(value);
      };
      pending = { resolve: finish(resolve), reject: finish(reject) };
      child.stdin.write(JSON.stringify(message) + '\n');
    });
  }
  return {
    reset: (policySeed) => request({ op: 'reset', policySeed }),
    act: (input) => request({ op: 'act', ...input }),
    close: async () => {
      lines.close();
      child.stdin.end();
      if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
      await new Promise((resolve) => {
        const timer = setTimeout(() => child.kill('SIGKILL'), 1000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        child.kill();
      });
    },
  };
}

export async function askModel(host, prompt, {
  cwd = process.cwd(), timeout = DEFAULT_MODEL_TIMEOUT, context,
} = {}) {
  requireThat(isModelHost(host), 'Expected `codex`, `claude` or `command:<argv>`');
  const adapter = modelHostAdapter(host, cwd);
  requireThat(host !== 'command' || adapter, 'Set GA_HOST_ADAPTER for the command provider');
  validateModelTimeout(timeout);
  const bytesIn = Buffer.byteLength(prompt);
  requireThat(bytesIn <= MODEL_PROMPT_LIMIT,
    `Model prompt is ${bytesIn} bytes, exceeding the ${MODEL_PROMPT_LIMIT}-byte limit`);
  const args = host === 'codex'
    ? ['exec', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only', '-']
    : adapter?.args ?? ['-p', '--tools', ''];
  const env = adapter ? adapterEnvironment(adapter, 'policy') : undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const start = performance.now();
    const { stdout, ...result } = await modelAttempt(adapter?.bin ?? host, args, prompt, { cwd, timeout, env });
    let response;
    if (result.outcome === 'ok') {
      const raw = stdout.trim();
      const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
      try { response = JSON.parse(!adapter && fenced ? fenced[1] : raw); }
      catch { result.outcome = 'invalid_json'; }
    }
    const retry = attempt === 1 && ['timeout', 'exit_error', 'stdin_error', 'invalid_json'].includes(result.outcome);
    console.error('[ga model] ' + JSON.stringify({
      host: isCommandHost(host) ? 'command' : host, context, attempt, timeoutMs: timeout, durationMs: Math.round(performance.now() - start),
      bytesIn, ...result, retry,
    }));
    if (result.outcome === 'ok') return response;
    if (!retry) {
      const detail = result.outcome === 'timeout' ? ` after ${timeout} ms`
        : result.signal || result.code ? ` (${result.signal || result.code})` : '';
      throw new Error(`${isCommandHost(host) ? 'command' : host} model call failed on attempt ${attempt}: ${result.outcome}${detail}`);
    }
    await delay(MODEL_BACKOFF);
  }
}

export async function openPolicy(spec, { dir, env, modelTimeout, cwd }) {
  const callModel = (host, prompt) => askModel(host, prompt, { timeout: modelTimeout, context: 'policy action' });
  if (spec.startsWith('llm:') || spec.startsWith('llm+provider:')) {
    const { openLlmPolicy } = await import('../../agent-api/baselines/llm.mjs');
    const allowProvider = spec.startsWith('llm+provider:');
    return openLlmPolicy(spec.slice(spec.indexOf(':') + 1), { allowProvider, askModel: callModel });
  }
  if (spec === 'informed' && env.manifest.baselines?.informed) {
    spec = path.resolve(dir, env.manifest.baselines.informed);
  }
  if (['random', 'idle', 'informed'].includes(spec)) {
    let player;
    return { reset: (seed) => { player = builtin(spec, env, seed); }, act: (input) => player.act(input) };
  }
  if (isModelHost(spec) || spec.endsWith('.prompt.json')) {
    const config = isModelHost(spec) ? { host: spec } : JSON.parse(await readFile(spec, 'utf8'));
    return { act: (input) => callModel(config.host,
      'Play one turn. Reply with only the JSON action id or {"id":"…","params":{…}}.\n'
      + (config.prompt || '') + '\n' + (config.memory || '') + '\n' + JSON.stringify(input)) };
  }
  const file = path.resolve(spec);
  if (file.endsWith('.py')) return childPolicy(process.env.GA_PYTHON || 'python3', ['-B', '-u', file], cwd);
  requireThat(/\.(?:cjs|mjs|js)$/.test(file), 'Policy must be a .js, .mjs, .cjs or .py policy file, prompt file or built-in name');
  return childPolicy(process.execPath, [fileURLToPath(new URL('../../agent-api/js/policy-runner.mjs', import.meta.url)), file], cwd);
}

export async function playEpisode(env, task, policies, {
  maxSteps = env.manifest.playtest?.maxSteps ?? 600,
  keepTrace = false, policySeed = 0xa8c39e18,
} = {}) {
  let view = env.reset(task);
  const seats = env.seats();
  requireThat(policies.length === seats.length, 'Expected one policy per seat');
  requireThat(Number.isInteger(maxSteps) && maxSteps > 0, 'maxSteps must be a positive integer');
  const players = Object.fromEntries(seats.map((seat, index) => [seat, policies[index]]));
  for (let i = 0; i < seats.length; i++) await players[seats[i]].reset?.((policySeed + i) >>> 0);
  const initial = keepTrace ? env.snapshot() : null;
  const frames = [];
  const returns = Object.fromEntries(seats.map((seat) => [seat, 0]));
  let steps = 0;
  for (; steps < maxSteps && view.active.length; steps++) {
    const { active } = view;
    const decisions = await Promise.all(active.map(async (seat) => {
      // Reset and step already return the active seat's public view.
      const input = seat === view.seat ? { observation: view.observation, legal: view.legal }
        : { observation: env.observe(seat), legal: env.legal(seat) };
      const move = await players[seat].act(input);
      return [seat, { ...input, move }];
    }));
    const moves = Object.fromEntries(decisions.map(([seat, decision]) => [seat, decision.move]));
    const envelope = env.mode === 'simultaneous' ? { moves } : { seat: active[0], action: moves[active[0]] };
    if (view.tick !== undefined) envelope.tick = view.tick;
    const transition = env.step(envelope);
    view = transition;
    for (const seat of seats) returns[seat] += transition.rewards[seat];
    if (keepTrace) {
      const state = env.api.snapshot();
      frames.push({
        envelope, decisions: Object.fromEntries(decisions), tags: transition.tags,
        rewards: transition.rewards, state, hash: stateHash(state),
      });
    }
  }
  const outcomes = view.outcomes ?? Object.fromEntries(seats.map((seat) => [seat, env.verify(seat)]));
  const truncated = view.truncated || view.active.length > 0;
  const reason = view.reason ?? (truncated ? 'step_limit' : null);
  return {
    task, steps, returns, outcomes, truncated, reason,
    ...(keepTrace ? { trace: { format: 'ga.env.trace.v1', initial, frames, outcomes, truncated, reason } } : {}),
  };
}

function requireComplete(episode) {
  requireThat(!episode.truncated, 'Game exceeded its declared episode limit');
  return episode;
}

async function withPolicies(dir, env, names, modelTimeout, evaluate) {
  const policies = [];
  try {
    for (const name of names) policies.push(await openPolicy(name, { dir, env, modelTimeout }));
    return await evaluate(policies);
  } finally {
    await Promise.allSettled(policies.map((policy) => policy.close?.()));
  }
}

export async function evaluatePolicy(dir, env, name, tasks, { keepTrace = false, modelTimeout } = {}) {
  return withPolicies(dir, env, [name], modelTimeout, async ([policy]) => {
    const episodes = [];
    for (const [index, task] of tasks.entries()) {
      const seed = (0x73291a00 + index * 47) >>> 0;
      episodes.push(requireComplete(await playEpisode(env, task, [policy], { keepTrace, policySeed: seed })));
    }
    const wins = episodes.filter((episode) => Object.values(episode.outcomes)[0].success).length;
    const n = episodes.length;
    return { policy: name, wins, n, rate: wins / n, interval: winInterval(wins, n), episodes };
  });
}

export async function pairedMatch(dir, env, a, b, tasks, { keepTrace = false, alpha = 0.05, modelTimeout } = {}) {
  return withPolicies(dir, env, [a, b], modelTimeout, async ([policyA, policyB]) => {
    const episodes = [], differences = [];
    for (const [index, task] of tasks.entries()) {
      env.reset(task);
      requireThat(env.seats().length === 2, 'Paired arena matches require exactly two seats');
      const opts = { keepTrace, policySeed: (0x1ca12 + index * 47) >>> 0 };
      const forward = requireComplete(await playEpisode(env, task, [policyA, policyB], opts));
      const reverse = requireComplete(await playEpisode(env, task, [policyB, policyA], opts));
      const aScores = [seatScore(Object.values(forward.outcomes)[0]), seatScore(Object.values(reverse.outcomes)[1])];
      const bScores = [seatScore(Object.values(forward.outcomes)[1]), seatScore(Object.values(reverse.outcomes)[0])];
      differences.push((aScores[0] + aScores[1] - bScores[0] - bScores[1]) / 2);
      episodes.push({ forward, reverse });
    }
    const comparison = pairedInterval(differences, alpha);
    return {
      a, b, ...comparison, aRate: (1 + comparison.delta) / 2,
      aRateInterval: comparison.interval.map((value) => (1 + value) / 2), episodes,
    };
  });
}

function leagueLineups(names, seats) {
  if (names.length === 1) return [Array(seats).fill(names[0])];
  const lineups = new Map();
  // Cover every pair and fill out its field in league order. This keeps the
  // number of lineups quadratic even when the environment has many seats.
  for (let a = 0; a < names.length; a++) {
    for (let b = a + 1; b < names.length; b++) {
      const order = [a, b];
      for (let offset = 1; offset < names.length && order.length < seats; offset++) {
        const index = (a + offset) % names.length;
        if (index !== b) order.push(index);
      }
      const slots = Array.from({ length: seats }, (_, index) => order[index % order.length]);
      const key = JSON.stringify(slots.sort((left, right) => left - right));
      if (!lineups.has(key)) lineups.set(key, slots.map((index) => names[index]));
    }
  }
  return [...lineups.values()];
}

async function leagueMatch(dir, env, lineup, tasks, { keepTrace, modelTimeout }) {
  return withPolicies(dir, env, lineup, modelTimeout, async (policies) => {
    const episodes = [];
    const copies = new Map();
    for (const name of lineup) copies.set(name, (copies.get(name) ?? 0) + 1);
    const scores = new Map(Array.from(copies.keys(), (name) => [name, []]));
    for (const [index, task] of tasks.entries()) {
      env.reset(task);
      const seats = env.seats();
      const opts = { keepTrace, policySeed: (0x1ca12 + index * 47) >>> 0 };
      const totals = new Map(lineup.map((name) => [name, 0]));
      const rotations = [];
      for (let offset = 0; offset < lineup.length; offset++) {
        const slots = seats.map((_, seat) => (seat + offset) % lineup.length);
        const episode = requireComplete(await playEpisode(env, task, slots.map((slot) => policies[slot]), opts));
        const assignments = Object.fromEntries(seats.map((seat, i) => [seat, lineup[slots[i]]]));
        for (const [seat, name] of Object.entries(assignments)) {
          totals.set(name, totals.get(name) + seatScore(episode.outcomes[seat]));
        }
        rotations.push({ assignments, episode });
      }
      for (const [name, total] of totals) scores.get(name).push(total / (copies.get(name) * seats.length));
      episodes.push({ rotations });
    }
    const n = tasks.length;
    const radius = Math.sqrt(Math.log(2 / 0.05) / (2 * n));
    const standings = Array.from(scores, ([policy, values]) => {
      const rate = values.reduce((sum, value) => sum + value, 0) / n;
      return { policy, rate, interval: [Math.max(0, rate - radius), Math.min(1, rate + radius)] };
    });
    return { lineup, n, confidence: 0.95, standings, episodes };
  });
}

export async function runArena(dir, {
  policies = ['informed', 'random'], checkpoints = [], seeds, keepTrace = false,
  modelTimeout = DEFAULT_MODEL_TIMEOUT, ...sampling
} = {}) {
  validateModelTimeout(modelTimeout);
  if (seeds?.length && sampling.split === undefined &&
      (sampling.difficulty !== undefined || sampling.scenario !== undefined)) {
    throw new UsageError('--difficulty and --scenario require --split when using --seeds');
  }
  const env = await loadEnv(dir);
  const names = [...new Set([...policies, ...checkpoints])];
  requireThat(names.length, 'Provide at least one policy');
  const tasks = seeds?.length
    ? seeds.map((seed) => ({ seed, ...(sampling.split === undefined ? {} : {
      split: sampling.split, difficulty: sampling.difficulty ?? env.manifest.env?.tasks?.defaultDifficulty,
      ...(sampling.scenario === undefined ? {} : { scenario: sampling.scenario }),
    }) }))
    : sampleTasks(env, sampling);
  requireThat(new Set(tasks.map(({ seed }) => seed)).size === tasks.length, 'Arena seeds must be distinct');
  const groups = new Map();
  for (const task of tasks) {
    env.reset(task);
    const count = env.seats().length;
    if (!groups.has(count)) groups.set(count, []);
    groups.get(count).push(task);
  }
  const seatCounts = [...groups.keys()];
  const seats = groups.size === 1 ? seatCounts[0] : null;
  const table = [];
  for (const [count, group] of groups) {
    const append = (entry) => table.push(seats === null ? { seats: count, ...entry } : entry);
    if (count === 1) {
      for (const name of names) append(await evaluatePolicy(dir, env, name, group, { keepTrace, modelTimeout }));
    } else if (count === 2) {
      requireThat(names.length > 1, 'Multi-seat arena needs at least two policies');
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          append(await pairedMatch(dir, env, names[i], names[j], group, { keepTrace, modelTimeout }));
        }
      }
    } else {
      for (const lineup of leagueLineups(names, count)) {
        append(await leagueMatch(dir, env, lineup, group, { keepTrace, modelTimeout }));
      }
    }
  }
  return { game: env.identity, seats, ...(seats === null ? { seatCounts } : {}),
    tasks, n: tasks.length, ratingAnchors: env.manifest.env?.ladder, table };
}

export function makeLadder(arena) {
  requireThat(arena.seats === 1 && arena.table.every((entry) => entry.episodes[0]?.trace)
    && arena.tasks.every(({ split }) => split === 'showcase'), 'Browser ladder requires traced solo showcase runs');
  const score = (entry) => entry.episodes.reduce((sum, episode) => sum + Object.values(episode.outcomes)[0].score, 0);
  const names = [...arena.table].sort((a, b) => a.rate - b.rate || score(a) - score(b));
  return {
    format: 'ga.env.ladder.v1', game: arena.game,
    bots: names.map((entry, i) => ({
      name: path.basename(entry.policy).replace(/\.(mjs|js|py)$/, ''),
      rating: arena.ratingAnchors?.find(({ name }) => name === entry.policy)?.rating ?? 1000 + 200 * i,
      traces: entry.episodes.map(({ trace }) => ({
        initial: trace.initial,
        outcomes: trace.outcomes,
        frames: trace.frames.map(({ decisions, tags, state, hash }) => ({
          decisions: Object.fromEntries(Object.entries(decisions).map(([seat, { move }]) => [seat, { move }])),
          tags, state, hash,
        })),
      })),
    })),
  };
}
