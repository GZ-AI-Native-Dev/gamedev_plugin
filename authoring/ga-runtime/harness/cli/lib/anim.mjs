// Scheduling probes never run with browser automation’s virtual clock.
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { BROWSER_READY_MS, gameReady } from './runtime.mjs';

const SAMPLE_MS = [32, 64, 96, 160, 224, 304, 600, 1008];
const TIMING_MS = 900;
const BUDGET = { p95Ms: 22, maxGapMs: 100, minFrames: 24 };
const PIXEL_DELTA = 18;
const MIN_DENSITY = .5;

const result = (status, summary, details = {}) => ({ status, summary, details });

function validate(plan) {
  if (!Array.isArray(plan?.cases) || !plan.cases.length) return 'anim.cases must be a nonempty array';
  const ids = new Set();
  for (const row of plan.cases) {
    if (typeof row?.id !== 'string' || !row.id || ids.has(row.id) ||
      typeof row.action !== 'string' || !row.action || !Number.isSafeInteger(row.seed) ||
      !Array.isArray(row.prefix) || row.prefix.some((id) => typeof id !== 'string' || !id)) {
      return 'each case needs a unique id, an integer seed, a prefix array and an action id';
    }
    ids.add(row.id);
  }
  return null;
}

async function openPage(context, url, virtual) {
  const page = await context.newPage();
  if (virtual) {
    const start = Date.UTC(2026, 0, 1);
    await page.clock.install({ time: start });
    await page.clock.pauseAt(start + 60_000);
  }
  const response = await page.goto(url, { waitUntil: 'load', timeout: 8000 });
  if (!response?.ok()) throw new Error(`entry returned HTTP ${response?.status() ?? 0}`);
  if (virtual) {
    // CSS motion follows the compositor clock. Keep only virtual-clock motion
    // in the paired captures, and preserve the hit targets for the real click.
    await page.addStyleTag({ content: `
      *, *::before, *::after, *::marker { animation: none !important; transition: none !important; }
      [data-ga-hud], [data-ga-meter] { opacity: 0 !important; }
      [data-ga-world] *, [data-ga-world] *::before, [data-ga-world] *::after {
        -webkit-text-fill-color: transparent !important; text-shadow: none !important;
      }
      [data-ga-world] svg text { visibility: hidden !important; }
    ` });
    await page.clock.fastForward(3200);
    const deadline = performance.now() + BROWSER_READY_MS;
    // Asset fetch and decode run on wall time while presentation time is paused.
    while (!await page.evaluate(gameReady)) {
      if (performance.now() >= deadline) throw new Error('Game API did not start under the visual probe');
      await delay(50);
      await page.clock.runFor(32);
    }
  } else {
    await page.waitForFunction(gameReady, null, { polling: 50, timeout: BROWSER_READY_MS });
  }
  return page;
}

const advance = (page, ms, virtual) => virtual ? page.clock.runFor(ms) : page.waitForTimeout(ms);

