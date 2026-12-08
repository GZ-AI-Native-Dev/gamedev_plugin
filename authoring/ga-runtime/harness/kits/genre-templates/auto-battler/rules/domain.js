  const idle = { id: 'wait', type: 'wait', idle: true };
  const move = (type, index) => ({ id: index === undefined ? type : type + '-' + index, type });
  const pressure = (card) => 1 - card.ticks / config.clock[0];
  const status = (S) => S.round < config.rounds ? 'playing' : S.good >= S.target ? 'won' : 'lost';

  function cardFor(round, tier, random) {
    const band = Math.floor(round / 2);
    const choose = (values) => values[Math.floor(random() * values.length)];
    const load = round === 0 ? config.opening : choose(config.loads);
    const jobs = Array.from({ length: config.batch[band] }, (_, i) => load.map((work, slot) =>
      round === 0 ? work : Math.max(1, work + choose(config.variance[band]) + Number(i % 3 === slot))));
    const market = round === 0 ? config.openingMarket : [0, 1, 2, reserve];
    return {
      jobs, market, budget: config.budget[band],
      bays: config.bays[band], ticks: config.clock[band],
      rival: round === 0 ? config.rivals[0] : choose(config.rivals),
      delay: config.headStart[tier][band],
    };
  }

  function freshCard(S, card) {
    Object.assign(S, {
      card, cash: card.budget, line: [empty, empty, empty], pick: empty,
      mode: 'hire', pressure: pressure(card), race: null, review: false,
    });
  }

  function start(tier, random) {
    const schedule = Array.from({ length: config.rounds }, (_, round) => cardFor(round, tier, random));
    const S = {
      round: 0, good: 0, bad: 0, ties: 0, delivered: 0, rivalDelivered: 0,
      target: config.targets[tier], future: schedule.slice(1), history: [], notice: '', events: [],
      ok: false, reward: 0, lastFailure: '',
    };
    freshCard(S, schedule[0]);
    return S;
  }

  function actions(S) {
    let choices;
    if (S.mode === 'hire') choices = offers(S).map((crew) => move('hire', crew));
    else if (S.mode === 'place') choices = slots.filter((slot) => S.line[slot] === empty).map((slot) => move('place', slot));
    else choices = [move(S.mode === 'ready' ? 'release' : 'next')];
    return [...choices, idle];
  }

  function tag(S, action) {
    if (action.type !== 'place' || S.line.every((crew) => crew === empty) && S.round === 0) return [];
    // A placement violates the rule only if it gives up achievable throughput.
    // A timing-only difference is left neutral.
    const best = bestLine(S).count;
    const actual = actionScore(S, action).count;
    return [actual < best ? 'K1:violate' : 'K1:follow'];
  }

  function apply(S, action) {
    const index = Number(action.id.at(-1));
    S.reward = 0;
    S.ok = true;
    if (S.mode === 'hire') {
      S.pick = action.idle ? reserve : index;
      S.cash -= config.crew[S.pick].cost;
      S.mode = 'place';
      S.notice = 'hired';
    } else if (S.mode === 'place') {
      const slot = action.idle ? S.line.indexOf(empty) : index;
      S.line[slot] = action.idle ? reserve : S.pick;
      S.pick = empty;
      S.mode = S.line.includes(empty) ? 'hire' : 'ready';
      S.notice = 'placed';
    } else if (S.mode === 'ready') {
      const player = simulate(S.card, S.line, 0, true);
      const rival = simulate(S.card, S.card.rival, S.card.delay, true);
      const diff = compare(player, rival);
      S.ok = diff > 0;
      S.notice = diff > 0 ? 'heatWon' : diff < 0 ? 'heatLost' : 'heatTied';
      if (!S.ok) S.lastFailure = diff < 0 ? 'rivalAhead' : 'tieHeld';
      S.good += Number(diff > 0);
      S.bad += Number(diff <= 0);
      S.ties += Number(diff === 0);
      S.delivered += player.count;
      S.rivalDelivered += rival.count;
      S.history.push(Math.sign(diff));
      S.reward = Math.sign(diff) * 0.15;
      S.race = { player, rival };
      S.review = true;
      S.mode = 'review';
    } else {
      S.round++;
      S.notice = '';
      if (S.future.length) freshCard(S, S.future.shift());
      else S.reward = status(S) === 'won' ? 1 : -1;
    }
    S.events = S.notice ? [S.notice] : [];
  }

  function observe(S) {
    return clone({
      round: S.round, good: S.good, bad: S.bad, target: S.target,
      cash: S.cash, mode: S.mode, line: S.line, pick: S.pick,
      card: S.card, history: S.history,
    });
  }

  function progress(S) {
    // Keep the round's delivery score comparable as the crew takes shape.
    const planned = S.race?.player ?? bestLine(S);
    const loads = planned.count / S.card.jobs.length;
    const time = planned.count ? 1 - planned.time / (planned.count * S.card.ticks) : 0;
    return (S.good + .42 * S.round + .23 * loads + .03 * time) / (config.rounds * 1.42 + 1);
  }

  window.GAME_RULES = {
    config, status, actions, apply, tags: tag, progress, observe, simulate, informed,
    init(_seed, tools) { return start(config.browserTier, tools.rand); },
    phase(S) { return S.round < 2 ? 'opening' : S.round < 4 ? 'rush' : 'closing'; },
    env: {
      observe,
      task({ difficulty }, random) {
        return { tier: difficulty, draw: 1 + Math.floor(random() * 0xffffffff) };
      },
      setup(S, { spec }) {
        let word = spec.draw >>> 0;
        Object.assign(S, start(spec.tier, () => {
          word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
          return word / 4294967296;
        }));
      },
      reward: (S) => S.reward,
      verify(S) {
        const outcome = status(S);
        return {
          success: outcome === 'won', outcome, score: S.good,
          metrics: { heats: S.round, wins: S.good, ties: S.ties, target: S.target, delivered: S.delivered, rivalDelivered: S.rivalDelivered },
        };
      },
      counterfactual(S) {
        const alternate = clone(S);
        alternate._rng = (S._rng ^ 311) >>> 0;
        alternate.future.reverse();
        alternate.future.forEach((card) => { card.jobs = card.jobs.map((job) => job.toReversed()); });
        return [alternate];
      },
    },
  };
