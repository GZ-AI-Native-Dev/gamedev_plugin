  const action = (id) => ({ id, type: id.replace(/-\d$/, '') });
  const rigKeys = ['spot', 'bait', 'depth'];
  const capFor = (S) => S.target - 1;
  const qualified = (S, counts) => counts.reduce((sum, count) => sum + Math.min(capFor(S), count), 0);
  const beginner = (S) => S.tier === 0;
  const deadline = (S) => beginner(S) ? config.loanerTicks : config.rounds;
  const status = (S) => S.good >= S.target ? 'won' : S.round >= deadline(S) ? 'lost' : 'playing';
  const keepWeather = (card) => card % 3;
  const measureSize = (card) => Math.floor(card / 3) % 15;
  const fightIndex = (card) => Math.floor(card / 45);
  const profile = (S, spot = S.spot) => {
    const fish = config.sites[spot];
    return { fish, bait: fish, depth: fish || Number(S.light === 'glare') };
  };
  const alignment = (S, spot) => {
    const rig = profile(S, spot);
    return Number(S.spot === spot) + Number(S.bait === rig.bait) + Number(S.depth === rig.depth);
  };
  const needed = (S, spot) => S.counts[config.sites[spot]] < capFor(S);
  const bestAlignment = (S) => Math.max(...[0, 1].map((spot) => needed(S, spot) ? alignment(S, spot) : 0));
  const change = (S, id) => {
    const [key, value] = id.split('-');
    return { ...S, [key]: Number(value) };
  };
  const lastLight = (S) => S.round >= config.beats[1];
  const clearLine = (S) => Object.assign(S, { mode: 'ready', drift: 0, tension: 0, distance: 0, pulse: 0, slack: 0, grace: 0 });
  const pull = (S) => S.fight[S.pulse % S.fight.length] ?? 0;
  const limit = (S) => config.lineLimit[S.tier] - Number(lastLight(S)) * 8;
  const stretch = (S) => S.tension + pull(S) + 16;
  const modeGrade = { ready: 0, drift: .11, nibble: .22, bite: .28, fight: .39 };

  function fail(S, id, event) {
    clearLine(S);
    S.bad++;
    S.lastFailure = event;
    result(S, id, event, false);
  }

  function land(S, id) {
    const fish = profile(S).fish;
    S.counts[fish]++;
    const before = S.good;
    S.good = qualified(S, S.counts);
    S.scored = S.good - before;
    S.catchLog.push({ fish, size: S.size, spot: S.spot });
    clearLine(S);
    result(S, id, 'landed', true);
  }

  register({
    start(S, random) {
      // Encounter cards are private and indexed by elapsed ticks, so a replay
      // can change the rig without advancing a second random stream.
      const future = Array.from({ length: deadline(S) }, () => Math.floor(random() * 45 * config.fights.length));
      return clearLine({ ...S, target: config.targets[S.tier], spot: config.sites.indexOf(0), bait: 0, depth: 0,
        casts: 0, counts: [0, 0], light: 'soft', weather: keepWeather(future[0]), middayGlare: keepWeather(future[0]) !== 0,
        catchLog: [], scored: 0, future, fight: [], size: 0, startingDistance: 0 });
    },
    alternate(card) { return (card + 44) % (45 * config.fights.length); },
    actions(S) {
      const names = {
        ready: ['cast'],
        drift: ['mend', 'strike', 'recast'],
        nibble: ['strike'],
        bite: ['strike'],
        fight: ['reel', 'yield'],
      }[S.mode];
      if (beginner(S)) {
        if (S.mode === 'drift' || S.mode === 'nibble') return [wait];
        if (S.mode === 'bite') return [action('strike'), wait];
      }
      if (S.mode === 'ready' && S.casts) {
        const keys = beginner(S) ? ['spot'] : rigKeys;
        names.push(...keys.map((key) => key + '-' + (1 - S[key])));
      }
      return [...names.map(action), wait];
    },
    phase(S) {
      return S.round < config.beats[0] ? 'opening' : lastLight(S) ? 'last-light' : 'survey';
    },
    tags(S, a) {
      const { id } = a;
      if (S.mode === 'ready') {
        if (id === 'cast') return [alignment(S, S.spot) === 3 ? 'K1:follow' : 'K1:violate'];
        if (id.includes('-')) {
          const before = bestAlignment(S);
          const after = bestAlignment(change(S, id));
          if (after !== before) return [after > before ? 'K1:follow' : 'K1:violate'];
        }
      }
      if (id === 'strike') return [S.mode === 'bite' ? 'K2:follow' : 'K2:violate'];
      if (S.mode === 'bite' && id === 'wait' && S.grace === 0) return ['K2:violate'];
      if (S.mode === 'nibble' && id === 'wait') return ['K2:follow'];
      if (S.mode === 'fight') {
        if (id === 'reel') return [stretch(S) >= limit(S) ? 'K3:violate' : 'K3:follow'];
        if (id === 'yield' && pull(S) >= 20) return ['K3:follow'];
        if (!beginner(S) && pull(S) < 20 && id === 'yield' && S.slack >= 1) return ['K3:violate'];
      }
      return [];
    },
    advantage(S) {
      const fit = bestAlignment(S) * .14;
      const useful = needed(S, S.spot) && alignment(S, S.spot) === 3;
      const gain = S.mode === 'fight'
        ? (1 - S.distance / S.startingDistance) * .49 + (limit(S) - S.tension) * .0012 - S.slack * .075
        : S.mode === 'drift' ? (2 - S.drift) * .052 : 0;
      return cap(fit + (useful ? modeGrade[S.mode] + gain : 0), .98) - S.round * .0055;
    },
    observe(S) {
      const { round, good, bad, target, spot, bait, depth, mode, casts, counts, light, weather,
        tension, distance, catchLog, notice } = S;
      return { round, good, bad, target, spot, bait, depth, mode, casts, counts: clone(counts), light, weather,
        tension, distance, loaner: beginner(S), pull: pull(S), lineLimit: limit(S), catchLog: clone(catchLog), notice };
    },
    apply(S, a) {
      const { id } = a;
      const card = S.future[S.round];
      const cost = id.startsWith('spot-') ? 2 : 1;
      S.scored = 0;
      const finish = () => {
        S.round = Math.min(deadline(S), S.round + cost);
        const card = S.future[S.round];
        if (card !== undefined && S.mode === 'ready') {
          S.weather = keepWeather(card);
          S.light = S.round >= config.beats[0] && S.round < config.beats[1] && S.middayGlare ? 'glare' :
            lastLight(S) ? 'fading' : 'soft';
          if (beginner(S)) {
            const { bait, depth } = profile(S);
            Object.assign(S, { bait, depth });
          }
        }
      };
      if (S.mode === 'ready') {
        if (id === 'cast') {
          const rig = profile(S);
          const match = alignment(S, S.spot) === 3;
          const delay = S.casts === 0 ? (beginner(S) ? 1 : 2) : config.shelter[S.spot] === S.weather ? 1 : 2;
          S.casts++;
          S.mode = 'drift';
          S.drift = delay;
          S.encounter = match;
          S.size = config.sizeBase[rig.fish] + measureSize(card);
          S.fight = config.fights[S.casts === 1 ? 0 : fightIndex(card)];
          result(S, id, 'castIn', true);
        } else if (id !== 'wait') {
          const [key, value] = id.split('-');
          S[key] = Number(value);
          result(S, id, key + 'Changed', true);
        } else result(S, id, 'waterMoves', true);
      } else if (S.mode !== 'fight') {
        if (id === 'recast') fail(S, id, 'retrieved');
        else if (id === 'strike') {
          if (S.mode !== 'bite') fail(S, id, 'pulledEarly');
          else {
            const fish = profile(S).fish;
            S.mode = 'fight';
            S.distance = S.startingDistance = config.distances[fish] + Number(lastLight(S)) - Number(beginner(S));
            S.tension = config.startTension[fish];
            result(S, id, 'hooked', true);
          }
        } else if (S.mode === 'bite') {
          if (S.grace === 0) fail(S, id, 'pulledLate');
          else {
            S.grace--;
            result(S, id, 'firmBite', true);
          }
        }
        else if (S.mode === 'nibble') {
          S.mode = 'bite';
          S.grace = Number(beginner(S));
          result(S, id, 'firmBite', true);
        } else {
          S.drift -= id === 'mend' ? 2 : 1;
          if (S.drift > 0) result(S, id, 'waterMoves', true);
          else if (S.encounter) {
            S.mode = 'nibble';
            result(S, id, 'nibble', true);
          } else if (S.drift <= -1) fail(S, id, 'noContact');
          else result(S, id, 'waterMoves', true);
        }
      } else if (id === 'reel') {
        S.tension = stretch(S);
        S.slack = 0;
        if (S.tension >= limit(S)) fail(S, id, 'snapped');
        else {
          S.distance -= beginner(S) ? 2 : 1;
          if (S.distance <= 0) land(S, id);
          else {
            S.pulse++;
            result(S, id, 'gainedLine', true);
          }
        }
      } else {
        const surge = pull(S) >= 20;
        S.tension = Math.max(5, S.tension + pull(S) - (id === 'yield' ? 41 : 16));
        S.slack = surge ? 0 : S.slack + (id === 'yield' && !beginner(S) ? 2 : 1);
        if (S.tension >= limit(S)) fail(S, id, 'snapped');
        else if (S.slack >= 3) fail(S, id, 'slackEscape');
        else {
          S.pulse++;
          result(S, id, id === 'yield' ? 'gaveLine' : 'heldLine', true);
        }
      }
      finish();
    },
  });

  window.GAME_RULES.status = status;
  window.GAME_RULES.env.verify = (S) => {
    const counts = [0, 0];
    for (const record of S.catchLog) counts[record.fish]++;
    const score = qualified(S, counts);
    const outcome = score >= S.target ? 'won' : S.round >= deadline(S) ? 'lost' : 'playing';
    return { success: outcome === 'won', outcome, score,
      metrics: { ticks: S.round, catchCount: S.catchLog.length, bluegill: counts[0], catfish: counts[1], target: S.target } };
  };
  window.GAME_RULES.env.reward = (S) => S.scored * .2 + ({ won: 1, lost: -1, playing: 0 })[status(S)];
