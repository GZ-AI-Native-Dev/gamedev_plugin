  const moves = [
    { id: 'left', type: 'left' },
    { id: 'right', type: 'right' },
    { id: 'wait', type: 'wait', idle: true },
  ];
  const chapters = ['intake', 'proof', 'release'];
  const beats = [
    'packet', 'license', 'promise', 'call', 'copy', 'file', 'carry',
    'shape', 'credit', 'terms', 'audience', 'proof', 'return', 'repair',
    'mount', 'crew', 'check', 'size', 'sign', 'delivery', 'release',
  ];
  const restricts = (S) => S.material === 'feature' && !S.permission && (
    (config.restriction === 'ND' && S.edited) ||
    (config.restriction === 'SA' && S.edited && !S.open) ||
    (config.restriction === 'NC' && S.commercial)
  );
  const cleared = (S) => S.material === 'house' || (S.credit && !restricts(S));
  const spend = (S, minutes = 1) => { S.time -= minutes; };
  const repair = (S) => {
    // An author can separately permit a specific use. Editing the release
    // settings can also bring the proposal back within the public grant.
    if (config.restriction === 'ND') S.edited = false;
    if (config.restriction === 'SA') S.open = true;
    if (config.restriction === 'NC') S.commercial = false;
  };
  const terminal = { feature: 'won', alternate: 'won', house: 'won',
    hold: 'lost', rights: 'lost', attribution: 'lost', late: 'lost', quiet: 'lost' };
  const status = (S) => terminal[S.ending] ?? 'playing';
  const phase = (S) => chapters[Math.min(2, Math.floor(S.index / 7))];
  function pressure(S) {
    // In intake only the promise can close an opportunity. Proof adds both
    // permission predicates. Release introduces the audience and handoff tests.
    const activeConstraints = S.index < 7 ? 1 : S.index < 14 ? 3 : 5;
    const budget = config.tiers[S.tier].minutes;
    const spent = Math.min(1, Math.max(0, 1 - S.time / budget));
    return (activeConstraints + spent + Math.max(0, S.rush) / config.rushMax) / 7;
  }
  const decision = (S) => beats[S.index] === 'return' ? S.room : beats[S.index] ?? 'release';
  const progress = (S) => {
    const estimate = 0.11 + .025 * Math.min(S.time, 22) + .019 * Math.min(S.reach, S.target + 3)
      + .025 * Math.min(S.trust, 6) + .018 * S.index + (S.credit ? .11 : 0)
      + (S.material !== 'none' ? .04 : 0) + (S.permission ? .045 : 0)
      + (S.proofed ? .045 : 0) + (S.reserved || S.volunteer ? .14 : 0)
      + (S.delivered ? .18 : 0) - (restricts(S) ? .17 : 0);
    return status(S) === 'won' ? 1 : Math.max(.01, Math.min(.98, estimate * .72));
  };

  function start(tier, surprise, rush) {
    const { minutes, target, standby } = config.tiers[tier];
    return {
      index: 0, tier, time: minutes, reach: 0, target, trust: 1, pressure: 1 / 7, standby,
      material: 'none', promise: 'none', room: 'none', ending: 'none',
      edited: false, credit: false, open: false, commercial: false, permission: false,
      proofed: false, volunteer: false, reserved: false, delivered: false,
      rush: -1, _rush: rush, _surprise: surprise, notice: 'opening', last: '', events: [],
      ok: true, history: [],
    };
  }

  function actions(S) {
    const beat = decision(S);
    if (beat === 'packet') return [{ id: 'open', type: 'open' }, moves[2]];
    if (beat === 'license') return [{ id: 'read', type: 'read' }, moves[2]];
    if (beat === 'copy' && S.promise !== 'editor') return [moves[0], moves[2]];
    if (beat === 'side-room' && !restricts(S)) return [moves[1], moves[2]];
    if (beat === 'mount' && (S.room !== 'front-desk' || !S.reserved || S.promise !== 'editor')) return [moves[0], moves[2]];
    if (beat === 'sign' && S.material !== 'feature') return [moves[0], moves[2]];
    return moves;
  }

  function tags(S, { id }) {
    if (id === 'wait') return [];
    const beat = decision(S);
    if (beat === 'credit' || (beat === 'release' && S.material !== 'house')) {
      return [id === 'left' ? 'K2:follow' : 'K2:violate'];
    }
    if (beat === 'sign' && S.material === 'feature' && !S.permission) {
      return [id === 'left' ? 'K1:follow' : 'K1:violate'];
    }
    return [];
  }

  function finish(S, id) {
    if (id === 'wait') return 'hold';
    if (id === 'right') S.credit = false;
    if (S.time < 0) return 'late';
    if (cleared(S) && S.reach >= S.target && S.delivered) {
      return { feature: 'feature', alternate: 'alternate', house: 'house' }[S.material];
    }
    // This rung has a staffed reserve desk. It substitutes entirely house-owned
    // material when today's submission cannot go out.
    if (S.standby && S.reach >= S.target && (S.delivered || S.reserved)) {
      S.material = 'house';
      S.edited = S.commercial = S.permission = false;
      return 'house';
    }
    if (!S.credit && S.material !== 'house') return 'attribution';
    if (restricts(S)) return 'rights';
    if (!S.delivered) return 'late';
    return 'quiet';
  }

  function apply(S, { id }) {
    const beat = decision(S);
    const left = ['left', 'open', 'read'].includes(id);
    const right = id === 'right';
    const acted = left || right;
    S.last = left ? 'left' : id;
    S.notice = id === 'wait' ? 'wait' : beat + '-' + (left ? 'left' : id);
    S.ok = acted;
    if (!acted && beat !== 'release') spend(S);

    switch (beat) {
      case 'packet':
        if (left) S.reach++;
        break;
      case 'license':
        if (left) S.trust++;
        break;
      case 'promise':
        if (left) { S.promise = 'creator'; S.trust += 2; }
        if (right) { S.promise = 'editor'; S.reach += 2; }
        break;
      case 'call':
        if (left) { spend(S); S.trust += 2; }
        if (right) { S.reserved = true; S.reach++; }
        break;
      case 'copy':
        S.material = right ? 'alternate' : 'feature';
        if (left) S.reach += 5;
        break;
      case 'file':
        if (left) { spend(S); S.proofed = true; }
        if (right) S.reach++;
        break;
      case 'carry':
        if (left) S.trust++;
        if (right) S.reach++;
        break;
      case 'shape':
        if (right) { S.edited = true; S.reach += config.restriction === 'SA' ? 4 : 2; }
        if (left) S.reach++;
        break;
      case 'credit':
        if (left) { spend(S); S.credit = true; }
        if (right) S.reach++;
        break;
      case 'terms':
        if (left) S.open = true;
        if (right) S.reach++;
        break;
      case 'audience':
        if (left) { S.reach++; S.trust++; }
        if (right) { S.commercial = true; S.reach += 2; }
        break;
      case 'proof':
        if (left) S.trust++;
        if (right) S.reach++;
        S.room = left && S.promise === 'creator' && S.trust >= config.returnTrust + S._surprise
          ? 'side-room' : 'front-desk';
        break;
      case 'side-room':
        if (left) { spend(S, 2); S.permission = true; }
        if (right) { S.volunteer = true; S.reach += 2; }
        break;
      case 'front-desk':
        if (left) { spend(S); S.reserved = true; }
        if (right) S.reach++;
        break;
      case 'repair':
        if (left && restricts(S)) { spend(S, S.proofed ? 1 : 3); repair(S); }
        break;
      case 'mount':
        if (left && S.material === 'alternate') S.reach++;
        if (left && S.material === 'feature') S.reach++;
        if (right) { S.material = 'house'; S.credit = S.permission = false; S.reach = Math.max(2, S.reach - 6); }
        break;
      case 'crew':
        if (left) { spend(S); S.volunteer = true; }
        if (right) S.reach += 2;
        break;
      case 'check':
        if (left && !S.credit && S.material !== 'house') { spend(S, S.proofed ? 1 : 2); S.credit = true; }
        if (right) S.reach++;
        break;
      case 'size':
        if (left && S.reserved) S.reach += 2;
        if (right) { spend(S, 2); S.reach += 3; }
        break;
      case 'sign':
        if (!acted) break;
        S.proofed = true;
        if (S.material !== 'feature') break;
        if (left && restricts(S)) {
          spend(S, 2);
          repair(S);
        }
        if (right) {
          if (config.restriction === 'ND') S.edited = true;
          if (config.restriction === 'SA') { S.edited = true; S.open = false; }
          if (config.restriction === 'NC') S.commercial = true;
          S.reach++;
        }
        break;
      case 'delivery':
        if (left) {
          spend(S, Math.max(0, 2 + S.rush - Number(S.volunteer) * 2));
          S.delivered = S.proofed || S.reserved || S.volunteer;
        }
        if (right) {
          spend(S, S.rush);
          S.delivered = S.reserved || S.volunteer;
        }
        break;
      case 'release':
        S.ending = finish(S, id);
        S.notice = S.ending;
        S.ok = status(S) === 'won';
        break;
    }
    S.index++;
    if (S.index === 14) S.rush = S._rush;
    S.pressure = pressure(S);
    S.history.push({ beat, id });
    S.events = [S.notice];
  }

  function observe(S) {
    const { index, time, reach, target, trust, material, promise, room, edited, credit, open, commercial,
      permission, proofed, volunteer, reserved, delivered, rush, standby } = S;
    return { index, time, reach, target, trust, material, promise, room, edited, credit, open, commercial,
      permission, proofed, volunteer, reserved, delivered, rush, standby, restriction: config.restriction };
  }

  window.GAME_RULES = {
    config, status, phase, decision, actions, tags, apply, progress,
    init(seed, { int }) { return start(config.browserTier, int(0, 1), int(0, config.rushMax)); },
    env: {
      observe,
      task({ difficulty }, random) {
        return { tier: difficulty, surprise: Math.floor(random() * 2), rush: Math.floor(random() * (config.rushMax + 1)) };
      },
      setup(S, { spec }) { Object.assign(S, start(spec.tier, spec.surprise, spec.rush)); },
      verify(S) {
        const outcome = status(S);
        return { outcome, success: outcome === 'won', score: outcome === 'won' ? S.reach : 0,
          metrics: { turns: S.index, minutes: S.time, audience: S.reach, trust: S.trust, ending: S.ending } };
      },
      counterfactual(S) {
        return [{ ...S, _rng: S._rng ^ 711,
          _surprise: S.index <= 11 ? 1 - S._surprise : S._surprise,
          _rush: S.rush < 0 ? (S._rush + 1) % (config.rushMax + 1) : S._rush }];
      },
    },
  };
