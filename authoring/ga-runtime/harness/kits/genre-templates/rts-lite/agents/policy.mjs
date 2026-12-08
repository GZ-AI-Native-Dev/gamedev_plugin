const BEAM_WIDTH = 64;

function economy(S) {
  return 1.8 * S.built.filter(Boolean).length + .22 * S.stock +
    (S.hauler.job === 'gather' ? .22 : 0);
}

function shortlistKey(S) {
  return JSON.stringify([S.stock, S.nearLeft, S.built, S.hauler,
    S.units.map(({ lane, eta }) => [lane, eta]), S.good, S.bad]);
}

export function chooseAction(rules, { observation, legal }) {
  const { config } = rules;
  if (observation.round === 0 && observation.time === config.windows[0] && legal.some(({ id }) => id === 'gather-0')) {
    return 'gather-0';
  }
  // Plan to the visible crest. Future water is unrevealed, so save materials
  // and infrastructure as secondary goals.
  const start = { ...observation, future: [], events: [] };
  let beam = [{ state: start, move: null, value: 0 }];
  for (let i = 0; i < observation.time; i++) {
    const next = new Map();
    for (const { state, move } of beam) {
      for (const a of rules.actions(state)) {
        const S = {
          ...state, units: state.units.map((unit) => ({ ...unit })), built: [...state.built],
          hauler: { ...state.hauler }, report: [...state.report],
        };
        rules.apply(S, a);
        const crest = S.round !== start.round;
        const value = crest
          ? 30 * (S.good - start.good) - S.report.at(-1).reduce((sum, row) => sum + row.spill, 0) + economy(S)
          : 9 * rules.progress(S) + economy(S);
        const key = shortlistKey(S);
        const previous = next.get(key);
        if (!previous || value > previous.value) next.set(key, { state: S, move: move ?? a.id, value });
      }
    }
    beam = [...next.values()].sort((a, b) => b.value - a.value).slice(0, BEAM_WIDTH);
  }
  return beam[0].move;
}
