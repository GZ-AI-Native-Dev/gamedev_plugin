import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { playableIdentity } from './blind.mjs';
import { performanceBudget } from './perf.mjs';
import { BROWSER_READY_MS, gameReady, UsageError } from './runtime.mjs';
import { gamePlatforms, isCanvasOnly, platformSkipped, platformViewport } from './presentation.mjs';
import { scriptMatches } from './i18n.mjs';

const MINUTE = 60_000;
const CHECK = 'opens-and-plays';
const INPUT_MS = 2500;
const PROFILES = {
  desktop: { dpr: 1, cpuRate: 1, mobile: false },
  phone: { dpr: 2, cpuRate: 4, mobile: true },
};
const LOCALE_CONTROL = '[data-ga-locale-switch], button#locale, select#locale, a[href]';
const LIMITS = {
  heapBytes: 1024 ** 2,
  embedderBytes: 1024 ** 2,
  backingBytes: 1024 ** 2,
  domNodes: 100,
  listeners: 8,
  audioNodes: 8,
  audioContexts: 1,
};
const REQUIRED_COUNTERS = ['heapBytes', 'domNodes', 'listeners', 'audioNodes', 'audioContexts'];

function config(options) {
  const { smoke = false, durationMs = smoke ? 7200 : 30 * MINUTE, actionIntervalMs = smoke ? 180 : 850,
    seed = 17, actions = null } = options;
  if (typeof smoke !== 'boolean' || !Number.isInteger(durationMs) || durationMs < (smoke ? 6000 : 30 * MINUTE) ||
    durationMs > (smoke ? MINUTE : 60 * MINUTE) ||
    !Number.isInteger(actionIntervalMs) || actionIntervalMs < 100 || actionIntervalMs > 5000 ||
    !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff ||
    (actions !== null && (!Array.isArray(actions) || !actions.length ||
      actions.some((action) => typeof action !== 'string' || !action.trim())))) {
    throw new UsageError('Soak needs 30–60 minutes per profile (6–60 seconds for smoke), a 100–5000 ms action interval, a uint32 seed and an optional route of nonempty action IDs.');
  }
  return { smoke, durationMs, actionIntervalMs, seed, actions };
}

// The probe keeps a fixed-size histogram and drops intervals that span a measurement pause.
function installFrameProbe() {
  const bins = new Uint32Array(251);
  let previous, maximum = 0, over50 = 0, running = false;
  function onFrame(time) {
    if (running && previous !== undefined && time > previous) {
      const interval = time - previous;
      bins[Math.min(250, Math.ceil(interval))]++;
      maximum = Math.max(maximum, interval);
      if (interval > 50) over50++;
    }
    previous = running ? time : undefined;
    requestAnimationFrame(onFrame);
  }
  requestAnimationFrame(onFrame);
  window.__gaSoakFrames = {
    start() { running = true; },
    take() {
      running = false;
      previous = undefined;
      const frames = bins.reduce((sum, value) => sum + value, 0);
      const quantile = (fraction) => {
        let count = 0;
        for (let i = 0; i < bins.length; i++) {
          count += bins[i];
          if (count >= Math.ceil(frames * fraction)) return i;
        }
      };
      const result = { frames, p50Ms: frames ? quantile(.5) : null, p95Ms: frames ? quantile(.95) : null,
        maxMs: frames ? Math.round(maximum * 10) / 10 : null, over50 };
      bins.fill(0);
      maximum = over50 = 0;
      return result;
    },
  };
}

async function audioProbe(cdp) {
  const contexts = new Set(), nodes = new Map();
  let created = 0, destroyed = 0;
  cdp.on('WebAudio.contextCreated', ({ context }) => contexts.add(context.contextId));
  cdp.on('WebAudio.contextWillBeDestroyed', ({ contextId }) => {
    contexts.delete(contextId);
    for (const [nodeId, owner] of nodes) {
      if (owner === contextId) { nodes.delete(nodeId); destroyed++; }
    }
  });
  cdp.on('WebAudio.audioNodeCreated', ({ node }) => {
    nodes.set(node.nodeId, node.contextId);
    created++;
  });
  cdp.on('WebAudio.audioNodeWillBeDestroyed', ({ nodeId }) => {
    if (nodes.delete(nodeId)) destroyed++;
  });
  await cdp.send('WebAudio.enable');
  return () => ({ audioContexts: contexts.size, audioNodes: nodes.size, audioCreated: created, audioDestroyed: destroyed });
}