async function prepare(page, scenario, virtual) {
  await page.evaluate((seed) => window.__GA__.reset(seed), scenario.seed);
  const seen = [];
  for (const id of [...scenario.prefix, null]) {
    const state = await page.evaluate((id) => {
      const G = window.__GA__;
      const phase = G.phase?.() ?? null;
      if (G.status() !== 'playing') throw new Error('replay left playing status');
      const legal = G.legalActions();
      const ids = legal.filter((a) => !a.idle).map((a) => a.id);
      if (id !== null) {
        const action = legal.find((a) => a.id === id);
        if (!action) throw new Error(`prefix action "${id}" is unavailable`);
        G.step(action);
      }
      return { phase, ids };
    }, id);
    seen.push(...state.ids.map((id) => JSON.stringify([state.phase, id])));
    await advance(page, id === null ? 160 : 1008, virtual);
  }
  const action = await page.evaluate((id) => {
    const G = window.__GA__;
    const legal = G.legalActions().find((a) => a.id === id);
    if (!legal || G.status() !== 'playing') throw new Error(`action "${id}" is unavailable`);
    if (legal.idle) throw new Error(`action "${id}": it is the idle action in this phase; anim cases need a non-idle action`);
    const target = [...document.querySelectorAll('[data-ga-action]')].find((el) => {
      if (el.dataset.gaAction !== id || el.matches(':disabled, [aria-disabled="true"]')) return false;
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    if (!target) throw new Error(`no clickable target for "${id}"`);
    const r = target.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2,
      actionKey: JSON.stringify([G.phase?.() ?? null, id]) };
  }, scenario.action);
  return { seen, ...action };
}

async function worldClip(page) {
  return page.evaluate(() => {
    const world = document.querySelector('[data-ga-world]');
    if (!world) throw new Error('missing [data-ga-world]');
    const r = world.getBoundingClientRect();
    const x = Math.max(0, Math.ceil(r.left));
    const y = Math.max(0, Math.ceil(r.top));
    const width = Math.min(innerWidth, Math.floor(r.right)) - x;
    const height = Math.min(innerHeight, Math.floor(r.bottom)) - y;
    if (width <= 0 || height <= 0) throw new Error('world is offscreen');
    return { x, y, width, height };
  });
}

async function capture(page, clip) {
  return (await page.screenshot({ clip, scale: 'css', timeout: 8000 })).toString('base64');
}

async function synchronize(a, q) {
  const pages = [a, q];
  const ticks = await Promise.all(pages.map((page) => page.evaluate(() => performance.now())));
  const next = (Math.ceil(Math.max(...ticks) / 16) + 1) * 16;
  for (const [index, page] of pages.entries()) {
    await page.clock.fastForward(next - ticks[index]);
    await page.clock.setSystemTime(Date.UTC(2026, 0, 1) + next);
  }
}

// A blank page decodes real compositor output. Signed per-channel subtraction removes
// quiet motion and tells a one-time scene change apart from a changing action effect.
async function pixelEvidence(decoder, frames) {
  return decoder.evaluate(async ({ frames, threshold }) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    async function decode(source) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + source;
      await img.decode();
      if (canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width;
        canvas.height = img.height;
      }
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    }
    const [beforeA, beforeQ] = await Promise.all(frames[0].pair.map(decode));
    let previousQuiet = beforeQ;
    const previous = new Int16Array(beforeA.length);
    let mismatch = 0;
    for (let i = 0; i < previous.length; i += 4) {
      const maximum = Math.max(Math.abs(beforeA[i] - beforeQ[i]),
        Math.abs(beforeA[i + 1] - beforeQ[i + 1]), Math.abs(beforeA[i + 2] - beforeQ[i + 2]));
      if (maximum >= threshold) mismatch++;
    }
    const rows = [];
    for (const { ms, pair } of frames.slice(1)) {
      const [acted, quiet] = await Promise.all(pair.map(decode));
      let cue = 0, motion = 0, idleMotion = 0;
      for (let i = 0; i < previous.length; i += 4) {
        let cueDelta = 0, motionDelta = 0;
        let idleDelta = 0;
        for (let c = 0; c < 3; c++) {
          const j = i + c;
          const value = acted[j] - quiet[j] - (beforeA[j] - beforeQ[j]);
          cueDelta = Math.max(cueDelta, Math.abs(value));
          motionDelta = Math.max(motionDelta, Math.abs(value - previous[j]));
          idleDelta = Math.max(idleDelta, Math.abs(quiet[j] - previousQuiet[j]));
          previous[j] = value;
        }
        if (cueDelta >= threshold) cue++;
        if (motionDelta >= threshold) motion++;
        if (idleDelta >= threshold) idleMotion++;
      }
      previousQuiet = quiet;
      rows.push({ ms, cue, motion, idleMotion });
    }
    return { mismatch, rows, pixels: previous.length / 4 };
  }, { frames, threshold: PIXEL_DELTA });
}

const motionMinimum = (pixels) => Math.max(24, Math.ceil(pixels * .00005));

// The same compositor and pixel budget can witness idle life in a scene without actors.
export async function idleMotionEvidence(page, decoder) {
  const clip = await page.locator('[data-ga-world]').count() ? await worldClip(page) : undefined;
  const initial = await capture(page, clip);
  const frames = [{ ms: 0, pair: [initial, initial] }];
  let previous = 0;
  for (const ms of SAMPLE_MS) {
    await page.waitForTimeout(ms - previous);
    const image = await capture(page, clip);
    frames.push({ ms, pair: [image, image] });
    previous = ms;
  }
  const { rows, pixels } = await pixelEvidence(decoder, frames);
  const minimum = motionMinimum(pixels);
  const density = rows.filter(({ idleMotion }) => idleMotion >= minimum).length / rows.length;
  return { pass: density >= MIN_DENSITY, density, minimum, minDensity: MIN_DENSITY, samples: rows };
}

