  const plays = [0, 1, 2, 3].map((id) => ({ id: 'card-' + id, type: 'card-' + id }));
  const route = [0, 1].map((id) => ({ id: 'route-' + id, type: 'route-' + id }));
  const draft = [0, 1].map((id) => ({ id: 'draft-' + id, type: 'draft-' + id }));
  const energyMax = 2;
  const energyCost = (id) => id < 0 ? 0 : id % 2 === 0 ? 2 : 1;
  const resetDraw = (S) => {
    S.energy = energyMax;
    S.draw = config.beats * plays.length;
    S.discard = 0;
  };
  const current = (S) => S.encounter.intents[(S.beat + S.path) % 4];
  const ability = (S, id) => (Number(id.at(-1)) + S.encounter.hand + S.beat) % 4;
  const scoring = (S, id) => ability(S, id) === config.counters[current(S)];
  const encounter = (random) => ({
    intents: Array.from({ length: 4 }, () => Math.floor(random() * 4)),
    hand: Math.floor(random() * 4), hazard: Math.floor(random() * 2),
  });
  function finish(S) {
    const passed = S.enemy <= 0;
    S.good += Number(passed);
    S.bad += Number(!passed);
    S.round++;
    S.mode = 'reward';
    S.lastResult = passed;
    S.banked += S.path && passed ? 1 : 0;
    result(S, S.last, passed ? 'fightWon' : 'fightLost', passed);
  }
  function enter(S, path) {
    S.path = path;
    S.enemy = config.integrity + path + Math.floor(S.round / 3);
    S.hp = config.health[S.tier] + S.relic[1];
    S.beat = 0;
    resetDraw(S);
    S.mode = 'fight';
  }
  register({
    start(S, random) {
      return { ...S, mode: 'fight', path: 0, enemy: config.integrity, hp: config.health[S.tier], beat: 0,
        target: config.targets[S.tier], energy: energyMax, draw: config.beats * plays.length, discard: 0, relic: [0, 0], deck: [0, 0, 0, 0], banked: 0, lastResult: false,
        encounter: { intents: [0, 2, 1, 3], hand: 0, hazard: 0 },
        future: Array.from({ length: config.rounds - 1 }, () => encounter(random)) };
    },
    alternate(round) { return { intents: round.intents.map((value) => (value + 1) % 4), hand: round.hand, hazard: round.hazard }; },
    actions(S) {
      return S.mode === 'route' ? [...route, wait] : S.mode === 'reward' ? [...draft, wait] : [...(S.turn === 0 ? plays.slice(0, 3) : plays), wait];
    },
    tags(S, a) { return S.mode === 'fight' && a.id !== 'wait' ? tags(scoring(S, a.id)) : []; },
    phase(S) { return S.round === 0 ? 'opening' : S.round < 4 ? 'ascent' : 'finale'; },
    advantage(S) {
      if (S.mode !== 'fight') return S.relic[0] * .06 + S.relic[1] * .04;
      return (config.integrity + S.path + Math.floor(S.round / 3) - S.enemy) * .08 + S.hp * .014;
    },
    observe(S) {
      return { round: S.round, good: S.good, bad: S.bad, target: S.target, mode: S.mode,
        enemy: S.enemy, hp: S.hp, intent: current(S), beat: S.beat, path: S.path,
        hand: plays.map(({ id }) => ability(S, id)), deck: S.deck, relic: S.relic,
        hazard: S.encounter.hazard, banked: S.banked, energy: S.energy, draw: S.draw, discard: S.discard };
    },
    apply(S, a) {
      if (S.mode === 'reward') {
        const reward = a.id === 'wait' ? -1 : Number(a.id.at(-1));
        if (reward >= 0 && S.lastResult) {
          if (S.round % 2 === 0) S.relic[reward] = Math.min(2, S.relic[reward] + 1);
          else {
            const upgrade = (S.round + S.path + reward) % 4;
            S.deck[upgrade] = Math.min(2, S.deck[upgrade] + 1);
          }
        }
        S.encounter = S.future.shift();
        S.mode = 'route';
        result(S, a.id, 'rewardDone', true);
        return;
      }
      if (S.mode === 'route') {
        enter(S, a.id === 'route-1' ? 1 : 0);
        result(S, a.id, 'pathTaken', true);
        return;
      }
      const id = a.id === 'wait' ? -1 : ability(S, a.id);
      const count = S.turn === 0 ? 3 : 4;
      S.draw -= count;
      S.discard += count;
      S.energy -= energyCost(id);
      const right = id >= 0 && scoring(S, a.id);
      const near = id >= 0 && (id + config.nearDelta) % 4 === config.counters[current(S)];
      const strike = right ? config.strike + S.relic[0] + S.deck[id] : near ? 1 : 0;
      S.enemy = Math.max(0, S.enemy - strike);
      if (!right && S.enemy) S.hp = Math.max(0, S.hp - (near ? 1 : 2 + S.path * S.encounter.hazard + Number(S.path && !S.energy)));
      S.beat++;
      result(S, a.id, right ? 'countered' : 'hit', right);
      if (!S.enemy || !S.hp || S.beat >= config.beats) finish(S);
      else S.energy = energyMax;
    },
  });
