// Opt-in diagnostics for "opens and plays". Uses the same server and browser as validate.
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { BROWSER_READY_MS, gameReady, openPackageFile } from './runtime.mjs';
import { gamePlatforms, platformSkipped, platformViewport } from './presentation.mjs';
import { realpath } from 'node:fs/promises';
import { readTemplate } from '../../kits/genre-templates/registry.mjs';

const MiB = 1024 ** 2;
const KiB = 1024;
const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);
const FRAME_COUNT = 72;
const SAMPLE_TIMEOUT_MS = 12000;
const INPUT_TIMEOUT_MS = 2500;
const PROFILE_TIMEOUT_MS = 55_000;

const PROFILES = {
  laptop: { label: 'Laptop', cpuRate: 1, dpr: 1 },
  phone: { label: 'Phone', cpuRate: 4, dpr: 2, mobile: true },
};

// Frame (ms), gzip/Brotli/JS/assets (KiB), p95 (ms), draws, instances, textures (MiB).
const DIMENSION_LIMITS = {
  '2d': {
    laptop: [1500, 2500, 2400, 750, 3000, 25, 180, 3000, 64],
    phone:  [2400, 1750, 1650, 600, 2200, 34, 100, 1500, 32],
  },
  '2.5d': {
    laptop: [1800, 3400, 3200, 1100, 4400, 25, 280, 5000, 96],
    phone:  [3000, 2400, 2250, 900, 3200, 34, 150, 2500, 48],
  },
  '3d': {
    laptop: [2200, 4800, 4550, 1700, 6500, 25, 400, 8000, 128],
    phone:  [3800, 3350, 3150, 1400, 4800, 34, 200, 4000, 64],
  },
};

// The template ID selects opening limits independently of production workflow.
const TEMPLATE_LIMITS = {
  'room-management': { laptop: [1550, 2600, 2450, 850, 3500], phone: [2600, 1850, 1750, 700, 2500] },
  'card-roguelite': { laptop: [1350, 1900, 1800, 600, 2500], phone: [2100, 1250, 1200, 450, 1600] },
  'builder-sandbox': { laptop: [1500, 2200, 2050, 700, 2700], phone: [2300, 1450, 1350, 550, 1900] },
};

function templateLimits(id) {
  return readTemplate(id)?.perf ?? (Object.hasOwn(TEMPLATE_LIMITS, id) ? TEMPLATE_LIMITS[id] : null);
}

export function performanceBudget(manifest, profile, templateId = manifest.template) {
  const engineIs3d = manifest.engine === '3d';
  const dimension = Object.hasOwn(DIMENSION_LIMITS, manifest.look?.dimension)
    ? manifest.look.dimension : engineIs3d ? '3d' : '2d';
  const base = DIMENSION_LIMITS[dimension][profile];
  const template = templateLimits(templateId);
  const [firstFrameMs, gzipKiB, brotliKiB, jsKiB, assetKiB, frameP95Ms, drawCalls, instances, textureMiB] =
    base.map((value, index) => Math.min(value, template?.[profile][index] ?? value));
  return { dimension, template: template ? templateId : null, expectRenderer: dimension === '3d' || engineIs3d,
    limits: { firstFrameMs, gzipBytes: gzipKiB * KiB, brotliBytes: brotliKiB * KiB, jsBytes: jsKiB * KiB,
      assetBytes: assetKiB * KiB, idleP95Ms: frameP95Ms, playP95Ms: frameP95Ms, drawCalls, instances,
      textureBytes: textureMiB * MiB } };
}

const ADVICE = {
  firstFrameMs: ['the first playable frame', 'Show the playable opening sooner. Load later areas and music after the first action.'],
  gzipBytes: ['the opening download with gzip', 'Load the opening scene first. Compress text files and keep later art and audio out of the opening.'],
  brotliBytes: ['the opening download with Brotli', 'Load the opening scene first. Serve Brotli for code and text and defer later media.'],
  jsBytes: ['opening JavaScript', 'Split later scenes from the opening and remove unused engine modules.'],
  assetBytes: ['opening assets', 'Resize art to its displayed size, pack small sprites into an atlas and load audio when it is first needed.'],
  idleP95Ms: ['frame pacing while waiting', 'Record a browser trace. Reuse objects and stop updating off-screen or unchanged items every frame.'],
  playP95Ms: ['frame pacing during play', 'Trace the same move. Spread work across frames, reuse effects and use simpler models in the distance.'],
  drawCalls: ['draw calls per frame', 'Share materials, pack sprites into an atlas and draw repeated meshes with instancing.'],
  instances: ['instances per frame', 'Cull groups outside the camera, cap particles and use fewer instances at a distance.'],
  textureBytes: ['estimated resident texture memory', 'Use smaller textures or GPU-compressed textures. Release textures and render targets for scenes that have closed.'],
};

