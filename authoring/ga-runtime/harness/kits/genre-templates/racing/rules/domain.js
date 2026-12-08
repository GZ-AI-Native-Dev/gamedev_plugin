  const select = (values, random) => values[Math.floor(random() * values.length)];
  const lapSize = config.track.length;
  const rounds = lapSize * config.laps;
  const isBoost = (id) => DRIVE[id].pedal === 'boost';

  function generate(tier, random) {
    // The fixed tutorial teaches the turn and the following straight.
    const condition = select(config.conditions, random);
    const wetStart = 7 + Math.floor(random() * 5);
    return Array.from({ length: rounds }, (_, index) => {
      const base = config.track[index % lapSize];
      const [length, radius, wideLength, wideRadius, dryGrip] = base;
      const wet = index > 1 && index >= wetStart && radius > 0 &&
        (index === 16 || random() < condition.chance / 100);
      const wear = index > 1 ? Math.floor(random() * 5) + tier * 2 : 0;
      const grip = dryGrip - wear - (wet ? condition.loss : 0);
      return { length, radius, wideLength, wideRadius, grip, wet: Number(wet) };
    });
  }

  // Tightness and wet grip both restrict the room available to choose a speed.
  function pressure(S) {
    return S.sector.radius ? cap(1 - speedLimit(S.sector, 1) / maximumSpeed, 1) : 0;
  }

  function start(S, random) {
    const [sector, next, ...future] = generate(S.tier, random);
    Object.assign(S, {
      sector, next, future, speed: config.startSpeed, charge: 0, elapsed: 0,
      limit: config.limits[S.tier], penalty: 0, lapOne: 0, lastCost: 0, lastPenalty: 0,
      previousLine: 0, previousSpeed: config.startSpeed, ms: '0.00', limitLabel: seconds(config.limits[S.tier]),
    });
    S.pressure = pressure(S);
    return S;
  }

  const seconds = (ms) => (ms / 1000).toFixed(2);

  function apply(S, { id }) {
    const move = predict(S.sector, S.speed, S.charge, id);
    const notice = move.slide ? 'slid' : move.regen ? 'charged' : isBoost(id) ? 'surged' : 'clean';
    result(S, id, notice, !move.slide);
    S.previousSpeed = S.speed;
    S.previousLine = move.line;
    S.speed = move.exit;
    S.charge = move.charge;
    S.lastCost = move.cost;
    S.lastPenalty = move.penalty;
    S.elapsed += move.cost;
    S.penalty += move.penalty;
    S.good += Number(!move.slide);
    S.bad += Number(move.slide);
    S.round++;
    if (S.round === lapSize) S.lapOne = S.elapsed;
    S.ms = seconds(S.elapsed);
    S.deltaLabel = seconds(Math.abs(S.limit - S.elapsed));
    S.sector = S.next;
    S.next = S.future.shift() ?? null;
    S.pressure = S.sector ? pressure(S) : 0;
    if (move.slide) S.lastFailure = notice;
  }

  const actions = (S) => legalIds(S.charge).filter((id) => S.round !== 0 || id !== 'drive-wide').map((id) =>
    id === 'coast' ? { id, type: id, idle: true } : { id, type: DRIVE[id].pedal });
  const observe = ({ round, speed, charge, elapsed, limit, penalty, sector, next }) =>
    ({
      round, speed, charge, elapsed, limit, penalty, total: rounds,
      ...(sector && { sector }), ...(next && { next }),
    });

  function cornerTags(S, { id }) {
    if (!S.sector.radius) return [];
    return [predict(S.sector, S.speed, S.charge, id).slide ? 'K1:violate' : 'K1:follow'];
  }

  register({
    start, actions, apply, observe, tags: cornerTags, predict, speedLimit, maxCharge,
    phase: (S) => S.round < 3 ? 'opening' : S.round < lapSize ? 'first-lap' : 'final-lap',
    alternate: (sector) => sector.radius ? {
      ...sector,
      grip: sector.wet ? Math.min(120, sector.grip + 14) : Math.max(12, sector.grip - 14),
      wet: 1 - sector.wet,
    } : { ...sector, grip: sector.grip === 120 ? 119 : sector.grip + 1 },
  });
  const rules = window.GAME_RULES;
  rules.status = (S) => S.round < rounds ? 'playing' : S.elapsed <= S.limit ? 'won' : 'lost';
  rules.progress = (S) => {
    if (S.round === rounds) return Number(rules.status(S) === 'won');
    // Estimate remaining time from the next two visible sectors, then assume normal race pace.
    const options = legalIds(S.charge).map((id) => {
      const first = predict(S.sector, S.speed, S.charge, id);
      const next = S.next ? Math.min(...legalIds(first.charge).map((id) =>
        predict(S.next, first.exit, first.charge, id).cost)) : 0;
      return first.cost + next;
    });
    const remaining = rounds - S.round - 1 - Number(S.next !== null);
    const pace = S.elapsed + Math.min(...options) + remaining * config.referenceSectorMs;
    return cap(0.56 + (S.limit - pace) / (2 * S.limit) + S.round / (rounds * 12) + S.charge / 760, 1);
  };
  rules.env.reward = (S) => {
    const pace = (config.referenceSectorMs - S.lastCost) / 1000;
    const status = rules.status(S);
    return pace + (status === 'playing' ? 0 : status === 'won' ? 3 : -3);
  };
  rules.env.verify = (S) => ({
    success: rules.status(S) === 'won',
    outcome: rules.status(S),
    score: S.limit - S.elapsed,
    metrics: {
      gates: S.round, clean: S.good, slides: S.bad, timeMs: S.elapsed,
      targetMs: S.limit, penaltyMs: S.penalty, firstLapMs: S.lapOne,
    },
  });
