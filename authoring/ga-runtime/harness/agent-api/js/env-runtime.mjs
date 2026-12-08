const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (object, key) => Object.hasOwn(object, key);
const clone = (value) => JSON.parse(JSON.stringify(value));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

export function stateHash(state) {
  // Same UTF-16 FNV-1a used by window.__GA_AGENTS__.hash.
  const json = JSON.stringify(state);
  let hash = 2166136261;
  for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function createEpisodeReset(tasks, extension, resetState) {
  function generate({ seed, split, difficulty, scenario } = {}) {
    const splits = tasks?.splits;
    check(splits && own(splits, split), 'Unknown task split ' + split);
    const { from, to } = splits[split];
    check(integer(seed, from, to), 'Seed is outside split ' + split);
    check(tasks.difficulties.includes(difficulty), 'Unknown task difficulty ' + difficulty);
    if (scenario !== undefined) {
      check(tasks.scenarios?.includes(scenario), 'Unknown scenario ' + scenario);
    }
    const descriptor = { seed, split, difficulty, ...(scenario === undefined ? {} : { scenario }) };
    return { ...descriptor, spec: clone(extension.task(clone(descriptor), seededRandom(seed))) };
  }

  function reset(options = {}) {
    const { seed = 1, split, difficulty, scenario } = typeof options === 'number' ? { seed: options } : options;
    check(Number.isSafeInteger(seed), 'Seed must be an integer');
    const nextTask = split === undefined ? null : generate({ seed, split, difficulty, scenario });
    check(nextTask || (difficulty === undefined && scenario === undefined), 'Difficulty and scenario require a split');
    if (nextTask) {
      const { spec, ...descriptor } = nextTask;
      resetState(seed, (state) => extension.setup(state, clone(nextTask)), descriptor);
    } else resetState(seed);
    return nextTask;
  }
  return { generate, reset };
}

function validate(value, schema, label) {
  if (schema.enum) {
    check(schema.enum.some((item) => Object.is(item, value)), label + ' is outside its enum');
    return;
  }
  switch (schema.type) {
    case 'object': {
      check(isRecord(value), label + ' needs an object');
      const properties = schema.properties || {};
      for (const key of Object.keys(value)) {
        check(own(properties, key), label + ' has undeclared field ' + key);
        validate(value[key], properties[key], label + '.' + key);
      }
      for (const key of schema.required || Object.keys(properties)) {
        check(own(value, key), label + ' is missing ' + key);
      }
      break;
    }
    case 'array':
      check(Array.isArray(value), label + ' needs an array');
      check(integer(value.length, schema.minItems ?? 0, schema.maxItems ?? Infinity), label + ' is outside its array length');
      value.forEach((entry, i) => validate(entry, schema.items, label + '[' + i + ']'));
      break;
    case 'integer':
    case 'number':
      check(Number.isFinite(value) && (schema.type !== 'integer' || Number.isSafeInteger(value))
        && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity),
      label + ' is outside its numeric space');
      break;
    case 'string':
      check(typeof value === 'string'
        && integer([...value].length, schema.minLength ?? 0, schema.maxLength ?? Infinity),
      label + ' is outside its text space');
      break;
    case 'boolean':
      check(typeof value === schema.type, label + ' needs a ' + schema.type);
      break;
    default:
      throw new Error('Unknown space type at ' + label);
  }
}