function display(metric, value) {
  if (metric.endsWith('Ms')) return `${Math.round(value * 10) / 10} ms`;
  if (metric.endsWith('Bytes')) return `${Math.round(value / KiB)} KiB`;
  return String(value);
}

function inspectMetrics(limits, observed, keys) {
  return keys.map((metric) => {
    const value = observed[metric] ?? null;
    const limit = limits[metric];
    const status = value === null ? 'NOT_RUN' : value > limit ? 'FAIL' : 'PASS';
    const [label, fix] = ADVICE[metric];
    const message = value === null ? `No measurement for ${label}.`
      : `${label}: ${display(metric, value)} (target ≤ ${display(metric, limit)}).`;
    return { metric, status, value, limit, message, ...(status === 'FAIL' && { fix }) };
  });
}

function installFrameProbe() {
  const probe = window.__gaPerfProbe = { readyFrameMs: null, rendererSeen: false, sample: null };
  function checkReady() {
    if (window.__GA__?.version !== 1 || window.__GA_READY__ === false) {
      requestAnimationFrame(checkReady);
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame((time) => { probe.readyFrameMs = time; }));
  }
  requestAnimationFrame(checkReady);
}

function startFrames({ count, waitForInput }) {
  const probe = window.__gaPerfProbe;
  const sample = probe.sample = { released: !waitForInput, done: false, frames: [], renderer: [], ticks: 0 };
  let previous;
  function frame(time) {
    sample.ticks++;
    if (previous !== undefined && time > previous) sample.frames.push(time - previous);
    previous = time;
    if (typeof window.__GA_PERF__ === 'function') {
      probe.rendererSeen = true;
      try {
        const stats = window.__GA_PERF__();
        sample.renderer.push(Object.fromEntries(['drawCalls', 'instances', 'textureBytes'].map((key) => {
          const value = stats?.[key];
          return [key, Number.isSafeInteger(value) && value >= 0 ? value : null];
        })));
      } catch (error) {
        sample.rendererError = String(error.message || error);
      }
    }
    if (sample.released && sample.frames.length >= count) sample.done = true;
    else if (!sample.stopped) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

async function finishFrames(page) {
  try {
    const handle = await page.waitForFunction(() => window.__gaPerfProbe.sample.done, null,
      { polling: 100, timeout: SAMPLE_TIMEOUT_MS });
    await handle.dispose();
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
  }
  return page.evaluate(() => {
    const sample = window.__gaPerfProbe.sample;
    sample.stopped = true;
    return sample;
  });
}

function p95(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

async function clickAction(page, profile, wanted) {
  const controls = page.locator('[data-ga-action]');
  const choices = await controls.evaluateAll((elements, wanted) => {
    const legal = window.__GA__?.legalActions?.() ?? [];
    const ids = new Set(legal.filter((action) => wanted ? action.id === wanted : !action.idle).map((action) => action.id));
    return elements.flatMap((el, index) => {
      const id = el.getAttribute('data-ga-action');
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const onScreen = rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight;
      return ids.has(id) && rect.width && rect.height && onScreen && style.visibility === 'visible' &&
        style.pointerEvents !== 'none' && !el.matches(':disabled, [aria-disabled="true"]') ? [{ id, index }] : [];
    });
  }, wanted ?? null);
  for (const { id, index } of choices) {
    const control = controls.nth(index);
    try {
      await control[profile.mobile ? 'tap' : 'click']({ timeout: INPUT_TIMEOUT_MS });
      return id;
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      // Try another visible control when this one could not receive input.
    }
  }
  throw new Error(wanted ? `Could not reach the live control for “${wanted}”.`
    : 'Could not reach a visible opening action. Set perf.actions to a playable route.');
}

const isScript = (type, name) => /javascript|ecmascript/.test(type) || /\.(?:[cm]?js)$/i.test(name);
const isAsset = (type, name) => !isScript(type, name) &&
  !/text\/(?:html|css)|application\/(?:xhtml\+xml|wasm)/.test(type) && !/\.(?:html?|css|wasm)$/i.test(name);
const isCompressible = (type, name) => isScript(type, name) ||
  /^(?:text\/|application\/(?:json|xml|wasm)|image\/svg\+xml)/.test(type) ||
  /\.(?:css|html?|json|svg|wasm|pck|gltf|obj|csv|txt|xml)$/i.test(name);

function trackRequests(context) {
  const requests = new Map();
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.set(request, { observedAt: Date.now() });
  });
  context.on('requestfinished', (request) => {
    const row = requests.get(request);
    if (row) row.finished = true;
  });
  context.on('requestfailed', (request) => {
    const row = requests.get(request);
    if (row) row.failure = request.failure()?.errorText || 'request failed';
  });
  return requests;
}

async function openingTransfers(requests, cutoff) {
  const totals = { deliveredBytes: 0, rawBytes: 0, gzipBytes: 0, brotliBytes: 0, jsBytes: 0, assetBytes: 0 };
  const resources = [], missing = [];
  const opening = [...requests].filter(([request, record]) => {
    const startedAt = request.timing().startTime;
    return (startedAt > 0 ? startedAt : record.observedAt) <= cutoff;
  });
  const until = performance.now() + 2500;
  while (opening.some(([, row]) => !row.finished && !row.failure) && performance.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  for (const [request, record] of opening) {
    const url = new URL(request.url());
    const name = url.pathname;
    const file = url.host + name;
    if (request.redirectedTo()) continue;
    if (!record.finished) {
      missing.push({ file, reason: record.failure || 'still downloading after the opening transfer sample' });
      continue;
    }
    const response = await request.response();
    if (!response?.ok()) {
      missing.push({ file, reason: `HTTP ${response?.status() ?? 0}` });
      continue;
    }
    const row = { file, ...Object.fromEntries(Object.keys(totals).map((key) => [key, 0])) };
    try {
      const headers = await response.allHeaders();
      const type = (headers['content-type'] || '').toLowerCase();
      const encoding = (headers['content-encoding'] || 'identity').toLowerCase();
      const compressible = isCompressible(type, name);
      const { responseBodySize } = await request.sizes();
      row.deliveredBytes = responseBodySize;
      // Use received bytes for identity responses, even when CDP discards a large body.
      let body;
      if (encoding !== 'identity') body = await response.body();
      row.rawBytes = body?.length ?? responseBodySize;
      if (isScript(type, name)) row.jsBytes = row.rawBytes;
      if (isAsset(type, name)) row.assetBytes = row.rawBytes;
      if (row.rawBytes && compressible) {
        body ??= await response.body();
        const [gz, br] = await Promise.all([
          compressGzip(body, { level: 6 }),
          compressBrotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }),
        ]);
        row.gzipBytes = Math.min(row.rawBytes, gz.length);
        row.brotliBytes = Math.min(row.rawBytes, br.length);
      } else {
        row.gzipBytes = row.rawBytes;
        row.brotliBytes = row.rawBytes;
      }
    } catch (error) {
      missing.push({ file, reason: firstLine(error) });
    }
    for (const key of Object.keys(totals)) totals[key] += row[key];
    resources.push(row);
  }
  if (!resources.length && !missing.length) missing.push({ reason: 'No HTTP opening response was captured.' });
  resources.sort((a, b) => b.rawBytes - a.rawBytes);
  return { totals, missing, resourceCount: resources.length, heaviest: resources.slice(0, 8) };
}

