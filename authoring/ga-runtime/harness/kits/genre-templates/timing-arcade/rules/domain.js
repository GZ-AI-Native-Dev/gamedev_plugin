  const strike = { id: 'act', type: 'contact' };
  const repeat = { id: 'act-return', type: 'contact' };
  const actions = (S) => [S.round === 1 ? repeat : strike, wait];
  const phase = (S) => S.round < 3 ? 'opening' : S.round < config.finaleAt ? 'rhythm' : 'finale';
  const pack = (S) => config.tiers[S.tier];
  const wrap = (tick, period) => ((tick % period) + period) % period;

  function cueFor(S, round, quarter, gap) {
    const band = round < 2 ? 0 : round < config.finaleAt ? 1 : 2;
    const { periods, windows } = pack(S);
    const period = periods[band];
    const half = round < 2 ? 0 : windows[band];
    return { period, half, anchor: quarter * period / 4, lead: round < 2 ? 0 : half + gap };
  }

  function start(S, random) {
    const future = Array.from({ length: config.rounds }, (_, round) => {
      const quarter = round < 2 ? config.anchors[round % config.anchors.length] :
        config.anchors[Math.floor(random() * config.anchors.length)];
      const gaps = pack(S).gaps;
      return cueFor(S, round, quarter, gaps[Math.floor(random() * gaps.length)]);
    });
    const cue = future.shift();
    return { ...S, future, cue, target: config.targets[S.tier], tick: 0,
      streak: 0, best: 0, perfect: 0, points: 0, early: 0, late: 0, missed: 0, pressure: 0, contactReward: 0, history: [] };
  }

  const offset = (S) => S.tick - S.cue.lead;
  const within = (S) => Math.abs(offset(S)) <= S.cue.half;

  function apply(S, action) {
    S.contactReward = 0;
    const grace = S.round < 2 ? 0 : config.graceTicks;
    if (action.idle && ++S.tick <= S.cue.lead + S.cue.half + grace) return;
    const delta = offset(S);
    const ok = !action.idle && within(S);
    const notice = action.idle ? 'missed' : delta < -S.cue.half ? 'early' : delta > S.cue.half ? 'late'
      : delta === 0 ? 'perfectHit' : 'hit';
    if (ok) {
      S.good++;
      S.contactReward = 1 / S.target;
      S.streak++;
      S.best = Math.max(S.best, S.streak);
      S.perfect += Number(delta === 0);
      S.points += (delta === 0 ? 120 : 80) + Math.min(S.streak - 1, 8) * 10;
    } else {
      S.bad++;
      S.streak = 0;
      S[notice]++;
      S.lastFailure = notice;
    }
    S.history.push({ ok, delta, anchor: S.cue.anchor, period: S.cue.period });
    result(S, action.id, notice, ok);
    S.round++;
    if (S.round < config.rounds) {
      S.cue = S.future.shift();
      S.tick = 0;
      const openWidth = Math.max(...pack(S).windows) * 2 + 1;
      S.pressure = S.round < 2 ? 0 :
        1 - (S.cue.half * 2 + 1) / (openWidth + 4);
    }
  }

  function observe(S) {
    const { round, good, target, streak, best, points, perfect } = S;
    const { period, anchor, half } = S.cue;
    return { round, good, target, streak, best, points, perfect, period, anchor, half,
      phaseTick: wrap(anchor + offset(S), period),
    };
  }

  register({
    start, apply, actions, phase, observe,
    advantage: () => 0,
    tags(S, action) {
      // While a contact is available, idling eventually wastes that opportunity.
      return tags(within(S) !== Boolean(action.idle));
    },
    alternate(cue) {
      const quarter = config.anchors.indexOf(4 * cue.anchor / cue.period);
      const anchor = config.anchors[(quarter + 1) % config.anchors.length] * cue.period / 4;
      const lead = cue.lead + (cue.lead === cue.half ? 1 : -1);
      return { ...cue, anchor, lead };
    },
  });

  window.GAME_RULES.env.reward = (S) => S.contactReward +
    (S.round === config.rounds ? (S.good >= S.target ? 1 : -1) : 0);
