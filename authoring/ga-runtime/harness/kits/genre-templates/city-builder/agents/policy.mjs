const width = 24;
const copy = (value) => JSON.parse(JSON.stringify(value));

function forecast(def, state) {
  // The policy has the same surveyed terrain and weather envelope as the player.
  // These are cautious scenario assumptions. Permit order and rain draws are private.
  return {
    ...copy(state),
    _order: state.lots.flatMap(({ opened }, i) => opened ? [] : [i]),
    _storms: def.config.rain.slice(state.round + 1).map(([, high]) => high),
  };
}

function settleOptions(def, state, first) {
  return def.actions(state).flatMap((action) => {
    const next = copy(state);
    def.apply(next, action);
    const choice = first ?? action.id;
    return action.id === 'wait' ? [{ next, choice }] : settleOptions(def, next, choice);
  });
}

function value(def, S) {
  const status = def.status(S);
  if (status !== 'playing') {
    return (status === 'won' ? 1000 : 0) + S.good * 5 - S.lostTotal + S.cash * .3;
  }
  return def.progress(S) * 30 + S.good - S.bad * 1.8 + S.cash * .32 - S.lostTotal;
}

export function chooseAction(def, { observation, legal }) {
  if (legal.length === 1) return legal[0].id;
  let beam = [{ next: forecast(def, observation) }];
  while (beam[0].next.round < def.config.rounds) {
    const candidates = beam.flatMap(({ next, choice }) => settleOptions(def, next, choice));
    // Equivalent land use and populations have the same future options and cash flow.
    const seen = new Set();
    beam = candidates.map((entry) => ({ ...entry, score: value(def, entry.next) }))
      .sort((a, b) => b.score - a.score)
      .filter(({ next }) => {
        const key = JSON.stringify([next.cash, next.lostTotal, next.lots.map(({ road, use, people }) => [road, use, people])]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, width);
  }
  return beam[0].choice;
}
