  const gather = ['wood', 'fiber', 'haul'];
  const moves = [...gather, 'screen', 'mat', 'stoke'].map((id) => ({ id, type: id }));
  const beats = ['opening', 'crosswind', 'deep-freeze'];

  function forecast(random, day) {
    return {
      wind: config.wind[day] + Math.floor(random() * 2),
      ground: config.ground[day] + Math.floor(random() * 2),
      side: day === 0 ? 0 : Number(random() < .5),
      supply: config.supply[day].map((amount, i) => amount + Number(i < 2 && random() < .5)),
    };
  }

  function exposure(S) {
    const { wind, ground, side } = S.weather;
    const draft = S.screen === side ? Math.max(1, wind - config.shield) : wind;
    const floor = S.mat ? Math.max(1, ground - config.insulation) : ground;
    const heat = S.reserve + S.fuel * config.heat;
    return { draft, floor, heat, margin: heat - draft - floor };
  }

  function beginDay(S, weather) {
    S.time = S.round === 0 ? config.prep : config.limits[S.tier];
    S.weather = weather;
    S.pressure = (weather.wind + weather.ground) / 32;
    S.supply = [...weather.supply];
    S.fuel = 0;
    return S;
  }

  function finishDay(S, action) {
    const { draft, floor, margin } = exposure(S);
    const warm = margin >= 0;
    S.nights.push({ draft, floor, margin });
    S.good += Number(warm);
    S.bad += Number(!warm);
    S.round++;
    const reason = draft >= floor ? 'lostToWind' : 'lostToGround';
    result(S, action, warm ? 'held' : reason, warm);
    if (!warm) S.lastFailure = reason;
    if (S.round < config.rounds) beginDay(S, S.future.shift());
  }

  register({
    start(S, random) {
      const future = Array.from({ length: config.rounds - 1 }, (_, i) => forecast(random, i + 1));
      const opening = forecast(random, 0);
      let prior = opening;
      for (const weather of future) {
        // The per-day jitter can land on the previous night's combined load.
        // Lift the tied forecast within its existing range.
        if (weather.wind + weather.ground === prior.wind + prior.ground) weather.ground++;
        prior = weather;
      }
      return beginDay({
        ...S, future, wood: 0, fiber: 0, screen: -1, mat: false, fuel: 0, nights: [],
        target: config.targets[S.tier], reserve: config.reserve[S.tier],
      }, opening);
    },
    alternate(weather) {
      return { ...weather, side: 1 - weather.side, ground: weather.ground + 1 };
    },
    actions(S) {
      const legal = [
        S.supply[0] > 0 && S.wood < config.capacity,
        S.supply[1] > 0 && S.fiber < config.capacity,
        S.supply[2] > 0 && S.time >= 2 && (S.wood < config.capacity || S.fiber < config.capacity),
        S.screen !== S.weather.side && (S.screen >= 0 || S.wood >= config.screenCost),
        !S.mat && S.fiber >= config.matCost,
        S.wood > 0 && S.fuel < config.maxFuel,
      ];
      return [...moves.filter((_, i) => legal[i]), wait];
    },
    tags(S, action) {
      if (action.id === 'screen' || action.id === 'mat' || action.id === 'stoke') return tags(true);
      if (action.id === 'wait' && exposure(S).margin < 0) return tags(false);
      return [];
    },
    phase(S) { return beats[Math.min(Math.floor(S.round / 2), beats.length - 1)]; },
    advantage(S) {
      // A protected camp and spare materials are worth carrying into the next day.
      // Leave room for the next resolved night to outrank any unfinished day.
      const { margin } = exposure(S);
      return Math.min(.94, cap((margin + 24) * .021, .65)
        + (S.screen >= 0 ? .11 : 0) + (S.mat ? .10 : 0)
        + .025 * S.wood + (!S.mat ? .024 : .004) * S.fiber + .002 * S.time);
    },
    observe(S) {
      const { round, good, bad, target, time, wood, fiber, screen, mat, fuel, reserve, weather, supply } = S;
      return {
        round, good, bad, target, time, wood, fiber, screen, mat, fuel, reserve,
        wind: weather.wind, ground: weather.ground, side: weather.side, supply: [...supply],
        ...exposure(S),
      };
    },
    apply(S, { id }) {
      const source = gather.indexOf(id);
      if (source >= 0) {
        S.supply[source]--;
        S.wood = cap(S.wood + config.yield[source][0], config.capacity);
        S.fiber = cap(S.fiber + config.yield[source][1], config.capacity);
      } else if (id === 'screen') {
        if (S.screen < 0) S.wood -= config.screenCost;
        S.screen = S.weather.side;
      } else if (id === 'mat') {
        S.fiber -= config.matCost;
        S.mat = true;
      } else if (id === 'stoke') {
        S.wood--;
        S.fuel++;
      }
      S.time -= id === 'haul' ? 2 : 1;
      result(S, id, id === 'wait' ? '' : id + 'Done', true);
      if (S.time === 0) finishDay(S, id);
    },
  });