async function visual(ctx, decoder, url, scenario, reducedMotion) {
  const options = { viewport: ctx.pkg.viewport, reducedMotion, deviceScaleFactor: 1 };
  const acted = await ctx.browser.newContext(options);
  let quiet;
  try {
    quiet = await ctx.browser.newContext(options);
    const pages = await Promise.all([acted, quiet].map((context) => openPage(context, url, true)));
    const [a, q] = pages;
    await synchronize(a, q);
    // These contexts have independent paused clocks. Finish both sides at each
    // sample time before comparing pixels. The live timing trial stays serial.
    const [{ x, y, actionKey, seen }, control] = await Promise.all(pages.map((page) => prepare(page, scenario, true)));
    if (control.x !== x || control.y !== y) throw new Error('unmatched action and control positions');
    const [clip, controlClip] = await Promise.all(pages.map(worldClip));
    if (!isDeepStrictEqual(clip, controlClip)) throw new Error('unmatched world bounds');
    await Promise.all(pages.map(async (page) => {
      await page.mouse.move(x, y);
      await page.clock.runFor(32);
    }));
    const capturePair = () => Promise.all(pages.map((page) => capture(page, clip)));
    const frames = [{ ms: 0, pair: await capturePair() }];
    await a.mouse.click(x, y);
    let elapsed = 0;
    for (const ms of SAMPLE_MS) {
      await Promise.all(pages.map((page) => page.clock.runFor(ms - elapsed)));
      frames.push({ ms, pair: await capturePair() });
      elapsed = ms;
    }
    const ending = await a.evaluate(() => {
      const G = window.__GA__;
      const phase = G.phase?.() ?? null;
      const actions = G.status() === 'playing' ? G.legalActions().filter((a) => !a.idle) : [];
      return { state: G.snapshot(), keys: actions.map((a) => JSON.stringify([phase, a.id])) };
    });
    return { actionKey, seen: [...seen, ...ending.keys], state: ending.state, ...(await pixelEvidence(decoder, frames)) };
  } finally {
    await quiet?.close();
    await acted.close();
  }
}