function readGame(includeSave = false) {
  const api = window.__GA__;
  const comparable = { state: api.state(), status: api.status(), phase: api.phase?.() ?? null,
    legal: api.legalActions().map(({ id, idle, type }) => ({ id, idle: Boolean(idle), type: type ?? null })) };
  if (!includeSave) return comparable;
  return { ...comparable, snapshot: JSON.stringify(api.snapshot()) };
}

function samePosition(before, after) {
  const comparable = ({ state, status, phase, legal }) => ({
    state, status, phase, legal: [...legal].sort((a, b) => a.id.localeCompare(b.id)),
  });
  return isDeepStrictEqual(comparable(before), comparable(after));
}

function chooseAction({ status, legal }, route, turn, uses, seed) {
  if (status !== 'playing' || !legal.length) throw new Error('The game has no legal action during play.');
  if (route) {
    const id = route[turn];
    if (!id || !legal.some((action) => action.id === id)) {
      throw new UsageError(id ? `The recorded move “${id}” is illegal at turn ${turn + 1}.`
        : `The recorded route ran out at turn ${turn + 1}, before an ending.`);
    }
    return id;
  }
  const order = legal.map(({ id }) => ({ id, visits: uses.get(id) ?? 0,
    tie: createHash('sha256').update(JSON.stringify([seed, turn, id])).digest('hex') }));
  order.sort((a, b) => a.visits - b.visits || a.tie.localeCompare(b.tie));
  return order[0].id;
}

function visibleActionIndices(wanted) {
  const elements = [...document.querySelectorAll('[data-ga-action]')];
  const indices = elements.flatMap((element, index) => {
    const style = getComputedStyle(element);
    return element.getAttribute('data-ga-action') === wanted && element.getClientRects().length &&
      style.visibility === 'visible' && style.pointerEvents !== 'none' &&
      !element.matches(':disabled, [aria-disabled="true"]') ? [index] : [];
  });
  return indices.length ? indices : false;
}

async function applyInput(page, profile, id, before) {
  const controls = page.locator('[data-ga-action]');
  const unavailable = () => new Error(`No usable ${profile.mobile ? 'tap' : 'click'} target for “${id}”.`);
  let indices = await page.evaluate(visibleActionIndices, id);
  if (!indices) {
    // The next animation frame may still be drawing the position produced by the rules.
    let ready;
    try {
      ready = await page.waitForFunction(visibleActionIndices, id, { polling: 50, timeout: INPUT_MS });
      indices = await ready.jsonValue();
    } catch (error) {
      throw error.name === 'TimeoutError' ? unavailable() : error;
    } finally {
      await ready?.dispose();
    }
  }
  for (const index of indices) {
    try {
      await controls.nth(index)[profile.mobile ? 'tap' : 'click']({ timeout: INPUT_MS });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      continue;
    }
    const after = await page.evaluate(readGame);
    if (!samePosition(before, after)) return after;
    try {
      await (await page.waitForFunction((previous) => JSON.stringify(window.__GA__.state()) !== previous,
        JSON.stringify(before.state), { polling: 50, timeout: INPUT_MS })).dispose();
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      throw new Error(`The control for “${id}” left the game unchanged.`);
    }
    return page.evaluate(readGame);
  }
  throw unavailable();
}

function readLocale() {
  const language = document.documentElement.lang;
  const query = new URL(location.href).searchParams.get('lang');
  return { language, query, origin: performance.timeOrigin, text: document.body.innerText.trim() };
}

