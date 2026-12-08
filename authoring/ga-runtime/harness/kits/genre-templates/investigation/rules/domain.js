  const indices = [0, 1, 2];
  const logs = [1, 2];
  const move = (id, type = id) => ({ id, type });
  const scans = [0, 1, 2, 3].map((i) => move('inspect-' + i, 'inspect'));
  const threads = logs.map((i) => move('link-' + i, 'link'));
  const verdicts = indices.map((i) => move('accuse-' + i, 'accuse'));
  const next = move('next');
  const [lower, upper] = config.window;
  const within = (delta) => delta >= lower && delta <= upper;
  const lag = (record, i) => record.event - (record.field[i] - record.offset);
  const pick = (random, list) => list[Math.floor(random() * list.length)];

  function makeCase(random, index) {
    const event = 26 + Math.floor(random() * 34);
    const cause = index === 0 ? config.openingCause : pick(random, indices);
    const primary = index === 0 ? 1 : pick(random, logs);
    const offset = pick(random, config.offsets);
    const actual = lower + Math.floor(random() * (upper - lower + 1));
    const rawDecoy = (cause + pick(random, [1, 2])) % 3;
    const late = pick(random, [-1, -2, -3]);
    const field = indices.map((i) => event - (i === cause ? actual :
      i === rawDecoy ? actual + offset : late) + offset);
    const echo = indices.map((i) => event - (i === rawDecoy ? actual : upper + 2 + i));
    return { event, primary, offset, field, echo };
  }

  function file(S, record) {
    const openingBudget = config.budgets[S.tier][0];
    const budget = config.budgets[S.tier][Math.floor(S.round / 2)];
    return { record, budget, time: budget, pressure: (openingBudget - budget) / openingBudget,
      seen: [false, false, false, false], rejected: [], blamed: [], pinned: 0, verdict: -1,
      review: false, ruling: '' };
  }

  function closeFile(S, ruling, verdict = -1) {
    S.review = true;
    S.ruling = ruling;
    S.verdict = verdict;
    S.good += Number(verdict !== -1);
    S.bad += Number(verdict === -1);
  }

  const proof = (S, i) => S.pinned === S.record.primary && within(lag(S.record, i));
  const indexOf = (action) => Number(action.id.at(-1));

  register({
    start(S, random) {
      const records = Array.from({ length: config.rounds }, (_, i) => makeCase(random, i));
      return { ...S, ...file(S, records[0]), future: records.slice(1), strikes: 0,
        target: config.targets[S.tier], gain: 0 };
    },
    alternate: (record) => ({ ...record, field: [...record.field.slice(1), record.field[0]], primary: 3 - record.primary }),
    phase: (S) => S.review ? 'hearing' : 'survey',
    advantage(S) {
      if (S.review) return 0;
      return S.seen.filter(Boolean).length * .065 + Number(S.pinned !== 0) * .22;
    },
    actions(S) {
      if (S.review) return [next, wait];
      const canCalibrate = S.seen[1] || S.seen[2];
      const available = scans.filter((_, i) => !S.seen[i] && (i !== 3 || canCalibrate));
      if (S.pinned) {
        available.push(...verdicts.filter((_, i) => !S.blamed.includes(i)));
      } else if (S.seen[0] && S.seen[3]) {
        available.push(...threads.filter((a) => S.seen[indexOf(a)] && !S.rejected.includes(indexOf(a))));
      }
      return [...available, wait];
    },
    tags(S, action) {
      const i = indexOf(action);
      if (action.type === 'link') return [i === S.record.primary ? 'K1:follow' : 'K1:violate'];
      if (action.type === 'accuse' && S.pinned === S.record.primary) {
        return [proof(S, i) ? 'K2:follow' : 'K2:violate'];
      }
      return [];
    },
    observe(S) {
      const { round, good, bad, target, time, budget, seen, pinned, review, verdict, strikes } = S;
      const { event, field, echo, primary, offset } = S.record;
      return { round, good, bad, target, time, budget, seen: [...seen], pinned, review, verdict, strikes,
        event: seen[0] ? event : -1, offset: seen[3] ? offset : 0, lower, upper,
        sources: logs.map((i) => seen[i] ? (i === primary ? 1 : 0) : -1),
        stamps: logs.map((i) => seen[i] ? [...(i === primary ? field : echo)] : []) };
    },
    apply(S, a) {
      S.gain = 0;
      if (S.review) {
        S.round++;
        if (S.future.length) Object.assign(S, file(S, S.future.shift()));
        result(S, a.id, 'fileTurned', true);
        return;
      }

      S.time--;
      const i = indexOf(a);
      if (a.type === 'inspect') {
        S.seen[i] = true;
        result(S, a.id, 'traceOpen', true);
      } else if (a.type === 'link') {
        S.pinned = i;
        result(S, a.id, 'threadSet', true);
      } else if (a.type === 'accuse') {
        if (proof(S, i)) {
          closeFile(S, 'caseSolved', i);
          S.gain = 1;
          result(S, a.id, 'caseSolved', true);
        } else {
          const echo = S.pinned !== S.record.primary;
          S.time -= config.wrongCost - 1;
          S.strikes++;
          S.gain = -.25;
          if (echo) {
            S.rejected.push(S.pinned);
            S.pinned = 0;
          } else S.blamed.push(i);
          result(S, a.id, echo ? 'echoRejected' : 'timingRejected', false);
        }
      } else result(S, a.id, 'timeSpent', false);

      S.time = Math.max(0, S.time);
      if (!S.review && S.time === 0) {
        closeFile(S, 'fileExpired');
        result(S, a.id, 'fileExpired', false);
      }
    },
  });
  const env = window.GAME_RULES.env;
  const verify = env.verify;
  env.verify = (S) => {
    const judgment = verify(S);
    judgment.metrics.strikes = S.strikes;
    return judgment;
  };
  env.reward = (S) => window.GAME_RULES.status(S) === 'lost' ? -1 : S.gain;
  env.counterfactual = (S) => {
    const changed = clone(S.record);
    if (!S.seen[1] && !S.seen[2]) {
      const shift = Number(!S.seen[0]) * 3;
      const drift = S.seen[3] ? 0 : config.offsets.find((n) => n !== changed.offset) - changed.offset;
      changed.event += shift;
      changed.offset += drift;
      changed.field = [...changed.field.slice(1), changed.field[0]].map((n) => n + shift + drift);
      changed.echo = changed.echo.map((n) => n + shift);
      changed.primary = 3 - changed.primary;
    }
    return [{ ...clone(S), record: changed, _rng: S._rng ^ 311, future: S.future.map(window.GAME_RULES.alternate) }];
  };
