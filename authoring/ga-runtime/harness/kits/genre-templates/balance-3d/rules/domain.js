  const moves = config.arms.map((_, i) => ({ id: 'socket-' + (i + 1), type: 'socket-' + (i + 1), i }));
  const actions = () => [...moves, wait];
  const torque = (load) => load.reduce((sum, entry) => sum + entry.mass * entry.arm, 0);
  const tolerance = (round, tier) => config.tolerances[tier][Math.min(2, Math.floor(round / (config.rounds / 3)))];
  const phase = (S) => S.round < config.rounds / 3 ? 'opening' : S.round < config.rounds * 2 / 3 ? 'shift' : 'handover';
  const difference = (S, a) => a.idle ? torque(S.load) : torque(S.load) - S.counter * config.arms[a.i];
  const balanced = (S, a) => !a.idle && Math.abs(difference(S, a)) <= S.tolerance;

  function sample(round, random) {
    const counter = config.masses[Math.floor(random() * config.masses.length)];
    const arm = config.arms[Math.floor(random() * config.arms.length)];
    const total = counter * arm;
    if (round < config.rounds / 3) return { counter, load: [{ mass: total / 2, arm: 2 }] };
    const farArm = total >= 6 ? 4 : 2;
    const farMass = 1 + Math.floor(random() * Math.max(1, Math.floor((total - 2) / farArm)));
    return { counter, load: [{ mass: (total - farMass * farArm) / 2, arm: 2 }, { mass: farMass, arm: farArm }] };
  }

  function start(S, random) {
    const future = Array.from({ length: config.rounds - 2 }, (_, j) => sample(j + 2, random));
    return { ...S, ...config.opening[0], future: [config.opening[1], ...future],
      target: config.targets[S.tier], tolerance: tolerance(0, S.tier), pressure: 1 / (1 + tolerance(0, S.tier)) };
  }

  function apply(S, action) {
    const delta = difference(S, action);
    const success = balanced(S, action);
    result(S, action.id, success ? 'balanced' : action.idle ? 'passed' : delta > 0 ? 'heavyLoad' : 'heavyCounter', success);
    S.delta = delta;
    if (success) S.good++;
    else { S.bad++; S.lastFailure = S.notice; }
    S.round++;
    if (S.round < config.rounds) {
      const margin = tolerance(S.round, S.tier);
      Object.assign(S, S.future.shift(), { tolerance: margin, pressure: 1 / (1 + margin) });
    }
  }

  register({
    start, actions, apply, phase,
    advantage: () => 0,
    tags: (S, a) => tags(balanced(S, a)),
    alternate: (job) => ({ ...job, counter: job.counter + 2 }),
    observe: ({ round, good, bad, target, tolerance, counter, load }) => ({ round, good, bad, target, tolerance, counter, load }),
  });