async function changeLocale(page, profile, before, next, canvas) {
  const localeBefore = await page.evaluate(readLocale);
  const controls = page.locator(LOCALE_CONTROL);
  const candidates = await controls.evaluateAll((elements, target) => elements.flatMap((element, index) => {
    if (!element.getClientRects().length || getComputedStyle(element).visibility !== 'visible') return [];
    if (element instanceof HTMLSelectElement && ![...element.options].some(({ value }) => value === target)) return [];
    if (element instanceof HTMLAnchorElement) {
      const url = new URL(element.href, location.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname) return [];
      if (!element.hasAttribute('data-ga-locale-switch') && url.searchParams.get('lang') !== target) return [];
    }
    return [index];
  }), next);
  if (!candidates.length) return { status: 'NOT_RUN', to: next, reason: 'No visible in-game language control.' };
  const control = controls.nth(candidates[0]);
  if (await control.evaluate((element) => element instanceof HTMLSelectElement)) {
    await control.selectOption(next, { timeout: INPUT_MS });
  } else {
    await control[profile.mobile ? 'tap' : 'click']({ timeout: INPUT_MS });
  }
  await (await page.waitForFunction((target) => {
    return document.documentElement.lang === target || new URL(location.href).searchParams.get('lang') === target;
  }, next, { polling: 50, timeout: BROWSER_READY_MS })).dispose();
  await (await page.waitForFunction(gameReady, null, { polling: 50, timeout: BROWSER_READY_MS })).dispose();
  const after = await page.evaluate(readGame);
  const actual = await page.evaluate(readLocale);
  const preserved = samePosition(before, after);
  const cjk = (value) => (value.match(/\p{Script=Han}/gu) ?? []).length;
  const translated = canvas ? actual.language === next : actual.text !== localeBefore.text &&
    (next === 'zh-CN' ? cjk(actual.text) > 0 : next === 'en' && localeBefore.language === 'zh-CN'
      ? cjk(localeBefore.text) > 0 && cjk(actual.text) <= 2 : scriptMatches(next, actual.text));
  return { status: preserved && translated ? 'PASS' : 'FAIL', to: next, preserved, translated,
    navigated: actual.origin !== localeBefore.origin, documentOrigin: actual.origin };
}

function contentWitness() {
  const witness = window.__GA_SOAK__;
  if (witness === undefined) return { ids: null, objects: {} };
  if (typeof witness !== 'function') throw new Error('The soak witness must be a function.');
  const { contentIds = null, retainedObjects = {} } = witness();
  if ((contentIds !== null && (!Array.isArray(contentIds) ||
    contentIds.some((id) => typeof id !== 'string' || !id.length))) ||
    !retainedObjects || typeof retainedObjects !== 'object' || Array.isArray(retainedObjects) ||
    Object.values(retainedObjects).some((count) => !Number.isSafeInteger(count) || count < 0)) {
    throw new Error('The soak witness needs stable string content IDs and nonnegative integer object counts.');
  }
  return { ids: contentIds, objects: retainedObjects };
}

