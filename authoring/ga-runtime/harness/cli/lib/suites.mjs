import { checkRuleSources, ruleSourceProblems } from '../../skills/ga-domain/rule-sources.mjs';
// Every suite returns { status: 'PASS' | 'FAIL' | 'NOT_RUN', summary, details }.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BROWSER_READY_MS, RESULT_PRESENTATION_MS, launchBrowser, openGame, imageStats, tighten } from './runtime.mjs';
import { BLIND_REPORT, blindSuite as blind, packageBytes, packageJSON, playableIdentity } from './blind.mjs';
import { copySuite } from './copy.mjs';
import { firstlook } from './firstlook.mjs';
import { openingEvidence } from './ux.mjs';
import { driveWitness, validWitnessCase, witnessMatches, witnessObservation } from './live-input.mjs';
import { canvasTextSkipped, gamePlatforms, inspectCanvasSurface, isCanvasOnly, orient,
  platformSkipped, platformViewport, VIEWPORTS } from './presentation.mjs';
import { saveReplay } from './replay.mjs';
import { describeTextOcclusion, textOcclusions } from './art-text.mjs';
export { blind };

const PASS = 'PASS', FAIL = 'FAIL', NOT_RUN = 'NOT_RUN';
const result = (status, summary, details = {}) => ({ status, summary, details });
const rate = (eps) => (eps.length ? eps.filter((e) => e.status === 'won').length / eps.length : 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const pct = (x) => `${Math.round(x * 100)}%`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function withGame(ctx, opts, fn) {
  const g = await openGame(ctx.browser, ctx.pkg, ctx.base, opts);
  try {
    if (opts.requireAgent && !g.agentReady) throw new Error(`browser agent unavailable: HTTP ${g.httpStatus}; ${[g.readinessError, ...g.errors].filter(Boolean).join('; ')}`);
    return await fn(g);
  } finally { await g.context.close(); }
}

async function episodes(ctx, policy, requested, extra = {}, seed0 = 1000) {
  const items = [], errors = [];
  try {
    await withGame(ctx, { seed: seed0 }, async ({ page, agentReady, readinessError, httpStatus, errors: pageErrors, url }) => {
      if (!agentReady) {
        errors.push({ seed: seed0, error: readinessError || 'browser agent did not start', httpStatus, pageErrors, url });
        return;
      }
      for (let i = 0; i < requested; i++) {
        const seed = seed0 + i;
        try {
          items.push(await page.evaluate(([a, s, o]) => window.__GA_AGENTS__.episode(a, s, o),
            [policy, seed, { ...ctx.pkg.playtest, ...extra }]));
        } catch (error) {
          errors.push({ seed, error: String(error.message || error).split('\n')[0], pageErrors, url });
        }
      }
    });
  } catch (error) {
    errors.push({ seed: seed0, error: String(error.message || error).split('\n')[0] });
  }
  return { policy, requested, completed: items.length, seed0, errors, items };
}

// Cache the expensive policy corpus and bound competing browser contexts.
async function runs(ctx, keys) {
  const pt = ctx.pkg.playtest;
  const rules = (ctx.pkg.knowledge?.rules || []).filter((r) => r.kind === 'skill').map((r) => r.id);
  const jobs = [
    ['idle', 'idle', pt.idleEpisodes],
    ['random', 'random', pt.randomEpisodes],
    ['informed', 'informed', pt.episodes, { keepTrace: true }],
    ['noisy', 'noisy', pt.episodes, {}, 2000],
    ...rules.map((k) => [`mis:${k}`, 'misconception', pt.episodes, { rule: k }]),
  ].filter(([key]) => (!keys || keys.includes(key)) && !ctx._runs?.corpus[key]);
  const previous = ctx._runs ?? { corpus: {} };
  const corpus = previous.corpus;
  let next = 0;
  const workers = Array.from({ length: Math.min(ctx.policyConcurrency ?? 1, jobs.length) }, async () => {
    while (next < jobs.length) {
      const [key, ...args] = jobs[next++];
      corpus[key] = await episodes(ctx, ...args);
    }
  });
  await Promise.all(workers);
  ctx._runs = { ...previous, ...Object.fromEntries(jobs.map(([key]) => [key, corpus[key].items])) };
  return ctx._runs;
}

function requireCorpus(runs, keys, { checkEpisodes = true } = {}) {
  const samples = keys.map((key) => {
    const { items, ...sample } = runs.corpus[key];
    return { key, ...sample, invalid: items.filter((e) => e.error || e.emptyActions || e.badIdle || e.nonfinite.length)
      .map(({ seed, error, emptyActions, badIdle, nonfinite }) => ({ seed, error, emptyActions, badIdle, nonfinite })) };
  });
  const incomplete = samples.find((s) => !s.completed || s.completed !== s.requested || s.errors.length);
  if (incomplete) return result(NOT_RUN, `${incomplete.key}: ${incomplete.completed}/${incomplete.requested} episodes completed${incomplete.errors[0] ? ` (seed ${incomplete.errors[0].seed}: ${incomplete.errors[0].error})` : ''}`, { corpus: samples });
  const invalid = checkEpisodes && samples.find((s) => s.invalid.length);
  if (invalid) return result(FAIL, `${invalid.key}: ${invalid.invalid.length} invalid episodes (seed ${invalid.invalid[0].seed}: ${invalid.invalid[0].error || (invalid.invalid[0].emptyActions ? 'empty legal actions' : invalid.invalid[0].badIdle ? 'expected one idle action' : 'non-finite state')})`, { corpus: samples });
  return null;
}

export async function launch(ctx) {
  return withGame(ctx, { fast: false }, async ({ page, errors, apiReady, agentReady, readinessError, httpStatus, url }) => {
    if (httpStatus !== 200) return result(FAIL, `entry returned HTTP ${httpStatus}`, { url, errors, readinessError });
    if (!apiReady) return result(FAIL, readinessError || 'Expose window.__GA__ (version 1) when the game is ready', { url, errors, readinessError });
    if (!agentReady) return result(FAIL, 'browser agent injection failed', { url, errors, readinessError });
    await wait(1500);
    const api = await page.evaluate(() => {
      const need = ['reset', 'state', 'status', 'legalActions', 'step', 'progress', 'snapshot', 'restore', 'actionTags'];
      const missing = need.filter((k) => typeof window.__GA__[k] !== 'function');
      let acts = [], json = true;
      try { acts = window.__GA__.legalActions(); JSON.stringify(window.__GA__.state()); } catch { json = false; }
      return { missing, json, status: window.__GA__.status(), n: acts.length, idle: acts.filter((a) => a.idle).length,
        noId: acts.filter((a) => typeof a.id !== 'string').length };
    });
    const problems = [];
    if (api.missing.length) problems.push(`missing API: ${api.missing.join(', ')}`);
    if (!api.json) problems.push('state() is not JSON-serialisable');
    if (api.status !== 'playing') problems.push(`status() is "${api.status}" at start`);
    if (api.n === 0) problems.push('no legal actions at start');
    if (api.idle !== 1) problems.push(`${api.idle} idle actions at start (need exactly 1)`);
    if (api.noId) problems.push(`${api.noId} actions without a string id`);
    if (errors.length) problems.push(`${errors.length} page errors`);
    return result(problems.length ? FAIL : PASS, problems.join('; ') || 'loads, API complete, no errors',
      { url, errors: errors.slice(0, 10), api });
  });
}

export async function render(ctx) {
  const profiles = {};
  for (const platform of ['desktop', 'phone']) {
    if (!gamePlatforms(ctx.pkg.manifest).includes(platform)) {
      profiles[platform] = platformSkipped(platform);
      continue;
    }
    const { manifest } = ctx.pkg;
    const viewport = platform === 'desktop' && (manifest.platforms === undefined || manifest.viewport)
      ? ctx.pkg.viewport : platformViewport(manifest, platform);
    profiles[platform] = await renderProfile(ctx, platform, viewport);
  }
  const measurements = Object.values(profiles);
  const issue = measurements.find(({ status }) => status === FAIL) ?? measurements.find(({ status }) => status === NOT_RUN);
  return result(issue?.status ?? PASS, issue?.summary ?? 'drawn and alive on supported platforms', { ...(profiles.desktop.details.start ? profiles.desktop.details : profiles.phone.details), profiles });
}

async function renderProfile(ctx, platform, { width, height }) {
  mkdirSync(ctx.shotsDir, { recursive: true });
  return withGame(ctx, { fast: false, viewport: { width, height } }, async ({ page, apiReady, httpStatus, readinessError, errors }) => {
    if (!apiReady) return result(platform === 'phone' ? FAIL : NOT_RUN,
      `${platform} ${width}×${height}: ${readinessError ?? "Game API is missing"}`, { httpStatus, readinessError, errors });
    await wait(600);
    if (isCanvasOnly(ctx.pkg.manifest)) {
      const problem = await page.evaluate(inspectCanvasSurface);
      if (problem) return result(FAIL, problem, { platform, width, height });
    }
    const suffix = platform === 'phone' ? '-phone' : '';
    const s0 = await page.screenshot({ path: path.join(ctx.shotsDir, `render${suffix}-0-start.png`) });
    await wait(1500);
    const s1 = await page.screenshot({ path: path.join(ctx.shotsDir, `render${suffix}-1-later.png`) });
    const [a, b] = [await imageStats(ctx.browser, s0), await imageStats(ctx.browser, s1)];
    const problems = [];
    if (a.variance < 40 || a.colors < 12) problems.push(`first frame looks blank (variance ${a.variance.toFixed(1)}, ${a.colors} colours)`);
    if (a.hash === b.hash) problems.push('nothing moves on screen during 1.5 s');
    return result(problems.length ? FAIL : PASS, problems.length ? `${platform}: ${problems.join('; ')}` : `drawn (${a.colors} colours) and alive`,
      { platform, width, height, start: a, later: b });
  });
}

function actionControls(requireAll) {
  const acts = window.__GA__.legalActions();
  const visible = new Set();
  for (const el of document.querySelectorAll('[data-ga-action]')) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility === 'visible'
        && !el.matches(':disabled') && !el.closest('[inert]')) {
      visible.add(el.getAttribute('data-ga-action'));
    }
  }
  const ids = acts.map(({ id }) => id);
  const missing = ids.filter((id) => !visible.has(id));
  const target = (acts.find((a) => !a.idle && visible.has(a.id)) || acts.find((a) => visible.has(a.id)))?.id;
  if (requireAll && (!target || missing.length)) return false;
  return { ids, missing, target };
}

