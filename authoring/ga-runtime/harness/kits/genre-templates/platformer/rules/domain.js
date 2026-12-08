// Coordinates use logical units, positive y upward. Only grounded feet receive run or brake forces.
  const cap = (value, limit) => Math.max(0, Math.min(limit, value));
  const clone = (data) => JSON.parse(JSON.stringify(data));
  const actions = [{ id: 'run' }, { id: 'jump' }, { id: 'wait', idle: true }];
  const phases = ['opening', 'crossing', 'crossing', 'handover', 'handover'];
  const current = (S) => S.rooms[S.round];
  const status = (S) => S.outcome;
  const statusPlaying = (S) => S.outcome === 'playing';
  const rounded = (n) => Math.round(n * 1e6) / 1e6;

  function course(tier, random) {
    const ladder = config.tiers[tier];
    return config.rooms.map(([edge, from, to, rise, brake, jitter], i) => {
      const variation = Math.floor(random() * (jitter * 2 + 1)) - jitter;
      const widthChange = i === 0 ? 0 : ladder.width;
      const left = from + variation - widthChange;
      const lip = i === 0 ? edge : edge + Math.min(ladder.runway, left - edge - 4);
      return { edge: lip, from: left, to: to + variation + widthChange,
        rise: i === 0 ? rise : Math.max(0, rise - ladder.lowering), brake, budget: i === 0 ? config.openingBudget : ladder.budget };
    });
  }

  function roomPressure({ edge, from, to, rise, budget }) {
    // Wider gaps and higher decks need more run-up. Narrow decks and short bells leave less room for error.
    return cap((from - edge) / 280 + rise / 45 + Math.max(0, 92 - (to - from)) / 200 +
      (config.openingBudget - budget) / 280, 1);
  }

  function atCheckpoint(S) {
    Object.assign(S, { x: config.start, y: 0, vx: 0, vy: 0, ground: 1,
      coyote: config.coyote, buffer: 0 });
  }

  function start(tier, random) {
    const rooms = course(tier, random);
    const S = { rooms, round: 0, target: config.rounds, good: 0, bad: 0,
      remaining: config.openingBudget, pressure: roomPressure(rooms[0]), samples: [], tier,
      outcome: 'playing', notice: '', events: [], delta: 0, turn: 0, time: 0 };
    atCheckpoint(S);
    return S;
  }

  function signal(S, kind) {
    S.notice = kind;
    S.events.push(kind);
  }

  function resetFall(S) {
    S.bad++;
    S.delta -= .07;
    signal(S, 'fall');
    atCheckpoint(S);
  }

  function pickup(S, room) {
    S.good++;
    S.samples.push({ room: S.round, x: S.x, surface: S.ground });
    S.delta += 1 / config.rounds;
    signal(S, 'sample');
    if (S.good === config.rounds) {
      S.outcome = 'won';
      S.delta += 1;
      signal(S, 'finished');
      return;
    }
    S.round++;
    S.remaining = current(S).budget;
    S.pressure = roomPressure(current(S));
    atCheckpoint(S);
  }

  // Constant acceleration integrated analytically over each 1/32 s tick.
  // Sweeping the feet against the platform plane prevents skipping a thin deck.
  function tick(S, room, command) {
    const p = config.physics;
    if (S.buffer && (S.ground || S.coyote)) {
      S.ground = S.coyote = S.buffer = 0;
      S.vy = p.jump;
      signal(S, 'takeoff');
    }
    const oldX = S.x, oldY = S.y;
    if (S.ground) {
      const acceleration = command === 'run' ? p.run : -room.brake;
      S.vx = rounded(cap(S.vx + acceleration, p.speed));
      S.x = rounded(S.x + S.vx);
      const lip = S.ground === 1 ? room.edge : room.to;
      if (S.x > lip) {
        S.ground = 0;
        S.coyote = config.coyote;
        S.vy = 0;
      }
    } else {
      S.x = rounded(S.x + S.vx);
      const initialVy = S.vy;
      S.y = rounded(S.y + initialVy - p.gravity / 2);
      S.vy = rounded(initialVy - p.gravity);
      S.coyote = Math.max(0, S.coyote - 1);
      if (S.vy <= 0) {
        for (const [left, right, top, surface] of [[room.from, room.to, room.rise, 2], [0, room.edge, 0, 1]]) {
          if (oldY < top || S.y > top) continue;
          const time = (initialVy + Math.sqrt(initialVy ** 2 + 2 * p.gravity * (oldY - top))) / p.gravity;
          const contact = oldX + S.vx * time;
          if (contact < left || contact > right) continue;
          const reached = S.x <= right;
          S.y = top;
          S.vy = 0;
          S.ground = reached ? surface : 0;
          S.coyote = reached ? config.coyote : 0;
          if (surface === 2 && reached) signal(S, 'land');
          break;
        }
      }
    }
    S.x = Math.max(config.start, S.x);
    S.buffer = Math.max(0, S.buffer - 1);
    if (S.y < -23) resetFall(S);
    else if (S.ground === 2 && S.x >= room.to - config.dock) pickup(S, room);
  }

  function projectedLanding(S, room, vy = config.physics.jump) {
    const { gravity } = config.physics;
    const discriminant = vy ** 2 - 2 * gravity * (room.rise - S.y);
    if (discriminant < 0) return -1;
    const time = (vy + Math.sqrt(discriminant)) / gravity;
    return time < 0 ? -1 : S.x + S.vx * time;
  }

  function canLand(S, room, vy) {
    const x = projectedLanding(S, room, vy);
    return x >= room.from && x <= room.to;
  }

  function observe(S) {
    const { edge, from, to, rise, brake } = current(S);
    const { x, y, vx, vy, ground, coyote, buffer, remaining, round, good, bad, target } = S;
    return { x, y, vx, vy, ground, coyote, buffer, remaining, round, good, bad, target,
      edge, from, to, rise, brake, gravity: config.physics.gravity, jump: config.physics.jump,
      run: config.physics.run, speed: config.physics.speed, stride: config.stride };
  }

  window.GAME_RULES = {
    config,
    init(_seed, tools) { return start(config.browserTier, tools.rand); },
    actions: () => actions,
    status,
    phase: (S) => phases[S.round],
    progress(S) {
      const room = current(S);
      const position = cap((S.x - config.start) / (room.to - config.start), 1);
      const distance = S.ground === 2 ? .74 + position * .22
        : S.ground === 1 ? position * .38 + S.vx / config.physics.speed * .09 + Number(canLand(S, room)) * .11
          : canLand(S, room, S.vy) ? .54 + position * .16 : .02;
      return (S.good + distance + S.remaining / room.budget * .02) / config.rounds;
    },
    tags(S, action) {
      if (action.id !== 'jump' || S.ground === 2 || !S.ground && !S.coyote) return [];
      const room = current(S);
      return [canLand(S, room) ? 'K1:follow' : 'K1:violate'];
    },
    apply(S, { id }) {
      S.events = [];
      S.delta = 0;
      S.remaining--;
      S.time++;
      const room = current(S);
      if (id === 'jump') S.buffer = config.buffer;
      if (id === 'run' && S.turn === 0) signal(S, 'running');
      for (let t = 0; t < config.stride && room === current(S) && statusPlaying(S); t++) {
        tick(S, room, id);
        if (S.events.includes('fall')) break;
      }
      if (statusPlaying(S) && S.remaining === 0) {
        S.outcome = 'lost';
        S.delta -= 1;
        signal(S, 'expired');
      }
    },
    env: {
      observe,
      task({ difficulty }, random) { return { tier: difficulty, routeSeed: Math.floor(random() * 0x100000000) >>> 0 }; },
      setup(S, task) {
        let word = task.spec.routeSeed;
        const random = () => ((word = (Math.imul(word, 1664525) + 1013904223) >>> 0) / 0x100000000);
        Object.assign(S, start(task.spec.tier, random));
      },
      reward: (S) => S.delta,
      verify(S) {
        const route = S.samples.every(({ room, x, surface }, i) =>
          room === i && surface === 2 && x >= S.rooms[i].to - config.dock && x <= S.rooms[i].to);
        const success = status(S) === 'won' && S.samples.length === config.rounds && route;
        return { success, outcome: success ? 'won' : 'lost', score: S.samples.length,
          metrics: { pickups: S.samples.length, falls: S.bad, decisions: S.turn, verifiedRoute: route } };
      },
      counterfactual(S) {
        const variant = clone(S);
        variant._rng ^= 0x6c6531;
        for (let i = S.round + 1; i < variant.rooms.length; i++) {
          variant.rooms[i].from += 2;
          variant.rooms[i].to += 2;
        }
        return [variant];
      },
    },
  };
