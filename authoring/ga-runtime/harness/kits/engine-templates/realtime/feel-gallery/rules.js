// The relay uses a shorter step than Switchyard. Contact can span several logical ticks.
(() => {
  const timing = Object.freeze({
    tickMs: 20, stopTicks: 4, bufferTicks: 5, firstEcho: 4, lastEcho: 7,
    recoveryTicks: 11, echoRecovery: 6, early: 2, late: 3,
  });
  const beats = [35, 102, 173];
  const actions = [{ id: 'strike' }, { id: 'echo' }, { id: 'wait', idle: true }];
  const owners = ['ringer', 'keeper', 'bell'];
  const actors = [...owners, 'loader'];
  const rules = window.GAME_RULES = window.BellRelayRules = {
    timing,
    init: () => ({
      ticks: { ringer: 0, keeper: 0, bell: 0, loader: 0 },
      heldUntil: {}, buffer: null, move: null, beat: 0, beats: [...beats],
      points: 0, blanks: 0, events: [], status: 'playing',
      target: 4, early: timing.early, late: timing.late,
    }),
    actions: () => actions,
    status: (s) => s.status,
    phase: () => 'relay',
    progress: (s) => s.points / 6,
    cue(s) {
      const until = (s.beats[s.beat] ?? Infinity) - s.turn - 1;
      if (until < -s.late) return 'passed';
      if (until <= s.early) return 'lit';
      return until <= 10 ? 'approaching' : 'dark';
    },
    apply(s, action) {
      const tick = s.turn + 1;
      s.events = [];
      const emit = (event) => s.events.push({ tick, ...event });
      // Age the buffer on the ringer's clock. New inputs are still sampled during stop.
      for (const id of actors) {
        if (tick > (s.heldUntil[id] ?? 0)) s.ticks[id] += 1;
      }
      if (action.id !== 'wait') {
        s.buffer = { id: action.id, expires: s.ticks.ringer + timing.bufferTicks };
      }
      if (s.buffer && s.ticks.ringer > s.buffer.expires) s.buffer = null;

      if (s.ticks.loader % 23 === 0) {
        s.blanks += 1;
        emit({ kind: 'loaded', actor: 'loader' });
      }

      function contact(kind, recovery) {
        const id = `${s.beat}:${kind}`;
        s.buffer = null;
        s.move = { id: kind, start: s.ticks.ringer, recovery };
        s.points += 1;
        for (const owner of owners) s.heldUntil[owner] = tick + timing.stopTicks;
        emit({ kind: 'hit', id, move: kind, owners: [...owners],
          hitStopMs: timing.stopTicks * timing.tickMs, recovery });
      }

      if (s.move) {
        const age = s.ticks.ringer - s.move.start;
        if (s.move.id === 'strike' && s.buffer?.id === 'echo' &&
            age >= timing.firstEcho && age <= timing.lastEcho) {
          contact('echo', timing.echoRecovery);
        } else if (age >= s.move.recovery) {
          s.move = null;
          emit({ kind: 'handback', actor: 'ringer' });
        }
      }

      const due = s.beats[s.beat];
      if (!s.move && s.buffer?.id === 'strike' && s.blanks > 0 &&
          tick >= due - s.early && tick <= due + s.late) {
        s.blanks -= 1;
        s.beat += 1;
        contact('strike', timing.recoveryTicks);
      } else if (tick > due + s.late) {
        s.beat += 1;
        emit({ kind: 'miss' });
      }
      if (s.beat === s.beats.length && !s.move) {
        s.status = s.points >= s.target ? 'won' : 'lost';
        s.buffer = null;
      }
    },
    env: {
      observe(s) {
        return {
          points: s.points, blanks: s.blanks, target: s.target,
          cue: rules.cue(s),
          move: s.move?.id ?? null,
          moveAge: s.move ? s.ticks.ringer - s.move.start : 0,
          held: s.turn < (s.heldUntil.ringer ?? 0),
          buffered: s.buffer?.id ?? null,
        };
      },
      task({ difficulty }, random) {
        return {
          beats: beats.map((beat) => beat + Math.floor(random() * 12)),
          target: [2, 5, 6][difficulty - 1],
          early: [5, 1, 0][difficulty - 1],
          late: [5, 1, 0][difficulty - 1],
        };
      },
      setup(s, { spec }) { Object.assign(s, spec); },
      verify(s) { return { success: s.status === 'won', outcome: s.status, score: s.points }; },
      counterfactual(s) {
        return [{ ...s, beats: s.beats.map((beat, index) => index > s.beat ? beat + 1 : beat) },
          { ...s, _rng: (s._rng ^ 1) >>> 0 }];
      },
    },
  };
})();
