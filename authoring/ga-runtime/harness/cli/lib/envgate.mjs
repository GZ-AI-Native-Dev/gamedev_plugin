// A game passes the `env` gate only when its rules run headless with the
// same hashes as the browser, it declares what agent capability it trains, it generates tasks across
// difficulties with disjoint train / held-out seeds, every task ends in a verifier result, and the
// observations do not leak hidden state (counterfactual check).
import { isDeepStrictEqual } from 'node:util';
import { candidates, randomMove, selectCandidate, valueKey } from '../../agent-api/baselines/policy.mjs';
import { sampleTasks, winInterval } from './arena.mjs';
import { loadEnv, seededRandom } from './env.mjs';
import { openGame } from './runtime.mjs';
import { parityDifference, saveReplay } from './replay.mjs';
import { resolvePolicyTrust, withVerifiedPolicies } from './policy-trust.mjs';

const MIN_DIFFICULTIES = 3;
const WINDOW_BAND = [0.2, 0.8];
const WINDOW_SEEDS = 16;
const TRAIN_SEEDS = 12;
const WINDOW_POLICIES = ['random', 'greedy', 'informed'];

function declarationProblems(decl) {
  const p = [];
  if (!decl) return ['ga.json has no "env" block (observation and action spaces, capabilities, tasks): see harness/skills/ga-environment'];
  if (![1, 2].includes(decl.version)) p.push('env.version must be 1 or 2');
  if (!decl.observationSpace) p.push('env.observationSpace is missing');
  if (!decl.actionSpace || typeof decl.actionSpace !== 'object') p.push('env.actionSpace is missing');
  const caps = decl.capabilities || [];
  if (!caps.length) p.push('env.capabilities is empty: name the agent capability this environment trains');
  for (const c of caps) {
    if (!c.id || !c.description) p.push('each capability needs an id and a description');
    if (c.eval?.split !== 'heldout') p.push(`capability ${c.id || '?'}: its eval must run on the heldout split`);
  }
  const t = decl.tasks;
  if (!t) p.push('env.tasks is missing: a seeded task generator with difficulties and train/heldout splits');
  else {
    if (!t.splits?.train || !t.splits?.heldout) p.push('env.tasks.splits needs train and heldout');
    if (!Array.isArray(t.difficulties) || t.difficulties.some((difficulty) => !Number.isSafeInteger(difficulty)) ||
      new Set(t.difficulties).size < MIN_DIFFICULTIES || new Set(t.difficulties).size !== t.difficulties.length) p.push(`env.tasks.difficulties needs at least ${MIN_DIFFICULTIES} levels (the difficulty window)`);
  }
  return p;
}

// Labels echoed from the task descriptor do not count as scenario inputs.
const descriptor = new Set(['seed', 'split', 'difficulty', 'scenario']);
function effectiveState(value) {
  if (Array.isArray(value)) return value.map(effectiveState);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !descriptor.has(key))
    .map(([key, child]) => [key, effectiveState(child)]));
}

// The same seed and focal seat face the same legal-random opponents across the ladder.
async function playTask(env, task, maxSteps, {
  policy, declaredPolicy, seed = task.seed, collectInputs = false, position = 0,
} = {}) {
  let view = env.reset(task);
  const inputs = collectInputs
    ? effectiveState({ state: env.snapshot().state, active: view.active, legal: view.legal }) : undefined;
  const seats = env.seats();
  const seat = seats[position % seats.length];
  const random = seededRandom(seed);
  const opponent = seededRandom(seed ^ 0xef2c170b);
  if (declaredPolicy) await declaredPolicy.reset?.(seed);
  let result = view.status === 'playing' ? null : env.verify(seat);
  for (let i = 0; i < maxSteps && view.status === 'playing'; i++) {
    if (!view.active.length) break;
    const moves = {};
    for (const id of view.active) {
      const legal = id === view.seat ? view.legal : env.legal(id);
      if (id === seat && declaredPolicy) {
        const observation = id === view.seat ? view.observation : env.observe(id);
        moves[id] = await declaredPolicy.act({ observation, legal });
      } else {
        moves[id] = id === seat && policy ? policy.act(legal, random)
          : randomMove(legal, id === seat ? random : opponent);
      }
    }
    view = env.mode === 'simultaneous' ? env.step({ moves })
      : env.step({ seat: view.seat, action: moves[view.seat] });
    if (Object.hasOwn(moves, seat)) policy?.record?.(view.rewards[seat]);
    result = view.outcomes[seat];
  }
  return { result, inputs, seat };
}

