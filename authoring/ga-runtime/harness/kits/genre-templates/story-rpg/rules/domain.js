  const phases = ['petition', 'hearing', 'verdict'];
  const replies = ['evidence', 'assure', 'bargain'];
  const move = (id, type = id) => ({ id, type });
  const wait = { ...move('wait'), idle: true };
  const rule = (S) => config.ballots[S.round];

  function wins(ballot, yes, no, present) {
    const total = ballot.basis === 'present' ? present : yes + no;
    const margin = yes * ballot.denominator - total * ballot.numerator;
    return total > 0 && (ballot.strict ? margin > 0 : margin >= 0);
  }

  function support(S) {
    if (S.pledge === 'witness') return S.round === 1 || (S.round === 2 && S.record[1].passed) ? 1 : 0;
    return S.pledge === 'escort' && S.round === 2 ? 2 : 0;
  }

  function enter(S, round) {
    S.round = round;
    const chapter = S.future[round];
    S.seatCount = chapter.yes + chapter.no + config.beats + config.reserve;
    S.quorum = S.seatCount - (round === 2 ? 1 : 2);
    S.present = S.seatCount;
    S.yes = chapter.yes + support(S);
    S.no = chapter.no;
    S.rebuttal = 0;
    S.intent = chapter.intents[0];
    const opposition = config.tiers[S.tier].wrongVotesNo;
    const finalAttendance = S.seatCount - Number(round === 2 && S.pledge !== 'escort');
    // At the start of this hearing, what share of its objections must we answer?
    const needed = Array.from({ length: config.beats + 1 }, (_, i) => i).find((i) =>
      wins(rule(S), S.yes + i, S.no + (opposition ? config.beats - i : 0), finalAttendance));
    S.pressure = (needed ?? config.beats) / config.beats;
    S.mode = round === 0 ? 'read' : 'debate';
  }

  function start(S, random) {
    S.pledge = 'none';
    S.record = [];
    S.outcome = 'playing';
    S.reward = 0;
    const tier = config.tiers[S.tier];
    const lineup = [0, 1, 2];
    S.future = config.chapters.map(({ yes, no }, round) => ({
      yes: yes + (tier.backing ?? 0), no: Math.max(0, no + tier.opposition + (round === 2 ? Math.floor(random() * 2) : 0)),
      intents: Array.from({ length: config.beats }, (_, beat) => round === 0 && beat === 0 ? 0 :
        lineup[Math.floor(random() * lineup.length)]),
    }));
    enter(S, 0);
    return S;
  }

  function actions(S) {
    switch (S.mode) {
      case 'read': return [move('read'), wait];
      case 'pledge': return [move('witness', 'pledge'), move('escort', 'pledge'), wait];
      case 'debate': return [...replies.map((id) => move(id)), wait];
      case 'vote': return [move('vote'), ...(S.present < S.quorum ? [move('recall')] : []), wait];
      default: return [];
    }
  }

  function finishDebate(S) {
    if (S.rebuttal < config.beats) {
      S.intent = S.future[S.round].intents[S.rebuttal];
      return;
    }
    S.mode = 'vote';
    S.intent = -1;
    // Two members who have already committed to abstain leave on the last bell.
    // Earlier speeches cannot vote by proxy for those seats or satisfy quorum.
    if (S.round === 2) S.present -= 2;
  }

  function recordVote(S) {
    const quorum = S.present >= S.quorum;
    const passed = quorum && wins(rule(S), S.yes, S.no, S.present);
    let notice = !quorum ? 'noQuorum' : passed ? 'votePassed' : 'voteFailed';
    S.record.push({ round: S.round, present: S.present, quorum: S.quorum,
      yes: S.yes, no: S.no, passed, notice });
    S.good += Number(passed);
    S.bad += Number(!passed);
    S.reward = passed ? .25 : -.25;
    if (S.round < phases.length - 1) {
      const next = S.round + 1;
      enter(S, next);
      if (next === 1 && S.pledge === 'witness') notice = 'witnessArrives';
      else if (next === 2 && S.pledge === 'witness' && passed) notice = 'witnessReturn';
      else if (next === 2 && S.pledge === 'escort') notice = 'escortReturn';
    } else {
      S.outcome = passed ? 'won' : 'lost';
      S.mode = 'end';
      S.reward = passed ? 1 : -1;
    }
    return { notice, ok: passed };
  }

  function apply(S, action) {
    let notice;
    let ok = true;
    S.reward = 0;
    switch (S.mode) {
      case 'read':
        S.mode = 'pledge';
        notice = 'opened';
        break;
      case 'pledge':
        S.mode = 'debate';
        S.pledge = action.id === 'wait' ? 'none' : action.id;
        notice = { witness: 'pledgedWitness', escort: 'pledgedEscort', none: 'pledgedNone' }[S.pledge];
        break;
      case 'debate': {
        ok = action.id === replies[S.intent];
        if (ok) S.yes++;
        else if (config.tiers[S.tier].wrongVotesNo) S.no++;
        S.rebuttal++;
        finishDebate(S);
        S.reward = ok ? .08 : -.04;
        notice = ok ? 'answered' : 'unanswered';
        if (S.mode === 'vote' && S.round === 2) notice = 'bell';
        break;
      }
      case 'vote':
        if (action.id === 'recall') {
          S.present += S.pledge === 'escort' ? 2 : 1;
          S.reward = .1;
          notice = S.pledge === 'escort' ? 'escorted' : 'recalled';
        } else ({ notice, ok } = recordVote(S));
        break;
    }
    result(S, action.id, notice, ok);
    if (!ok) S.lastFailure = S.mode === 'end' && notice === 'voteFailed' ? 'storyLoss' : notice;
  }

  function observe(S) {
    return {
      round: S.round, mode: S.mode, intent: S.intent, pledge: S.pledge, yes: S.yes, no: S.no,
      present: S.present, quorum: S.quorum, rebuttal: S.rebuttal, good: S.good, bad: S.bad,
      target: S.target, record: clone(S.record),
    };
  }

  function tagsFor(S, action) {
    if (S.mode === 'debate' && replies.includes(action.id)) {
      return [action.id === replies[S.intent] ? 'K4:follow' : 'K4:violate'];
    }
    if (S.mode !== 'vote' || S.round !== 2) return [];
    if (action.id === 'recall') return ['K1:follow'];
    if (action.id === 'vote' || action.id === 'wait') return [S.present < S.quorum ? 'K1:violate' : 'K1:follow'];
    return [];
  }

  register({
    start(S, random) { return start({ ...S, target: 3 }, random); },
    actions, apply, observe, tags: tagsFor,
    phase: (S) => phases[S.round],
    status: (S) => S.outcome,
    progress: (S) => cap((S.round + (S.mode === 'vote' ? (S.present < S.quorum ? .75 : .95) :
      S.mode === 'debate' ? .1 + .6 * S.rebuttal / config.beats : .02) + .035 * S.yes - .012 * S.no) / 3.5, 1),
    verify(S) {
      const final = S.record.at(-1);
      const success = S.record.length === phases.length && final.present >= final.quorum &&
        wins(config.ballots[2], final.yes, final.no, final.present);
      return { success, outcome: success ? 'won' : 'lost', score: S.good,
        metrics: { passed: S.good, failed: S.bad, finalYes: final?.yes ?? 0, finalPresent: final?.present ?? 0 } };
    },
    reward: (S) => S.reward,
    counterfactual(S) {
      const other = clone(S);
      other._rng ^= 311;
      for (const chapter of other.future.slice(S.round + 1)) {
        chapter.intents = chapter.intents.map((intent) => (intent + 1) % 3);
      }
      const unseen = other.future[S.round].intents;
      for (let i = S.rebuttal + 1; i < unseen.length; i++) unseen[i] = (unseen[i] + 1) % 3;
      return [other];
    },
  });
