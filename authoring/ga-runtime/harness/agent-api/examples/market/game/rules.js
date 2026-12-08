// Corner Market: receive crates, set the shelf price, then work the till.
(() => {
  const DAYS = 14, START_CASH = 180, COST = 5;
  const rents = [10, 17, 23, 29, 35, 41, 49];
  const prices = [8, 11, 14];
  const ids = ['player', 'rival'];
  const commands = {
    'crate-half': { id: 'crate-half', label: '6 units', at: 'dock-small', units: 6 },
    'crate-full': { id: 'crate-full', label: '12 units', at: 'dock-large', units: 12 },
    discount: { id: 'discount', label: '$8', at: 'sale-tag', price: 8 },
    premium: { id: 'premium', label: '$14', at: 'premium-tag', price: 14 },
    open: { id: 'open', label: 'Open tills', at: 'register', idle: true },
  };
  const shop = () => ({
    cash: START_CASH, fresh: 0, aged: 0, price: 11, ordered: false, priced: false,
    sales: 0, waste: 0, revenue: 0, restock: 0, reward: 0, unitsSold: 0, unitsWasted: 0,
  });
  const weekday = (s) => (s.day - 1 + s.weekStart) % 7;
  const weather = (s) => s.weather[s.day - 1] ?? s.weather.at(-1);
  const forecast = (s) => 8 + (weekday(s) >= 5 ? 4 : 0) - (weather(s) === 'rain' ? 3 : 0);
  const profit = (store) => store.cash - START_CASH;
  const current = (s) => s.shops[s.active];
  const insolvent = (s) => !s.shops.rival && s.shops.player.cash < 0;
  const terminal = (s) => s.day > DAYS || insolvent(s);
  const score = (s, seat) => profit(s.shops[seat]);

  function actions(s) {
    const store = current(s);
    const available = [];
    if (!store.ordered && !store.priced) {
      if (store.cash >= 6 * COST) available.push(commands['crate-half']);
      if (store.cash >= 12 * COST) available.push(commands['crate-full']);
    }
    if (store.ordered && !store.priced) available.push(commands.discount, commands.premium);
    return [...available, commands.open];
  }

  function settle(s) {
    const events = [];
    for (const [seat, store] of Object.entries(s.shops)) {
      const other = s.shops[seat === 'player' ? 'rival' : 'player'];
      const competition = other ? Math.sign(other.price - store.price) * 2 : 0;
      const demand = Math.max(0, forecast(s) + s.shocks[s.day - 1] + (11 - store.price) + competition);
      const sold = Math.min(store.aged + store.fresh, demand);
      const fromAged = Math.min(store.aged, sold);
      store.waste = store.aged - fromAged;
      store.aged = store.fresh - (sold - fromAged);
      store.fresh = 0;
      store.sales = sold;
      store.unitsSold += sold;
      store.unitsWasted += store.waste;
      store.revenue = sold * store.price;
      store.reward = store.revenue - s.rent;
      store.cash += store.reward;
      events.push({ kind: 'register', seat, revenue: store.revenue, waste: store.waste, at: 'register' });
    }
    // Both tills settle against the committed prices before either store's prices reset.
    for (const store of Object.values(s.shops)) {
      store.ordered = false;
      store.priced = false;
      store.price = prices[1];
    }
    s.day++;
    s.active = 'player';
    return events;
  }

  function apply(s, action) {
    for (const store of Object.values(s.shops)) store.reward = 0;
    const store = current(s);
    if (action.units) {
      store.restock = action.units * COST;
      store.cash -= store.restock;
      store.reward = -store.restock;
      store.fresh += action.units;
      store.ordered = true;
      s.events = [{ kind: 'delivery', seat: s.active, at: action.at }];
    } else if (action.price) {
      store.price = action.price;
      store.priced = true;
      s.events = [{ kind: 'price', seat: s.active, at: action.at }];
    } else if (s.shops.rival && s.active === 'player') {
      s.active = 'rival';
      s.events = [];
    } else {
      s.events = settle(s);
    }
  }

  function expectedValue(s, store, price, units = 0) {
    const fresh = store.fresh + units;
    return [-3, -2, -1, 0, 1, 2, 3].reduce((sum, shock) => {
      const demand = Math.max(0, forecast(s) + 11 - price + shock);
      const sold = Math.min(store.aged + fresh, demand);
      const carry = Math.max(0, fresh - Math.max(0, sold - store.aged));
      return sum + (sold * price + (s.day < DAYS ? carry * 4 : 0)) / 7;
    }, 0);
  }

  function orderValue(s, store, units) {
    return Math.max(...prices.map((price) => expectedValue(s, store, price, units))) - units * COST;
  }

  function verify(s, seat) {
    const own = score(s, seat);
    const other = s.shops[seat === 'player' ? 'rival' : 'player'];
    const margin = other ? own - profit(other) : own - s.target;
    return { metrics: { expired: s.shops[seat].unitsWasted }, success: other ? margin > 0 : margin >= 0, score: own,
      outcome: other && margin === 0 ? 'draw' : margin >= 0 ? 'won' : 'lost' };
  }

  window.GAME_RULES = {
    init(_seed, t) {
      return {
        day: 1, days: DAYS, rent: rents[3], target: 130, weekStart: t.int(0, 6),
        weather: Array.from({ length: DAYS }, () => t.chance(0.35) ? 'rain' : 'fair'),
        shocks: Array.from({ length: DAYS }, () => t.int(-3, 3)),
        active: 'player', shops: { player: shop() }, events: [],
      };
    },
    actions,
    apply,
    status: (s) => terminal(s) ? (verify(s, 'player').success ? 'won' : 'lost') : 'playing',
    progress(s) {
      const store = s.shops.player;
      const inventory = store.ordered && !store.priced
        ? orderValue(s, store, 0)
        : expectedValue(s, store, store.price);
      return (score(s, 'player') + inventory + 150) / 620 + (s.day - 1) / DAYS * 0.15;
    },
    phase: (s) => s.day <= 2 ? 'delivery' : s.day <= 9 ? 'turnover' : 'weekend',
    tags(s, action) {
      const store = current(s);
      if (action.units) {
        const small = orderValue(s, store, 6);
        const large = orderValue(s, store, 12);
        if (action.units === 12 && small > large + 3) return ['K1:violate'];
        if (action.units === 6 && small > large + 3) return ['K1:follow'];
        if (action.units === 12 && large > small + 3) return ['K1:follow'];
        return [];
      }
      if (store.ordered && !store.priced) {
        const price = action.price ?? store.price;
        const expected = expectedValue(s, store, price);
        const best = orderValue(s, store, 0);
        if (expected < best - 3) return ['K2:violate'];
        if (expected >= best - 1) return ['K2:follow'];
      }
      return [];
    },
    env: {
      seats: (s) => ids.filter((id) => Object.hasOwn(s.shops, id)),
      active: (s) => s.active,
      observe(s, seat) {
        const store = s.shops[seat];
        return {
          day: Math.min(s.day, DAYS), days: DAYS, weekday: weekday(s), weather: weather(s),
          forecast: forecast(s), cash: store.cash, fresh: store.fresh, aged: store.aged,
          price: store.price, sales: store.sales, waste: store.waste, rent: s.rent,
          target: s.target, rival: Boolean(s.shops.rival),
        };
      },
      reward: (s, seat) => s.shops[seat].reward,
      task(task, random) {
        return {
          rent: rents[task.difficulty],
          target: 130,
          weekStart: Math.floor(random() * 7),
          rival: task.scenario === 'rival',
        };
      },
      setup(s, { spec }) {
        s.rent = spec.rent;
        s.target = spec.target;
        s.weekStart = spec.weekStart;
        if (spec.rival) s.shops.rival = shop();
      },
      verify,
      counterfactual(s) {
        const variants = [
          { ...s, _rng: (s._rng + 1234567) >>> 0 },
          { ...s, seed: (s.seed ^ 561) >>> 0 },
          { ...s, shocks: s.shocks.map((shock) => shock + 1) },
        ];
        if (s.day < DAYS) variants.push({
          ...s, weather: s.weather.map((value, day) => day < s.day ? value : value === 'rain' ? 'fair' : 'rain'),
        });
        if (s.shops.rival && !terminal(s)) {
          for (const seat of ids) {
            const opponent = ids.find((id) => id !== seat);
            const privateState = JSON.parse(JSON.stringify(s));
            privateState.shops[opponent].fresh += 17;
            privateState.shops[opponent].cash += 42;
            privateState.shops[opponent].price = s.shops[opponent].price === 14 ? 8 : 14;
            variants.push({ state: privateState, privateTo: [seat] });
          }
        }
        return variants;
      },
    },
  };
})();
