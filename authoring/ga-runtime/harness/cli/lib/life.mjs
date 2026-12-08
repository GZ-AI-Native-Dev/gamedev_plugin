import { openGame } from './runtime.mjs';
import { idleMotionEvidence } from './anim.mjs';
import { gamePlatforms, platformViewport } from './presentation.mjs';

const MAX_ACTIONS = 12;
const RESPONSE_MS = 300;
const OPENING_MS = 3600;
const STEP_MS = 430;
const LOAD_MS = 8000;

function sampleIndices(trace) {
  const picks = new Set(trace.slice(0, 4).map((_, i) => i));
  const actions = new Set(trace.slice(0, 4));
  for (let i = 4; i < trace.length; i++) {
    if (picks.size >= MAX_ACTIONS - 3) break;
    if (!actions.has(trace[i])) {
      picks.add(i);
      actions.add(trace[i]);
    }
  }
  for (const fraction of [.4, .7, 1]) picks.add(Math.floor((trace.length - 1) * fraction));
  for (let i = 0; picks.size < MAX_ACTIONS && i < trace.length; i++) picks.add(i);
  return [...picks].sort((a, b) => a - b);
}

// Runs in the browser. Read the latest actual paint on successive animation frames.
async function watch({ trace, picks, responseMs, openingMs, stepMs, seed, dialogueSampleStartMs }) {
  const G = window.__GA__;
  const poses = new Set(['idle', 'walk', 'work', 'react', 'celebrate', 'fail']);
  const cast = new Map();
  const speech = new Map();
  const depthModes = new Set();
  let largestCast = 0;

  function contains(rect, { x, y }) {
    return x >= rect.left && y >= rect.top && x <= rect.right && y <= rect.bottom;
  }

  function hasDepth(depth) {
    const { mode, origin: o, across: x, away: y, raised: z } = depth ?? {};
    if (!['isometric', 'layered', 'orthographic', 'perspective'].includes(mode)) return false;
    if (![o, x, y, z].every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))) return false;
    const area = Math.abs((x.x - o.x) * (y.y - o.y) - (x.y - o.y) * (y.x - o.x));
    return area >= 12 && o.y - z.y >= 3;
  }

  function shown(element) {
    if (!element) return false;
    const r = element.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && element.checkVisibility({
      checkOpacity: true, checkVisibilityCSS: true,
    });
  }

  function frame() {
    const world = [...document.querySelectorAll('[data-ga-world]')].find(shown);
    const sample = window.__GA_LIFE__();
    if (!world || !sample) return [];
    const worldRect = world.getBoundingClientRect();
    const visible = new Map();
    for (const a of sample.actors ?? []) {
      if (typeof a.id !== 'string' || !a.id || !['player', 'npc'].includes(a.role) || !poses.has(a.state)
        || !Number.isInteger(a.revision) || a.height < 8 || !Number.isFinite(a.height)) continue;
      const center = { x: a.x + worldRect.left, y: a.y + a.height / 2 + worldRect.top };
      if (!contains(worldRect, center) || center.x < 0 || center.y < 0
        || center.x >= innerWidth || center.y >= innerHeight) continue;
      visible.set(a.id, a);
      cast.set(a.id, a.role);
    }
    largestCast = Math.max(largestCast, visible.size);
    if (hasDepth(sample.depth)) depthModes.add(sample.depth.mode);

    for (const bubble of document.querySelectorAll('[data-ga-life-speech]')) {
      const { gaLifeSpeech: id, speaker, recipient, kind, exchange } = bubble.dataset;
      if (!id || speech.has(id) || !['bark', 'exchange'].includes(kind)
        || !shown(bubble) || !shown(bubble.querySelector('canvas, img'))) continue;
      const actor = visible.get(speaker);
      const line = bubble.querySelector('[data-ga-life-line]');
      if (!actor || !shown(line) || !line.textContent.trim()) continue;
      const box = bubble.getBoundingClientRect();
      const tail = Number.parseFloat(bubble.style.getPropertyValue('--tail')) || 0;
      if (Math.abs(actor.y + worldRect.top - box.bottom) > 24
        || Math.abs(actor.x + worldRect.left - (box.left + box.width / 2 + tail)) > 14) continue;
      speech.set(id, { speaker, recipient, kind, exchange });
    }
    return [...visible.values()];
  }

  const observe = async (ms, each) => {
    const start = performance.now();
    let elapsed;
    do {
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      elapsed = performance.now() - start;
      each?.(frame(), elapsed);
      if (!each) frame();
    } while (elapsed < ms);
  };

  G.reset(seed);
  await observe(openingMs);
  const actions = [];
  let at = 0;
  for (const index of picks) {
    const gap = at < index;
    while (at < index) {
      if (G.step(trace[at++]) === false) throw new Error('informed trace did not replay');
    }
    if (gap) await observe(100);
    const id = trace[at++];
    const before = frame();
    if (G.step(id) === false) throw new Error(`sampled action "${id}" was rejected`);
    const revisions = new Map(before.map((a) => [a.id, a.revision]));
    const states = new Map(before.map((a) => [a.id, a.state]));
    const changed = new Set();
    const reactions = new Map();
    await observe(stepMs, (actors, elapsed) => {
      for (const a of actors) {
        if (a.action !== id || a.revision <= (revisions.get(a.id) ?? -1) || a.state === 'idle') continue;
        if (states.has(a.id) && states.get(a.id) !== a.state) changed.add(a.id);
        if (!reactions.has(a.id)) reactions.set(a.id, Math.round(elapsed));
      }
    });
    actions.push({ index, id, stateChanges: [...changed],
      reactions: [...reactions].map(([actor, ms]) => ({ actor, ms, prompt: ms <= responseMs })) });
  }

  if (dialogueSampleStartMs !== undefined) {
    G.reset(seed);
    await new Promise((resolve) => setTimeout(resolve, dialogueSampleStartMs));
    await observe(openingMs);
  }
  const lines = [...speech.values()];
  const npcInteractions = new Set();
  const playerInteractions = new Set();
  for (const line of lines) {
    if (line.kind !== 'exchange' || !line.exchange || line.speaker === line.recipient) continue;
    const roles = [cast.get(line.speaker), cast.get(line.recipient)];
    if (!roles.every(Boolean)) continue;
    const answered = lines.some((reply) => reply.exchange === line.exchange && reply.kind === 'exchange'
      && reply.speaker === line.recipient && reply.recipient === line.speaker);
    if (answered) (roles.every((role) => role === 'npc') ? npcInteractions : playerInteractions).add(line.exchange);
  }
  return { cast: [...cast].map(([id, role]) => ({ id, role })), largestCast, lines, actions,
    depthModes: [...depthModes], npcInteractions: npcInteractions.size, playerInteractions: playerInteractions.size };
}

