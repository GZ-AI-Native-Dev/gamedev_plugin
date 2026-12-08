export const seats = ['player', 'rival'];

export function worldEvents(before, after, seat) {
  return after.events.map((event) => {
    if (event.kind === 'register') return { ...event, day: before.day };
    const store = after.shops[seat];
    return {
      ...event, day: before.day,
      value: event.kind === 'price' ? store.price : store.fresh - before.shops[seat].fresh,
    };
  });
}

export function marketView(state, legal, events, outcomes, history) {
  const shops = Object.fromEntries(seats.filter((seat) => state.shops[seat]).map((seat) => {
    const { fresh, aged, price, cash } = state.shops[seat];
    return [seat, { fresh, aged, price, ...(seat === 'player' ? { cash } : {}) }];
  }));
  let recap = [];
  if (outcomes) {
    const champion = seats.find((seat) => outcomes[seat]?.success);
    const register = history.filter((event) => event.seat === champion && event.kind === 'register')
      .sort((a, b) => b.revenue - a.revenue)[0];
    if (register) recap = history.filter((event) => event.seat === champion && event.day === register.day);
  }
  const day = Math.min(state.day, state.days);
  return { day, days: state.days, weather: state.weather[day - 1], revision: state.turn,
    active: outcomes ? null : state.active, shops, legal, events, outcomes, recap };
}