async function inputWitness(ctx, spec) {
  if (spec.version !== 2 || !Array.isArray(spec.cases) || !spec.cases.length) {
    return result(NOT_RUN, 'input witness needs version 2 and at least one case');
  }
  const records = [];
  const ids = new Set();
  for (const item of spec.cases) {
    if (!validWitnessCase(item) || ids.has(item.id)) {
      return result(NOT_RUN, 'invalid input witness declaration', { witness: { version: 2, records } });
    }
    ids.add(item.id);
    const record = { id: item.id, status: NOT_RUN, events: [] };
    records.push(record);
    await withGame(ctx, { fast: false, injectAgent: false, seed: item.seed ?? 17 }, async ({ page, apiReady, errors, readinessError }) => {
      if (!apiReady) { record.error = errors[0] || readinessError || 'Game API unavailable'; return; }
      const before = await page.evaluate(witnessObservation, item.expect);
      record.before = before;
      try {
        await driveWitness(page, item.events, { record: (event) => record.events.push(event) });
        await page.waitForFunction(witnessMatches, { check: item.expect, previous: before, requireChange: true }, { timeout: BROWSER_READY_MS });
        record.status = PASS;
      } catch (error) {
        record.status = FAIL;
        record.error = error.message.split('\n')[0];
      }
      record.after = await page.evaluate(witnessObservation, item.expect);
    });
  }
  const failed = records.find(({ status }) => status === FAIL);
  const status = failed ? FAIL : records.every((record) => record.status === PASS) ? PASS : NOT_RUN;
  return result(status, failed ? `input witness "${failed.id}": ${failed.error}` : `${records.filter((record) => record.status === PASS).length}/${records.length} live input witnesses passed`,
    { witness: { version: 2, records } });
}

export async function input(ctx) {
  const declaration = ctx.pkg.manifest.inputWitness;
  if (declaration !== undefined) {
    const pointerLock = Array.isArray(declaration?.cases) && declaration.cases.some((item) =>
      item?.expect?.source === 'pointerLock' || (Array.isArray(item?.events) && item.events.some((event) =>
        event?.when?.source === 'pointerLock')));
    // The lightweight the verification browser headless shell can reject native pointer lock.
    if (pointerLock && ctx.browser.browserType().name() === 'chromium' && !ctx.browserChannel && !process.env.GA_CHROMIUM_CHANNEL) {
      const { browser, ...availability } = await launchBrowser('chromium', { channel: 'chromium' });
      if (!browser) return result(NOT_RUN, 'The full verification browser is unavailable for the pointer-lock witness.', { availability });
      try { return await inputWitness({ ...ctx, browser }, declaration); }
      finally { await browser.close(); }
    }
    return inputWitness(ctx, declaration ?? {});
  }
  if (isCanvasOnly(ctx.pkg.manifest)) return result(FAIL, 'Canvas-only input needs a version 2 live input witness');
  return withGame(ctx, { fast: false }, async ({ page, agentReady, readinessError, errors, httpStatus }) => {
    if (!agentReady) return result(NOT_RUN, readinessError || 'no browser agent', { errors, httpStatus });
    // The rules API may be ready before the first frame positions the controls.
    let cov;
    try {
      const ready = await page.waitForFunction(actionControls, true, { polling: 50, timeout: BROWSER_READY_MS });
      try { cov = await ready.jsonValue(); }
      finally { await ready.dispose(); }
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      cov = await page.evaluate(actionControls, false);
    }
    if (!cov.target) return result(FAIL, 'no legal action has a visible [data-ga-action] element', { ...cov, errors });
    const before = await page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state()));
    await page.locator(`[data-ga-action="${cov.target}"]:visible`).first().click();
    await wait(400);
    const after = await page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state()));
    const problems = [];
    if (before === after) problems.push(`clicking "${cov.target}" did not change the state`);
    if (cov.missing.length) problems.push(`actions with no clickable element: ${cov.missing.join(', ')}`);
    return result(problems.length ? FAIL : PASS, problems.join('; ') || `clicked "${cov.target}", state changed; all ${cov.ids.length} actions clickable`, cov);
  });
}

