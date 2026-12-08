  // Geometry is in centimetres from the button. Positive y is toward the back line.
  const sheet = Object.freeze({ hog: -640, back: 183, side: 237, house: 183, rock: 15, hack: -800 });
  const maxEnds = config.ends + config.extraEnds;
  const removed = (call) => call === 'side' || call === 'deep' || call === 'short';
  const brushes = [{ id: 'wait', type: 'coast', idle: true, cost: 0 },
    { id: 'sweep', type: 'sweep', cost: 1 }, { id: 'sweep-hard', type: 'sweep', cost: 2 }];
  const aim = [
    { id: 'draw-center', type: 'draw', lane: 0 },
    { id: 'draw-left', type: 'draw', lane: -1 },
    { id: 'draw-right', type: 'draw', lane: 1 },
    { id: 'take-center', type: 'takeout', lane: 0 },
    { id: 'take-left', type: 'takeout', lane: -1 },
    { id: 'take-right', type: 'takeout', lane: 1 },
  ];
  const idle = { id: 'wait', type: 'wait', idle: true };
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const limit = (n, min, max) => Math.min(max, Math.max(min, n));
  const dist = ({ x, y }) => x * x + y * y;
  const inside = (s) => dist(s) <= (sheet.house + sheet.rock) ** 2;

  function score(stones) {
    const ordered = stones.filter(inside).sort((a, b) => dist(a) - dist(b));
    if (!ordered.length) return { player: 0, rival: 0, counting: [] };
    const team = ordered[0].team;
    const opposition = ordered.find((s) => s.team !== team);
    const counted = ordered.filter((s) => s.team === team && (!opposition || dist(s) < dist(opposition)));
    return { player: team === 0 ? counted.length : 0, rival: team === 1 ? counted.length : 0,
      counting: counted.map((s) => s.id) };
  }

  function ruling(stone, hit) {
    if (Math.abs(stone.x) + sheet.rock >= sheet.side) return 'side';
    if (stone.y - sheet.rock > sheet.back) return 'deep';
    if (stone.y - sheet.rock <= sheet.hog && !hit) return 'short';
    return inside(stone) ? 'inHouse' : 'guard';
  }

  // First contact of a segment with a stationary rock. Using a segment prevents fast shots
  // jumping over a rock. The mover transfers a share of the remaining travel along the normal.
  function contact(stones, id, ax, ay, bx, by) {
    let fraction = 1;
    let struck;
    const dx = bx - ax, dy = by - ay;
    const length = dx * dx + dy * dy;
    if (length < 0.001) return null;
    const radius2 = (sheet.rock * 2) ** 2;
    for (const stone of stones) {
      if (stone.id === id) continue;
      const x = stone.x - ax, y = stone.y - ay;
      const dot = x * dx + y * dy;
      if (dot <= 0) continue;
      const gap = x * x + y * y - radius2;
      const root = dot * dot - length * gap;
      if (root < 0) continue;
      const f = Math.max(0, (dot - Math.sqrt(root)) / length);
      if (f < fraction) { fraction = f; struck = stone; }
    }
    return struck ? { stone: struck, x: ax + dx * fraction, y: ay + dy * fraction } : null;
  }

  function destination(ice, stroke, cost) {
    const hot = stroke.type === 'takeout';
    const bend = (stroke.lane || ice.turn) * (ice.curl - cost * config.straighten);
    const x = (stroke.x ?? stroke.lane * config.lane) + bend;
    const y = (hot ? config.hitDepth : config.drawDepth) + ice.speed + cost * config.sweepReach + (stroke.bias ?? 0);
    return { x, y, bend };
  }

  function delivery(stones, ice, stroke, cost, id, team, record = false) {
    const { x, y, bend } = destination(ice, stroke, cost);
    const startX = x - bend;
    const path = [[startX, sheet.hack]];
    let impact;
    for (let part = 1; part <= 4; part++) {
      if (Math.abs(path.at(-1)[0]) + sheet.rock >= sheet.side) {
        if (path.length === 1) path.push(path[0]);
        break;
      }
      const t = part / 4;
      const end = [startX + bend * t * t, sheet.hack + (y - sheet.hack) * t];
      const [lastX, lastY] = path.at(-1);
      const side = Math.sign(end[0]) * (sheet.side - sheet.rock);
      if (Math.abs(end[0]) > Math.abs(side)) {
        const fraction = (side - lastX) / (end[0] - lastX);
        end[0] = side;
        end[1] = lastY + (end[1] - lastY) * fraction;
      }
      impact = contact(stones, id, lastX, lastY, ...end);
      path.push(impact ? [impact.x, impact.y] : end);
      if (impact) break;
    }
    const into = stones.slice();
    let touched = null;
    if (impact) {
      touched = [impact.x, impact.y];
      const nx = (impact.stone.x - impact.x) / (sheet.rock * 2);
      const ny = (impact.stone.y - impact.y) / (sheet.rock * 2);
      const slide = Math.min(440, Math.max(0, y - impact.y) * (stroke.type === 'takeout' ? .86 : .64));
      const carry = slide * Math.max(0, ny);
      const struck = impact.stone;
      const endX = struck.x + nx * carry, endY = struck.y + ny * carry;
      const cascade = contact(into, struck.id, struck.x, struck.y, endX, endY);
      const displaced = { ...struck, x: Math.round(cascade?.x ?? endX), y: Math.round(cascade?.y ?? endY) };
      into.splice(into.indexOf(struck), 1);
      if (!['side', 'deep'].includes(ruling(displaced, true))) into.push(displaced);
      if (cascade) {
        const other = cascade.stone;
        const left = Math.sqrt((endX - cascade.x) ** 2 + (endY - cascade.y) ** 2) * .68;
        const moved = { ...other, x: Math.round(other.x + (other.x - cascade.x) / (sheet.rock * 2) * left),
          y: Math.round(other.y + (other.y - cascade.y) / (sheet.rock * 2) * left) };
        into.splice(into.indexOf(other), 1);
        if (!['side', 'deep'].includes(ruling(moved, true))) into.push(moved);
      }
    }
    const [px, py] = path.at(-1);
    const rock = { id, team, x: Math.round(px), y: Math.round(py) };
    const call = ruling(rock, !!impact);
    if (!removed(call)) into.push(rock);
    const shot = record ? { path, touched, rock, call, after: into } : null;
    return { stones: into, shot, call, hit: !!impact };
  }

  function schedule(random, tier, fixed) {
    return Array.from({ length: maxEnds }, (_, end) => {
      const opening = end === 0 && fixed;
      const speed = opening ? config.openingIce : config.ice[Math.floor(random() * config.ice.length)];
      const turn = opening ? 1 : random() < .5 ? -1 : 1;
      const curl = config.curl + (opening ? 0 : Math.round(random() * 12) - 6);
      const setup = config.sets[opening ? 0 : Math.floor(random() * config.sets.length)];
      const mirror = opening || random() < .5 ? 1 : -1;
      const profile = config.rivals[tier][end % config.ends];
      const replies = Array.from({ length: config.stones }, () => ({
        line: (random() * 2 - 1) * profile.spread,
        depth: (random() * 2 - 1) * profile.spread + profile.bias,
        intent: random(),
      }));
      return { speed, turn, curl, setup, mirror, profile, replies };
    });
  }

  function rival(S, record = false) {
    const { profile, replies } = S.fixture;
    const card = replies[S.rivalThrows];
    const closest = S.stones.filter((s) => s.team === 0 && inside(s)).sort((a, b) => dist(a) - dist(b))[0];
    const take = closest && card.intent < profile.hits;
    const id = 200 + S.rivalThrows;
    const read = S.tier === 2 && S.round > 0;
    const drift = read ? S.ice.turn * S.ice.curl : 0;
    let x = take ? closest.x : card.intent < .5 ? -profile.aim : profile.aim;
    if (read && !take) {
      const y = profile.bias - (config.drawDepth + S.ice.speed);
      let valueForRival = -Infinity;
      for (const lane of [x, 0, -x, x * 1.7, -x * 1.7]) {
        const stroke = { x: lane - drift, lane: 0, type: 'draw', bias: y };
        const trial = delivery(S.stones, S.ice, stroke, 0, id, 1);
        const v = -value(trial.stones);
        if (v > valueForRival) { valueForRival = v; x = lane; }
      }
    }
    const stroke = { x: x - drift + card.line, lane: 0, type: take ? 'takeout' : 'draw',
      bias: take ? card.depth * .3 : card.depth - (config.drawDepth + S.ice.speed) };
    const result = delivery(S.stones, S.ice, stroke, 0, id, 1, record);
    S.stones = result.stones;
    S.rivalThrows++;
    return result.shot;
  }

  function startEnd(S) {
    const fixture = S.future[S.round];
    S.fixture = fixture;
    S.ice = { speed: fixture.speed, turn: fixture.turn, curl: fixture.curl };
    S.stones = fixture.setup.map(([team, x, y], i) => ({ team, x: x * fixture.mirror, y, id: i + 1 }));
    S.mode = 'aim';
    S.energy = config.stamina;
    S.throws = 0;
    S.rivalThrows = 0;
    S.selected = null;
    const { aim, bias, spread } = fixture.profile;
    S.pressure = limit(1 - (aim + Math.abs(bias) * .55 + spread * .2) / 200, 0, 1);
    S.lastShots = S.hammer === 0 ? [rival(S, true)] : [];
  }

  function start(seed, tier, random, fixed) {
    const S = { seed, tier, round: 0, good: 0, bad: 0, target: 1, hammer: 0,
      pressure: 0, notice: '', ok: false, events: [], ends: [], future: schedule(random, tier, fixed) };
    startEnd(S);
    return S;
  }

  function actions(S) {
    if (S.mode === 'aim') {
      // The first delivery teaches line and weight separately. Full hit weight opens at shot two.
      const opener = S.round === 0 && S.throws === 0;
      return [...(opener ? aim.filter(({ type }) => type === 'draw') : aim), idle];
    }
    if (S.mode === 'brush') return brushes.filter(({ cost }) => cost <= S.energy);
    return [idle];
  }

  function measure(S) {
    const scored = score(S.stones);
    S.ends.push({ stones: S.stones, player: scored.player, rival: scored.rival, hammer: S.hammer });
    S.good += scored.player;
    S.bad += scored.rival;
    S.mode = 'measure';
    S.notice = scored.player ? 'weScore' : scored.rival ? 'theyScore' : 'blank';
    S.ok = scored.player > 0;
    S.events.push('measure');
  }

  function status(S) {
    if (S.ends.length < config.ends) return 'playing';
    if (S.good !== S.bad) return S.good > S.bad ? 'won' : 'lost';
    return S.ends.length === maxEnds ? 'draw' : 'playing';
  }

  function finishShot(S, cost, pass = false) {
    const before = score(S.stones);
    const result = pass ? { stones: S.stones, call: 'burned', hit: false, shot: null }
      : delivery(S.stones, S.ice, S.selected, cost, 100 + S.throws, 0, true);
    S.energy -= cost;
    S.throws++;
    S.stones = result.stones;
    S.lastShots = result.shot ? [result.shot] : [];
    S.selected = null;
    const next = score(S.stones);
    S.notice = result.hit ? 'contact' : result.call;
    S.ok = next.player > before.player || (result.hit && next.rival < before.rival) || result.call === 'inHouse';
    S.events = [S.notice];
    if (S.rivalThrows < config.stones && (S.hammer === 1 || S.throws < config.stones)) S.lastShots.push(rival(S, true));
    if (S.throws === config.stones) measure(S);
    else S.mode = 'aim';
  }

  function apply(S, action) {
    S.lastShots = [];
    S.events = [];
    if (S.mode === 'measure') {
      const end = S.ends.at(-1);
      S.hammer = end.player ? 1 : end.rival ? 0 : S.hammer;
      S.round++;
      startEnd(S);
      S.notice = 'newEnd';
      S.events = [S.notice];
      S.ok = true;
    } else if (S.mode === 'brush') {
      finishShot(S, action.cost);
    } else if (action.id === 'wait') {
      finishShot(S, 0, true);
    } else {
      S.selected = action;
      S.mode = 'brush';
      S.notice = 'released';
      S.events = [S.notice];
      S.ok = true;
    }
  }

  function observe(S) {
    const { round, good, bad, mode, ice, stones, selected, energy, hammer, throws } = S;
    return copy({ round, good, bad, mode, ice, stones, selected: selected ?? { id: '', type: '', lane: 0 }, energy, hammer, throws,
      remaining: config.stones - throws, target: 1 });
  }

  function value(stones) {
    const provisional = score(stones);
    let closePlayer = 0;
    let closeRival = 0;
    for (const stone of stones) {
      if (!inside(stone)) continue;
      const closeness = (1 - Math.sqrt(dist(stone)) / (sheet.house + sheet.rock)) ** 2;
      if (stone.team === 0) closePlayer = Math.max(closePlayer, closeness);
      else closeRival = Math.max(closeRival, closeness);
    }
    return (provisional.player - provisional.rival) * 1.4 + 4.1 * (closePlayer - closeRival);
  }

  function bestMove(view) {
    const S = view.observation;
    if (S.mode === 'measure') return 'wait';
    const choose = (stroke, cost) => {
      const option = delivery(S.stones, S.ice, stroke, cost, 100 + S.throws, 0);
      const economy = cost * (S.remaining > 1 ? (S.energy < S.remaining ? .65 : .23) : .025);
      return value(option.stones) - economy;
    };
    let best = { id: 'wait', value: -Infinity };
    if (S.mode === 'brush') {
      for (const brush of brushes.filter(({ id }) => view.legal.some((a) => a.id === id))) {
        const v = choose(S.selected, brush.cost);
        if (v > best.value) best = { id: brush.id, value: v };
      }
    } else {
      for (const stroke of aim.filter(({ id }) => view.legal.some((a) => a.id === id))) {
        for (const { cost } of brushes.filter(({ cost }) => cost <= S.energy)) {
          const v = choose(stroke, cost);
          if (v > best.value) best = { id: stroke.id, value: v };
        }
      }
    }
    return best.id;
  }

  function tags(S, action) {
    // Unopposed takeout weight runs through the back, even when the sweeper rests.
    // A scoring draw and a takeout that contacts opposition are valid solutions.
    if (S.mode !== 'aim' || action.idle) return [];
    let useful = false;
    let out = true;
    for (const { cost } of brushes.filter(({ cost }) => cost <= S.energy)) {
      const projected = delivery(S.stones, S.ice, action, cost, 100 + S.throws, 0);
      useful ||= projected.call === 'inHouse' || (projected.hit && value(projected.stones) > value(S.stones));
      out &&= removed(projected.call);
    }
    return useful ? ['K1:follow'] : out ? ['K1:violate'] : [];
  }

  function verify(S) {
    const total = S.ends.reduce((sum, end) => {
      const s = score(end.stones);
      return [sum[0] + s.player, sum[1] + s.rival];
    }, [0, 0]);
    const outcome = total[0] === total[1] ? 'draw' : total[0] > total[1] ? 'won' : 'lost';
    return { success: outcome === 'won', outcome, score: total[0] - total[1],
      metrics: { playerPoints: total[0], rivalPoints: total[1], ends: S.ends.length } };
  }

  window.GAME_RULES = {
    config, sheet, score, ruling, delivery, destination, bestMove,
    init: (seed, tools) => start(seed, config.browserTier, tools.rand, true),
    status, actions, apply, tags,
    phase(S) { return ['opening', 'middle', 'final'][Math.min(S.round, 2)]; },
    progress(S) {
      const current = S.mode === 'measure' ? 0 : value(S.stones);
      return limit(.5 + (S.good - S.bad) * .046 + current * .029 + S.energy * .002, .02, .98);
    },
    env: {
      observe,
      task({ difficulty }, random) { return { tier: difficulty, word: Math.floor(random() * 4294967296) }; },
      setup(S, task) {
        let word = task.spec.word;
        const random = () => {
          word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
          return word / 4294967296;
        };
        Object.assign(S, start(S.seed, task.spec.tier, random, false));
      },
      verify,
      counterfactual(S) {
        return [{ ...copy(S), _rng: S._rng ^ 7919,
          future: S.future.map((fixture, i) => i <= S.round ? fixture : { ...fixture, turn: -fixture.turn }),
          fixture: { ...S.fixture, replies: S.fixture.replies.map((card, i) =>
            i < S.rivalThrows ? card : { ...card, line: -card.line, depth: -card.depth }) } }];
      },
    },
  };