async function checkpoint(page, cdp, readAudio, atMs, position) {
  const frame = await page.evaluate(() => window.__gaSoakFrames.take());
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize, embedderHeapUsedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
  const { documents, nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
  const { objects } = await page.evaluate(contentWitness);
  await page.evaluate(() => window.__gaSoakFrames.start());
  return { atMs, phase: position.phase, gameStatus: position.status, frame,
    resources: { heapBytes: usedSize, embedderBytes: embedderHeapUsedSize ?? null, backingBytes: backingStorageSize ?? null,
      documents, domNodes: nodes, listeners: jsEventListeners, ...readAudio() },
    retainedObjects: objects };
}

function growthCheck(samples, key, floor, label, getValue, issues) {
  const values = samples.map(getValue);
  if (values.some((value) => value == null) || values.length < 4) return;
  // Discard the opening for the verdict. Persistent growth must still be visible at the end.
  const baseline = values[1], tail = values.slice(-3);
  const delta = tail[2] - baseline;
  const limit = Math.max(floor, Math.ceil(baseline * .2));
  if (delta > limit && tail[0] <= tail[1] && tail[1] <= tail[2] && tail[0] < tail[2]) {
    issues.push({ key, status: 'FAIL', message: `${label} kept growing after warm-up (+${delta}, tolerance ${limit}).`,
      baseline, delta, limit });
  }
}

function evaluateCheckpoints(samples, p95Limit, issues) {
  for (const key of REQUIRED_COUNTERS) {
    if (samples.some(({ resources }) => !Number.isFinite(resources[key]))) {
      issues.push({ key, status: 'NOT_RUN', message: `The verification browser did not return ${key} at every checkpoint.` });
    }
  }
  if (samples.length < 5) {
    issues.push({ key: 'checkpointCoverage', status: 'NOT_RUN', message: 'Too few timed checkpoints to assess sustained growth.' });
  }
  for (const [key, floor] of Object.entries(LIMITS)) {
    growthCheck(samples, key, floor, key, (sample) => sample.resources[key], issues);
  }
  const objectPools = new Set(samples.flatMap((sample) => Object.keys(sample.retainedObjects)));
  for (const name of objectPools) {
    if (samples.some((sample) => !Object.hasOwn(sample.retainedObjects, name))) {
      issues.push({ key: `objects:${name}`, status: 'NOT_RUN', message: `Object pool “${name}” was missing at a checkpoint.` });
      continue;
    }
    growthCheck(samples, `objects:${name}`, 8, `Objects in “${name}”`, (sample) => sample.retainedObjects[name], issues);
  }
  const late = samples.slice(-2);
  if (late.length === 2 && late.every(({ frame }) => frame.frames >= 8 && frame.p95Ms > p95Limit)) {
    issues.push({ key: 'framePacing', status: 'FAIL', message: `Both late frame windows exceeded the ${p95Limit} ms target.` });
  }
  if (samples.slice(1).some(({ frame }) => frame.frames < 8)) {
    issues.push({ key: 'frameSamples', status: 'NOT_RUN', message: 'A frame window contained fewer than eight samples.' });
  }
}

const firstLine = (error) => String(error.message || error).split('\n')[0];
const at = (start) => Math.round(performance.now() - start);
const statusOf = (rows) => rows.some((row) => row.status === 'FAIL') ? 'FAIL'
  : rows.some((row) => row.status === 'NOT_RUN') ? 'NOT_RUN' : 'PASS';

async function captureProfile(ctx, name, profile, settings) {
  const { pkg, browser, base, progress } = ctx;
  const { actionIntervalMs, actions, durationMs, seed } = settings;
  const initialLocale = pkg.languages.default;
  const otherLocale = pkg.languages.locales.find((locale) => locale !== initialLocale);
  const p95Limit = performanceBudget(pkg.manifest, profile.mobile ? 'phone' : 'laptop').limits.playP95Ms;
  const samples = [], inputs = [], issues = [], events = [];
  const seen = new Map(), actionUses = new Map();
  const endings = { won: 0, lost: 0 };
  let witnessMode, start, completed = false, saveAttempted = false, switchCount = 0, turn = 0;
  let navigated = false, healthStage = 'setup', browserError;
  const context = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: profile.dpr,
    isMobile: profile.mobile, hasTouch: profile.mobile, serviceWorkers: 'block' });
  const deadline = setTimeout(() => { void context.close().catch(() => {}); }, durationMs + 30_000);
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => { browserError ??= firstLine(error); });
    page.on('crash', () => { browserError ??= 'The game page crashed.'; });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuRate });
    const readAudio = await audioProbe(cdp);
    await page.addInitScript(installFrameProbe);
    const entry = pkg.manifest.entry.split('/').map(encodeURIComponent).join('/');
    const query = new URLSearchParams({ seed: String(seed) });
    if (initialLocale) query.set('lang', initialLocale);
    healthStage = 'opening';
    const response = await page.goto(`${base}/${entry}?${query}`, { waitUntil: 'commit', timeout: BROWSER_READY_MS });
    if (!response?.ok()) throw new Error(`Opening returned HTTP ${response?.status() ?? 0}.`);
    await (await page.waitForFunction(gameReady, null, { polling: 50, timeout: BROWSER_READY_MS })).dispose();
    let documentOrigin = await page.evaluate(() => performance.timeOrigin);
    let position = await page.evaluate(readGame);
    const initial = position;
    if (initial.status !== 'playing') throw new Error('The normal opening is already at an ending.');
    async function discover(atMs) {
      const { ids } = await page.evaluate(contentWitness);
      const mode = ids === null ? 'phase-and-outcome' : 'content-ids';
      if (witnessMode && mode !== witnessMode) throw new Error('Content discovery source changed during play.');
      witnessMode = mode;
      const fallback = [
        ...(position.phase == null ? [] : [`phase:${position.phase}`]),
        ...(position.status === 'playing' ? [] : [`outcome:${position.status}`]),
      ];
      for (const id of ids ?? fallback) {
        if (!seen.has(id)) seen.set(id, { id, atMs, afterInputs: inputs.length });
      }
    }
    async function move(id, before, kind = 'play') {
      const after = await applyInput(page, profile, id, before);
      inputs.push({ atMs: at(start), id, kind });
      return after;
    }

    healthStage = 'measurement';
    await discover(0);
    samples.push(await checkpoint(page, cdp, readAudio, 0, position));
    start = performance.now();
    let nextSample = 1;
    let nextInput = start;
    while (at(start) < durationMs) {
      if (browserError) throw new Error(browserError);
      const elapsed = at(start);
      if (elapsed >= durationMs * nextSample / 6) {
        healthStage = 'measurement';
        const sample = await checkpoint(page, cdp, readAudio, elapsed, position);
        samples.push(sample);
        progress?.(`Soak ${name} ${Math.round(elapsed / 1000)}s · ${inputs.length} inputs · p95 ${sample.frame.p95Ms} ms · ${sample.resources.listeners} listeners.`);
        nextSample = Math.floor(elapsed * 6 / durationMs) + 1;
      }
      healthStage = 'play';
      if (performance.now() < nextInput) {
        await delay(Math.max(0, Math.min(nextInput - performance.now(), durationMs - at(start),
          durationMs * nextSample / 6 - at(start))));
        continue;
      }
      if (position.status !== 'playing') {
        if (!Object.hasOwn(endings, position.status)) throw new Error(`Unexpected game status “${position.status}”.`);
        endings[position.status]++;
        await page.evaluate((value) => { window.__GA__.reset(value); }, seed);
        position = await page.evaluate(readGame);
        if (!samePosition(initial, position)) throw new Error('Retry did not return to the same seeded opening.');
        events.push({ kind: 'retry', atMs: at(start), afterInputs: inputs.length, seed });
        actionUses.clear();
        turn = 0;
      }
      const id = chooseAction(position, actions, turn, actionUses, seed);
      if (!saveAttempted && elapsed >= durationMs / 3 && inputs.length) {
        saveAttempted = true;
        const saved = await page.evaluate(readGame, true);
        if (typeof saved.snapshot !== 'string') throw new Error('The game did not produce a JSON save.');
        const first = await move(id, position, 'before-restore');
        await page.evaluate((snapshot) => { window.__GA__.restore(JSON.parse(snapshot)); }, saved.snapshot);
        const restored = await page.evaluate(readGame, true);
        const preserved = samePosition(saved, restored) &&
          isDeepStrictEqual(JSON.parse(saved.snapshot), JSON.parse(restored.snapshot));
        const record = { kind: 'save-restore', atMs: at(start), afterInputs: inputs.length, preserved, continued: false };
        events.push(record);
        if (!preserved) throw new Error('The JSON save did not restore the earlier game position.');
        position = await move(id, restored, 'after-restore');
        record.continued = samePosition(first, position);
        if (!record.continued) throw new Error('The same input diverged after restoring the save.');
      } else {
        position = await move(id, position);
      }
      turn++;
      actionUses.set(id, (actionUses.get(id) ?? 0) + 1);
      await discover(at(start));
      if (otherLocale && switchCount < 2 && elapsed >= durationMs * (switchCount ? 2 / 3 : 1 / 2) && position.status === 'playing') {
        const next = switchCount++ ? initialLocale : otherLocale;
        const { documentOrigin: afterLocaleOrigin, ...result } = await changeLocale(page, profile, position, next, isCanvasOnly(pkg.manifest));
        if (result.navigated) {
          navigated = true;
          documentOrigin = afterLocaleOrigin;
          await page.evaluate(() => window.__gaSoakFrames.start());
        }
        events.push({ kind: 'locale', atMs: at(start), afterInputs: inputs.length, ...result });
        if (result.status !== 'PASS') issues.push({ key: 'locale', status: result.status, message: result.reason ??
          (result.preserved ? `Switching to ${next} did not visibly translate the page.` : `Switching to ${next} changed the game position.`) });
        position = await page.evaluate(readGame);
      }
      if (documentOrigin !== await page.evaluate(() => performance.timeOrigin)) {
        throw new Error('A gameplay input replaced the running document.');
      }
      const endingHoldMs = settings.smoke || position.status === 'playing' ? 0 : 1500;
      nextInput = performance.now() + Math.max(endingHoldMs, actionIntervalMs);
    }
    healthStage = 'measurement';
    const finalSample = await checkpoint(page, cdp, readAudio, at(start), position);
    samples.push(finalSample);
    if (Object.hasOwn(endings, position.status)) endings[position.status]++;
    progress?.(`Soak ${name} ${Math.round(finalSample.atMs / 1000)}s · ${inputs.length} inputs · p95 ${finalSample.frame.p95Ms} ms · ${finalSample.resources.listeners} listeners.`);
    if (browserError) throw new Error(browserError);
    completed = true;
  } catch (error) {
    const failed = browserError || ['opening', 'play'].includes(healthStage) &&
      !['TimeoutError', 'UsageError'].includes(error.name) && !(error instanceof UsageError);
    issues.push({ key: healthStage, status: failed ? 'FAIL' : 'NOT_RUN', message: browserError ?? firstLine(error) });
  } finally {
    clearTimeout(deadline);
    await context.close().catch(() => {});
  }
  if (completed) {
    if (!navigated) evaluateCheckpoints(samples, p95Limit, issues);
    else issues.push({ key: 'continuousDocument', status: 'NOT_RUN',
      message: 'Navigation replaced the page. Resource growth across documents is inconclusive.' });
    if (!saveAttempted || inputs.length < 2) issues.push({ key: 'save', status: 'NOT_RUN', message: 'No replayable mid-session save was exercised.' });
    if (otherLocale && switchCount !== 2) issues.push({ key: 'locale', status: 'NOT_RUN', message: 'The session did not exercise both locale directions while playing.' });
    if (!seen.size) issues.push({ key: 'content', status: 'NOT_RUN', message: 'No content IDs, phases or outcomes were observed.' });
  }
  const observedMs = samples.at(-1)?.atMs ?? 0;
  const lastNew = [...seen.values()].at(-1);
  const content = { source: witnessMode ?? null, firstSeen: [...seen.values()], lastNewAtMs: lastNew?.atMs ?? null,
    plateauObserved: completed && !!lastNew && observedMs - lastNew.atMs >= durationMs / 3 &&
      inputs.length > lastNew.afterInputs, observationEndsAtMs: observedMs };
  const audioExercised = samples.some(({ resources }) => resources.audioCreated > 0);
  return { status: statusOf(issues), profile, observedMs, completed, p95Limit, initialLocale, inputs, endings,
    events, samples, issues, content, audioExercised };
}