// Freeze two small action-value tables from the same train-only random play.
// Greedy credits immediate reward. Informed also sees delayed verifier success
// on those training trajectories. Neither can fork held-out state or run package code.
export async function trainWindowPolicies(env, tasks, maxSteps) {
  const values = new Map();
  const maskKey = (legal) => JSON.stringify(legal.map(({ id }) => id).sort());
  for (const [index, task] of tasks.entries()) {
    const history = [];
    let key;
    const { result } = await playTask(env, task, maxSteps, { position: index, seed: 0x17f3b0 + index * 47, policy: {
      act(legal, random) {
        const choices = candidates(legal);
        const choice = choices[Math.floor(random() * choices.length)];
        key = maskKey(legal) + valueKey(choice);
        return choice.move;
      },
      record(reward) { history.push({ key, reward }); },
    } });
    if (!result) throw new Error(`training seed ${task.seed} exceeded ${maxSteps} steps or lacked a verifier result`);
    let outcome = result.success ? 1 : result.outcome === 'draw' ? 0 : -1;
    for (const { key, reward } of history.reverse()) {
      const sample = values.get(key) ?? { count: 0, greedy: 0, informed: 0 };
      sample.count++;
      sample.greedy += (reward - sample.greedy) / sample.count;
      sample.informed += (outcome - sample.informed) / sample.count;
      values.set(key, sample);
      outcome *= 0.95;
    }
  }
  return Object.fromEntries(WINDOW_POLICIES.slice(1).map((name) => [name, {
    act(legal, random) {
      const choices = candidates(legal);
      const mask = maskKey(legal);
      return selectCandidate(choices, (choice) => values.get(mask + valueKey(choice))?.[name] ?? 0, random).move;
    },
  }]));
}

// Exact two-sided paired sign test on the seeds whose outcomes disagree.
function pairedDecline(easierOnly, harderOnly) {
  const n = easierOnly + harderOnly;
  let mass = 2 ** -n;
  let tail = mass;
  for (let k = 1; k <= harderOnly; k++) {
    mass *= (n - k + 1) / k;
    tail += mass;
  }
  return 2 * tail;
}

function assessWindow(curves, outcomes, problems) {
  const witnesses = [];
  for (const [name, curve] of Object.entries(curves)) {
    // Check every ordered pair for inversions so a staircase of overlapping
    // adjacent intervals cannot hide a clear reversal.
    let lowestUpper = curve[0];
    for (const harder of curve.slice(1)) {
      if (lowestUpper.interval[1] < harder.interval[0]) {
        problems.push(`window: ${name} wins more at difficulty ${harder.difficulty} than ${lowestUpper.difficulty} (disjoint 95% intervals)`);
        break;
      }
      if (harder.interval[1] < lowestUpper.interval[1]) lowestUpper = harder;
    }
    if (name !== 'random' && name !== 'greedy') continue;
    const easy = outcomes[name][0], hard = outcomes[name].at(-1);
    const easierOnly = easy.filter((win, i) => win && !hard[i]).length;
    const harderOnly = hard.filter((win, i) => win && !easy[i]).length;
    if (easierOnly <= harderOnly) continue;
    const pValue = pairedDecline(easierOnly, harderOnly);
    // The two candidate witness policies share a 5% false-positive budget.
    if (pValue >= 0.05 / 2) continue;
    const decline = { easier: curve[0].difficulty, harder: curve.at(-1).difficulty, easierOnly, harderOnly, pValue };
    for (const { difficulty, rate } of curve) {
      if (rate >= WINDOW_BAND[0] && rate <= WINDOW_BAND[1]) witnesses.push({ policy: name, difficulty, rate, decline });
    }
  }
  if (!witnesses.length) problems.push('window: no random or greedy curve has both a 20–80% win tier and a measurable decline');
  return witnesses;
}

