  const stations = [0, 1, 2].map((id) => ({ id: 'station-' + id, type: 'station-' + id }));
  const matches = (S, id) => id === 'station-' + S.queue[S.guest][S.part];
  const nextTicket = (random) => clone(config.recipes[Math.floor(random() * config.recipes.length)]);

  register({
    start(S, random) {
      const queue = clone(config.recipes.slice(0, 3));
      const future = Array.from({ length: config.rounds - 1 }, () =>
        Array.from({ length: 3 }, () => nextTicket(random)));
      return { ...S, queue, future, guest: 0, part: 0, time: config.limits[S.tier],
        target: config.targets[S.tier], served: 0 };
    },
    alternate(round) { return round.map(([first, second]) => [(first + 1) % 3, (second + 1) % 3]); },
    actions: () => [...stations, wait],
    tags(S, a) { return a.id === wait.id ? [] : tags(matches(S, a.id)); },
    phase(S) { return S.round === 0 ? 'opening' : S.round < 4 ? 'rush' : 'closing'; },
    advantage(S) { return S.part * .36 + S.time * .012; },
    observe(S) {
      return { round: S.round, good: S.good, bad: S.bad, target: S.target, time: S.time,
        guest: S.guest, part: S.part, queue: clone(S.queue) };
    },
    apply(S, a) {
      const right = matches(S, a.id);
      const station = Number(a.id.at(-1));
      S.time -= a.id === wait.id || !right ? config.rework : config.stationCost[station];
      result(S, a.id, a.id === wait.id ? 'timeSpent' : right ? 'workDone' : 'wrongStation', right);
      if (right) {
        S.part++;
        if (S.part === 2) {
          S.part = 0;
          S.guest++;
          S.good++;
          S.served++;
          result(S, a.id, 'ticketDone', true);
        }
      }
      if (S.guest === S.queue.length || S.time <= 0) {
        const missed = S.queue.length - S.guest;
        S.bad += missed;
        S.round++;
        if (missed) result(S, a.id, 'roundLate', false);
        if (S.future.length) {
          S.queue = S.future.shift();
          S.guest = 0;
          S.part = 0;
          S.time = config.limits[S.tier] - Math.min(2, Math.floor(S.round / 3)) * config.rushCost;
        }
      }
    },
  });
