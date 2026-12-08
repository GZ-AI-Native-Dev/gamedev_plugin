// A lane change takes one tick. A wave resolves when it reaches the crossing.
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
  const lastTick = schedule.at(-1).tick;
  const controls = [
    { id: 'left', label: 'Left', shift: -1 },
    { id: 'wait', label: 'Wait', shift: 0, idle: true },
    { id: 'right', label: 'Right', shift: 1 },
  ];
  const laneAfter = (s, action) => Math.max(0, Math.min(lanes.length - 1, s.lane + action.shift));

  window.Switchyard = {
    target,
    init(_seed, rng) {
      let previousSpark = 1;
      const waves = schedule.map((wave) => {
        const spark = rng.pick(lanes.filter((lane) => lane !== previousSpark));
        const other = lanes.filter((lane) => lane !== spark);
        const blocked = wave.walls === 2 ? other : [rng.pick(other)];
        previousSpark = spark;
        return { ...wave, spark, blocked };
      });
      return { lane: 1, waves, nextWave: 0, sparks: 0, status: 'playing', message: '' };
    },
    actions: () => controls,
    apply(s, action) {
      s.lane = laneAfter(s, action);
      const wave = s.waves[s.nextWave];
      if (s.turn + 1 !== wave.tick) return;

      if (wave.blocked.includes(s.lane)) {
        if (wave.fatal) {
          s.status = 'lost';
          s.message = 'You hit a barrier.';
          return;
        }
        s.message = 'A training barrier blocked your lane.';
      } else if (s.lane === wave.spark) {
        s.sparks += 1;
        s.message = 'Spark collected.';
      } else {
        s.message = 'Clear lane. The spark passed by.';
      }

      s.nextWave += 1;
      if (wave.tick === lastTick) {
        s.status = s.sparks >= target ? 'won' : 'lost';
        s.message = s.status === 'won' ? 'You cleared the yard.' : 'You needed more sparks.';
      }
    },
    status: (s) => s.status,
    phase: (s) => s.nextWave < 2 ? 'training' : s.nextWave < 4 ? 'traffic' : 'narrow',
    progress(s) {
      if (s.status === 'won') return 1;
      if (s.status === 'lost') return 0;
      const next = s.waves[s.nextWave];
      const alignment = 2 - Math.abs(s.lane - next.spark);
      return (s.turn + 5 * s.sparks + 2 * alignment) / (lastTick + 5 * schedule.length + 4);
    },
    tags(s, action) {
      const wave = s.waves[s.nextWave];
      if (s.turn + 1 !== wave.tick) return [];
      return wave.blocked.includes(laneAfter(s, action)) ? ['K1:violate'] : ['K1:follow'];
    },
  };
})();