async function checkWindow(env, difficulties, maxSteps, scenario, problems, { pkg, trust, ran }) {
  const start = performance.now();
  const { splits } = env.manifest.env.tasks;
  const count = (split, cap) => Math.min(cap, splits[split].to - splits[split].from + 1);
  const n = count('heldout', WINDOW_SEEDS);
  const train = count('train', TRAIN_SEEDS);
  const file = env.manifest.baselines?.informed;
  const useDeclared = trust.allowed.has('informed');
  const names = useDeclared ? [...WINDOW_POLICIES, 'trainedInformed'] : WINDOW_POLICIES;
  const curves = Object.fromEntries(names.map((name) => [name, []]));
  const outcomes = Object.fromEntries(names.map((name) => [name, []]));
  const seats = new Set();
  const initialProblemCount = problems.length;
  let witnesses = [];
  async function measure([declaredPolicy]) {
    const trainingTasks = sampleTasks(env, { split: 'train', n: train, scenario, difficulty: difficulties[0] });
    // Compare frozen policies, not separately fitted policies with different skills.
    // Spread the bounded training budget across the ladder on distinct train seeds.
    for (const [index, task] of trainingTasks.entries()) {
      task.difficulty = difficulties[Math.floor(index * difficulties.length / trainingTasks.length)];
    }
    const policies = await trainWindowPolicies(env, trainingTasks, maxSteps);
    for (const difficulty of difficulties) {
      const tasks = sampleTasks(env, { split: 'heldout', n, difficulty, scenario });
      for (const [name, curve] of Object.entries(curves)) {
        const results = [], bySeat = {};
        for (const [index, task] of tasks.entries()) {
          const { result, seat } = await playTask(env, task, maxSteps, {
            policy: policies[name === 'trainedInformed' ? 'informed' : name],
            declaredPolicy: name === 'informed' ? declaredPolicy : undefined,
            position: index, seed: 0x73291a00 + index * 47,
          });
          if (!result) throw new Error(`${name} seed ${task.seed} difficulty ${difficulty} exceeded ${maxSteps} steps or lacked a verifier result`);
          seats.add(seat);
          results.push(result.success);
          bySeat[seat] ??= { n: 0, wins: 0 };
          bySeat[seat].n++;
          bySeat[seat].wins += Number(result.success);
        }
        outcomes[name].push(results);
        const wins = results.filter(Boolean).length;
        curve.push({ difficulty, n, wins, rate: wins / n, interval: winInterval(wins, n), bySeat });
      }
    }
    witnesses = assessWindow(curves, outcomes, problems);
  }
  try {
    await withVerifiedPolicies(pkg, env, useDeclared ? ['informed'] : [], { allowed: trust.allowed, ran }, measure);
  } catch (error) {
    problems.push(`window: ${String(error.message || error).split('\n')[0]}`);
  }
  return { pass: problems.length === initialProblemCount, scenario: scenario ?? null, split: 'heldout', seats: [...seats], curves, witnesses,
    policySources: { random: 'legal-random', greedy: 'train-only immediate rewards',
      informed: useDeclared ? file : 'train-only verifier outcomes',
      ...(useDeclared && { trainedInformed: 'train-only verifier outcomes' }) },
    declaredInformed: file ? {
      file, measurement: useDeclared ? 'curves.informed' : trust.guidance,
    } : null,
    band: WINDOW_BAND, trainEpisodes: train, heldoutEpisodesPerPolicyPerTier: n, maxSteps,
    elapsedMs: Math.round(performance.now() - start) };
}