const firstLine = (error) => String(error.message || error).split('\n')[0];

async function captureProfile(ctx, profile, budget, { actions, requireMark, seed, lang }) {
  const { pkg, browser, base } = ctx;
  const context = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: profile.dpr,
    isMobile: !!profile.mobile, hasTouch: !!profile.mobile, serviceWorkers: 'block' });
  const deadline = setTimeout(() => { void context.close().catch(() => {}); }, PROFILE_TIMEOUT_MS);
  const errors = [], inputs = [];
  const observed = {};
  const evidence = {};
  let rendererSeen = false;
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(firstLine(error)));
    const requests = trackRequests(context);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuRate });
    await page.addInitScript(installFrameProbe);
    const query = new URLSearchParams({ seed: String(seed) });
    if (lang) query.set('lang', lang);
    const entry = pkg.manifest.entry.split('/').map(encodeURIComponent).join('/');
    const response = await page.goto(`${base}/${entry}?${query}`, { waitUntil: 'commit', timeout: BROWSER_READY_MS });
    if (!response?.ok()) throw new Error(`Opening returned HTTP ${response?.status() ?? 0}.`);
    await (await page.waitForFunction(gameReady, null, { polling: 100, timeout: BROWSER_READY_MS })).dispose();
    const timing = await page.waitForFunction((requireMark) => {
      const paint = performance.getEntriesByName('first-contentful-paint', 'paint')[0]?.startTime;
      const ready = window.__gaPerfProbe.readyFrameMs;
      const mark = performance.getEntriesByName('ga:first-playable-frame', 'mark')[0]?.startTime;
      if (paint === undefined || ready === null || (requireMark && mark === undefined)) return false;
      const firstFrameMs = Math.max(paint, ready, mark ?? 0);
      return { firstFrameMs, paintMs: paint, readyFrameMs: ready, playMarkMs: mark ?? null, timeOrigin: performance.timeOrigin };
    }, requireMark, { polling: 100, timeout: BROWSER_READY_MS });
    evidence.opening = await timing.jsonValue();
    await timing.dispose();
    observed.firstFrameMs = evidence.opening.firstFrameMs;
    evidence.openingBytes = await openingTransfers(requests, evidence.opening.timeOrigin + observed.firstFrameMs);
    const { totals, missing } = evidence.openingBytes;
    for (const key of ['gzipBytes', 'brotliBytes', 'jsBytes', 'assetBytes']) {
      if (!missing.length || totals[key] > budget.limits[key]) observed[key] = totals[key];
    }
    const rendererSamples = [];
    let rendererTicks = 0;
    for (const phase of ['idle', 'play']) {
      try {
        await page.evaluate(startFrames, { count: FRAME_COUNT, waitForInput: phase === 'play' });
        let inputError;
        let before;
        if (phase === 'play') {
          try {
            before = await page.evaluate(() => JSON.stringify(window.__GA__.state()));
            for (const action of actions) inputs.push(await clickAction(page, profile, action));
          } catch (error) {
            inputError = firstLine(error);
            errors.push(inputError);
          } finally {
            await page.evaluate(() => { window.__gaPerfProbe.sample.released = true; });
          }
        }
        const sample = await finishFrames(page);
        if (phase === 'play' && !inputError) {
          const after = await page.evaluate(() => JSON.stringify(window.__GA__.state()));
          evidence.inputChangedState = before !== after;
          if (!evidence.inputChangedState) {
            inputError = 'The sampled input left the game state unchanged.';
            errors.push(inputError);
          }
        }
        const key = phase + 'P95Ms';
        const percentile = p95(sample.frames);
        if (!inputError && (sample.done || (sample.frames.length >= 24 && percentile > budget.limits[key]))) {
          observed[key] = percentile;
        }
        evidence[phase] = { samples: sample.frames.length, complete: sample.done,
          maxMs: sample.frames.length ? Math.max(...sample.frames) : null, rendererSamples: sample.renderer.length };
        if (!sample.done) errors.push(`${phase}: collected ${sample.frames.length} frame intervals before the sample timed out.`);
        if (sample.rendererError) errors.push(`Renderer counters: ${sample.rendererError}`);
        rendererSamples.push(...sample.renderer);
        rendererTicks += sample.ticks;
      } catch (error) {
        errors.push(`${phase} samples: ${firstLine(error)}`);
      }
    }
    rendererSeen = await page.evaluate(() => window.__gaPerfProbe.rendererSeen);
    for (const key of ['drawCalls', 'instances', 'textureBytes']) {
      const values = rendererSamples.map((sample) => sample[key]).filter((value) => value !== null);
      if (values.length && ((evidence.idle?.complete && evidence.play?.complete && observed.playP95Ms !== undefined &&
        values.length === rendererTicks) || Math.max(...values) > budget.limits[key])) {
        observed[key] = Math.max(...values);
      }
    }
  } catch (error) {
    errors.push(firstLine(error));
  } finally {
    clearTimeout(deadline);
    await context.close().catch(() => {});
  }
  const keys = Object.keys(budget.limits).filter((key) => !['drawCalls', 'instances', 'textureBytes'].includes(key)
    || budget.expectRenderer || rendererSeen);
  const metrics = inspectMetrics(budget.limits, observed, keys);
  if (budget.expectRenderer && !rendererSeen) errors.push('Expose the live renderer counters through window.__GA_PERF__.');
  const failures = metrics.filter(({ status }) => status === 'FAIL');
  const pending = metrics.filter(({ status }) => status === 'NOT_RUN');
  return { status: failures.length ? 'FAIL' : pending.length || errors.length ? 'NOT_RUN' : 'PASS',
    profile, budget, inputs, metrics, evidence, errors };
}

