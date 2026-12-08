// Host-owned controller for one policy seat in a turn-based environment.
import { askModel, openPolicy } from '../../../cli/lib/arena.mjs';
import { stateHash } from '../../../cli/lib/env.mjs';

export async function openSeatPolicy(spec, { dir, env, allowModel = false, timeoutMs = 5000 } = {}) {
  if (spec === 'codex' || spec === 'claude') {
    if (!allowModel) throw new Error('Pass allowModel to enable a model CLI');
    return {
      act(input) {
        return askModel(spec, [
          'Play one turn. Choose from the supplied legal actions.',
          'Respond with only a JSON action id or {"id":"…","params":{…}}.',
          JSON.stringify(input),
        ].join('\n'), { cwd: dir, timeout: timeoutMs });
      },
    };
  }
  // Arena accepts additional provider aliases. Keep this entry point closed to them.
  if (spec.endsWith('.prompt.json') || /^llm(?:\+provider)?:/.test(spec)) {
    throw new Error('Select `codex` or `claude` explicitly to enable the model CLI');
  }
  if (spec === 'informed' && !env.manifest.baselines?.informed) {
    throw new Error('Live informed policy requires a declared baseline file');
  }
  return openPolicy(spec, { dir, env });
}

function timedCall(call, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => {
      resolve({ cause: 'timeout' });
      controller.abort();
    }, timeoutMs);
  });
  const result = Promise.resolve().then(() => call(controller.signal))
    .then((intent) => ({ intent }), () => ({ cause: 'policy-error' }));
  return Promise.race([deadline, result]).finally(() => clearTimeout(timer));
}

function legalIntent(intent, legal) {
  const id = typeof intent === 'string' ? intent : intent?.id;
  const available = legal.find((action) => action.id === id);
  if (!available || Boolean(available.params) !== (intent?.params !== undefined)) return;
  if (!available.params) return id;
  try { return { id, params: JSON.parse(JSON.stringify(intent.params)) }; }
  catch { return undefined; }
}

/**
 * Attach a policy to a reset environment. The controller is its only writer until the match ends.
 * A fallback is a synchronous function of the same seat input. The host validates every move.
 */
export function createAgentSeat({
  env, seat, policy, fallback, maxCalls = 42, timeoutMs = 5000, memorySize = 4,
}) {
  if (env.mode !== 'turn' || !env.seats().includes(seat)) throw new Error('Expected a turn-based policy seat');
  if (!Number.isSafeInteger(maxCalls) || maxCalls < 0 || !Number.isSafeInteger(memorySize) || memorySize < 0 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) {
    throw new Error('Invalid seat budget');
  }
  const initial = env.snapshot();
  const frames = [];
  const memory = [];
  let calls = 0;
  let busy = false;
  let suspended = false;
  let closed = false;

  function commit(actor, input, move, decision) {
    const transition = env.step({ seat: actor, action: move });
    const state = env.api.snapshot();
    frames.push({
      decisions: { [actor]: { ...input, move: structuredClone(move), ...decision } },
      tags: transition.tags, rewards: transition.rewards, state, hash: stateHash(state),
    });
    return transition;
  }

  function stepHuman(actor, move) {
    if (closed || busy || actor === seat || env.active()[0] !== actor) throw new Error('Human seat is inactive');
    return commit(actor, { observation: env.observe(actor), legal: env.legal(actor) }, move, { source: 'human' });
  }

  async function stepAgent() {
    if (closed || busy || env.active()[0] !== seat) throw new Error('Agent seat is inactive');
    busy = true;
    try {
      const legal = env.legal(seat);
      const input = { observation: env.observe(seat), legal, memory: structuredClone(memory) };
      const idle = legal.find((action) => action.idle && !action.params)?.id
        ?? legal.find((action) => !action.params)?.id;
      let selected;
      let cause = suspended ? 'policy-suspended' : 'call-budget';
      if (!suspended && calls < maxCalls) {
        calls++;
        const result = await timedCall((signal) => policy.act(structuredClone(input), { signal }), timeoutMs);
        if (closed) throw new Error('Agent seat is closed');
        cause = result.cause;
        if (cause === 'timeout') suspended = true;
        selected = legalIntent(result.intent, legal);
        if (!cause && !selected) cause = 'invalid-intent';
        if (!cause) {
          const decision = { source: 'policy', call: calls };
          const transition = tryCommit(input, selected, decision);
          if (transition) return transition;
          cause = 'invalid-intent';
        }
      }
      let move;
      try { move = legalIntent(fallback?.(structuredClone(input)), legal); }
      catch { /* The legal idle is available when the fallback itself fails. */ }
      const decision = { source: 'fallback', cause, call: calls };
      const transition = move && tryCommit(input, move, decision);
      if (transition) return transition;
      if (!idle) throw new Error('Provide a legal fallback for parameterized-only turns');
      return tryCommit(input, idle, decision);
    } finally {
      busy = false;
    }
  }

  function tryCommit(input, move, decision) {
    let transition;
    try { transition = commit(seat, input, move, decision); }
    catch (error) {
      // Parameter validation in env.step runs before the kernel mutates state.
      if (typeof move !== 'string' && /^Action parameters(?:[ .]|$)/.test(error.message)) return;
      throw error;
    }
    remember(input.observation, move);
    return transition;
  }

  function remember(observation, move) {
    if (memorySize === 0) return;
    memory.push({ observation: structuredClone(observation), move: structuredClone(move) });
    if (memory.length > memorySize) memory.shift();
  }

  return {
    stepAgent,
    stepHuman,
    trace() {
      return structuredClone({
        format: 'ga.env.trace.v1', initial, frames,
        outcomes: Object.fromEntries(env.seats().map((id) => [id, env.verify(id)])),
        truncated: env.active().length > 0,
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      await policy.close?.();
    },
  };
}