export function createRuntime(manifest, identity, makeKernel, rules) {
  check(typeof makeKernel === 'function' && ['init', 'actions', 'apply', 'status', 'progress']
    .every((key) => typeof rules?.[key] === 'function'), 'Kernel or rules export is incomplete');
  const extension = rules.env;
  const declaration = manifest.env;
  const v2 = declaration?.version === 2;
  const clock = v2 ? declaration.clock : undefined;
  const stepLimit = v2 ? declaration.maxSteps : undefined;
  check(stepLimit === undefined || integer(stepLimit, 1, Number.MAX_SAFE_INTEGER), 'Invalid env.maxSteps');
  if (clock !== undefined) {
    check(isRecord(clock) && integer(clock.tickHz, 1, Number.MAX_SAFE_INTEGER)
      && (clock.maxTicks === undefined || integer(clock.maxTicks, 1, Number.MAX_SAFE_INTEGER))
      && typeof extension?.advanceTicks === 'function' && typeof extension?.inputAtTick === 'function',
    'A clock requires tickHz and advanceTicks/inputAtTick hooks');
  }
  check(!declaration?.observationSpace || extension, 'Declared observations require rules.env');
  if (extension) {
    check((declaration?.version === 1 || v2) && declaration.observationSpace && isRecord(declaration.actionSpace)
      && declaration.capabilities?.length && typeof extension.observe === 'function',
    'Incomplete env version, observation space, action space, capabilities or observe hook');
    if (declaration.tasks) {
      check(['task', 'setup', 'verify'].every((hook) => typeof extension[hook] === 'function'),
        'Tasks require task, setup and verify hooks');
      const { splits, difficulties, defaultDifficulty } = declaration.tasks;
      check(splits?.train && splits.heldout && difficulties?.includes(defaultDifficulty),
        'Tasks need train and heldout splits and a declared default difficulty');
      const ranges = Object.values(splits).sort((a, b) => a.from - b.from);
      ranges.forEach(({ from, to }, i) => {
        check(integer(from, 1, 0xffffffff) && integer(to, from, 0xffffffff)
          && (!i || from > ranges[i - 1].to), 'Task seed ranges must be disjoint uint32 intervals');
      });
    }
  }
  const mode = declaration?.seats?.mode || 'turn';
  const declaredSeats = declaration?.seats?.ids || ['player'];
  check(['turn', 'simultaneous'].includes(mode) && Array.isArray(declaredSeats) && declaredSeats.length
    && new Set(declaredSeats).size === declaredSeats.length
    && declaredSeats.every((id) => typeof id === 'string' && /^[a-z][a-z0-9_-]*$/i.test(id)),
  'Invalid seat declaration');
  check(mode !== 'simultaneous' || clock || typeof extension?.apply === 'function',
    'Simultaneous moves require env.apply');
  let dispatch = null;
  let task = null;
  let tick = 0;
  const kernel = makeKernel(extension ? {
    ...rules,
    actions: (state) => dispatch ? [{ id: '@env-step' }] : rules.actions(state),
    apply(state, action, tools) {
      if (!dispatch) return rules.apply(state, action, tools);
      const { moves, at, end } = dispatch;
      if (clock) {
        extension.advanceTicks(state, at - tick, tools);
        if (rules.status(state) === 'playing') {
          extension.inputAtTick(state, moves, at, tools);
          if (rules.status(state) === 'playing') extension.advanceTicks(state, end - at, tools);
        }
        return;
      }
      if (extension.apply) return extension.apply(state, moves, tools);
      return rules.apply(state, Object.values(moves)[0], tools);
    },
  } : rules);
  const api = kernel.api;
  const ready = () => check(kernel.S, 'Reset the environment first');
  const seatsFor = (state) => {
    const seats = Array.from(extension?.seats?.(state) || declaredSeats);
    check(seats.length && new Set(seats).size === seats.length && seats.every((seat) => declaredSeats.includes(seat)),
      'Rules returned invalid seats');
    return seats;
  };
  const limitReason = (state, at = tick) => at >= (clock?.maxTicks ?? Infinity) ? 'time_limit'
    : state.turn >= (stepLimit ?? Infinity) ? 'step_limit' : null;
  function seatState(state, seat) {
    const global = rules.status(state);
    const status = (v2 ? extension?.seatStatus?.(state, seat) : undefined) ?? global;
    check(['playing', 'won', 'lost', 'draw'].includes(status), 'Invalid seat status for ' + seat);
    const resolved = global !== 'playing' && status === 'playing' ? global : status;
    const terminated = resolved !== 'playing';
    const cutoff = terminated ? null : limitReason(state);
    return { status: resolved, terminated, truncated: cutoff !== null, reason: terminated ? 'game_over' : cutoff };
  }
  const activeFor = (state) => {
    if (rules.status(state) !== 'playing' || limitReason(state)) return [];
    const seats = seatsFor(state);
    const live = v2 ? seats.filter((seat) => !seatState(state, seat).terminated) : seats;
    if (!live.length || mode === 'simultaneous') return live;
    const preferred = seats[state.turn % seats.length];
    const active = extension?.active?.(state) ?? (live.includes(preferred) ? preferred : live[0]);
    check(live.includes(active), 'Rules returned an invalid active seat');
    return [active];
  };
  const actionsFor = (state, seat) =>
    activeFor(state).includes(seat) ? (extension?.legal?.(state, seat) ?? rules.actions(state)) : [];
  const observeState = (state, seat) => {
    check(seatsFor(state).includes(seat), 'Unknown seat ' + seat);
    const observation = extension ? extension.observe(state, seat) : state;
    if (extension) validate(observation, declaration.observationSpace, 'Observation');
    return clone(observation);
  };
  function publicLegal(state, seat) {
    return Array.from(actionsFor(state, seat), (action) => {
      const result = { id: action.id };
      if (action.idle) result.idle = true;
      if (extension) {
        check(own(declaration.actionSpace, action.id), 'Undeclared action id ' + action.id);
        const params = declaration.actionSpace[action.id].params;
        if (params) result.params = clone(params);
      }
      return result;
    });
  }
  const episode = createEpisodeReset(declaration?.tasks, extension, (seed, setup) => {
    api.reset(seed);
    if (setup) setup(kernel.S);
  });

  function reset(options = {}) {
    task = episode.reset(options);
    tick = 0;
    return view();
  }
  function observe(seat, format) {
    ready();
    seat ??= activeFor(kernel.S)[0] ?? seatsFor(kernel.S)[0];
    format ??= 'structured';
    const observation = observeState(kernel.S, seat);
    if (format === 'structured') return observation;
    check(format === 'text', 'Unknown observation view ' + format);
    check(extension, 'Text observations need a declared public observation');
    const text = extension.toText ? extension.toText(observation, seat) : JSON.stringify(observation, null, 2);
    check(typeof text === 'string', 'toText must return a string');
    return text;
  }
  function legal(seat) {
    ready();
    check(seat == null || seatsFor(kernel.S).includes(seat), 'Unknown seat ' + seat);
    return publicLegal(kernel.S, seat ?? activeFor(kernel.S)[0]);
  }
  function verify(seat) {
    ready();
    seat ??= seatsFor(kernel.S)[0];
    check(seatsFor(kernel.S).includes(seat), 'Unknown seat ' + seat);
    const { status, terminated } = seatState(kernel.S, seat);
    if (!terminated) return null;
    const result = extension?.verify?.(kernel.S, seat, task)
      ?? { success: status === 'won', outcome: status, score: Number(status === 'won') };
    check(typeof result.success === 'boolean' && Number.isFinite(result.score)
      && ['won', 'lost', 'draw'].includes(result.outcome), 'Invalid verifier result');
    return clone(result);
  }
  function view() {
    const active = activeFor(kernel.S);
    const seat = active[0] ?? seatsFor(kernel.S)[0];
    const base = { observation: observe(seat), seat, active, legal: legal(seat), status: api.status() };
    if (!v2) return base;
    const statuses = Object.fromEntries(seatsFor(kernel.S).map((id) => [id, seatState(kernel.S, id)]));
    const terminated = Object.values(statuses).every((status) => status.terminated);
    const cutoff = terminated ? null : limitReason(kernel.S);
    return { ...base, statuses, terminated, truncated: cutoff !== null, reason: terminated ? 'game_over' : cutoff,
      ...(clock && { tick }) };
  }

  function step({ action, seat, moves, tick: at = tick, advanceTicks = 1 } = {}) {
    ready();
    const active = activeFor(kernel.S);
    const seats = seatsFor(kernel.S);
    check(active.length, 'Episode has ended');
    const end = clock ? tick + advanceTicks : tick;
    if (clock) {
      check(integer(advanceTicks, 1, Number.MAX_SAFE_INTEGER) && Number.isSafeInteger(end)
        && end <= (clock.maxTicks ?? Infinity) && integer(at, tick, end - 1), 'Invalid step tick or advancement');
    }
    if (mode === 'simultaneous') {
      check(action === undefined && seat === undefined && isRecord(moves)
        && Object.keys(moves).length === active.length && active.every((id) => own(moves, id)),
      'Submit one move per active seat together');
    } else {
      check(moves === undefined && (seat === undefined || seat === active[0]), 'Wrong seat for this turn');
      moves = { [active[0]]: action };
    }
    const selected = Object.fromEntries(active.map((id) => {
      const move = typeof moves[id] === 'string' ? { id: moves[id] } : moves[id];
      const match = actionsFor(kernel.S, id).find((available) => available.id === move?.id);
      check(match, 'Illegal action for ' + id);
      const schema = declaration?.actionSpace?.[match.id]?.params;
      if (schema) validate(move.params, schema, 'Action parameters');
      else check(move.params === undefined, 'Unexpected action parameters');
      return [id, schema ? { ...match, params: clone(move.params) } : match];
    }));
    const endedSeats = v2 ? new Set(seats.filter((id) => seatState(kernel.S, id).terminated)) : null;
    const tags = Object.fromEntries(active.map((id) =>
      [id, Array.from(rules.tags?.(kernel.S, selected[id], id) || [])]));
    if (extension) {
      dispatch = { moves: selected, at, end };
      try {
        check(api.step('@env-step'), 'Kernel rejected environment step');
        tick = end;
      }
      finally { dispatch = null; }
    } else {
      check(api.step(selected[active[0]].id), 'Kernel rejected environment step');
    }
    const outcomes = Object.fromEntries(seats.map((id) => [id, verify(id)]));
    const rewards = Object.fromEntries(seats.map((id) => {
      const verified = outcomes[id];
      const reward = endedSeats?.has(id) ? 0 : extension?.reward?.(kernel.S, id)
        ?? (verified ? ({ won: 1, lost: -1, draw: 0 })[verified.outcome] : 0);
      check(Number.isFinite(reward), 'Invalid reward for ' + id);
      return [id, reward];
    }));
    return { terminated: api.status() !== 'playing', ...view(), rewards, outcomes, tags };
  }

  function snapshot() {
    ready();
    return { format: 'ga.env.snapshot.v1', game: identity, task: clone(task), state: api.snapshot(),
      ...(clock && { tick }) };
  }
  function restore(saved) {
    check(saved?.format === 'ga.env.snapshot.v1' && Object.keys(identity)
      .every((key) => saved.game?.[key] === identity[key]) && isRecord(saved.state), 'Incompatible snapshot');
    const nextTask = saved.task ? episode.generate(saved.task) : null;
    if (nextTask) check(saved.state.seed === nextTask.seed
      && JSON.stringify(saved.task) === JSON.stringify(nextTask), 'Snapshot does not match its task');
    check(!clock || integer(saved.tick, 0, clock.maxTicks ?? Number.MAX_SAFE_INTEGER), 'Invalid snapshot tick');
    const previous = api.snapshot(), previousTick = tick, previousTask = task;
    try {
      api.restore(saved.state);
      task = nextTask;
      tick = clock ? saved.tick : 0;
      return view();
    } catch (error) {
      api.restore(previous);
      task = previousTask;
      tick = previousTick;
      throw error;
    }
  }

  function leakCheck() {
    ready();
    check(typeof extension?.counterfactual === 'function', 'Rules need counterfactuals for a leak check');
    const state = api.snapshot();
    const variants = Array.from(extension.counterfactual(clone(state)));
    check(variants.length, 'Leak check needs changed private state: no counterfactual variants');
    const original = JSON.stringify(state);
    const unchanged = variants.findIndex((variant) => JSON.stringify(variant.state ?? variant) === original);
    check(unchanged === -1, `Leak check needs changed private state: counterfactual variant index ${unchanged} is unchanged`);
    const viewOf = (sample, seat) => [observeState(sample, seat), publicLegal(sample, seat), activeFor(sample)];
    const leaks = [];
    for (const [index, variant] of variants.entries()) {
      const tested = Array.isArray(variant.privateTo) ? variant.privateTo : seatsFor(state);
      const changed = variant.state ?? variant;
      check(tested.length && tested.every((seat) => seatsFor(state).includes(seat)), 'Leak check needs real seats');
      for (const seat of tested) {
        if (JSON.stringify(viewOf(state, seat)) !== JSON.stringify(viewOf(changed, seat))) leaks.push({ index, seat });
      }
    }
    return { pass: !leaks.length, variants: variants.length, leaks };
  }

  return {
    api, manifest, identity, mode, reset, observe, legal, step, snapshot, restore, verify, leakCheck,
    tools: (seat, live = true) => actionTools(live ? legal(seat)
      : Object.entries(declaration?.actionSpace ?? {}).map(([id, action]) => ({ ...action, id }))),
    active: () => { ready(); return activeFor(kernel.S); },
    seats: () => { ready(); return seatsFor(kernel.S); },
    hash: () => { ready(); return stateHash(api.state()); },
  };
}