export async function determinism(ctx) {
  // Replay several recorded games on fresh pages and compare the state after every step.
  const seeds = [7, 11, 23, 42, 99];
  const traces = await withGame(ctx, { seed: 7, requireAgent: true }, ({ page }) => page.evaluate(([o, ss]) =>
    ss.map((s) => window.__GA_AGENTS__.episode('random', s, { ...o, keepTrace: true, maxSteps: 150 }).trace), [ctx.pkg.playtest, seeds]));
  const replayOnFreshPage = () => withGame(ctx, { seed: 7, requireAgent: true }, ({ page }) => page.evaluate(([ss, ts]) =>
    ss.map((s, i) => window.__GA_AGENTS__.runScript(s, ts[i])), [seeds, traces]));
  const [a, b] = [await replayOnFreshPage(), await replayOnFreshPage()];
  const diffs = [];
  let replay;
  // In test mode nothing may advance the state except step(): no timers, no animation-driven rules.
  const drift = await withGame(ctx, { seed: 7, requireAgent: true }, async ({ page }) => {
    const h0 = await page.evaluate(() => { window.__GA__.reset(7); return window.__GA_AGENTS__.hash(window.__GA__.state()); });
    await wait(1500);
    return h0 !== (await page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state())));
  });
  if (drift) replay = { mode: 'browser', seed: 7, actions: [], waitMs: 1500 };
  if (drift) diffs.push('the state changes by itself in test mode (?fast=1) without any step(): pause timers/loops when agents drive the game');
  seeds.forEach((s, i) => {
    if (a[i].missing.length || b[i].missing.length) {
      const step = Math.min(a[i].hashes.length, b[i].hashes.length);
      replay ??= { mode: 'browser', seed: s, actions: traces[i].slice(0, step) };
      diffs.push(`seed ${s}: action "${(a[i].missing[0] || b[i].missing[0])}" unavailable on replay`);
      return;
    }
    const k = a[i].hashes.findIndex((h, j) => h !== b[i].hashes[j]);
    if (k >= 0) {
      replay ??= { mode: 'browser', seed: s, actions: traces[i].slice(0, k) };
      diffs.push(`seed ${s}: diverges at step ${k}`);
    }
  });
  const steps = traces.reduce((n, t) => n + t.length, 0);
  return result(diffs.length ? FAIL : PASS, diffs.length ? `not deterministic: ${diffs.slice(0, 3).join('; ')}`
    : `${seeds.length} games (${steps} actions) replayed identically step by step`,
    { diffs, steps, ...(replay && { replayFile: await saveReplay(ctx, 'determinism', replay) }) });
}

export async function restart(ctx) {
  const simulation = await withGame(ctx, { seed: 3, requireAgent: true }, async ({ page, apiReady }) => {
    if (!apiReady) return result(NOT_RUN, 'Game API is missing. Run ga verify <dir> --only launch and fix the entry or readiness handshake.');
    const r = await page.evaluate(() => {
      const A = window.__GA_AGENTS__, G = window.__GA__;
      G.reset(3); const h0 = A.hash(G.state());
      A.episode('random', 3, { maxSteps: 25, rollouts: 1, rolloutDepth: 1 });
      const mid = A.hash(G.state());
      G.reset(3); const h1 = A.hash(G.state());
      const snap = G.snapshot(); G.step(G.legalActions()[0]); G.restore(snap);
      return { h0, mid, h1, restoreOk: A.hash(G.state()) === h1 };
    });
    const problems = [];
    if (r.h0 !== r.h1) problems.push('reset(seed) does not return to the initial state');
    if (r.mid === r.h0) problems.push('25 random actions left the state unchanged');
    if (!r.restoreOk) problems.push('restore(snapshot()) does not reproduce the state');
    return result(problems.length ? FAIL : PASS, problems.join('; ') || 'reset and snapshot/restore are exact', r);
  });
  if (simulation.status !== PASS) return simulation;

  return withGame(ctx, { seed: 3, fast: false, requireAgent: true }, async ({ page }) => {
    const retry = page.locator('[data-ga-ui="restart"]');
    const markedAtLaunch = await retry.count();
    // Reach a result screen: random play first, then the informed policy on the same seed if random never ends.
    let policy = 'random';
    let episode = await page.evaluate(([name, options]) =>
      window.__GA_AGENTS__.episode(name, 3, options), [policy, ctx.pkg.playtest]);
    if (episode.status === 'playing' && !episode.error) {
      policy = 'informed';
      episode = await page.evaluate(([name, options]) =>
        window.__GA_AGENTS__.episode(name, 3, options), [policy, ctx.pkg.playtest]);
    }
    // A result screen may create its Restart control only when the run ends.
    if (!markedAtLaunch && !await retry.count()) return simulation;
    const details = { ...simulation.details, playerRestart: { policy, statusBefore: episode.status, steps: episode.steps } };
    if (episode.error || episode.emptyActions || episode.badIdle || episode.nonfinite.length) {
      return result(FAIL, 'Player Restart setup hit an invalid episode', { ...details, episode });
    }
    if (episode.status === 'playing') {
      return result(NOT_RUN, 'No terminal state reached for the player Restart check', details);
    }
    const control = retry.filter({ visible: true }).first();
    try {
      await control.waitFor({ state: 'visible', timeout: RESULT_PRESENTATION_MS });
    } catch (error) {
      details.playerRestart.error = error.message.split('\n')[0];
      return result(FAIL, 'Player Restart did not appear on the result screen', details);
    }
    try {
      await control.click({ timeout: BROWSER_READY_MS });
      await page.waitForFunction(() => window.__GA__?.status() === 'playing', null, { timeout: BROWSER_READY_MS });
    } catch (error) {
      details.playerRestart.statusAfter = await page.evaluate(() => window.__GA__?.status());
      details.playerRestart.error = error.message.split('\n')[0];
      return result(FAIL, 'Player Restart did not begin a new run', details);
    }
    details.playerRestart.statusAfter = 'playing';
    return result(PASS, 'Player Restart works and reset and snapshot/restore are exact', details);
  });
}

export async function coreLoop(ctx) {
  const keys = ['random', 'informed', 'idle'];
  const R = await runs(ctx, keys);
  const pending = requireCorpus(R, keys, { checkEpisodes: false });
  if (pending) return pending;
  const all = [...R.random, ...R.informed, ...R.idle];
  const errs = all.filter((e) => e.error), nonf = all.filter((e) => e.nonfinite.length);
  const empty = all.filter((e) => e.emptyActions), badIdle = all.filter((e) => e.badIdle);
  const ended = all.filter((e) => e.status !== 'playing').length;
  const problems = [];
  if (errs.length) problems.push(`${errs.length} episodes threw (${errs[0].error.split('\n')[0]})`);
  if (nonf.length) problems.push(`non-finite numbers at ${nonf[0].nonfinite.join(', ')}`);
  if (empty.length) problems.push(`${empty.length} episodes hit an empty action list while playing`);
  if (badIdle.length) problems.push(`${badIdle.length} episodes saw ≠1 idle action`);
  if (!ended) problems.push('no episode ever reached an ending');
  return result(problems.length ? FAIL : PASS,
    problems.join('; ') || `${all.length} episodes ran clean, ${ended} reached an ending`,
    { episodes: all.length, ended });
}

