  const empty = -1;
  const reserve = 3;
  const slots = [0, 1, 2];
  const clone = (value) => JSON.parse(JSON.stringify(value));

  // Blocking before service: the receiving bay needs space at the start of a tick.
  // All posts read the same queue snapshot before simultaneous delivery.
  function simulate(card, line, delay = 0, replay = false) {
    const queue = [card.jobs.map((_, i) => i), [], []];
    const left = [0, 0, 0];
    const finished = [];
    const frames = [];
    const blockedTicks = [0, 0, 0];
    for (let tick = 1; tick <= card.ticks; tick++) {
      const blocked = [false, false, false];
      const moved = [empty, empty, empty];
      const work = slots.map((slot) => {
        const job = queue[slot][0];
        if (job === undefined || tick <= delay) return empty;
        if (slot < 2 && queue[slot + 1].length >= card.bays[slot]) {
          blocked[slot] = true;
          blockedTicks[slot]++;
          return empty;
        }
        const crew = config.crew[line[slot]];
        const demand = card.jobs[job][slot];
        left[slot] = Math.max(0, (left[slot] || demand) - crew.rate[slot]);
        return left[slot] === 0 ? job : empty;
      });
      // Drain all completed heads before enqueueing new arrivals, preserving FIFO.
      for (const slot of slots) {
        if (work[slot] !== empty) moved[slot] = queue[slot].shift();
      }
      for (const slot of slots) {
        if (moved[slot] === empty) continue;
        if (slot < 2) queue[slot + 1].push(moved[slot]);
        else finished.push(tick);
      }
      if (replay) frames.push({ queue: queue.map((list) => [...list]), blocked, moved, count: finished.length });
    }
    const time = finished.reduce((total, tick) => total + tick, 0);
    return { count: finished.length, time, blockedTicks, frames };
  }

  function compare(a, b) {
    return a.count - b.count || b.time - a.time;
  }

  function offers(S) {
    return S.card.market.filter((crew) => (crew === reserve || !S.line.includes(crew)) &&
      config.crew[crew].cost <= S.cash);
  }

  // Cache only public information. No RNG, backup cards, or rival decisions enter this search.
  const searchCache = new Map();
  function bestLine(S) {
    const cardKey = JSON.stringify(S.card);
    let cache = searchCache.get(cardKey);
    if (!cache) {
      if (searchCache.size === 64) searchCache.delete(searchCache.keys().next().value);
      cache = new Map();
      searchCache.set(cardKey, cache);
    }
    function finish(line, cash, pick) {
      const key = line.join('') + '/' + cash + '/' + pick;
      if (cache.has(key)) return cache.get(key);
      const slot = line.indexOf(empty);
      let score;
      if (slot === empty) {
        score = simulate(S.card, line);
      } else {
        const hires = pick === empty ? offers({ ...S, line, cash }) : [pick];
        for (const crew of hires) {
          const balance = pick === empty ? cash - config.crew[crew].cost : cash;
          // A selected hire may be sent to any empty post.
          for (const post of pick === empty ? [slot] : slots.filter((i) => line[i] === empty)) {
            const next = [...line];
            next[post] = crew;
            const candidate = finish(next, balance, empty);
            if (!score || compare(candidate, score) > 0) score = candidate;
          }
        }
      }
      cache.set(key, score);
      return score;
    }
    return finish(S.line, S.cash, S.pick);
  }

  function actionScore(S, action) {
    const [kind, id] = action.id.split('-');
    const index = Number(id);
    if (kind === 'hire') {
      return bestLine({ ...S, pick: index, cash: S.cash - config.crew[index].cost });
    }
    if (kind === 'place') {
      const line = [...S.line];
      line[index] = S.pick;
      return bestLine({ ...S, line, pick: empty });
    }
    return null;
  }

  function informed({ observation, legal }) {
    let choice = legal.find((action) => !action.idle) ?? legal[0];
    let score = actionScore(observation, choice);
    if (!score) return choice.id;
    for (const action of legal) {
      if (action.idle) continue;
      const candidate = actionScore(observation, action);
      if (compare(candidate, score) > 0) {
        choice = action;
        score = candidate;
      }
    }
    return choice.id;
  }
