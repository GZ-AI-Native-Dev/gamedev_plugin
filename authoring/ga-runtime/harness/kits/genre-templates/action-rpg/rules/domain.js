  const { rooms, gear, tiers } = config;
  const phases = ['opening', 'service', 'service', 'finale'];
  const status = (S) => S.good === rooms.length ? 'won' : S.loss ? 'lost' : 'playing';
  const emit = (S, notice, ok = true) => {
    S.notice = notice;
    S.events.push(notice);
    S.ok = ok;
  };

  function enter(S, index) {
    const room = S.route[index];
    S.mode = 'fight';
    S.bay = index;
    S.enemy = {
      ...room, left: room.latches, stance: 'open', clock: room.window,
      aimX: 0, aimY: 0, aimRow: true,
    };
    // Later bays start one tile outside the short bar's reach, on a visible diagonal.
    S.x = index === 0 ? 0 : room.side;
    S.y = index === 0 ? 1 : 2;
    S.cooldown = 0;
    S.dodgeCooldown = 0;
    S.time = tiers[S.tier].limits[index];
    S.pressure = Math.min(1, room.damage / (room.window + room.windup));
  }

  function start(seed, tier, random, split = 'plain') {
    const rule = tiers[tier];
    const route = rooms.map((room, index) => {
      const side = random() < 0.5 ? -1 : 1;
      const splitAxis = index === rooms.length - 1 ? { train: 'x', heldout: 'y' }[split] : undefined;
      const axis = index === 0 ? 'x' : splitAxis ?? (random() < 0.5 ? 'x' : 'y');
      const variation = index > 0 && random() < 0.5 ? room.bias : 0;
      return {
        axis, side, attack: room.attack, latches: rule.latches[index],
        afterFirstThreshold: Math.max(1, (room.afterFirstThreshold ?? room.threshold + variation) + rule.thresholdOffset),
        threshold: Math.max(1, room.threshold + rule.thresholdOffset + variation),
        window: room.window + rule.windowBonus, windup: room.windup + rule.windupBonus,
        damage: Math.max(1, room.damage + rule.damageOffset),
      };
    });
    const S = {
      seed, tier, route, round: 0, good: 0, bad: 0, target: rooms.length, gear: 'quick',
      hp: rule.hp, hpMax: rule.hp, supplies: rule.supplies, notice: '', events: [], last: '', ok: false,
      guide: 0, loss: '', reward: 0, torque: 0,
    };
    enter(S, 0);
    return S;
  }

  function actions(S) {
    if (S.mode === 'bench') return [...fits, wait];
    if (S.guide === 0) return [strike, ...moves.filter(({ dy }) => !dy), wait];
    const walk = moves.filter(({ dx, dy }) => walkable(S, S.x + dx, S.y + dy));
    return [
      ...(!S.cooldown ? (S.guide === 2 ? [strike, crossStrike] : [strike]) : []),
      ...(!S.dodgeCooldown ? [dodge] : []),
      ...walk,
      ...(S.supplies && S.hp < S.hpMax ? [patch] : []),
      wait,
    ];
  }

  function wind(S) {
    Object.assign(S.enemy, {
      stance: 'warn', clock: S.enemy.windup, aimX: S.x, aimY: S.y,
      aimRow: Math.abs(S.y) >= Math.abs(S.x),
    });
  }

  function gradeStrike(S, cross) {
    const tool = gear[S.gear];
    if (distance(S.x, S.y) > tool.reach) return 'outOfReach';
    if (S.enemy.stance !== 'open') return 'shuttered';
    return torque(tool, S.enemy.axis, S.x, S.y, cross) >= S.enemy.threshold ? 'released' : 'glanced';
  }

  function clear(S) {
    S.good++;
    S.round++;
    S.reward += 0.55;
    emit(S, S.good === rooms.length ? 'allClear' : 'bayClear');
    if (S.good !== rooms.length) {
      S.mode = 'bench';
      S.time = 12;
    }
  }

  function sidestep(S) {
    const candidates = moves.map(({ dx, dy }) => ({ x: S.x + dx, y: S.y + dy }))
      .filter(({ x, y }) => walkable(S, x, y));
    // Leave the marked footprint if possible, then preserve the better leverage angle.
    const grade = ({ x, y }) => {
      const hazard = S.enemy.stance === 'warn' && threatens(S.enemy, x, y);
      return Number(!hazard) * 100 + torque(gear[S.gear], S.enemy.axis, x, y) - 2 * distance(x, y);
    };
    const next = candidates.reduce((best, cell) => grade(cell) > grade(best) ? cell : best);
    S.x = next.x;
    S.y = next.y;
  }

  function lose(S, reason) {
    S.loss = reason;
    S.bad = rooms.length - S.good;
    S.reward -= 1;
    emit(S, reason, false);
  }

  function apply(S, action) {
    S.events = [];
    S.notice = '';
    S.ok = false;
    S.last = action.id;
    S.reward = -0.015;
    S.time--;
    if (S.mode === 'bench') {
      if (action.type === 'fit') {
        S.gear = action.gear;
        S.hp = Math.min(S.hpMax, S.hp + config.benchHeal);
        enter(S, S.round);
        emit(S, 'fitted');
      } else if (S.time <= 0) {
        lose(S, 'timeOut');
      }
      return;
    }
    // Only the first contact begins the lesson. Inputs still spend the bay clock.
    if (S.guide === 0 && action.id !== 'strike') {
      if (action.type === 'move') {
        S.x += action.dx;
        S.guide = 2;
        emit(S, 'moved');
      }
      if (S.time <= 0) lose(S, 'timeOut');
      return;
    }

    S.cooldown = Math.max(0, S.cooldown - 1);
    S.dodgeCooldown = Math.max(0, S.dodgeCooldown - 1);
    if (action.type === 'move') {
      S.x += action.dx;
      S.y += action.dy;
      emit(S, 'moved');
    } else if (action.id === 'dodge') {
      sidestep(S);
      S.dodgeCooldown = 2;
      emit(S, 'slipped');
    } else if (action.id === 'patch') {
      S.supplies--;
      S.hp = Math.min(S.hpMax, S.hp + config.patchHeal);
      emit(S, 'patched');
    } else if (action.type === 'strike') {
      const verdict = gradeStrike(S, action.cross);
      S.torque = verdict === 'shuttered' || verdict === 'outOfReach' ? 0 : torque(gear[S.gear], S.enemy.axis, S.x, S.y, action.cross);
      S.cooldown = gear[S.gear].recovery;
      emit(S, verdict, verdict === 'released');
      if (verdict === 'released') {
        S.reward += 0.18;
        S.enemy.left--;
        S.enemy.threshold = S.enemy.afterFirstThreshold;
        if (!S.enemy.left) {
          clear(S);
          return;
        }
      }
    }

    if (S.guide === 0) {
      S.guide = 1;
      wind(S);
      S.enemy.clock = 1;
      return;
    }
    S.guide = 2;
    S.enemy.clock--;
    if (S.enemy.clock <= 0 && S.enemy.stance === 'open') {
      wind(S);
    } else if (S.enemy.clock <= 0) {
      const exposed = threatens(S.enemy, S.x, S.y);
      if (exposed && action.id !== 'dodge') {
        const damage = Math.min(S.hp, S.enemy.damage);
        S.hp -= damage;
        S.reward -= damage * 0.06;
        emit(S, 'clipped', false);
      } else if (action.id === 'dodge') {
        emit(S, 'slipped');
      } else {
        S.events.push('missedStrike');
      }
      S.enemy.stance = 'open';
      S.enemy.clock = S.enemy.window;
    }
    if (!S.hp) lose(S, 'noStamina');
    else if (S.time <= 0) lose(S, 'timeOut');
  }

  function actionTags(S, action) {
    if (action.type !== 'strike' || S.enemy.stance !== 'open') return [];
    const tool = gear[S.gear];
    if (distance(S.x, S.y) > tool.reach || tool.force * tool.arm * (action.cross ? .92 : 1) < S.enemy.threshold) return [];
    return [gradeStrike(S, action.cross) === 'released' ? 'K1:follow' : 'K1:violate'];
  }

  function progress(S) {
    if (S.mode === 'bench') return (S.good - 0.02) / rooms.length;
    const tool = gear[S.gear];
    const e = S.enemy;
    const freed = 1 - e.left / e.latches;
    const distanceToDrive = distance(S.x, S.y);
    const straight = torque(tool, e.axis, S.x, S.y);
    const strongest = S.guide < 2 ? straight : Math.max(straight, torque(tool, e.axis, S.x, S.y, true));
    const lever = Math.min(1, strongest / e.threshold);
    const contact = distanceToDrive <= tool.reach && lever === 1 ? 0.24 : 0.10 * lever + 0.07 / distanceToDrive;
    const viable = tool.force * tool.arm >= e.threshold ? 0.11 : 0;
    const threatened = e.stance === 'warn' && e.clock === 1 && threatens(e, S.x, S.y);
    const opening = Number(e.stance === 'open') * 0.018 + Number(!S.cooldown) * 0.025;
    const timeLeft = S.time / tiers[S.tier].limits[S.bay];
    const bay = 0.54 * freed + contact + viable + 0.075 * S.hp / S.hpMax + 0.04 * timeLeft +
      opening - Number(threatened) * 0.06;
    return (S.good + bay) / rooms.length;
  }

  function observe(S) {
    const { side, afterFirstThreshold, ...visibleEnemy } = S.enemy;
    const next = S.mode === 'bench' ? S.route[S.round] : null;
    return {
      round: S.round, good: S.good, bad: S.bad, target: S.target, mode: S.mode, guide: S.guide,
      x: S.x, y: S.y, hp: S.hp, hpMax: S.hpMax, time: S.time, supplies: S.supplies, tier: S.tier,
      enemy: visibleEnemy, gear: S.gear, cooldown: S.cooldown, dodgeCooldown: S.dodgeCooldown,
      nextThreshold: next?.threshold ?? 0, nextWindow: next?.window ?? 0,
    };
  }

  window.GAME_RULES = {
    config, init: (seed, tools) => start(seed, config.browserTier, tools.rand),
    status, actions, apply, progress, phase: (S) => phases[Math.min(S.round, phases.length - 1)],
    tags: actionTags,
    env: {
      observe,
      task({ difficulty, split }, random) {
        return { tier: difficulty, split, layout: Math.floor(random() * 0x100000000) };
      },
      setup(S, { spec }) {
        let word = (S.seed ^ spec.layout) >>> 0;
        const random = () => {
          word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
          return word / 0x100000000;
        };
        Object.assign(S, start(S.seed, spec.tier, random, spec.split));
      },
      counterfactual(S) {
        const alternative = copy(S);
        alternative._rng = (S._rng ^ 311) >>> 0;
        alternative.enemy.afterFirstThreshold++;
        alternative.route.slice(S.round + 1).forEach((bay) => { bay.side *= -1; bay.threshold++; });
        return [alternative];
      },
      reward: (S) => S.reward + Number(status(S) === 'won'),
      verify(S) {
        const outcome = status(S);
        return { success: outcome === 'won', outcome, score: S.good,
          metrics: { drives: S.good, stamina: S.hp, supplies: S.supplies, beats: S.turn } };
      },
    },
  };