export async function performanceTemplate(pkg) {
  // Existing generated packages carry the template ID in their authored rules data.
  let file;
  try {
    file = await openPackageFile(await realpath(pkg.root), ['game', 'data', 'rules.json']);
    if (file.size <= 1024 * KiB) {
      const { family } = JSON.parse(await file.handle.readFile('utf8')) ?? {};
      if (templateLimits(family)) return family;
    }
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  } finally {
    await file?.handle.close();
  }
  return pkg.manifest.template;
}

export async function perfSuite(ctx) {
  const { manifest } = ctx.pkg;
  const engine = ctx.browser.browserType().name();
  if (engine !== 'chromium') {
    return { status: 'NOT_RUN', summary: 'Performance profiling requires a browser with the CDP profiling interface.',
      details: { status: 'unsupported', engine, reason: 'requires_cdp' } };
  }
  const config = manifest.perf === undefined ? {} : manifest.perf;
  const route = config?.actions;
  const seed = config?.seed === undefined ? 17 : config.seed;
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
    (route !== undefined && (!Array.isArray(route) || !route.length || route.length > 12 ||
      route.some((id) => typeof id !== 'string' || !id.trim()))) ||
    !Number.isInteger(seed) || seed <= 0 || seed > 0xffffffff ||
    (config.firstFrameMark !== undefined && typeof config.firstFrameMark !== 'boolean')) {
    return { status: 'NOT_RUN', summary: 'Use 1 to 12 live action IDs, a positive uint32 seed and a boolean firstFrameMark.',
      details: {} };
  }
  let gpuRenderer = null;
  const browserCDP = await ctx.browser.newBrowserCDPSession().catch(() => null);
  if (browserCDP) {
    try {
      const { gpu } = await browserCDP.send('SystemInfo.getInfo');
      gpuRenderer = gpu?.auxAttributes?.glRenderer ?? null;
    } catch { /* The browser can still measure without this host detail. */ }
    finally { await browserCDP.detach().catch(() => {}); }
  }
  const profiles = {};
  const templateId = await performanceTemplate(ctx.pkg);
  for (const [name, profile] of Object.entries(PROFILES)) {
    const platform = name === 'laptop' ? 'desktop' : name;
    if (!gamePlatforms(manifest).includes(platform)) {
      profiles[name] = platformSkipped(platform);
      continue;
    }
    ctx.progress?.(`Measuring the ${profile.label.toLowerCase()} opening and play.`);
    const { width, height } = platformViewport(manifest, platform);
    profiles[name] = await captureProfile(ctx, { ...profile, viewport: { width, height } }, performanceBudget(manifest, name, templateId),
      { actions: route ?? [null], seed, requireMark: config.firstFrameMark, lang: ctx.pkg.languages.default });
  }
  const rows = Object.values(profiles);
  const status = rows.some((row) => row.status === 'FAIL') ? 'FAIL'
    : rows.every((row) => ['PASS', 'NOT_APPLICABLE'].includes(row.status)) ? 'PASS' : 'NOT_RUN';
  const summary = rows.map(({ profile, status, metrics, errors, evidence, summary }) => {
    if (status === 'NOT_APPLICABLE') return summary;
    const failed = metrics.filter((metric) => metric.status === 'FAIL');
    if (failed.length) return `${profile.label}: ${failed.map(({ message, fix }) => `${message} ${fix}`).join(' ')}`;
    if (status === 'PASS') return `${profile.label}: opening and play within targets.`;
    const missing = evidence.openingBytes?.missing[0];
    return `${profile.label}: ${errors[0] ?? missing?.reason ?? metrics.find((metric) => metric.status === 'NOT_RUN')?.message}`;
  }).join(' ');
  return { status, summary, details: { version: 1, check: 'opens-and-plays', chromium: ctx.browser.version(),
    gpuRenderer, seed, profiles } };
}
