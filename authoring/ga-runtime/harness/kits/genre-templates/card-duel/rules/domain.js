  const seats = ['player', 'rival'];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const benchFor = (S, seat = seats[S.active]) => S.benches[seats.indexOf(seat)];
  const handFor = (bench) => bench.hand.map((id) => config.parts[id] ?? null);
  const cardId = (slot) => 'card-' + slot;
  const phaseIndex = (round) => round === 0 ? 0 : round < config.rounds - 2 ? 1 : 2;
  const bandsFor = (S) => config.bands.map((band) => band * (1 - S.pressure));
  const lock = { id: 'lock', type: 'lock', idle: true };

  function shuffle(cards, random) {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  function makeBench(seat, random) {
    const hand = [...config.opening[seat]];
    const deck = [...config.deck];
    for (const id of hand) deck.splice(deck.indexOf(id), 1);
    return {
      hand, deck: shuffle(deck, random), discard: [], score: 0, error: 0, work: config.work,
      reading: config.heats[0].base, parts: [], locked: false,
    };
  }

  function start(tier, random) {
    const series = [config.heats[0], ...shuffle(config.heats.slice(1), random).slice(0, config.rounds - 1)];
    return {
      round: 0, active: 0, pressure: 0, quota: config.tiers[tier], series,
      benches: [makeBench(0, random), makeBench(1, random)], record: [], events: [],
      delta: [0, 0], last: null,
    };
  }

  function refill(bench, base, tools) {
    while (bench.hand.length < config.handSize) bench.hand.push(-1);
    for (let slot = 0; slot < bench.hand.length; slot++) {
      if (bench.hand[slot] !== -1) continue;
      if (!bench.deck.length) {
        bench.deck = shuffle(bench.discard, tools.rand);
        bench.discard = [];
      }
      bench.hand[slot] = bench.deck.pop() ?? -1;
    }
    bench.reading = base;
    bench.work = config.work;
    bench.parts = [];
    bench.locked = false;
  }

  function outcome(S, seat) {
    if (S.round < config.rounds) return 'playing';
    const i = seats.indexOf(seat);
    const own = S.benches[i].score;
    const other = S.benches[1 - i].score;
    if (Math.max(own, other) < S.quota) return 'draw';
    if (own !== other) return own > other ? 'won' : 'lost';
    const errorGap = S.benches[1 - i].error - S.benches[i].error;
    if (Math.abs(errorGap) <= 1e-9) return 'draw';
    return errorGap > 0 ? 'won' : 'lost';
  }

  function actions(S) {
    const bench = benchFor(S);
    return handFor(bench).flatMap((card, slot) => card && card.cost <= bench.work
      ? [{ id: cardId(slot), type: card.join }]
      : []).concat(lock);
  }

  function apply(S, action, tools) {
    const index = S.active;
    const bench = benchFor(S);
    const heat = S.series[S.round];
    S.delta = [0, 0];
    if (action.id !== lock.id) {
      const slot = Number(action.id.slice(-1));
      const id = bench.hand[slot];
      const card = config.parts[id];
      const from = bench.reading;
      bench.reading = connect(bench.reading, card);
      bench.work -= card.cost;
      bench.hand[slot] = -1;
      bench.discard.push(id);
      bench.parts.push(id);
      S.last = { kind: 'connect', seat: index, id, from, reading: bench.reading };
      S.events = [card.join];
      return;
    }
    const bands = bandsFor(S);
    const points = grade(bench.reading, heat.target, bands);
    bench.score += points;
    bench.error += Math.abs(bench.reading - heat.target);
    bench.locked = true;
    S.delta[index] = points;
    S.last = { kind: 'lock', seat: index, reading: bench.reading, points };
    S.events = ['reading-locked'];
    if (index === 0) {
      S.active = 1;
      return;
    }
    S.record.push({
      target: heat.target,
      readings: S.benches.map(({ reading }) => reading),
      points: S.benches.map(({ reading }) => grade(reading, heat.target, bands)),
      parts: S.benches.map(({ parts }) => parts),
    });
    S.round++;
    S.events.push('heat-scored');
    if (S.round < config.rounds) {
      S.active = 0;
      S.pressure = 1 - config.tolerance[phaseIndex(S.round)];
      S.benches.forEach((entry) => refill(entry, S.series[S.round].base, tools));
    }
  }

  function observe(S, seat = seats[S.active]) {
    const bench = benchFor(S, seat);
    const at = Math.min(S.round, config.rounds - 1);
    const { base, target } = S.series[at];
    return {
      heat: at + 1, base, target, nextTarget: S.series[at + 1]?.target ?? 0,
      quota: S.quota, bands: bandsFor(S), reading: bench.reading, work: bench.work,
      hand: [...bench.hand], draw: bench.deck.length, discard: [...bench.discard],
      scores: S.benches.map(({ score }) => score),
      errors: S.benches.map(({ error }) => error),
      readings: S.benches.map(({ reading }) => reading),
      installed: S.benches.map(({ parts }) => [...parts]),
      locked: S.benches.map(({ locked }) => locked),
    };
  }

  function tags(S, action) {
    const bench = benchFor(S);
    const { target } = S.series[S.round];
    const hand = handFor(bench);
    const bands = bandsFor(S);
    const best = line(bench.reading, hand, bench.work, target, bands).score;
    if (action.id === lock.id) return [grade(bench.reading, target, bands) === best ? 'K1:follow' : 'K1:violate'];
    const slot = Number(action.id.slice(-1));
    const card = hand[slot];
    const plan = line(connect(bench.reading, card), hand.with(slot, null), bench.work - card.cost, target, bands);
    return [plan.score === best ? 'K1:follow' : 'K1:violate'];
  }

  window.GAME_RULES = {
    config, connect, grade, bandsFor, init: (seed, tools) => start(config.browserTier, tools.rand),
    actions, apply, tags, status: (S) => outcome(S, 'player'),
    progress(S) {
      const player = S.benches[0];
      const potential = player.locked ? 0 : grade(player.reading, S.series[S.round].target, bandsFor(S));
      return Math.min(1, (player.score + potential) / (config.rounds * config.bands.length));
    },
    phase: (S) => ['opening', 'heats', 'final'][phaseIndex(S.round)],
    env: {
      active: (S) => seats[S.active],
      observe,
      task({ difficulty }, random) {
        return { tier: difficulty, salt: 1 + Math.floor(random() * 0xffff) };
      },
      setup(S, task) {
        // Give task setup its own seeded stream, independent of the kernel's draw stream.
        let word = (S.seed ^ Math.imul(task.spec.salt, 0x9e3779b1)) >>> 0;
        const random = () => {
          word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
          return word / 4294967296;
        };
        Object.assign(S, start(task.spec.tier, random));
      },
      seatStatus: outcome,
      reward(S, seat) {
        const terminal = { won: 1, lost: -1, draw: 0, playing: 0 }[outcome(S, seat)];
        return S.delta[seats.indexOf(seat)] / config.bands.length + terminal;
      },
      verify(S, seat) {
        const score = benchFor(S, seat).score;
        return {
          success: outcome(S, seat) === 'won', outcome: outcome(S, seat), score,
          metrics: { totalError: benchFor(S, seat).error, opponent: S.benches[1 - seats.indexOf(seat)].score, qualifying: S.quota, heats: S.record.length },
        };
      },
      counterfactual(S) {
        const reorder = clone(S);
        reorder.series = [...S.series.slice(0, S.round + 2), ...S.series.slice(S.round + 2).reverse()];
        reorder.benches.forEach((bench) => bench.deck.reverse());
        reorder._rng = (S._rng ^ 0x117) >>> 0;
        return [reorder, ...seats.flatMap((seat) => {
          const alternate = clone(S);
          const bench = benchFor(alternate, seat);
          const slot = bench.hand.findIndex((id) => id >= 0);
          const hidden = bench.deck.findIndex((id) => id !== bench.hand[slot]);
          if (slot === -1 || hidden === -1) return [];
          [bench.hand[slot], bench.deck[hidden]] = [bench.deck[hidden], bench.hand[slot]];
          return [{ state: alternate, privateTo: seats.filter((id) => id !== seat) }];
        })];
      },
    },
  };