function toolSchema(schema) {
  const description = typeof schema.description === 'string' ? { description: schema.description } : {};
  if (schema.enum) return { ...description, enum: schema.enum };
  if (schema.type === 'object') {
    const properties = Object.fromEntries(Object.entries(schema.properties ?? {})
      .map(([key, value]) => [key, toolSchema(value)]));
    return { ...description, type: schema.type, properties,
      required: schema.required ?? Object.keys(properties), additionalProperties: false };
  }
  if (schema.type === 'array') return { ...description, type: schema.type, items: toolSchema(schema.items),
    ...(schema.minItems === undefined ? {} : { minItems: schema.minItems }),
    ...(schema.maxItems === undefined ? {} : { maxItems: schema.maxItems }) };
  return { ...description, type: schema.type,
    ...(schema.minimum === undefined ? {} : { minimum: schema.minimum }),
    ...(schema.maximum === undefined ? {} : { maximum: schema.maximum }),
    ...(schema.minLength === undefined ? {} : { minLength: schema.minLength }),
    ...(schema.maxLength === undefined ? {} : { maxLength: schema.maxLength }) };
}

function actionTools(actions) {
  if (!actions.length) return [];
  const parameterSpaces = actions.filter(({ params }) => params).map(({ params }) => toolSchema(params));
  return [{ type: 'function', function: {
    name: 'act', description: 'Take one legal action ID. Include params only when required by that action.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['id'],
      properties: {
        id: { type: 'string', enum: actions.map(({ id }) => id) },
        ...(parameterSpaces.length ? { params: { anyOf: parameterSpaces } } : {}),
      },
      ...(parameterSpaces.length ? { allOf: actions.map(({ id, params }) => ({
        if: { properties: { id: { const: id } } },
        then: params ? { required: ['params'], properties: { params: toolSchema(params) } }
          : { not: { required: ['params'] } },
      })) } : {}),
    },
  } }];
}

// Compile the same browser-safe runtime inside the headless worker's guest context.
export const episodeResetSource = [
  `const isRecord = ${isRecord}, own = ${own}, clone = ${clone}, check = ${check}, integer = ${integer};`,
  seededRandom, createEpisodeReset,
].join('\n');

export const runtimeSource = [
  episodeResetSource, stateHash, validate, toolSchema, actionTools, createRuntime,
].join('\n');