export async function browserParity(page, env, maxSteps, ctx) {
  const declaration = env.manifest.env;
  const extended = await page.evaluate(() => Boolean(window.__GA__.env));
  const needsEnvelope = declaration.version === 2 || env.mode === 'simultaneous'
    || (declaration.seats?.ids?.length ?? 1) > 1
    || Object.values(declaration.actionSpace).some((action) => action.params);
  if (!extended && needsEnvelope) throw new Error('Browser must expose window.__GA__.env for structured, multi-seat or v2 replay');

  if (!extended) {
    const trace = await page.evaluate(() => {
      const api = window.__GA__, hash = window.__GA_AGENTS__.hash;
      api.reset(17);
      const initial = hash(api.state()), frames = [];
      for (let i = 0; i < 40 && api.status() === 'playing'; i++) {
        const acts = api.legalActions();
        const { id } = acts[i % 3 === 2 ? acts.length - 1 : i % acts.length];
        if (!api.step(id)) throw new Error('Browser rejected a legacy action');
        frames.push({ id, hash: hash(api.state()) });
      }
      return { initial, frames };
    });
    env.reset(17);
    const mismatch = async (steps) => {
      const actions = trace.frames.slice(0, steps).map(({ id }) => id);
      await page.evaluate((moves) => window.__GA_AGENTS__.runScript(17, moves), actions);
      const difference = await parityDifference(page, env);
      const replayFile = ctx && await saveReplay(ctx, 'env', { mode: 'legacy', descriptor: 17, actions, difference });
      return { descriptor: 17, steps, mismatchAt: steps, phase: steps ? 'step' : 'reset', difference, replayFile };
    };
    if (env.hash() !== trace.initial) return mismatch(0);
    for (const [i, frame] of trace.frames.entries()) {
      env.step({ action: frame.id });
      if (env.hash() !== frame.hash) return mismatch(i + 1);
    }
    return { steps: trace.frames.length, mismatchAt: -1 };
  }

  const browserCall = (operation, value) => page.evaluate(([op, arg]) => {
    const api = window.__GA__.env;
    const result = api[op](arg);
    return { result, hash: api.hash() };
  }, [operation, value]);
  const task = declaration.tasks;
  const descriptor = task ? {
    seed: task.splits.heldout.from, split: 'heldout',
    difficulty: task.difficulties.find((difficulty) => difficulty !== task.defaultDifficulty) ?? task.defaultDifficulty,
    ...(task.scenarios?.length && { scenario: task.scenarios.at(-1) }),
  } : { seed: 17 };
  let view = env.reset(descriptor);
  const same = (browser, expected) => browser.hash === env.hash() && isDeepStrictEqual(browser.result, expected);
  const evidence = { descriptor, steps: 0, mismatchAt: -1, joint: false, structured: false,
    restored: false, continuedAfterRestore: false, terminal: false, truncated: false, clocked: false, timed: false };
  const actions = [];
  const mismatch = async (phase, observed, expected) => {
    const difference = await parityDifference(page, env, { extended: true, observed, expected });
    const replayFile = ctx && await saveReplay(ctx, 'env', { mode: 'structured', descriptor, actions, phase, difference });
    return { ...evidence, mismatchAt: evidence.steps, phase, difference, replayFile };
  };
  const initial = await browserCall('reset', descriptor);
  if (!same(initial, view)) return mismatch('reset', initial.result, view);
  const random = seededRandom(17);
  while (view.active.length && evidence.steps < maxSteps) {
    const moves = Object.fromEntries(view.active.map((seat) => {
      const legal = env.legal(seat);
      const structured = legal.filter((action) => action.params);
      const firstStructured = structured.length && !evidence.structured;
      const choices = candidates(firstStructured ? structured : legal);
      const choice = firstStructured ? choices[0] : choices[Math.floor(random() * choices.length)];
      return [seat, choice.move];
    }));
    const envelope = env.mode === 'simultaneous' ? { moves } : { seat: view.seat, action: moves[view.seat] };
    if (view.tick !== undefined) {
      // Exercise an offset event when the declared clock has room for two ticks.
      const count = !evidence.timed && view.tick + 2 <= (declaration.clock.maxTicks ?? Infinity) ? 2 : 1;
      envelope.tick = view.tick + count - 1;
      envelope.advanceTicks = count;
      evidence.clocked = true;
      evidence.timed ||= count > 1;
    }
    const probeRestore = evidence.steps < 2;
    const saved = probeRestore ? env.snapshot() : null;
    const browserSaved = probeRestore ? (await browserCall('snapshot')).result : null;
    const { rewards, outcomes, tags, ...prior } = view;
    if (declaration.version === 1) delete prior.terminated;
    view = env.step(envelope);
    evidence.steps++;
    evidence.joint ||= Object.keys(moves).length > 1;
    evidence.structured ||= Object.values(moves).some((move) => typeof move === 'object');
    actions.push(envelope);
    const stepped = await browserCall('step', envelope);
    if (!same(stepped, view)) return mismatch('step', stepped.result, view);
    if (probeRestore) {
      const expected = view;
      const expectedHash = env.hash();
      const restored = env.restore(saved);
      const browserRestored = await browserCall('restore', browserSaved);
      if (!isDeepStrictEqual(restored, prior) || !same(browserRestored, restored)) {
        return mismatch('restore', browserRestored.result, restored);
      }
      evidence.restored = true;
      view = env.step(envelope);
      const browserContinued = await browserCall('step', envelope);
      if (env.hash() !== expectedHash || !isDeepStrictEqual(view, expected) || !same(browserContinued, view)) {
        return mismatch('continuation', browserContinued.result, view);
      }
      evidence.continuedAfterRestore = true;
    }
  }
  evidence.terminal = view.terminated === true;
  evidence.truncated = view.truncated === true;
  return evidence;
}