export async function outcome(ctx) {
  const keys = ['idle', 'random', 'informed'];
  const R = await runs(ctx, keys), t = ctx.thresholds;
  const pending = requireCorpus(R, keys);
  if (pending) return pending;
  const w = { idle: rate(R.idle), random: rate(R.random), informed: rate(R.informed) };
  const winSteps = R.informed.filter((e) => e.status === 'won').map((e) => e.steps);
  const lost = [...R.idle, ...R.random, ...R.informed].some((e) => e.status === 'lost');
  const problems = [];
  if (w.informed < t.informedWin) problems.push(`informed agent wins ${pct(w.informed)} (< ${pct(t.informedWin)}): not reliably winnable`);
  if (w.idle > t.idleWin) problems.push(`doing nothing wins ${pct(w.idle)}`);
  if (w.random > t.randomWin) problems.push(`random play wins ${pct(w.random)} (> ${pct(t.randomWin)}): too easy`);
  if (!lost) problems.push('no agent ever lost: the game cannot be lost');
  if (winSteps.length && median(winSteps) < ctx.pkg.playtest.minWinSteps) problems.push(`winning takes only ${median(winSteps)} steps`);
  const sample = Object.fromEntries(keys.map((key) => {
    const { seed0, requested, completed } = R.corpus[key];
    return [key, { completed, requested, wins: R[key].filter(({ status }) => status === 'won').length,
      seedFrom: seed0, seedTo: seed0 + requested - 1 }];
  }));
  const contract = { kind: 'default-browser-episode', thresholds: t, maxSteps: ctx.pkg.playtest.maxSteps,
    minWinSteps: ctx.pkg.playtest.minWinSteps };
  const measured = keys.map((key) => {
    const { completed, requested, wins, seedFrom, seedTo } = sample[key];
    return `${key} ${completed}/${requested}, seeds ${seedFrom}–${seedTo}, ${wins} won`;
  }).join('; ');
  return result(problems.length ? FAIL : PASS,
    problems.length ? `${problems.join('; ')}. Default browser episode (max ${contract.maxSteps} steps, min median win ${contract.minWinSteps}): ${measured}.`
      : `informed ${pct(w.informed)}, random ${pct(w.random)}, idle ${pct(w.idle)}; win in ~${median(winSteps)} steps`,
    { winRates: w, medianWinSteps: median(winSteps), sample, contract });
}

const text = (value) => typeof value === 'string' && !!value.trim();

export async function reviewedLearning(pkg) {
  let review;
  try { review = await packageJSON(pkg.evidenceRoot ?? pkg.root, 'qa/ground-truth.json'); }
  catch (error) {
    return error.code === 'ENOENT' ? result(NOT_RUN, 'Collect the owner’s play and transfer evidence in qa/ground-truth.json')
      : result(FAIL, 'Cannot read qa/ground-truth.json');
  }
  if (review?.version !== 1 || review.buildDigest !== playableIdentity(pkg.root, pkg.manifest).digest) {
    return result(NOT_RUN, 'Ground-truth evidence needs the current playable build');
  }
  const { player, run1, run5, ablation, transfer, domainReviewer } = review;
  const measured = (run) => Number.isFinite(run?.score) && Number.isSafeInteger(run?.mistakes) &&
    run.mistakes >= 0 && text(run.evidence);
  if (!text(player) || !text(domainReviewer) || !measured(run1) || !measured(run5) ||
      !Number.isFinite(ablation?.normalGap) || !Number.isFinite(ablation?.randomizedGap) || !text(ablation.evidence) ||
      !text(transfer?.owner) || !text(transfer.evidence) || transfer.first !== true) {
    return result(NOT_RUN, 'Ground-truth evidence needs a source review, two measured runs, rule ablation and the owner’s transfer attempt');
  }
  if (run5.score <= run1.score || run5.mistakes >= run1.mistakes || ablation.normalGap <= 0 || ablation.randomizedGap > 0) {
    return result(FAIL, 'Ground-truth evidence must show better play by run five and loss of the informed advantage under randomized rules');
  }
  for (const file of new Set([run1.evidence, run5.evidence, ablation.evidence, transfer.evidence])) {
    try {
      if (!(await packageBytes(pkg.evidenceRoot ?? pkg.root, file)).length) return result(NOT_RUN, `Ground-truth evidence is empty: ${file}`);
    } catch (error) {
      return result(error.code === 'ENOENT' ? NOT_RUN : FAIL, `Cannot read ground-truth evidence: ${file}`);
    }
  }
  return result(PASS, 'Sourced rules, run one versus five, rule ablation and owner transfer evidence recorded');
}

export async function groundTruth(ctx) {
  const k = ctx.pkg.knowledge;
  if (!k) return result(FAIL, 'design/knowledge.json is missing');
  const claimsLearning = ctx.pkg.requirements?.learningClaim !== undefined;
  const fullVerification = ctx.fullVerification || ctx.portfolio;
  if (fullVerification || claimsLearning || ctx.pkg.requirements?.ruleSources !== undefined) {
    const citations = await checkRuleSources(ctx.pkg.root, ctx.pkg.requirements, {
      knowledge: k, playable: ctx.pkg.manifest.entry.split('/')[0],
    });
    if (citations.length) return result(FAIL, citations[0], { citations });
  }
  const skills = k.rules.filter((r) => r.kind === 'skill');
  if (!skills.length) return result(FAIL, 'knowledge map has no skill rules: nothing is practised in play');
  if (fullVerification || claimsLearning) {
    const missing = skills.find((rule) => !text(rule.verification) ||
      !['exact', 'simplified', 'fictionalised'].includes(rule.boundary) ||
      (rule.boundary !== 'exact' && !text(rule.boundaryNote)));
    if (missing) return result(FAIL, `${missing.id} needs an accuracy scope and verification case`);
  }
  const keys = ['informed', ...skills.map(({ id }) => `mis:${id}`)];
  const R = await runs(ctx, keys), t = ctx.thresholds;
  const pending = requireCorpus(R, keys);
  if (pending) return pending;
  const base = rate(R.informed);
  const rows = skills.map((r) => {
    const eps = R[`mis:${r.id}`];
    const offeredIn = R.informed.filter((e) => e.offered[`${r.id}:violate`]).length / Math.max(1, R.informed.length);
    const chosen = eps.reduce((n, e) => n + (e.tags[`${r.id}:violate`] || 0), 0);
    const w = rate(eps);
    const problems = [];
    if (offeredIn < 0.5) problems.push(`the misconception is offered in only ${pct(offeredIn)} of games`);
    if (!chosen) problems.push('the misconception agent never got to act it out');
    if (base - w < t.learningGap - 1e-9) problems.push(`acting out the misconception still wins ${pct(w)} vs ${pct(base)}`);
    return { id: r.id, statement: r.statement, winWithMisconception: w, offeredIn, chosen, ok: !problems.length, problems };
  });
  const bad = rows.filter((r) => !r.ok);
  const evidence = !bad.length && claimsLearning
    ? await reviewedLearning(ctx.pkg) : undefined;
  if (evidence && evidence.status !== PASS) {
    return result(evidence.status, evidence.summary, { informedWin: base, rules: rows, evidence });
  }
  return result(bad.length ? FAIL : PASS,
    bad.length ? bad.map((r) => `${r.id}: ${r.problems.join(', ')}`).join('; ')
      : `every skill rule decides the outcome (informed ${pct(base)}; ${rows.map((r) => `${r.id} ${pct(r.winWithMisconception)}`).join(', ')})`,
    { informedWin: base, rules: rows, evidence });
}