export async function soakSuite(ctx, options = {}) {
  const settings = config(options);
  const { pkg, browser, progress } = ctx;
  const initial = playableIdentity(pkg.root, pkg.manifest);
  const profiles = {};
  for (const [name, profile] of Object.entries(PROFILES)) {
    if (!gamePlatforms(pkg.manifest).includes(name)) {
      profiles[name] = platformSkipped(name);
      continue;
    }
    progress?.(`Starting ${name} soak (${settings.durationMs / 1000}s).`);
    const { width, height } = platformViewport(pkg.manifest, name);
    profiles[name] = await captureProfile(ctx, name, { ...profile, viewport: { width, height } }, settings);
  }
  const after = playableIdentity(pkg.root, JSON.parse(readFileSync(pkg.path('ga.json'), 'utf8')));
  const stableBuild = initial.digest === after.digest;
  const status = stableBuild ? statusOf(Object.values(profiles)) : 'NOT_RUN';
  const summary = [
    settings.smoke ? 'Short soak rehearsal.' : 'Long-session play.',
    ...Object.entries(profiles).map(([name, row]) => row.summary ?? `${name} ${row.status} (${row.inputs.length} inputs, ${Math.round(row.observedMs / 1000)}s).`),
    ...(!stableBuild ? ['Playable build changed during the run.'] : []),
  ].join(' ');
  return { status, summary, details: { version: 1, check: settings.smoke ? null : CHECK, mode: settings.smoke ? 'smoke' : 'full',
    at: new Date().toISOString(), buildDigest: initial.digest, stableBuild, game: initial.game,
    chromium: browser.version(), policy: settings.actions ? 'recorded-route' : 'seeded-coverage',
    settings, profiles } };
}