export async function envSuite(ctx) {
  const { pkg, browser, base } = ctx;
  const problems = [];
  const details = {};
  let env;
  try { env = await loadEnv(pkg.root); }
  catch (e) {
    return { status: 'FAIL', summary: `rules do not run headless: ${String(e.message || e).split('\n')[0]} (build on a ga-build template: game/ga-kernel.js + game/rules.js)`, details: { problems: [String(e.message || e)] } };
  }
  try {
    problems.push(...declarationProblems(pkg.manifest.env));
    if (problems.length) return { status: 'FAIL', summary: problems.slice(0, 2).join('; '), details: { problems } };

    // 1. Observations do not leak hidden state.
    try {
      env.reset(17);
      const leak = env.leakCheck();
      details.leak = leak;
      if (!leak.pass) problems.push(`observations leak hidden state in ${leak.leaks.length} of ${leak.variants} counterfactuals`);
    } catch (e) { problems.push(`leak check could not run: ${String(e.message || e).split('\n')[0]} (add env.counterfactual to the rules)`); }

    // 2. Tasks across the difficulty window, on both splits, end in a verifier result; difficulty changes the task.
    const t = pkg.manifest.env.tasks;
    const difficulties = [...t.difficulties].sort((a, b) => a - b);
    const lo = difficulties[0], hi = difficulties.at(-1);
    const maxSteps = pkg.playtest.maxSteps || 600;
    details.tasks = [];
    const scenarios = t.scenarios?.length ? t.scenarios : [undefined];
    for (const scenario of scenarios) for (const split of ['train', 'heldout']) {
      const { from, to } = t.splits[split];
      for (let seed = from; seed <= Math.min(from + 1, to); seed++) {
        let prior;
        for (const difficulty of difficulties) {
          try {
            const descriptor = { seed, split, difficulty, ...(scenario === undefined ? {} : { scenario }) };
            env.reset(descriptor);
            const leak = env.leakCheck();
            if (!leak.pass) problems.push(`${split} seed ${seed} scenario ${scenario ?? 'default'} difficulty ${difficulty}: observations leak hidden state`);
            const { result, inputs } = await playTask(env, descriptor, maxSteps, { collectInputs: true });
            details.tasks.push({ ...descriptor, result });
            if (!result) problems.push(`${split} task seed ${seed} difficulty ${difficulty} did not end within ${maxSteps} steps (no verifier result)`);
            if (prior && isDeepStrictEqual(prior.inputs, inputs)) {
              problems.push(`${split} seed ${seed}: difficulties ${prior.difficulty} and ${difficulty} have identical effective scenario inputs after setup`);
            }
            prior = { inputs, difficulty };
          } catch (error) {
            problems.push(`${split} task seed ${seed} difficulty ${difficulty}: ${String(error.message || error).split('\n')[0]}`);
          }
        }
      }
    }

    details.windows = [];
    const trust = await resolvePolicyTrust(pkg, env.manifest, env.manifest.baselines?.informed ? ['informed'] : [], ctx.trustedPackage === true);
    const ran = new Map();
    for (const scenario of scenarios) {
      const issues = [];
      const window = await checkWindow(env, difficulties, maxSteps, scenario, issues, { pkg, trust, ran });
      problems.push(...issues.map((issue) => scenario === undefined ? issue : `scenario ${scenario}: ${issue}`));
      details.windows.push(window);
    }
    details.window = details.windows[0];
    details.trustedPolicies = [...ran.values()];

    // 3. Headless and browser agree hash for hash.
    if (browser && base) {
      const { page, context, agentReady, readinessError, errors, httpStatus } = await openGame(browser, pkg, base, { seed: 17 });
      try {
        if (!agentReady) problems.push(`browser environment unavailable (HTTP ${httpStatus}): ${[readinessError, ...errors].filter(Boolean).join('; ')}`);
        else {
          try {
            const proof = await browserParity(page, env, maxSteps, ctx);
            details.equivalence = proof;
            if (proof.mismatchAt >= 0) {
              details.replayFile = proof.replayFile;
              problems.push(`headless and browser states diverge at step ${proof.mismatchAt} (${proof.phase}${proof.difference.path ? `, ${proof.difference.path}` : ''})`);
            }
            else if (proof.descriptor && (!proof.steps || (!proof.terminal && !proof.truncated))) {
              problems.push('browser environment parity did not reach a terminal or truncated transition');
            }
          } catch (error) {
            problems.push(`browser environment parity failed: ${String(error.message || error).split('\n')[0]}`);
          }
        }
      } finally { await context.close(); }
    }

    const caps = pkg.manifest.env.capabilities.map((c) => c.id).join(', ');
    if (ctx.browserUnavailable) {
      const availability = ctx.browserUnavailable;
      details.browser = { status: 'NOT_RUN', reason: availability.reason, engine: availability.engine, channel: availability.channel };
      if (!problems.length) return { status: 'NOT_RUN',
        summary: `Headless task, leak and difficulty checks passed (${details.tasks.length} tasks). Browser parity pending. ${availability.message}`,
        details: { problems, ...details } };
    }
    const parity = details.equivalence ? `, headless = browser over ${details.equivalence.steps} steps` : '';
    return {
      status: problems.length ? 'FAIL' : 'PASS',
      summary: problems.length ? problems.slice(0, 2).join('; ')
        : `RL environment: trains ${caps}; ${details.tasks.length} tasks verified across difficulty ${lo}–${hi}, difficulty window passed, no leaks${parity}`,
      details: { problems, ...details },
    };
  } finally { env.close(); }
}