export async function readability(ctx) {
  if (isCanvasOnly(ctx.pkg.manifest)) return canvasTextSkipped();
  const t = ctx.thresholds;
  return withGame(ctx, { fast: false, viewport: gamePlatforms(ctx.pkg.manifest).includes('desktop')
    ? orient(VIEWPORTS.reference, ctx.pkg.manifest.orientation) : ctx.pkg.viewport }, async ({ page, apiReady }) => {
    if (!apiReady) return result(NOT_RUN, 'Game API is missing. Run ga verify <dir> --only launch and fix the entry or readiness handshake.');
    await wait(800);
    const scan = () => page.evaluate(([minPx, minC]) => {
      const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const parse = (color) => {
        if (/^rgba?\(/i.test(color)) return color.match(/[\d.]+/g).map(Number);
        if (!CSS.supports('color', color)) return null;
        pixel.clearRect(0, 0, 1, 1);
        pixel.fillStyle = color;
        pixel.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
        const alpha = color.match(/\/\s*([\d.]+)(%)?\s*\)$/);
        return [r, g, b, alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : a / 255];
      };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor);
        if (c && (c.length < 4 || c[3] > 0.85)) return c; if (getComputedStyle(e).backgroundImage !== 'none') return null; } return [255, 255, 255]; };
      const out = { small: [], lowContrast: [], offscreen: [], checked: 0, skipped: 0 };
      const W = innerWidth, H = innerHeight;
      for (const el of document.querySelectorAll('body *')) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own) continue;
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || r.width === 0 || r.height === 0) continue;
        if (el.closest('[aria-hidden="true"]')) continue;
        const text = el.textContent.trim().slice(0, 40);
        out.checked++;
        if (parseFloat(cs.fontSize) < minPx) out.small.push(`${text} (${cs.fontSize})`);
        if (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1) out.offscreen.push(text);
        const fg = parse(cs.color), bg = bgOf(el);
        if (!bg || !fg) { out.skipped++; continue; }
        const [L1, L2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        const c = (L1 + 0.05) / (L2 + 0.05);
        if (c < minC) out.lowContrast.push(`${text} (${c.toFixed(2)}:1)`);
      }
      return out;
    }, [t.minFontPx1080, t.minContrast]);
    const first = await scan();
    const opening = await page.evaluate(textOcclusions);
    // Play a few steps so in-game panels are scanned too.
    await page.evaluate(() => { const G = window.__GA__; for (let i = 0; i < 6 && G.status() === 'playing'; i++) {
      const a = G.legalActions().find((x) => !x.idle) || G.legalActions()[0]; G.step(a); } });
    await wait(600);
    const later = await scan();
    const afterActions = await page.evaluate(textOcclusions);
    const uniq = (a, b) => [...new Set([...a, ...b])];
    const small = uniq(first.small, later.small), low = uniq(first.lowContrast, later.lowContrast), off = uniq(first.offscreen, later.offscreen);
    const problems = [];
    if (small.length) problems.push(`${small.length} texts under ${t.minFontPx1080}px at 1080p: ${small.slice(0, 4).join('; ')}`);
    if (low.length) problems.push(`${low.length} texts under ${t.minContrast}:1 contrast: ${low.slice(0, 4).join('; ')}`);
    if (off.length) problems.push(`${off.length} texts off screen: ${off.slice(0, 3).join('; ')}`);
    const covered = uniq(opening.map(describeTextOcclusion), afterActions.map(describeTextOcclusion));
    if (covered.length) problems.push(`${covered.length} text occlusions: ${covered.slice(0, 3).join('; ')}`);
    return result(problems.length ? FAIL : PASS,
      problems.join('; ') || `${first.checked + later.checked} text elements readable (canvas text not checked)`,
      { small, lowContrast: low, offscreen: off, skippedOverImages: first.skipped + later.skipped,
        occlusions: { opening, afterActions } });
  });
}

// Requirement contract: state checks run here; visual/play verdicts come from the independent review.
export async function spec(ctx) {
  const req = ctx.pkg.requirements;
  if (!req) return result(FAIL, 'requirements.json is missing');
  const lint = lintRequirements(req);
  if (!lint.length && req.ruleSources !== undefined) {
    lint.push(...await checkRuleSources(ctx.pkg.root, req, {
      knowledge: ctx.pkg.knowledge, playable: ctx.pkg.manifest.entry.split('/')[0],
    }));
  }
  if (lint.length) return result(FAIL, `contract invalid: ${lint.slice(0, 3).join('; ')}`, { lint });
  const reviewPath = ctx.pkg.path('qa', 'review.json');
  const review = existsSync(reviewPath) ? JSON.parse(readFileSync(reviewPath, 'utf8')) : { verdicts: [] };
  const reviewDigest = review.session?.buildDigest;
  const stale = !!review.verdicts?.length &&
    reviewDigest !== playableIdentity(ctx.pkg.root, ctx.pkg.manifest).digest;
  const byId = Object.fromEntries((stale ? [] : review.verdicts || []).map((v) => [v.id, v]));
  const rows = [];
  const stateChecks = req.requirements.filter(({ check }) => check.kind === 'state');
  if (ctx.browserUnavailable && stateChecks.length) {
    return result(NOT_RUN, `Requirement contract lint passed. Browser pending for ${stateChecks[0].id}. ${ctx.browserUnavailable.message}`);
  }
  const checkRows = async (page) => {
    for (const r of req.requirements) {
      if (r.check.kind === 'state') {
        const out = await page.evaluate(([seed, ids, expr]) => {
          const res = window.__GA_AGENTS__.runScript(seed, ids);
          try { const ok = Function('s', 'st', `return (${expr});`)(res.state, res.status); return { ok: !!ok, missing: res.missing }; }
          catch (e) { return { ok: false, error: String(e), missing: res.missing }; }
        }, [r.check.seed ?? 1, r.check.script || [], r.check.expect]);
        rows.push({ id: r.id, kind: 'state', status: out.ok && !out.missing.length ? 'built' : 'broken',
          note: out.error || (out.missing.length ? `scripted action ${out.missing[0]} unavailable` : '') });
      } else {
        const v = byId[r.id];
        if (!v) { rows.push({ id: r.id, kind: r.check.kind, status: 'not_assessed', note: stale ? 'review belongs to an older playable build' : 'no reviewer verdict' }); continue; }
        const evidenceOk = v.status !== 'built' || (v.evidence && existsSync(ctx.pkg.path(v.evidence)));
        rows.push({ id: r.id, kind: r.check.kind, status: evidenceOk ? v.status : 'not_assessed',
          note: evidenceOk ? (v.note || '') : `evidence ${v.evidence || '(none)'} not found` });
      }
    }
  };
  if (stateChecks.length) await withGame(ctx, { seed: 1, requireAgent: true }, ({ page }) => checkRows(page));
  else await checkRows();
  const count = (s) => rows.filter((r) => r.status === s).length;
  const first = rows.find(({ status }) => status !== 'built');
  const summary = `${count('built')} built, ${count('missing')} missing, ${count('broken')} broken, ${count('not_assessed')} not assessed of ${rows.length}` +
    (first ? `; ${first.id} ${first.status.replaceAll('_', ' ')}${first.note ? ` (${first.note})` : ''}` : '');
  if (review.reviewer && review.reviewer === review.builder) return result(FAIL, `${summary}; the reviewer is the builder`, { rows });
  return result(count('built') === rows.length ? PASS : FAIL, summary, { rows, reviewer: review.reviewer || null });
}

