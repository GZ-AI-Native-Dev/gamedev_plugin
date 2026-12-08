  const grounds = ['leading', 'hearsay', 'relevance', 'speculation', 'character', 'expert', 'authentication'];
  const actionIds = ['arm', 'wait', 'pass', ...grounds];
  const windowSeconds = [5, 3.5, 2];
  const waitSeconds = 2;
  const armSeconds = 1.5;
  const score = { sustained: 4, perfect: 1, wrongReason: -5, objectProper: -4, early: -4, missed: -6, passed: 1, goodAnswer: 3 };
  const idle = { id: 'wait', idle: true };
  const scenarioOf = (S) => config.scenarios.find(({ id }) => id === S.taskId);
  const actOf = (S) => scenarioOf(S).acts[S.a];
  const current = (S) => S.orders[S.a]?.[S.i];
  const fieldOf = (S, id) => ({ ...config.fields[id], ...scenarioOf(S).overrides?.[id] });

  function agrees(check, value) {
    if (check.test === 'within') return Math.abs(check.expected - value) <= check.tolerance;
    if (check.test === 'minimum') return value >= check.expected;
    if (check.test === 'maximum') return value <= check.expected;
    return check.expected === value;
  }

  function pick(values, random) {
    return values[Math.floor(random() * values.length)];
  }

  function shuffle(values, random) {
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }

  function rulingData(checks) {
    const index = checks.findIndex((check) => !agrees(check, check.claim));
    return { checks, answer: checks[index]?.id ?? 'pass', trigger: index === -1 ? null : index + 1 };
  }

  function prepare(S, act, random) {
    const authored = act.turns;
    const fixed = authored.slice(2).filter((item) => item.fixed);
    const pool = authored.slice(2).filter((item) => !item.fixed);
    const turns = S.tier === 0
      ? [...authored.slice(0, 2), ...shuffle(pool, random).filter(({ practice }) => practice).slice(0, 2)]
      : [...authored.slice(0, 2), ...shuffle(pool, random), ...fixed];
    return turns.map((turn) => {
      const checks = turn.fields.map((id) => {
        const { test, values, tolerance = 0, offsets = [0], deviation = 0 } = fieldOf(S, id);
        const expected = pick(values, random);
        const offset = pick(offsets, random);
        const valid = (value) => agrees({ test, expected, tolerance }, value);
        let claim = expected;
        if (test === 'exact') {
          if (id === turn.alter) claim = pick(values.filter((value) => !valid(value)), random);
        } else {
          claim = expected + (id === turn.alter ? deviation : offset);
        }
        return { id, test, expected, tolerance, claim };
      });
      return { ...turn, ...rulingData(checks) };
    });
  }

  function start(S) {
    S.phase = 'ask';
    S.shown = 0;
    S.elapsed = 0;
    S.decideStart = 0;
    S.armedAt = 0;
    S.prevPhase = '';
    S.pressure = (S.tier === 0 ? actOf(S).practiceGrounds : actOf(S).grounds).length / grounds.length;
  }

  function newHearing(taskId, tier, random) {
    const S = { taskId, tier, a: 0, i: 0, jury: 20, patience: 5, record: 'none',
      calls: [], reward: 0, verdict: null, events: [], good: 0, bad: 0 };
    const { acts, thresholds, practiceLead } = scenarioOf(S);
    if (tier === 0) S.jury = thresholds.acquit + practiceLead;
    S.orders = (tier === 0 ? acts.slice(0, 1) : acts).map((act) => prepare(S, act, random));
    start(S);
    return S;
  }

  function actions(S) {
    if (S.verdict) return [];
    if (S.phase === 'ask') {
      if (S.tier !== 2) return [{ id: 'wait', type: 'listen' }, { id: 'pass', idle: true }];
      if (!S.shown) return [idle];
    }
    const available = S.tier === 0 ? actOf(S).practiceGrounds : actOf(S).grounds;
    const moves = available.map((id) => ({ id, type: 'objection' }));
    if (S.phase === 'decide') moves.push({ id: 'pass' });
    if (S.tier === 2 && S.phase !== 'armedWait') moves.push({ id: 'arm' });
    return [...moves, idle];
  }

  function verdictOf(S) {
    const { thresholds } = scenarioOf(S);
    if (S.patience <= 0) return 'contempt';
    if (S.jury >= thresholds.acquit) return 'acquit';
    return S.jury >= thresholds.hung ? 'hung' : 'guilty';
  }

  function duringStatement(S) {
    return S.phase === 'ask' || (S.phase === 'armedWait' && S.prevPhase === 'ask');
  }

  function judge(S, turn, id) {
    if (id === 'pass') {
      return turn.answer === 'pass'
        ? { kind: 'passed', delta: score.passed + (turn.good ? score.goodAnswer : 0) }
        : { kind: 'missed', delta: score.missed };
    }
    if (turn.answer === 'pass') return { kind: 'objectProper', delta: score.objectProper };
    const during = duringStatement(S);
    if (during && S.shown < turn.trigger) return { kind: 'early', delta: score.early };
    if (id !== turn.answer) return { kind: 'wrongReason', delta: score.wrongReason };
    return { kind: 'sustained', delta: score.sustained + (during ? score.perfect : 0), perfect: during };
  }

  function finish(S, turn, id) {
    const ruling = judge(S, turn, id);
    if (turn.readRecord && S.record === 'full' && ruling.kind === 'passed') ruling.delta += score.goodAnswer;
    const ok = ruling.kind === 'passed' || ruling.kind === 'sustained';
    if (!ok && ruling.kind !== 'missed') S.patience = Math.max(S.a === 0 ? 1 : 0, S.patience - 1);
    if (turn.record) S.record = ruling.kind === 'sustained' ? 'full' : 'crop';
    S.jury = Math.max(0, S.jury + ruling.delta);
    S.reward = ruling.delta;
    S.good += Number(ok);
    S.bad += Number(!ok);
    const evidence = turn.checks.find(({ id: field }) => field === turn.answer);
    S.calls.push({ id: turn.id, action: id, ...ruling, evidence: evidence ?? null });
    S.events = [ruling.kind, ...(turn.record ? ['record-' + S.record] : [])];
    if (++S.i >= S.orders[S.a].length) {
      S.i = 0;
      S.a++;
    }
    if (S.patience > 0 && current(S)) start(S);
    else {
      S.verdict = verdictOf(S);
      S.phase = 'end';
    }
  }

  function secondsLeft(S) {
    if (S.phase === 'armedWait') return Math.max(0, armSeconds - (S.elapsed - S.armedAt));
    if (S.phase === 'decide') return Math.max(0, windowSeconds[S.tier] - (S.elapsed - S.decideStart));
    return 0;
  }

  function beginDecision(S, turn) {
    S.shown = turn.checks.length;
    S.phase = 'decide';
    S.decideStart = S.elapsed;
  }

  function expired(S) {
    if (S.phase !== 'ask' && secondsLeft(S) <= waitSeconds) return S.phase === 'decide' ? 'pass' : 'noground';
    return null;
  }

  function apply(S, { id }) {
    S.reward = 0;
    S.events = [];
    const turn = current(S);
    if (id === 'arm') {
      S.prevPhase = S.phase;
      S.armedAt = S.elapsed;
      S.phase = 'armedWait';
    } else if (id === 'pass' && S.phase === 'ask') {
      beginDecision(S, turn);
    } else if (id !== 'wait') {
      finish(S, turn, id);
    } else {
      const timeout = expired(S);
      S.elapsed += waitSeconds;
      if (timeout) finish(S, turn, timeout);
      else if (S.phase === 'ask') {
        // Each radio clause takes one idle tick. Leave one tick after the final clause for a quick call.
        const revealTicks = Math.floor(S.elapsed / waitSeconds);
        S.shown = Math.min(revealTicks, turn.checks.length);
        if (revealTicks > turn.checks.length) beginDecision(S, turn);
      }
    }
  }

  function observe(S) {
    const act = S.verdict ? null : actOf(S);
    const turn = act ? current(S) : null;
    const checks = turn?.checks ?? [];
    const claims = checks.slice(0, S.shown).map(({ id, claim }) => ({ id, value: String(claim) }));
    const legal = new Set(actions(S).map(({ id }) => id));
    return {
      taskId: S.taskId, act: act?.id ?? 'end', examination: act?.examination ?? 'none',
      phase: S.phase, question: claims.map(({ id, value }) => config.fields[id].label + ': ' + value).join(' / '),
      checks: checks.map(({ id, test, expected, tolerance }) => ({ id, test, expected: String(expected), tolerance })),
      claims, actionMask: actionIds.map((id) => legal.has(id)), practice: S.tier === 0,
      secondsLeft: secondsLeft(S), jury: S.jury, patience: S.patience, record: S.record,
    };
  }

  function counterfactual(S) {
    // Swap future rows after the current public record. The archived packet stays in place.
    const orders = S.orders.map((list, a) => {
      const start = a < S.a ? list.length : a === S.a ? S.i + 1 : 2;
      const pending = list.slice(start);
      const rotatable = pending.filter((item) => !item.fixed).reverse();
      return [...list.slice(0, start), ...pending.map((item) => item.fixed ? item : rotatable.shift())];
    });
    const alternatives = [{ ...S, orders, _rng: (S._rng ^ 0x80200003) >>> 0 }];
    const turn = current(S);
    if (!S.verdict && S.shown < turn.checks.length) {
      const checks = turn.checks.map((check, index) => {
        if (index !== S.shown) return check;
        const field = fieldOf(S, check.id);
        const alternative = field.test === 'exact'
          ? field.values.find((value) => value !== check.expected)
          : check.expected + field.deviation;
        return { ...check, claim: check.claim === check.expected ? alternative : check.expected };
      });
      alternatives.push({ ...S, orders: S.orders.map((act, a) => a !== S.a ? act :
        act.map((entry, i) => i !== S.i ? entry : { ...entry, ...rulingData(checks) })) });
    }
    return alternatives;
  }

  function tags(S, { id }) {
    if (S.verdict || id === 'arm' || (id === 'pass' && S.phase === 'ask')) return [];
    const action = id === 'wait' ? expired(S) : id;
    if (!action) return [];
    const turn = current(S);
    const principle = turn.answer === 'pass' ? (action === 'pass' ? turn.checks[0].id : action) : turn.answer;
    const index = grounds.indexOf(principle);
    // Attribute a verdict only to evidence already on the wire.
    if (duringStatement(S) && (turn.trigger === null || S.shown < turn.trigger)) return [];
    const { kind } = judge(S, turn, action);
    const tag = ['passed', 'sustained'].includes(kind) ? ':follow' : ':violate';
    const result = ['K8' + tag];
    if (index !== -1) result.push('K' + (index + 1) + tag);
    if (S.phase === 'decide' && id === 'wait' && kind === 'missed') result.push('K9:violate');
    if (turn.record) result.push('K10' + tag);
    return result;
  }

  const rules = {
    config, actionIds, windowSeconds, waitSeconds, armSeconds, observe,
    init: (_seed, tools) => newHearing(config.scenarios[0].id, config.browserTier, tools.rand),
    actions, apply, tags,
    status: (S) => S.verdict === 'acquit' ? 'won' : S.verdict ? 'lost' : 'playing',
    progress: (S) => S.jury / scenarioOf(S).thresholds.acquit,
    phase: (S) => S.verdict ? 'end' : actOf(S).id,
    env: {
      observe, reward: (S) => S.reward,
      task: ({ difficulty, scenario }) => ({ taskId: scenario ?? config.scenarios[0].id, tier: difficulty }),
      setup(S, { spec }) {
        const kernelSeed = Math.imul(S.seed, 2654435761) >>> 0;
        let word = kernelSeed;
        const random = () => {
          word = (word + 0x6d2b79f5) >>> 0;
          let t = Math.imul(word ^ (word >>> 15), word | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        Object.assign(S, newHearing(spec.taskId, spec.tier, random), { _rng: word });
      },
      verify: (S) => ({
        success: S.verdict === 'acquit',
        outcome: S.verdict === 'acquit' ? 'won' : S.verdict === 'hung' ? 'draw' : 'lost',
        score: S.jury,
        metrics: { verdict: S.verdict, patience: S.patience, calls: S.calls.length, record: S.record },
      }),
      counterfactual,
    },
  };
  window.GAME_RULES = rules;