export function formatSoakReport(result) {
  const { details } = result;
  const lines = [`# Long-session QA — ${details.game}`, '', `**${result.status}** ${result.summary}`, '',
    `Build ${details.buildDigest}. Verification browser ${details.chromium}. Seed ${details.settings.seed}. Policy ${details.policy}.`];
  for (const [name, row] of Object.entries(details.profiles)) {
    if (row.status === 'NOT_APPLICABLE') {
      lines.push('', `## ${name} — ${row.status}`, '', row.summary);
      continue;
    }
    lines.push('', `## ${name} — ${row.status}`, '',
      `${row.profile.viewport.width}×${row.profile.viewport.height}, ${row.profile.cpuRate}× CPU slowdown. ${row.endings.won} wins and ${row.endings.lost} losses.`,
      '', '| Time | Frames | Frame p95 (ms) | JS heap (MiB) | Backing store (MiB) | DOM nodes | Listeners | Audio nodes |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    const mib = (bytes) => Number.isFinite(bytes) ? (bytes / 1024 ** 2).toFixed(2) : '—';
    for (const { atMs, frame, resources } of row.samples) {
      lines.push(`| ${(atMs / 1000).toFixed(1)} s | ${frame.frames} | ${frame.p95Ms ?? '—'} | ${mib(resources.heapBytes)} | ${mib(resources.backingBytes)} | ${resources.domNodes ?? '—'} | ${resources.listeners ?? '—'} | ${resources.audioNodes} |`);
    }
    if (!row.audioExercised) lines.push('', 'No Web Audio nodes were created on this route.');
    const content = row.content;
    lines.push('', content.firstSeen.length
      ? `Observed ${content.firstSeen.length} distinct ${content.source === 'content-ids' ? 'content IDs' : 'phase/outcome markers'}. Last new marker at ${(content.lastNewAtMs / 1000).toFixed(1)} s. ${content.plateauObserved ? 'Play continued for at least the final third without a new marker.' : 'No sustained plateau was measured.'}`
      : 'Content discovery was unmeasured.');
    for (const event of row.events.filter(({ kind }) => kind !== 'retry')) {
      const time = (event.atMs / 1000).toFixed(1);
      lines.push(event.kind === 'locale' ? `- ${time} s · Switch to ${event.to} · ${event.status}.`
        : `- ${time} s · Save restored ${event.preserved ? 'exactly' : 'incorrectly'}. Continued play ${event.continued ? 'matched' : 'was unverified or diverged'}.`);
    }
    for (const issue of row.issues) lines.push(`- ${issue.status} · ${issue.message}`);
  }
  return lines.join('\n') + '\n';
}