export function lintRequirements(req) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) return ['contract must be an object'];
  const out = ruleSourceProblems(req);
  if (req.version !== 1) out.push('version must be 1');
  if (!req.frozen) out.push('contract is not frozen');
  const words = typeof req.userWords === 'string' ? req.userWords : '';
  const templateContract = Array.isArray(req.requirements) &&
    req.requirements.some((r) => r?.source === 'template') &&
    !req.requirements.some((r) => r?.source === 'user');
  if (!words.trim() && !templateContract) out.push('userWords (the original request) is empty');
  if (!Array.isArray(req.requirements)) return [...out, 'requirements must be an array'];
  const ids = new Set();
  for (const r of req.requirements) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      out.push('each requirement must be an object');
      continue;
    }
    if (!/^R\d+$/.test(r.id || '')) out.push(`bad id ${r.id}`);
    if (ids.has(r.id)) out.push(`duplicate id ${r.id}`);
    ids.add(r.id);
    if (!['user', 'template', 'domain', 'learning', 'genre', 'harness'].includes(r.source)) out.push(`${r.id}: bad source`);
    if (r.source === 'user' && !r.assumed && !(typeof r.quote === 'string' && r.quote && words.includes(r.quote))) out.push(`${r.id}: user requirement must quote the request verbatim`);
    const k = r.check?.kind;
    if (!['state', 'visual', 'play'].includes(k)) out.push(`${r.id}: bad check.kind`);
    if (k === 'state' && !r.check.expect) out.push(`${r.id}: state check needs "expect"`);
  }
  if (!ids.size) out.push('no requirements');
  return out;
}

// Replay the informed agent's first win slowly and save frames for the reviewer.
export async function capturePath(ctx, every = 8) {
  const R = await runs(ctx, ['informed']);
  const pending = requireCorpus(R, ['informed']);
  if (pending) throw new Error(pending.summary);
  const win = R.informed.find((e) => e.status === 'won') || R.informed[0];
  if (!win) return [];
  mkdirSync(ctx.shotsDir, { recursive: true });
  return withGame(ctx, { seed: win.seed, fast: false }, async ({ page, apiReady, readinessError, errors }) => {
    if (!apiReady) throw new Error(`path replay unavailable: ${[readinessError, ...errors].filter(Boolean).join('; ')}`);
    const files = [];
    await page.evaluate((s) => window.__GA__.reset(s), win.seed);
    await wait(500);
    for (let i = 0; i <= win.trace.length; i++) {
      if (i % every === 0 || i === win.trace.length) {
        await wait(350);
        const f = path.join(ctx.shotsDir, `path-${String(i).padStart(3, '0')}.png`);
        await page.screenshot({ path: f });
        files.push(path.relative(ctx.pkg.evidenceRoot ?? ctx.pkg.root, f));
      }
      if (i < win.trace.length) {
        const id = win.trace[i];
        const applied = await page.evaluate((id) => {
          const api = window.__GA__;
          const action = api.legalActions().find((entry) => entry.id === id);
          return !!action && api.status() === 'playing' && api.step(action) !== false;
        }, id);
        if (!applied) throw new Error(`path replay action "${id}" unavailable at step ${i + 1}`);
      }
    }
    const status = await page.evaluate(() => window.__GA__.status());
    if (status !== win.status) throw new Error(`path replay ended ${status}; plan ended ${win.status}`);
    writeFileSync(path.join(ctx.shotsDir, 'path.json'), JSON.stringify({ seed: win.seed, status: win.status, trace: win.trace }, null, 1));
    return files;
  });
}