async function timing(ctx, url, scenario) {
  const context = await ctx.browser.newContext({ viewport: ctx.pkg.viewport, reducedMotion: 'no-preference' });
  try {
    const page = await openPage(context, url, false);
    // Give first-gesture initialization a trusted input, then replay from the same seed.
    // The live sample starts on the second gesture and still includes its entire first frame.
    const warmup = await prepare(page, scenario, false);
    await page.mouse.click(warmup.x, warmup.y);
    const { x, y } = await prepare(page, scenario, false);
    await page.evaluate((windowMs) => {
      window.__GA_ANIM_TIMING__ = new Promise((resolve) => {
        function measure(event) {
          if (!event.isTrusted) return;
          window.removeEventListener('pointerdown', measure, true);
          const start = event.timeStamp;
          let previous = start;
          const gaps = [];
          function sample() {
            const now = performance.now();
            gaps.push(now - previous);
            previous = now;
            if (now - start >= windowMs) resolve(gaps);
            else requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        }
        window.addEventListener('pointerdown', measure, true);
        setTimeout(() => {
          window.removeEventListener('pointerdown', measure, true);
          resolve([]);
        }, windowMs + 5000);
      });
    }, TIMING_MS);
    await page.mouse.click(x, y);
    const gaps = await page.evaluate(() => window.__GA_ANIM_TIMING__);
    const sorted = gaps.toSorted((a, b) => a - b);
    return { frames: gaps.length, p95Ms: sorted[Math.ceil(gaps.length * .95) - 1] ?? null, maxGapMs: sorted.at(-1) ?? null };
  } finally {
    await context.close();
  }
}

function withinFrameBudget(perf) {
  return perf.frames >= BUDGET.minFrames && perf.p95Ms <= BUDGET.p95Ms && perf.maxGapMs <= BUDGET.maxGapMs;
}

function inspect(normal, reduced, perf) {
  const minimum = motionMinimum(normal.pixels);
  const density = (key) => normal.rows.filter((row) => row[key] >= minimum).length / normal.rows.length;
  const motionDensity = { idle: density('idleMotion'), action: density('motion') };
  const earlyMotion = normal.rows.slice(1, 3).some(({ motion }) => motion >= minimum);
  const reducedCue = [0, 3].every((i) => reduced.rows[i].cue >= minimum);
  const reducedPeak = Math.max(...reduced.rows.slice(1).map(({ motion }) => motion));
  const problems = [];
  if (normal.mismatch >= minimum || reduced.mismatch >= minimum) problems.push('unmatched baseline pixels');
  if (!earlyMotion) problems.push('no evolving action-driven world motion by 96 ms');
  if (motionDensity.idle < MIN_DENSITY) problems.push('idle world motion is visible in less than half the samples');
  if (motionDensity.action < MIN_DENSITY) problems.push('action-driven world motion is visible in less than half the samples');
  if (!reducedCue) problems.push('reduced-motion cue missing at 32 or 160 ms');
  if (reducedPeak >= minimum) {
    const controlPeak = Math.max(...reduced.rows.slice(1).map(({ idleMotion }) => idleMotion));
    const controlNote = controlPeak >= minimum ? ` (control page changed: ${controlPeak} px)` : '';
    problems.push(`reduced-motion region keeps moving after 32 ms${controlNote}`);
  }
  if (!isDeepStrictEqual(normal.state, reduced.state)) problems.push('motion preference changes the rules snapshot');
  if (!withinFrameBudget(perf)) problems.push('live frame-time budget exceeded');
  return { minimum, motionDensity, reducedPeak, problems };
}

export async function anim(ctx) {
  const plan = ctx.pkg.manifest.anim;
  if (plan === undefined) return result('FAIL', 'missing anim.cases plan (see ga-animation)');
  const invalid = validate(plan);
  if (invalid) return result('FAIL', invalid);
  const evidence = [];
  const seen = new Set(), covered = new Set();
  const context = await ctx.browser.newContext();
  try {
    const decoder = await context.newPage();
    for (const scenario of plan.cases) {
      const query = new URLSearchParams({ seed: String(scenario.seed) });
      const url = `${ctx.base}/${ctx.pkg.manifest.entry.split('/').map(encodeURIComponent).join('/')}?${query}`;
      try {
        const normal = await visual(ctx, decoder, url, scenario, 'no-preference');
        const reduced = await visual(ctx, decoder, url, scenario, 'reduce');
        const trials = [await timing(ctx, url, scenario)];
        if (!withinFrameBudget(trials[0])) trials.push(await timing(ctx, url, scenario));
        const perf = trials.at(-1);
        normal.seen.forEach((key) => seen.add(key));
        covered.add(normal.actionKey);
        evidence.push({ ...scenario, actionKey: JSON.parse(normal.actionKey), perf, timingTrials: trials, normal: normal.rows,
          reduced: reduced.rows, baseline: [normal.mismatch, reduced.mismatch], ...inspect(normal, reduced, perf) });
      } catch (error) {
        evidence.push({ ...scenario, problems: [error.message.split('\n')[0]] });
      }
    }
  } finally {
    await context.close();
  }
  const uncovered = [...seen].filter((key) => !covered.has(key)).map(JSON.parse);
  const failed = evidence.filter(({ problems }) => problems.length);
  const details = { evidence, uncovered, budget: BUDGET, timingMs: TIMING_MS,
    timingWarmupGestures: 1, minimumMotionDensity: MIN_DENSITY, sampleMs: SAMPLE_MS };
  if (failed.length || uncovered.length) {
    const reasons = failed.map(({ id, problems }) => `${id}: ${problems.join('; ')}`);
    if (uncovered.length) reasons.push(`uncovered phase and action pairs ${JSON.stringify(uncovered)}`);
    return result('FAIL', reasons.join('; '), details);
  }
  return result('PASS', `${evidence.length} action cases passed motion, reduced-motion and frame-time checks`, details);
}
