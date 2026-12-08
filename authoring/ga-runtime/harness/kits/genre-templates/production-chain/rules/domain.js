  const move = (id, type = id) => ({ id, type });
  const feed = move('feed');
  const processors = [move('process-0', 'process'), move('process-1', 'process')];
  const buyers = [move('ship-0', 'ship'), move('ship-1', 'ship')];
  const pressBoost = move('press-boost');
  const dockBoost = move('dock-boost');
  const phaseNames = ['opening', 'cross-load', 'last-pickup'];
  const [firstShift, secondShift] = config.shifts;
  const shiftAt = (round) => round < firstShift ? 0 : round < firstShift + secondShift ? 1 : 2;
  const phase = (S) => phaseNames[shiftAt(S.round)];
  const sum = (values) => values[0] + values[1];

  function order(index, tier, random) {
    const { demand, rate, truck, price, swing } = config.orders[index];
    // The opening is fixed. Later buyers change which grade is in demand.
    const reverse = index > 0 && random() < 0.5;
    const orient = (pair) => reverse ? [...pair].reverse() : [...pair];
    return {
      remaining: orient(demand.map((n, i) => n + (index ? Math.floor(random() * (swing + 1)) + Number(i === 0 && tier === 2) : 0))),
      rates: orient(rate),
      trucks: orient(truck),
      prices: orient(price),
    };
  }

  // Pickup workload also accounts for the fraction requiring the other dock.
  // One gate serves both orders, so a second grade adds changeover pressure.
  function pressureAt(contract, ticks) {
    const total = sum(contract.remaining);
    const demandPerSlot = total / (ticks * Math.max(...contract.trucks));
    const otherGrade = Math.min(...contract.remaining) / Math.max(1, total);
    return Math.min(1, demandPerSlot * .65 + otherGrade * .35);
  }

  function start(S, random) {
    const contract = order(0, S.tier, random);
    return { ...S, ...contract, future: [order(1, S.tier, random), order(2, S.tier, random)],
      target: config.targets[S.tier], missFee: config.cost.miss[S.tier], previousProfit: 0, deadline: firstShift, pressure: pressureAt(contract, firstShift),
      feedOn: false, primed: false, press: -1, dock: -1, raw: 0, stock: [0, 0],
      extracted: 0, made: [0, 0], shipped: [0, 0], totalShipped: 0, revenue: 0, spent: 0, fees: 0,
      flow: { draw: 0, make: 0, send: 0, press: 'off', dock: 'off', feed: 'off' } };
  }

  function actions(S) {
    const list = [feed];
    if (S.primed) list.push(...processors.slice(0, shiftAt(S.round) === 0 ? 1 : 2).filter((_, i) => i !== S.press));
    if (S.press >= 0) list.push(...buyers.slice(0, shiftAt(S.round) === 0 ? 1 : 2).filter((_, i) => i !== S.dock));
    if (S.dock >= 0 && S.round >= 3) {
      list.push(pressBoost, dockBoost);
    }
    return [...list, wait];
  }

  // Material moves one stage per tick. Releasing downstream space first lets the
  // next station use it immediately while preventing a unit skipping a stage.
  function pulse(S, id) {
    const press = id.startsWith('process-') ? Number(id.at(-1)) : S.press;
    const dock = id.startsWith('ship-') ? Number(id.at(-1)) : S.dock;
    const feedOn = id === feed.id ? !S.feedOn : S.feedOn;
    const stock = [...S.stock];
    const remaining = [...S.remaining];
    const boostedPress = id === pressBoost.id;
    const boostedDock = id === dockBoost.id;
    const send = dock < 0 ? 0 : Math.min(stock[dock], remaining[dock], S.trucks[dock] + Number(boostedDock) * config.boost);
    if (dock >= 0) {
      stock[dock] -= send;
      remaining[dock] -= send;
    }
    const make = press < 0 ? 0 : Math.min(S.raw, config.stockCapacity - sum(stock), S.rates[press] + Number(boostedPress) * config.boost);
    if (press >= 0) stock[press] += make;
    const draw = feedOn ? Math.min(config.feedRate, config.rawCapacity - S.raw + make) : 0;
    const gross = send ? S.prices[dock] * send : 0;
    const cost = draw * config.cost.raw + make * config.cost.process +
      Number(boostedPress || boostedDock) * config.cost.boost +
      (Number(press !== S.press && S.press >= 0) + Number(dock !== S.dock && S.dock >= 0)) * config.cost.switch;
    return { feedOn, primed: S.primed || feedOn, press, dock, stock, remaining, raw: S.raw - make + draw, gross, cost,
      flow: { draw, make, send,
        press: press < 0 ? 'off' : make ? 'run' : S.raw ? 'full' : 'empty',
        dock: dock < 0 ? 'off' : send ? 'run' : remaining[dock] ? 'empty' : 'full',
        feed: !feedOn ? 'off' : draw ? 'run' : 'full' } };
  }

  function apply(S, action) {
    const { gross, cost, ...next } = pulse(S, action.id);
    Object.assign(S, next);
    const { flow, press, dock } = S;
    S.extracted += flow.draw;
    if (flow.make) S.made[press] += flow.make;
    if (flow.send) S.shipped[dock] += flow.send;
    S.totalShipped += flow.send;
    S.revenue += gross;
    S.spent += cost;
    const firstDelivery = flow.send > 0 && sum(S.shipped) === flow.send;
    let notice = firstDelivery ? 'firstDelivery' : flow.send ? 'shipped'
      : S.round < 3 && action.id === 'feed' && S.feedOn ? 'feederOn'
      : action.id.startsWith('process-') ? 'pressLinked'
      : action.id.startsWith('ship-') ? 'dockLinked'
      : flow.press === 'full' ? 'stockFull' : flow.press === 'empty' ? 'pressEmpty' : '';
    S.previousProfit = S.good;
    S.round++;
    if (S.round === S.deadline) {
      const missed = sum(S.remaining);
      S.bad += missed;
      S.fees += missed * S.missFee;
      if (S.round < config.rounds) {
        const shift = shiftAt(S.round);
        const contract = S.future.shift();
        const ticks = config.shifts[shift];
        Object.assign(S, contract, { deadline: S.deadline + ticks, pressure: pressureAt(contract, ticks) });
        notice = missed ? 'nextMissed' : 'nextClean';
      }
    }
    S.good = S.revenue - S.spent - S.fees;
    result(S, action.id, notice, notice !== 'stockFull' && notice !== 'pressEmpty' && notice !== 'nextMissed');
    S.events = [notice].filter(Boolean);
  }

  // A route that cannot fulfill an outstanding order ties up the same shared
  // buffer the other buyer needs. A packed unit for an active order is worth
  // more than both idle stock and a speculative future unit.
  function stockValue(S) {
    return S.stock.reduce((value, count, grade) => value + Math.min(count, S.remaining[grade]) *
      (S.prices[grade] + S.missFee) * 0.54 - Math.max(0, count - S.remaining[grade]) * 1.8, 0);
  }

  function routeValue(S) {
    return Number(S.feedOn) * 1.5 + (S.press >= 0 && S.remaining[S.press] ? 2.5 : 0) +
      (S.dock >= 0 && S.remaining[S.dock] ? 2.5 : 0);
  }

  function progress(S) {
    const estimate = S.good + stockValue(S) + Math.min(S.raw, sum(S.remaining)) * 0.65 + routeValue(S);
    // Offset gives search room to distinguish viable setups while margins are negative.
    return cap((estimate + 45) / (S.target + 55), 0.99);
  }

  function actionTags(S, action) {
    const id = action.id;
    if (id.startsWith('process-') || id.startsWith('ship-')) {
      const grade = Number(id.at(-1));
      if (sum(S.remaining) > 0) return tags(S.remaining[grade] > 0);
    }
    if (id === pressBoost.id || id === dockBoost.id) {
      const accelerated = pulse(S, id).flow;
      const baseline = pulse(S, wait.id).flow;
      const useful = id === dockBoost.id ? accelerated.send > baseline.send :
        S.press >= 0 && S.remaining[S.press] > S.stock[S.press] + baseline.make && accelerated.make > baseline.make;
      if (sum(S.remaining) > 0) return tags(useful);
    }
    return [];
  }

  function observe(S) {
    const { round, good, bad, target, missFee, pressure, feedOn, primed, press, dock, raw, stock, shipped, deadline,
      remaining, rates, trucks, prices, flow } = S;
    return { round, good, bad, target, missFee, pressure, feedOn, primed, press, dock, raw, stock, shipped, deadline,
      remaining, rates, trucks, prices, flow };
  }

  // Compare visible configurations over the next few ticks of this contract.
  // Candidate branches never read the RNG or order book for later contracts.
  function recommend(view) {
    const { observation, legal } = view;
    function search(S, available, depth) {
      let best = { value: -Infinity, id: null };
      for (const { id } of available) {
        const { gross, cost, ...next } = pulse(S, id);
        const T = { ...S, ...next, round: S.round + 1, good: S.good + gross - cost };
        const due = T.round === T.deadline;
        const value = due ? T.good - sum(T.remaining) * T.missFee :
          depth <= 1 ? T.good + stockValue(T) + Math.min(T.raw, sum(T.remaining)) * 0.62 + routeValue(T) :
            search(T, actions(T), depth - 1).value;
        if (value > best.value || (value === best.value && id === 'wait')) best = { value, id };
      }
      return best;
    }
    return search(observation, legal, 4).id;
  }

  register({ start, actions, apply, phase, advantage: () => 0, observe, tags: actionTags,
    alternate: (contract) => ({ ...contract, remaining: contract.remaining.map((n) => n + 1) }) });
  const def = window.GAME_RULES;
  def.progress = progress;
  def.recommend = recommend;
  def.env.reward = (S) => S.good - S.previousProfit;
  const verify = def.env.verify;
  def.env.verify = (S) => {
    const verdict = verify(S);
    return { ...verdict, metrics: { profit: S.good, shipped: sum(S.shipped), unfilled: S.bad,
      revenue: S.revenue, spent: S.spent, fees: S.fees } };
  };
