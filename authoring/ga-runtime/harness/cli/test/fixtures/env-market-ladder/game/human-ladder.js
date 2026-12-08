// Browser adapter for ga.env.ladder.v1. The game owns rules, input and rendering.
const ELO_SCALE = 400 / Math.log(10);
const MIN_UNCERTAINTY = 60;
const INITIAL_RATING = 1000;
const INITIAL_UNCERTAINTY = 160;

export const DIFFICULTY_WINDOW = Object.freeze({ min: 0.2, max: 0.8, target: 0.4 });

export function expectedScore(rating, opponentRating) {
  return 1 / (1 + 10 ** ((opponentRating - rating) / 400));
}

export function updateRating({ rating, uncertainty }, opponentRating, points) {
  if (!Number.isFinite(rating) || !Number.isFinite(opponentRating)
    || !Number.isFinite(uncertainty) || uncertainty < MIN_UNCERTAINTY
    || ![0, 0.5, 1].includes(points)) {
    throw new Error('Invalid rating inputs');
  }
  const expected = expectedScore(rating, opponentRating);
  // One Gaussian update to the logistic Elo likelihood at the current estimate.
  // Close matches provide more information than near-certain results.
  const variance = 1 / (1 / uncertainty ** 2 + expected * (1 - expected) / ELO_SCALE ** 2);
  return {
    rating: rating + variance * (points - expected) / ELO_SCALE,
    uncertainty: Math.max(MIN_UNCERTAINTY, Math.sqrt(variance)),
  };
}

function taskKey({ split, seed, difficulty, scenario }) {
  return JSON.stringify([split, seed, difficulty, scenario ?? null]);
}

function sameGame(game, expected) {
  return game?.id === expected.id && game.version === expected.version
    && (expected.digest === undefined || game.digest === expected.digest);
}

const sameState = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function validateLadder(ladder, game, { seat = 'player' } = {}) {
  if (ladder?.format !== 'ga.env.ladder.v1' || !sameGame(ladder.game, game)
    || !Array.isArray(ladder.bots) || !ladder.bots.length) {
    throw new Error('Incompatible browser ladder');
  }
  for (const { name, rating, traces } of ladder.bots) {
    if (typeof name !== 'string' || !Number.isFinite(rating) || !Array.isArray(traces)
      || !traces.length || traces.some(({ initial, frames, outcomes }) =>
        initial?.format !== 'ga.env.snapshot.v1' || !sameGame(initial.game, ladder.game)
        || initial.task?.split !== 'showcase' || !Number.isSafeInteger(initial.task.seed)
        || initial.state?.seed !== initial.task.seed || !Array.isArray(frames)
        || !Number.isFinite(outcomes?.[seat]?.score))) {
      throw new Error('Expected complete solo showcase traces');
    }
  }
  return ladder;
}

export function chooseMatch(ladder, profile) {
  const { min, max, target } = DIFFICULTY_WINDOW;
  const used = new Set(profile.used);
  const champion = ladder.bots.at(-1); // makeLadder orders bots by measured performance.
  const championTraces = new Map(champion.traces.map((trace) => [taskKey(trace.initial.task), trace]));
  const candidates = ladder.bots.map((bot) => ({ bot, expected: expectedScore(profile.rating, bot.rating) }))
    .filter(({ expected }) => expected >= min && expected <= max)
    .sort((a, b) => Math.abs(a.expected - target) - Math.abs(b.expected - target));
  for (const { bot, expected } of candidates) {
    for (const trace of bot.traces) {
      const key = taskKey(trace.initial.task);
      const championTrace = championTraces.get(key);
      if (!used.has(key) && championTrace && sameState(trace.initial.state, championTrace.initial.state)) {
        return { bot, expected, trace, championTrace };
      }
    }
  }
  return null;
}

export function scoreAgainst(player, opponent) {
  if (!Number.isFinite(player) || !Number.isFinite(opponent)) throw new Error('Expected verified scores');
  return player === opponent ? 0.5 : Number(player > opponent);
}

export function createRatingStore(game, { storage } = {}) {
  const key = 'ga.human-ladder.v1:' + JSON.stringify([game.id, game.version, game.digest ?? null]);
  let profile = { rating: INITIAL_RATING, uncertainty: INITIAL_UNCERTAINTY, used: [] };
  function read() {
    try {
      const saved = JSON.parse(storage?.getItem(key) ?? 'null');
      if (Number.isFinite(saved?.rating) && Number.isFinite(saved.uncertainty)
        && saved.uncertainty >= MIN_UNCERTAINTY && Array.isArray(saved.used)
        && saved.used.every((task) => typeof task === 'string')) {
        profile = saved;
      }
    } catch { /* An unavailable store leaves an in-memory profile. */ }
    return { ...profile, used: [...profile.used] };
  }
  function record(match, playerScore, { seat = 'player' } = {}) {
    const previous = read();
    const task = match.trace.initial.task;
    if (task.split !== 'showcase') throw new Error('Rated games require a showcase task');
    const points = scoreAgainst(playerScore, match.trace.outcomes[seat].score);
    const id = taskKey(task);
    if (previous.used.includes(id)) return { profile: previous, points, recorded: false };
    profile = { ...updateRating(previous, match.bot.rating, points), used: [...previous.used, id] };
    try { storage?.setItem(key, JSON.stringify(profile)); }
    catch { storage = undefined; }
    return { profile: read(), points, recorded: true };
  }
  return { read, record };
}

// Keep the same JSON encoding and FNV-1a as harness/cli/lib/env.mjs.
export function stateHash(state) {
  const json = JSON.stringify(state);
  let hash = 2166136261;
  for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}

function canonical(value) {
  return JSON.stringify(value, (_key, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]));
  });
}

const moveKey = (move) => canonical(typeof move === 'string' ? { id: move } : move);

export function replayChampion({ trace, human, world, seat = 'player', decisionKey = (before) => before.turn }) {
  if (!sameState(human.initial, trace.initial.state)) {
    throw new Error('Replay and player need the same starting state');
  }
  const decisions = new Map();
  for (const choice of human.decisions) {
    const key = decisionKey(choice.before, choice.move);
    if (decisions.has(key)) throw new Error('Duplicate player decision key');
    decisions.set(key, choice);
  }
  world.restore(trace.initial.state);
  const beats = trace.frames.map((frame, index) => {
    const before = world.snapshot();
    const moves = Object.fromEntries(Object.entries(frame.decisions).map(([id, { move }]) => [id, move]));
    const move = moves[seat];
    if (move === undefined) throw new Error('Replay frame is missing the comparison seat');
    const player = decisions.get(decisionKey(before, move));
    const { tags } = world.step(moves);
    const after = world.snapshot();
    if (stateHash(after) !== frame.hash || !sameState(after, frame.state)
      || canonical(tags) !== canonical(frame.tags)) {
      throw new Error('Champion replay diverged at frame ' + (index + 1));
    }
    const knowledge = [...new Set([...(tags[seat] ?? []), ...(player?.tags ?? [])])];
    const highlight = Boolean(player && moveKey(player.move) !== moveKey(move) && knowledge.length);
    return { before, after, move, player, knowledge, highlight, hash: frame.hash };
  });
  const outcome = world.verify();
  if (!outcome?.[seat] || canonical(outcome) !== canonical(trace.outcomes)) {
    throw new Error('Champion replay outcome does not match the verifier');
  }
  return { beats, outcome };
}