export async function lifeSuite({ pkg, browser, base }) {
  const seed = pkg.manifest.shots?.seeds?.[0] ?? 1000;
  const platform = gamePlatforms(pkg.manifest)[0];
  const viewport = platformViewport(pkg.manifest, platform);
  const lang = pkg.languages.default;
  const game = await openGame(browser, pkg, base, { seed, viewport, lang, fast: false });
  const { page, context, agentReady, readinessError, errors } = game;
  try {
    if (!agentReady) return { status: 'NOT_RUN', summary: readinessError ?? 'browser agent unavailable', details: { errors } };
    // Publishing the witness was the existing opt-in for cast-based scenes.
    const legacyCast = await page.evaluate(() => typeof window.__GA_LIFE__ === 'function');
    const castMode = pkg.manifest.life?.cast ?? (legacyCast ? 'ensemble' : 'scene');
    if (castMode === 'scene') {
      const decoder = await context.newPage();
      await page.bringToFront();
      const evidence = await idleMotionEvidence(page, decoder);
      return { status: evidence.pass ? 'PASS' : 'FAIL',
        summary: evidence.pass ? 'Scene motion is visible during at least half of the idle samples'
          : 'Scene is static during more than half of the idle samples',
        details: { seed, platform, lang, ...evidence, cast: { status: 'NOT_APPLICABLE',
          summary: pkg.manifest.life?.cast === 'scene' ? 'ga.json declares scene motion without character acting'
            : 'Scene motion is the default evidence for games without a declared cast witness' } } };
    }
    const requiredCast = castMode === 'ensemble' ? 2 : 1;
    const dialogue = pkg.manifest.life?.dialogue ?? (castMode === 'ensemble' ? 'npc-exchange' : 'none');
    const depth = pkg.manifest.life?.depth ?? (castMode === 'ensemble' ? 'spatial' : 'flat');
    try {
      await page.waitForFunction(() => typeof window.__GA_LIFE__ === 'function' && window.__GA_LIFE__(),
        null, { timeout: LOAD_MS, polling: 50 });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      return { status: 'FAIL', summary: 'no painted cast or depth witness. Publish __GA_LIFE__ from the current painted frame.', details: { seed, errors } };
    }
    const episode = await page.evaluate(([options, s]) =>
      window.__GA_AGENTS__.episode('informed', s, { ...options, keepTrace: true }), [pkg.playtest, seed]);
    if (episode.error || !episode.trace.length) {
      return { status: 'FAIL', summary: episode.error ?? 'no legal play to sample', details: { seed, errors } };
    }
    const dialogueSampleStartMs = dialogue === 'none' ? undefined : pkg.manifest.life?.dialogueSampleStartMs;
    const sample = await page.evaluate(watch, { trace: episode.trace, picks: sampleIndices(episode.trace),
      responseMs: RESPONSE_MS, openingMs: OPENING_MS, stepMs: STEP_MS, seed, dialogueSampleStartMs });
    const missed = sample.actions.filter((a) => !a.reactions.some((r) => r.prompt));
    const stateChanges = sample.actions.reduce((count, a) => count + a.stateChanges.length, 0);
    const speakers = [...new Set(sample.lines.map((line) => line.speaker))];
    const barks = sample.lines.filter((line) => line.kind === 'bark').length;
    const problems = [];
    if (errors.length) problems.push(errors[0]);
    if (sample.largestCast < requiredCast) problems.push(castMode === 'ensemble'
      ? 'fewer than two visible characters share a frame' : 'no visible character in a sampled frame');
    if (!stateChanges) problems.push('no visible character state changes after sampled actions');
    if (missed.length) problems.push(`${missed.length}/${sample.actions.length} actions had no visible reaction within ${RESPONSE_MS} ms`);
    if (dialogue === 'npc-exchange' && (speakers.length < 2 || !barks)) problems.push('need visible dialogue from at least two speakers and a bark');
    if (dialogue === 'npc-exchange' && !sample.npcInteractions) problems.push('no reciprocal NPC exchange shown');
    if (dialogue === 'barks' && !barks) problems.push('no visible bark anchored to a character');
    if (depth === 'spatial' && !sample.depthModes.length) problems.push('no measurable world depth');
    const checks = {};
    if (dialogue === 'none') checks.dialogue = { status: 'NOT_APPLICABLE', summary: 'Cast configuration has no spoken or written lines' };
    if (depth === 'flat') checks.depth = { status: 'NOT_APPLICABLE', summary: 'Cast configuration uses a flat composition' };
    return { status: problems.length ? 'FAIL' : 'PASS',
      summary: problems.length ? problems.join('; ')
        : `${sample.cast.length} visible characters, ${sample.actions.length} responsive actions, ${sample.lines.length} lines from ${speakers.length} speakers, ${sample.npcInteractions} NPC exchanges, ${sample.depthModes.join(', ')} depth`,
      details: { seed, platform, lang, ...sample, checks, dialogueSampleStartMs, stateChanges, speakers, barks,
        responseMs: RESPONSE_MS, problems, errors } };
  } finally {
    await context.close();
  }
}