function readLevels(ctx) {
  const p = ctx.pkg.path('design', 'levels.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}
function spearman(xs, ys) {
  const rank = (v) => { const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]); const r = Array(v.length);
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const a = rank(xs), b = rank(ys), n = xs.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

// First minute: something meaningful to do at once, and not too much to choose from.
export async function onboarding(ctx) {
  const t = tighten({ maxStartActions: 4 }, ctx.pkg.manifest.onboarding);
  const initial = await withGame(ctx, { seed: 1 }, async ({ page, apiReady }) => {
    if (!apiReady) return result(NOT_RUN, 'Game API is missing. Run ga verify <dir> --only launch and fix the entry or readiness handshake.');
    const r = await page.evaluate(() => { const a = window.__GA__.legalActions(); return { n: a.length, busy: a.filter((x) => !x.idle).length }; });
    const problems = [];
    if (!r.busy) problems.push('at the start the only thing to do is pass');
    if (r.n > t.maxStartActions) problems.push(`${r.n} choices at the very start (≤ ${t.maxStartActions})`);
    const lv = readLevels(ctx);
    if (lv) {
      const b0 = lv.beats[0];
      if (b0.kind !== 'teach') problems.push(`the first beat is "${b0.kind}", not "teach"`);
      if (b0.intendedDifficulty > 2) problems.push(`the first beat is planned at difficulty ${b0.intendedDifficulty} (≤ 2)`);
      const heavy = lv.beats.filter((b) => (b.newConcepts || []).length > 2);
      if (heavy.length) problems.push(`beats introducing > 2 new concepts: ${heavy.map((b) => b.id).join(', ')}`);
    } else problems.push('design/levels.json is missing');
    const report = await packageJSON(ctx.pkg.evidenceRoot ?? ctx.pkg.root, BLIND_REPORT).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (report?.pack?.digest === playableIdentity(ctx.pkg.root, ctx.pkg.manifest).digest) {
      const s = report.firstPurposefulActionSeconds;
      if (typeof s === 'number' && s > 30) problems.push(`the blind player needed ${s} s for the first purposeful action (≤ 30)`);
    }
    return result(problems.length ? FAIL : PASS, problems.join('; ') || `${r.busy} meaningful choices of ${r.n} at the start; first beat teaches`, r);
  });
  // Existing validate callers can still use the opening-choices check on template packages.
  // The full copy and firstlook suites independently require the first-minute contract.
  if (isCanvasOnly(ctx.pkg.manifest)) return { ...initial, details: { ...initial.details, text: canvasTextSkipped() } };
  if (initial.status === NOT_RUN || !Object.hasOwn(ctx.pkg.manifest.onboarding ?? {}, 'firstAction')) return initial;
  const { problems, unavailable, locales } = await openingEvidence(ctx);
  const firstMinute = locales.map(({ lang, start, acted }) => ({
    lang, goals: start.goals, prompts: start.prompts, confirmed: acted.confirmed, next: acted.next,
  }));
  const status = initial.status === FAIL || problems.length ? FAIL : unavailable.length ? NOT_RUN : PASS;
  const summary = initial.status === FAIL ? initial.summary : problems[0] || unavailable[0] ||
    'shipped locales show the goal and first prompt, then confirm the action and show the next prompt';
  return result(status, summary, { ...initial.details, firstMinute, problems, unavailable });
}

// Difficulty: beat mortality by default, or measured campaign pressure at matched turns.
// Thresholds follow harness/skills/ga-level-design/references/levels-json-and-gates.md.
const MIN_RHO = (n) => (n <= 4 ? 0.9 : n === 5 ? 0.8 : n === 6 ? 0.66 : n === 7 ? 0.57 : n === 8 ? 0.55 : 0.5);

function validTurnPressure(plan) {
  const isPath = (parts) => Array.isArray(parts) && parts.length > 0
    && parts.every((part) => typeof part === 'string' && part.length > 0);
  return plan && isPath(plan.turnPath) && isPath(plan.pressurePath)
    && Array.isArray(plan.checkpoints) && plan.checkpoints.length >= 3
    && plan.checkpoints.every((point, i, points) => point && Number.isSafeInteger(point.turn)
      && (i ? point.turn > points[i - 1].turn : point.turn === 0)
      && Number.isInteger(point.intendedDifficulty) && point.intendedDifficulty >= 1 && point.intendedDifficulty <= 5)
    && plan.checkpoints.at(-1).intendedDifficulty - plan.checkpoints[0].intendedDifficulty >= 2;
}

async function measureTurnPressure(ctx, plan, informed, minEntries) {
  const checkpoints = plan.checkpoints.map(({ turn, intendedDifficulty }) => ({ turn, intended: intendedDifficulty }));
  const problems = [];
  const replays = await withGame(ctx, {}, ({ page, apiReady }) => {
    if (!apiReady) throw new Error('Campaign pressure replay could not load the game API');
    return page.evaluate(({ turnPath, pressurePath, checkpoints, episodes }) => {
      const G = window.__GA__;
      const fromState = (state, parts) => parts.reduce((value, key) =>
        value != null && Object.hasOwn(value, key) ? value[key] : undefined, state);
      return episodes.map(({ seed, trace, status, error }) => {
        const samples = [];
        let previous = -1;
        try {
          if (error || !trace?.length || status === 'playing') throw new Error('missing, failed or unfinished informed run');
          G.reset(seed);
          const sample = () => {
            const state = G.state();
            const turn = fromState(state, turnPath);
            if (!Number.isSafeInteger(turn) || turn < 0 || turn < previous) throw new Error('invalid campaign turn');
            if (turn === checkpoints[samples.length] && G.status() === 'playing') {
              const value = fromState(state, pressurePath);
              if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('pressure must be finite and within [0, 1]');
              samples.push(value);
            }
            previous = turn;
          };
          sample();
          for (const id of trace) {
            const move = G.legalActions().find((action) => action.id === id);
            if (!move) throw new Error(`action ${id} unavailable during replay`);
            G.step(move);
            sample();
          }
          if (G.status() !== status) throw new Error('outcome changed during replay');
          return { seed, samples };
        } catch (error) {
          return { seed, samples, error: error.message };
        }
      });
    }, { turnPath: plan.turnPath, pressurePath: plan.pressurePath, checkpoints: checkpoints.map(({ turn }) => turn),
      episodes: informed.map(({ seed, trace, status, error }) => ({ seed, trace, status, error })) });
  });
  const bad = replays.find(({ error }) => error);
  if (bad) problems.push(`campaign pressure replay seed ${bad.seed}: ${bad.error}`);
  const matched = replays.filter(({ samples, error }) => !error && samples.length === checkpoints.length);
  if (matched.length < minEntries) problems.push(`only ${matched.length} informed runs reached all pressure checkpoints (need ≥ ${minEntries})`);
  const rows = checkpoints.map((point, i) => ({ ...point, entered: matched.length,
    measured: matched.length ? matched.reduce((sum, { samples }) => sum + samples[i], 0) / matched.length : null }));
  const need = MIN_RHO(rows.length);
  const rho = matched.length ? spearman(rows.map((row) => row.intended), rows.map((row) => row.measured)) : 0;
  if (matched.length >= minEntries) {
    if (rho < need) problems.push(`measured turn pressure does not follow the plan (ρ = ${rho.toFixed(2)} < ${need})`);
    if (rows.at(-1).measured - rows[0].measured < 0.1 - 1e-9) problems.push('final turn pressure must exceed opening pressure by at least 10 points');
    for (const a of rows) for (const b of rows) {
      if (b.intended - a.intended >= 2 && a.measured - b.measured > 0.1) {
        problems.push(`turn ${b.turn} is planned 2+ bands harder than turn ${a.turn} but measures easier`);
      }
    }
  }
  return { model: 'turnPressure', rho, need, rows, problems, seeds: matched.map(({ seed }) => seed),
    reached: checkpoints.map((_, i) => replays.filter(({ samples }) => samples.length > i).length) };
}

async function measureMortalityCohorts(ctx, plan, beats, minimum) {
  const rows = [], problems = [], declared = new Set();
  if (!Array.isArray(plan) || !plan.length) return { rows, problems: ['mortalityCohorts must be a nonempty array'] };
  for (const cohort of plan) {
    const { beat, routes } = cohort ?? {};
    if (!beats.slice(1).some(({ id }) => id === beat) || declared.has(beat) ||
      !Array.isArray(routes) || routes.length < minimum ||
      routes.some((route) => !Number.isInteger(route?.seed) || route.seed < 1 || route.seed > 0xffffffff ||
        !Array.isArray(route.actions) || !route.actions.length || route.actions.length >= ctx.pkg.playtest.maxSteps ||
        route.actions.some((id) => typeof id !== 'string' || !id)) ||
      new Set(routes.map(({ seed }) => seed)).size !== routes.length) {
      problems.push(`invalid mortality cohort ${beat ?? '(unnamed)'}: need ≥ ${minimum} routes on distinct seeds for a non-opening beat`);
    }
    declared.add(beat);
  }
  if (problems.length) return { rows, problems };
  return withGame(ctx, { requireAgent: true }, ({ page }) => page.evaluate(([cohorts, opts]) => {
    const problems = [];
    const rows = cohorts.map(({ beat, routes }) => {
      const policies = { random: { entered: 0, died: 0 }, noisy: { entered: 0, died: 0 } };
      for (const { seed, actions } of routes) {
        for (const [policy, counts] of Object.entries(policies)) {
          const run = window.__GA_AGENTS__.episode(policy, seed, opts, { beat, actions });
          if (run.error || run.emptyActions || run.badIdle || run.nonfinite.length ||
            (!run.exitedBeat && !['won', 'lost'].includes(run.status))) {
            problems.push(`${beat} seed ${seed}, ${policy}: ${run.error?.split('\n')[0] ?? 'invalid or unfinished beat rollout'}`);
            continue;
          }
          counts.entered++;
          counts.died += Number(run.status === 'lost');
        }
      }
      const entered = policies.random.entered + policies.noisy.entered;
      const died = policies.random.died + policies.noisy.died;
      return { id: beat, seeds: routes.map(({ seed }) => seed), policies, entered, measured: entered ? died / entered : null };
    });
    return { rows, problems };
  }, [plan, ctx.pkg.playtest]));
}

export async function difficulty(ctx) {
  const lv = readLevels(ctx);
  if (!lv) return result(FAIL, 'design/levels.json is missing (beats with intendedDifficulty)');
  const turnPressure = Object.hasOwn(lv, 'turnPressure');
  if (turnPressure && !validTurnPressure(lv.turnPressure)) return result(FAIL, 'invalid turnPressure plan in design/levels.json');
  const hasCohorts = Object.hasOwn(lv, 'mortalityCohorts');
  if (turnPressure && hasCohorts) return result(FAIL, 'choose either turnPressure or mortalityCohorts in design/levels.json');
  const t = tighten({ firstBeatSurvival: 0.85, minEntries: 10 }, ctx.pkg.manifest.difficulty);
  const policies = ['random', 'noisy', 'informed'];
  const R = await runs(ctx, policies);
  const pending = requireCorpus(R, policies);
  if (pending) return pending;
  const agg = {};
  for (const e of [...R.random, ...R.noisy]) for (const [p, v] of Object.entries(e.phases || {})) {
    agg[p] = agg[p] || { entered: 0, died: 0 }; agg[p].entered += v.entered; agg[p].died += v.died;
  }
  const ids = Object.keys(agg);
  if (!ids.length || (ids.length === 1 && ids[0] === 'all')) return result(FAIL, 'the game does not report phase(): difficulty per beat cannot be measured');
  const fullRun = lv.beats.map((b) => ({ id: b.id, kind: b.kind, intended: b.intendedDifficulty, entered: agg[b.id]?.entered || 0,
    measured: agg[b.id]?.entered ? agg[b.id].died / agg[b.id].entered : null }));
  const cohorts = hasCohorts ? await measureMortalityCohorts(ctx, lv.mortalityCohorts, lv.beats, t.minEntries) : null;
  const rows = cohorts ? fullRun.map((row) => {
    const cohort = row.entered < t.minEntries && !cohorts.problems.length
      ? cohorts.rows.find(({ id }) => id === row.id) : undefined;
    return cohort ? { ...row, entered: cohort.entered, measured: cohort.measured, source: 'conditional' }
      : { ...row, source: 'full-run' };
  }) : fullRun;
  const usable = rows.filter((r) => r.entered >= t.minEntries);
  const problems = [...(cohorts?.problems ?? [])];
  const unknown = ids.filter((p) => !lv.beats.some((b) => b.id === p));
  if (unknown.length) problems.push(`phase() returns ids not in levels.json: ${unknown.slice(0, 4).join(', ')}`);
  const curve = turnPressure ? await measureTurnPressure(ctx, lv.turnPressure, R.informed, t.minEntries) : {
    rho: usable.length >= 3 ? spearman(usable.map((r) => r.intended), usable.map((r) => r.measured)) : 0,
    need: MIN_RHO(usable.length), rows, problems: [],
  };
  const { rho, need } = curve;
  if (turnPressure) problems.push(...curve.problems);
  else {
    if (usable.length < 3) problems.push(`only ${usable.length} beats were reached often enough to measure (≥ ${t.minEntries} entries each)`);
    if (usable.length >= 3 && rho < need) problems.push(`measured difficulty does not follow the plan (ρ = ${rho.toFixed(2)} < ${need} for ${usable.length} beats)`);
    for (const a of usable) for (const b of usable) {
      if (b.intended - a.intended >= 2 && a.measured - b.measured > 0.1) problems.push(`"${b.id}" is planned 2+ bands harder than "${a.id}" but measures easier`);
    }
  }
  const first = fullRun[0];
  if ((turnPressure || cohorts) && first.entered < t.minEntries) problems.push(`the first beat needs ≥ ${t.minEntries} entries to measure opening survival`);
  if (first.measured !== null && 1 - first.measured < t.firstBeatSurvival) problems.push(`the first beat loses ${pct(first.measured)} of careless games (survival must be ≥ ${pct(t.firstBeatSurvival)})`);
  const informedFirstLoss = R.informed.reduce((n, e) => n + (e.phases?.[first.id]?.died || 0), 0);
  if (informedFirstLoss) problems.push(`the informed agent lost in the first beat ${informedFirstLoss} times`);
  // rule order: dependencies first, and no rule first met in a test beat
  const kn = ctx.pkg.knowledge;
  if (kn) {
    const firstSeen = {};
    lv.beats.forEach((b, i) => (b.rules || []).forEach((k) => { if (!(k in firstSeen)) firstSeen[k] = { i, kind: b.kind }; }));
    for (const r of kn.rules) {
      const f = firstSeen[r.id];
      if (!f) { if (r.kind === 'skill') problems.push(`skill rule ${r.id} appears in no beat`); continue; }
      if (['test', 'twist', 'climax'].includes(f.kind)) problems.push(`${r.id} is first met in a ${f.kind} beat`);
      for (const d of r.dependsOn || []) if (firstSeen[d] && firstSeen[d].i > f.i) problems.push(`${r.id} appears before its dependency ${d}`);
    }
  }
  const summary = turnPressure
    ? `turn pressure follows the plan (ρ = ${rho.toFixed(2)} ≥ ${need} over ${curve.rows.length} checkpoints and ${curve.seeds.length} matched runs)`
    : `difficulty follows the plan (ρ = ${rho.toFixed(2)} ≥ ${need} over ${usable.length} beats)`;
  return result(problems.length ? FAIL : PASS, problems.slice(0, 4).join('; ') || summary,
    { ...curve, ...(turnPressure ? { beatMortality: fullRun } : {}),
      ...(cohorts ? { fullRun, conditional: cohorts.rows } : {}), problems });
}

// Balance: no single action type spammed whenever possible may win.
export async function dominance(ctx) {
  const policies = ['informed', 'random'];
  const R = await runs(ctx, policies);
  const pending = requireCorpus(R, policies);
  if (pending) return pending;
  const corpus = [...R.informed, ...R.random];
  if (ctx.pkg.manifest.balance?.strategy === 'scripted') {
    const choice = corpus.find(({ maxNonIdle }) => maxNonIdle > 1);
    if (choice) return result(FAIL, `balance.strategy is scripted, but seed ${choice.seed} offered ${choice.maxNonIdle} non-idle actions`, { choice });
    return corpus.some(({ maxNonIdle }) => maxNonIdle === 1)
      ? result('NOT_APPLICABLE', 'ga.json declares scripted play and no sampled decision offered multiple non-idle actions', { episodes: corpus.length })
      : result(NOT_RUN, 'scripted play needs a sampled action');
  }
  const types = [...new Set([...R.informed.flatMap((e) => e.traceTypes), ...corpus.flatMap((e) => e.offeredTypes)])];
  if (!types.length) return result(NOT_RUN, 'informed episodes supplied no action types');
  const n = Math.max(40, ctx.pkg.playtest.randomEpisodes);
  const t = tighten({ maxMonoWin: 0.5 }, ctx.pkg.manifest.balance);
  const rows = [];
  for (const type of types) {
    const sample = await episodes(ctx, 'mono', n, { type }, 3000);
    const key = `mono:${type}`;
    const incomplete = requireCorpus({ corpus: { [key]: sample } }, [key]);
    if (incomplete) return incomplete;
    rows.push({ type, win: rate(sample.items) });
  }
  const bad = rows.filter((r) => r.win >= t.maxMonoWin);
  const warn = rows.filter((r) => r.win >= 0.25 && r.win < t.maxMonoWin).map((r) => `${r.type} ${pct(r.win)}`);
  return result(bad.length ? FAIL : PASS, bad.length ? `dominant strategy: always "${bad[0].type}" wins ${pct(bad[0].win)}`
    : `no single action type wins on its own (best: ${rows.sort((a, b) => b.win - a.win)[0]?.type || '-'} ${pct(rows[0]?.win || 0)})${warn.length ? `; warning ≥25%: ${warn.join(', ')}` : ''}`, { rows, warn });
}

export const SUITES = { launch, render, input, determinism, restart, coreLoop, outcome, groundTruth, readability, spec, blind, onboarding, copy: copySuite, firstlook, difficulty, dominance };
