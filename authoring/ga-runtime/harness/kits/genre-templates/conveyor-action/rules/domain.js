  const moves = ['bin-1', 'bin-2', 'bin-3'].map((id, i) => ({ id, type: id, i }));
  const actions = () => [...moves, wait];
  const phase = (S) => S.round < 2 ? 'opening' : S.round < config.rounds / 2 ? 'shift' : 'handover';
  const travel = (round, tier) => round < 2 ? 1 : config.travel[tier][round < config.rounds / 2 ? 0 : 1];
  const bin = (size) => config.cuts.filter((cut) => size >= cut).length;
  const wanted = (S) => bin(S.size);
  const tooLate = (S, move) => !move.idle && S.round >= 2 && S.remaining < config.settle && move.i !== S.command;
  const destination = (S, move) => move.idle || tooLate(S, move) ? S.command : move.i;

  function start(S, random) {
    const future = Array.from({ length: config.rounds - 2 },
      () => config.sizes[Math.floor(random() * config.sizes.length)]);
    return { ...S, size: config.opening[0], future: [config.opening[1], ...future],
      target: config.targets[S.tier], remaining: 1, travel: 1, command: -1, gate: -1, settle: 0,
      routed: -1, pressure: 0, warmup: 0 };
  }

  function apply(S, action) {
    S.notice = '';
    S.events = [];
    S.ok = false;
    if (S.warmup) {
      S.warmup = action.idle ? S.warmup - 1 : 0;
      if (S.warmup) return;
    }
    const late = tooLate(S, action);
    const target = destination(S, action);
    if (target !== S.command) {
      S.command = target;
      S.settle = S.round < 2 ? 1 : config.settle;
    }
    if (S.settle > 0 && --S.settle === 0) S.gate = S.command;
    if (--S.remaining > 0) return;
    S.routed = S.gate;
    const correct = S.gate === wanted(S);
    const notice = correct ? (S.round === 0 ? 'firstSorted' : 'sorted') : late ? 'lateSwitch' : S.gate < 0 ? 'missed' : 'wrongBin';
    result(S, action.id, notice, correct);
    if (correct) S.good++;
    else { S.bad++; S.lastFailure = S.notice; }
    S.round++;
    if (S.round < config.rounds) {
      S.size = S.future.shift();
      S.travel = S.remaining = travel(S.round, S.tier);
      if (S.round === 2) S.warmup = config.launchTicks;
      S.pressure = S.round < 2 ? 0 : config.settle / S.travel;
    }
  }

  function ruleTags(S, action) {
    const correct = destination(S, action) === wanted(S);
    if (action.idle && S.remaining > 1 && !correct) return tags(false);
    return tags(correct);
  }

  register({
    start, actions, apply, phase,
    advantage: (S) => S.command === wanted(S) && S.remaining > 0 ? .5 : 0,
    tags: ruleTags,
    alternate: (size) => size + 3,
    observe: ({ round, good, bad, target, size, remaining, travel, command, gate, settle, warmup }) =>
      ({ round, good, bad, target, size, remaining, travel, command, gate, settle, warmup }),
  });
