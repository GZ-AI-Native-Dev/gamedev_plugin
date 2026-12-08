// A lane change commits on one tick. The crossing reads the committed lane.
(() => {
  const lanes = [0, 1, 2];
  const schedule = [
    { tick: 18, walls: 1, fatal: false },
    { tick: 32, walls: 1, fatal: false },
    { tick: 46, walls: 1, fatal: true },
    { tick: 60, walls: 1, fatal: true },
    { tick: 74, walls: 2, fatal: true },
    { tick: 88, walls: 2, fatal: true },
    { tick: 102, walls: 2, fatal: true },
    { tick: 116, walls: 2, fatal: true },
  ];
  const target = 4;
  const sightTicks = 23;
  const controls = [
    { id: 'left', shift: -1 },
    { id: 'wait', shift: 0, idle: true },
    { id: 'right', shift: 1 },
  ];
  const actionContract = {
    tickMs: 100,
    bufferTicks: 1,
    recoveryTicks: 1,
    cancels: [
      { from: 'left', to: 'right', first: 1, last: 1, recovery: 0 },
      { from: 'right', to: 'left', first: 1, last: 1, recovery: 0 },
    ],
    warningTicks: 3,
    staggerTicks: 2,
    hitStopMs: { spark: 0, barrier: 70 },
  };

  function steer(s, action, tick) {
    const buffer = action.id === 'wait' ? s.buffer
      : { id: action.id, expires: tick + actionContract.bufferTicks };
    const result = {
      lane: s.lane,
      buffer: buffer?.expires >= tick ? buffer : null,
      motion: s.motion?.until >= tick ? s.motion : null,
      cue: buffer && buffer.expires < tick ? { kind: 'missed-window', action: buffer.id } : null,
    };
    if (!result.buffer || s.staggerUntil >= tick) return result;

    const id = result.buffer.id;
    const age = result.motion ? tick - result.motion.start : 0;
    const cancel = result.motion && actionContract.cancels.find((edge) =>
      edge.from === result.motion.id && edge.to === id && age >= edge.first && age <= edge.last);
    if (result.motion && !cancel) return result;

    const shift = controls.find((control) => control.id === id).shift;
    result.lane = Math.max(0, Math.min(lanes.length - 1, s.lane + shift));
    result.buffer = null;
    if (result.lane !== s.lane) {
      const recovery = cancel ? cancel.recovery : actionContract.recoveryTicks;
      result.motion = recovery ? { id, start: tick, until: tick + recovery } : null;
      result.cue = { kind: cancel ? 'cancel' : 'steer', action: id, lane: result.lane };
    }
    return result;
  }

  function crossing(s, tick, lane) {
    let arrivals = 0;
    const warnings = [];
    const hits = [];
    for (const wave of s.waves) {
      const id = wave.id ?? wave.tick;
      if (wave.tick === tick + actionContract.warningTicks) warnings.push({ id, wave });
      if (wave.tick !== tick) continue;
      arrivals += 1;
      if (wave.blocked.includes(lane)) {
        hits.push({ id, target: 'barrier', priority: wave.fatal ? 0 : 1, fatal: wave.fatal });
      }
      if (wave.spark === lane) hits.push({ id, target: 'spark', priority: 2, fatal: false });
    }
    hits.sort((a, b) => a.priority - b.priority || a.id - b.id);
    warnings.sort((a, b) => a.id - b.id);
    return { arrivals, warnings, hit: hits[0] };
  }

  function makeWaves(timing, pick) {
    let previousSpark = 1;
    return timing.map((wave, id) => {
      const spark = pick(lanes.filter((lane) => lane !== previousSpark));
      const other = lanes.filter((lane) => lane !== spark);
      const blocked = wave.walls === 2 ? other : [pick(other)];
      previousSpark = spark;
      return { ...wave, id, spark, blocked };
    });
  }

  const rules = window.Switchyard = {
    actionContract,
    sightTicks,
    init(_seed, rng) {
      return { lane: 1, waves: makeWaves(schedule, rng.pick), nextWave: 0, sparks: 0, target,
        status: 'playing', message: '', buffer: null, motion: null, staggerUntil: 0, events: [] };
    },
    actions: () => controls,
    apply(s, action) {
      const tick = s.turn + 1;
      const { lane, buffer, motion, cue } = steer(s, action, tick);
      s.lane = lane;
      s.buffer = buffer;
      s.motion = motion;
      s.events = [];
      const emit = (event) => s.events.push({ tick, ...event });
      if (cue) emit(cue);

      const { arrivals, warnings, hit } = crossing(s, tick, lane);
      for (const { id, wave } of warnings) {
        emit({ kind: 'telegraph', wave: id, crossing: wave.tick, lanes: wave.blocked.toSorted() });
      }
      if (!arrivals) return;

      if (hit) {
        const id = `${hit.id}:${hit.target}:${lane}`;
        emit({ kind: 'hit', id, target: hit.target, lane,
          owners: ['cart', id], hitStopMs: actionContract.hitStopMs[hit.target] });
      }
      if (hit?.target === 'barrier') {
        s.motion = null;
        s.staggerUntil = tick + actionContract.staggerTicks;
        emit({ kind: 'stagger', actor: 'cart', lane, until: s.staggerUntil });
        s.message = hit.fatal ? 'message.collision' : 'message.trainingBarrier';
        if (hit.fatal) {
          s.status = 'lost';
          return;
        }
      } else if (hit) {
        s.sparks += 1;
        s.message = 'message.collected';
      } else {
        s.message = 'message.missed';
      }

      s.nextWave += arrivals;
      if (s.nextWave === s.waves.length) {
        s.status = s.sparks >= s.target ? 'won' : 'lost';
        s.message = `message.${s.status}`;
      }
    },
    status: (s) => s.status,
    phase: (s) => s.nextWave < 2 ? 'training' : s.nextWave < 4 ? 'traffic' : 'narrow',
    progress(s) {
      if (s.status === 'won') return 1;
      if (s.status === 'lost') return 0;
      const next = s.waves[s.nextWave];
      const alignment = 2 - Math.abs(s.lane - next.spark);
      return (s.turn + 5 * s.sparks + 2 * alignment) / (s.waves.at(-1).tick + 5 * s.waves.length + 4);
    },
    tags(s, action) {
      const tick = s.turn + 1;
      if (s.waves[s.nextWave]?.tick !== tick) return [];
      const { lane } = steer(s, action, tick);
      const { hit } = crossing(s, tick, lane);
      return hit?.target === 'barrier' ? ['K1:violate'] : ['K1:follow'];
    },
    env: {
      observe(s) {
        return {
          lane: s.lane, sparks: s.sparks, target: s.target, turn: s.turn, phase: rules.phase(s),
          buffered: s.buffer?.id ?? null, bufferUntil: s.buffer?.expires ?? 0,
          recovering: s.motion?.id ?? null, recoveryUntil: s.motion?.until ?? 0,
          staggerUntil: s.staggerUntil ?? 0,
          waves: s.waves.slice(s.nextWave).filter((wave) => wave.tick - s.turn <= sightTicks)
            .map(({ tick, spark, blocked, fatal }) => ({ tick, spark, blocked, fatal })),
        };
      },
      task({ difficulty }) {
        return { spacing: [8, 6, 4][difficulty - 1], target: [1, 3, 8][difficulty - 1] };
      },
      setup(s, { difficulty, spec }) {
        const firstTick = s.waves[0].tick;
        s.waves = s.waves.slice(0, [6, 7, 8][difficulty - 1]);
        s.waves.forEach((wave, index) => {
          wave.tick = firstTick + index * spec.spacing;
          if (difficulty === 1 || (difficulty === 2 && index < 5)) wave.fatal = false;
        });
        if (difficulty === 1) {
          // The opening barrier forces a lane change. Later mistakes cost sparks.
          s.waves[0].blocked = [1];
          s.waves[0].fatal = true;
        }
        s.target = spec.target;
      },
      verify(s) {
        return { success: s.status === 'won', outcome: s.status, score: s.sparks };
      },
      counterfactual(s) {
        const variants = [{ ...s, seed: (s.seed ^ 1) >>> 0 }, { ...s, _rng: (s._rng ^ 1) >>> 0 }];
        const hidden = s.waves.findIndex((wave) => wave.tick - s.turn > sightTicks);
        if (hidden !== -1) {
          // Keep the last visible spark fixed so the seeded no-repeat rule still holds.
          const fixed = s.waves[hidden - 1]?.spark ?? 1;
          const flip = (lane) => lane === fixed ? lane : 3 - fixed - lane;
          variants.push({
            ...s, waves: s.waves.map((wave, i) => i < hidden ? wave : {
              ...wave, spark: flip(wave.spark), blocked: wave.blocked.map(flip).sort(),
            }),
          });
        }
        return variants;
      },
    },
  };
})();
