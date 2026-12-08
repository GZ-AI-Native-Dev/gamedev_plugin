import { cp, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { seededRandom } from './env.mjs';
import { openBrowser, openPackageFile, serve, UsageError } from './runtime.mjs';
import { VIEWPORTS } from './presentation.mjs';
import { installWrap } from './wrap-browser.mjs';

const SOURCE = '/game/source/';
const ORIGIN = 'http://ga-wrap.invalid';
const ENTRY = 'game/index.html';
const CAPABILITY = { id: 'gameplay', description: 'Play the imported game with the moves and score defined by its adapter.' };
const LIMITS = 'Wrapped games require synchronous, single-page, 2D browser gameplay. Network APIs, workers, WebGL and shader clocks are unsupported. WebAudio is rejected by default. An adapter may explicitly disable optional sound for an offline game.';
const assert = (ok, message) => { if (!ok) throw new UsageError(message); };
const record = (x) => x && typeof x === 'object' && !Array.isArray(x);
const finite = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
const integer = (x, min, max) => Number.isInteger(x) && finite(x, min, max);
const text = (x) => typeof x === 'string' && x.trim().length > 0;
const parts = (file) => typeof file === 'string' && file.split('/').every((part) =>
  part && part !== '.' && part !== '..' && !/[\\:\0?#]/.test(part));
const prepInput = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');

function normalizeAdapter(input) {
  assert(record(input), 'Adapter must be a JSON object');
  const { entry = 'index.html', frameSkip = 1, frameMs = 1000 / 60, warmupFrames = 2,
    maxSteps = 600, audio = 'reject', actions, canvas, title, score, state, done, win } = input;
  assert(parts(entry) && /\.html?$/i.test(entry), 'Adapter entry must be a relative HTML path');
  assert(integer(frameSkip, 1, 120), 'frameSkip must be an integer from 1 to 120');
  assert(finite(frameMs, 1, 100), 'frameMs must be from 1 to 100 ms');
  assert(integer(warmupFrames, 0, 120), 'warmupFrames must be an integer from 0 to 120');
  assert(integer(maxSteps, 1, 10000), 'maxSteps must be an integer from 1 to 10000');
  assert(['reject', 'disabled'].includes(audio), 'audio must be reject or disabled');
  assert(title === undefined || text(title), 'title must be a nonempty string');
  assert(!win || done, 'A win condition requires a done condition');
  for (const [name, read] of Object.entries({ score, state, done, win })) {
    if (read === undefined) continue;
    assert(record(read) && (text(read.expression) ? read.selector === undefined && read.attribute === undefined
      : text(read.selector) && read.expression === undefined
        && (read.attribute === undefined || (name === 'state' && text(read.attribute)))),
    name + ' must use expression or selector (only state supports attribute)');
  }
  let pixels;
  if (canvas !== undefined) {
    const { width = 96, height = 96 } = canvas ?? {};
    assert(record(canvas) && text(canvas.selector) && integer(width, 1, 256) && integer(height, 1, 256),
      'canvas needs a selector and dimensions from 1 to 256');
    pixels = { selector: canvas.selector, width, height };
  }
  assert(state || pixels, 'Adapter needs a state or canvas observation');
  assert(Array.isArray(actions) && actions.length > 0 && actions.length <= 128, 'Declare between 1 and 128 actions');
  const normalized = actions.map((action) => {
    assert(record(action) && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(action.id ?? ''), 'Invalid action id');
    const { id, idle = false, label, type, events = [] } = action;
    assert(typeof id === 'string' && typeof idle === 'boolean' && (label === undefined || text(label))
      && (type === undefined || text(type)), 'Invalid action ' + id);
    assert(Array.isArray(events) && events.length <= 128 && Boolean(events.length) !== idle,
      'Action ' + id + ' needs events, except the idle action');
    return { id, ...(idle && { idle }), ...(label && { label }), ...(type && { type }),
      events: events.map((event) => {
        assert(record(event), 'Action ' + id + ' has an invalid event');
        const { type, frame = 0, target, key, code, keyCode, x, y } = event;
        const keyboard = /^(keydown|keyup|keypress)$/.test(type);
        assert(keyboard || /^(pointer(down|move|up|cancel)|touch(start|move|end|cancel)|mouse(down|move|up)|click)$/.test(type),
          'Unsupported event type: ' + type);
        assert(integer(frame, 0, frameSkip - 1), 'Event frame must be inside frameSkip');
        if (keyboard) {
          assert(typeof key === 'string' && key.length && (!target || text(target)) &&
            (code === undefined || text(code)) && (keyCode === undefined || integer(keyCode, 0, 255)),
          'Invalid keyboard event for ' + id);
        } else {
          assert(text(target) && !['document', 'window'].includes(target)
            && [x, y].every((position) => position === undefined || finite(position, 0, 1)),
          'Pointer, mouse and touch events need a selector and optional 0..1 coordinates');
        }
        return { type, frame, target, ...(keyboard ? { key, code, keyCode } : { x, y }) };
      }) };
  });
  assert(normalized.filter(({ idle }) => idle).length === 1, 'Declare exactly one idle action');
  assert(new Set(normalized.map(({ id }) => id)).size === normalized.length, 'Action ids must be unique');
  return { entry, title, frameSkip, frameMs, warmupFrames, maxSteps, audio, actions: normalized,
    canvas: pixels, score, state, done, win };
}

function localAsset(reference, base, { suffix = false } = {}) {
  const url = new URL(reference, base);
  assert(url.origin === ORIGIN && url.pathname.startsWith(SOURCE) && (suffix || (!url.search && !url.hash)),
    'Expected a packaged local file: ' + reference);
  const name = decodeURIComponent(url.pathname.slice(SOURCE.length));
  assert(parts(name), 'Invalid packaged file path: ' + reference);
  return { name, url };
}

async function readGame(root, name) {
  const file = await openPackageFile(root, name.split('/'));
  try { return await file.handle.readFile('utf8'); }
  finally { await file.handle.close(); }
}

async function readCss(root, asset, stack = []) {
  assert(!stack.includes(asset.name), 'Circular CSS import: ' + asset.name);
  const css = await readGame(root, asset.name);
  let output = '', end = 0;
  const refs = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*;|url\(\s*(['"]?)([^'")]+)\5\s*\)/gi;
  for (const match of css.matchAll(refs)) {
    output += css.slice(end, match.index);
    if (match[2] || match[4]) {
      output += await readCss(root, localAsset((match[2] ?? match[4]).trim(), asset.url), [...stack, asset.name]);
    } else if (/^(?:data:|#)/i.test(match[6].trim())) {
      output += match[0];
    } else {
      const { url } = localAsset(match[6].trim(), asset.url, { suffix: true });
      output += 'url("' + url.pathname + url.search + url.hash + '")';
    }
    end = match.index + match[0].length;
  }
  return output + css.slice(end);
}

async function compileGame(browser, root, entry) {
  const html = await readGame(root, entry);
  const base = new URL(SOURCE + entry.split('/').map(encodeURIComponent).join('/'), ORIGIN);
  const page = await browser.newPage();
  try {
    await page.route('**/*', (route) => route.abort());
    const refs = await page.evaluate((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (doc.querySelector('base, iframe, frame, object, embed, video, audio, meta[http-equiv]')) {
        throw new Error('Unsupported page feature: base, embeds, media, or http-equiv');
      }
      return [...doc.querySelectorAll('script, link[rel~="stylesheet"]')].map((el) => ({
        script: el.tagName === 'SCRIPT', type: el.getAttribute('type')?.trim().toLowerCase() ?? '',
        src: el.getAttribute('src') ?? el.getAttribute('href'),
        asynchronous: el.hasAttribute('async') || el.hasAttribute('defer') || el.hasAttribute('nomodule'),
      }));
    }, html);
    const replacements = await Promise.all(refs.map(async ({ script, type, src, asynchronous }) => {
      if (!script) return { css: await readCss(root, localAsset(src, base)) };
      assert(type !== 'module' && type !== 'importmap', 'Module scripts and import maps cannot boot synchronously');
      if (type && !/^(?:text|application)\/(?:java|ecma)script$/.test(type)) return null;
      assert(!asynchronous, 'Async and deferred scripts cannot boot synchronously');
      if (!src) return null;
      const name = localAsset(src, base).name;
      return { js: await readGame(root, name) };
    }));
    return await page.evaluate(({ html, basePath, replacements }) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const base = doc.createElement('base');
      base.href = basePath;
      doc.head.prepend(base);
      [...doc.querySelectorAll('script, link[rel~="stylesheet"]')].forEach((el, index) => {
        const replacement = replacements[index];
        if (!replacement) return;
        if ('css' in replacement) {
          const style = doc.createElement('style');
          if (el.hasAttribute('media')) style.media = el.media;
          style.textContent = replacement.css;
          el.replaceWith(style);
        } else {
          el.removeAttribute('src');
          const js = JSON.stringify(replacement.js).replaceAll('<', '\\u003c');
          el.textContent = '{const s=document.createElement("script");s.textContent=' + js
            + ';document.currentScript.after(s);}';
        }
      });
      const freeze = doc.createElement('style');
      freeze.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
      doc.head.prepend(freeze);
      const marker = doc.createElement('script');
      marker.textContent = 'window.__gaWrapParsed = true;';
      doc.body.append(marker);
      const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : '';
      return { html: doctype + doc.documentElement.outerHTML, title: doc.title };
    }, { html, basePath: base.pathname, replacements });
  } finally { await page.close(); }
}

const POLICY = [
  "default-src 'none'", "script-src 'self' 'unsafe-inline' 'unsafe-eval'", "worker-src 'none'",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  "frame-src 'self'", "base-uri 'self'", "form-action 'none'",
].join('; ');

async function emit(root, compiled, adapter, id) {
  const { html, title } = compiled;
  const manifest = {
    id, title: adapter.title ?? (title || id), genre: 'imported', version: '1.0.0', entry: ENTRY,
    knowledgeGoal: 'Practise the controls and scoring rules of the imported game',
    viewport: { width: VIEWPORTS.desktop.width, height: VIEWPORTS.desktop.height },
    playtest: { maxSteps: adapter.maxSteps },
    wrap: { version: 1, original: SOURCE.slice(1) + adapter.entry, audio: adapter.audio },
    env: { version: 1, actionSpace: Object.fromEntries(adapter.actions.map(({ id }) => [id, {}])),
      capabilities: [CAPABILITY] },
  };
  const bootstrap = '(' + installWrap.toString() + ')(' + prepInput({ html, adapter, randomForSeed: seededRandom.toString() }) + ');\n';
  const page = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n'
    + '<meta http-equiv="Content-Security-Policy" content="' + POLICY + '">\n'
    + '<style>html,body,iframe{width:100%;height:100%;margin:0;border:0}iframe{display:block}</style>\n'
    + '<body><iframe data-ga-wrap title="Game" sandbox="allow-scripts allow-same-origin"></iframe>'
    + '<script src="./ga-wrap.js"></script>\n';
  await Promise.all([
    writeFile(path.join(root, ENTRY), page),
    writeFile(path.join(root, 'game/ga-wrap.js'), bootstrap),
    writeFile(path.join(root, 'ga.json'), JSON.stringify(manifest, null, 2) + '\n'),
    writeFile(path.join(root, 'adapter.json'), JSON.stringify(adapter, null, 2) + '\n'),
  ]);
  return manifest;
}

async function copyGame(source, output) {
  await mkdir(path.join(output, 'game'));
  await cp(source, path.join(output, SOURCE.slice(1)), {
    recursive: true, errorOnExist: true, force: false,
    async filter(file) {
      if (['.git', 'node_modules'].includes(path.basename(file))) return false;
      const info = await lstat(file);
      assert(info.isFile() || info.isDirectory(), 'Game contains a symlink or nonregular file: ' + file);
      return true;
    },
  });
}

export async function openWrappedPage(browser, server, manifest) {
  const context = await browser.newContext({
    viewport: manifest.viewport, serviceWorkers: 'block', timezoneId: 'UTC', locale: 'en-US',
  });
  const faults = [];
  try {
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === server.base && url.pathname.startsWith('/game/')) return route.continue();
      faults.push('external resource: ' + url.href);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => faults.push(error.message));
    page.on('requestfailed', (request) => {
      if (request.failure()?.errorText !== 'net::ERR_ABORTED') faults.push('asset request failed: ' + request.url());
    });
    await page.goto(server.base + '/' + ENTRY + '?fast=1', { waitUntil: 'domcontentloaded', timeout: 8000 });
    const ready = await page.evaluate(() => window.__GA_READY__ === true);
    if (!ready) {
      const failure = await page.evaluate(() => {
        try { window.__GA__.state(); } catch (error) { return error.message; }
        return 'wrapper did not boot';
      });
      throw new UsageError(failure);
    }
    return { context, page, check: () => assert(!faults.length, faults.join('; ')) };
  } catch (error) {
    await context.close();
    throw error;
  }
}

function keyAction(key, frameSkip) {
  const name = key === ' ' ? 'space' : key.replace(/^Arrow/, '').toLowerCase();
  return { id: name, events: [{ type: 'keydown', key }, { type: 'keyup', key, frame: frameSkip - 1 }] };
}

function probeActions({ listeners, canvases }, frameSkip) {
  const keys = new Set();
  const legacy = { 13: 'Enter', 27: 'Escape', 32: ' ', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };
  for (const source of listeners) {
    for (const match of source.matchAll(/['"]((?:Arrow(?:Up|Down|Left|Right)|Escape|Enter)|[a-z0-9 ])['"]/gi)) {
      const canonical = Object.values(legacy).find((key) => key.toLowerCase() === match[1].toLowerCase());
      keys.add(canonical ?? match[1].toLowerCase());
    }
    for (const match of source.matchAll(/\b(13|27|32|37|38|39|40|[6-9]\d)\b/g)) {
      const code = Number(match[1]);
      if (legacy[code] || (code >= 65 && code <= 90)) keys.add(legacy[code] ?? String.fromCharCode(code).toLowerCase());
    }
    if (/\b(?:which|keyCode)\b/.test(source)) for (const key of Object.values(legacy).slice(3)) keys.add(key);
    else if (/\b(?:code|key)\b/.test(source) && !keys.size) for (const key of Object.values(legacy)) keys.add(key);
  }
  const idle = { id: 'wait', idle: true };
  const actions = [idle, ...Array.from(keys, (key) => keyAction(key, frameSkip))];
  const target = canvases.find(({ selector }) => selector)?.selector;
  if (target) {
    actions.push({ id: 'tap', events: [
      { type: 'pointerdown', target }, { type: 'pointerup', target, frame: frameSkip - 1 },
    ] });
  }
  return actions;
}

async function onPage(browser, root, manifest, operation) {
  const server = await serve(root);
  try {
    const { context, page, check } = await openWrappedPage(browser, server, manifest);
    let deadline;
    try {
      const result = await Promise.race([operation(page), new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new UsageError('Wrapped game probe exceeded its browser operation budget')), 15000);
      })]);
      check();
      return result;
    } finally {
      clearTimeout(deadline);
      await context.close();
    }
  } finally { await server.close(); }
}

async function trace(browser, root, manifest) {
  return onPage(browser, root, manifest, async (page) => {
    const result = await page.evaluate((rngSource) => {
      const random = (0, eval)('(' + rngSource + ')')(1701);
      const api = window.__GA__;
      const { turn, ...initial } = api.reset(17);
      const changes = new Set(), states = [JSON.stringify(initial)];
      for (let i = 0; i < 32 && api.status() === 'playing'; i++) {
        const legal = api.legalActions();
        const action = legal[Math.floor(random() * legal.length)];
        api.step(action);
        const { turn, ...state } = api.state();
        const value = JSON.stringify(state);
        if (value !== states.at(-1)) changes.add(action.id);
        states.push(value);
      }
      return { changes: [...changes], states };
    }, seededRandom.toString());
    await page.waitForTimeout(120);
    const after = await page.evaluate(() => {
      const { turn, ...state } = window.__GA__.state();
      return JSON.stringify(state);
    });
    assert(after === result.states.at(-1), 'Observation changed without a step');
    return result;
  });
}

async function infer(browser, root, compiled, entry, id) {
  const common = { entry, frameSkip: 2, state: { expression: 'document.body.innerText' }, actions: [{ id: 'wait', idle: true }] };
  const manifest = await emit(root, compiled, normalizeAdapter(common), id);
  const signals = await onPage(browser, root, manifest, (page) => page.evaluate(() => window.__gaWrapInspect()));
  const canvas = signals.canvases.find(({ selector }) => selector);
  const score = signals.scores.find(({ text }) => /^-?\d[\d,]*(?:\.\d+)?$/.test(text));
  const draft = { ...common, actions: probeActions(signals, common.frameSkip) };
  if (canvas) {
    delete draft.state;
    draft.canvas = { selector: canvas.selector };
  }
  if (score) draft.score = { selector: score.selector };

  await emit(root, compiled, normalizeAdapter(draft), id);
  let tried;
  try {
    const { changes, states } = await trace(browser, root, manifest);
    tried = { steps: states.length - 1, changingActions: changes };
  } catch (error) {
    tried = { error: error.message.split('\n')[0] };
  }
  return {
    adapter: draft,
    signals: { canvases: signals.canvases, scoreCandidates: signals.scores, keyboardListeners: signals.listeners.length },
    randomTrial: tried,
    review: 'Confirm the controls and score. Add done and win expressions where the original game supplies them.',
  };
}

function envCard(manifest, adapter, smoke) {
  return `# ${manifest.title} environment card

This adapter adds an agent interface to an imported browser game. It adds no domain ground truth.

Observations use ${[adapter.state && 'adapter state', adapter.canvas && 'canvas PNG pixels'].filter(Boolean).join(' and ')}.
Reward is the score change${adapter.score ? '.' : ' and stays at zero because the adapter supplies no score.'}
Episode ending uses ${adapter.done ? 'the adapter done condition and' : 'just'} the ${adapter.maxSteps}-step horizon.
The horizon is a draw in the environment protocol. The original unmodified entry is
${manifest.wrap.original}.

Reset creates a fresh browser realm with seeded Math.random and empty per-run storage.
Each step applies the declared event sequence and advances ${adapter.frameSkip} frames
of ${adapter.frameMs} ms. CSS motion is disabled in the wrapped view.
A snapshot stores the seed and action history for replay.
The build compared ${smoke} sampled transitions on separate pages in the verification browser.
Replay claims apply to tested actions and the same browser and host configuration.

${LIMITS}
Audio policy for this package is ${adapter.audio}.
Browser-dependent layout, fonts and rasterization can differ across hosts.
Review the adapter for hidden-state exposure and confirm its score and outcome semantics.
This package carries no level design, difficulty scale, informed policy or native Game-Anything verification claim.
`;
}

export async function wrapCommand(dir, args) {
  assert(args.probe || text(args.out), 'ga wrap <game-dir> --out <dir> [--adapter adapter.json] or ga wrap --probe <game-dir>');
  assert(!args.probe || (!args.out && !args.adapter), '--probe prints a draft; use --out and --adapter to build a reviewed environment');
  assert(!Object.hasOwn(args, 'adapter') || text(args.adapter), '--adapter requires a JSON path');
  const source = await realpath(dir);
  const raw = args.adapter ? JSON.parse(await readFile(args.adapter, 'utf8')) : null;
  const adapter = raw === null && !args.adapter ? null : normalizeAdapter(raw);
  const out = args.probe ? await mkdtemp(path.join(tmpdir(), 'ga-wrap-')) : path.resolve(args.out);
  if (!args.probe) {
    const parent = await realpath(path.dirname(out));
    const destination = path.join(parent, path.basename(out));
    const relative = path.relative(source, destination);
    assert(relative.startsWith('..' + path.sep) || relative === '..', 'Output must be outside the source directory');
    await mkdir(out);
  }
  let keep = false;
  const browser = await openBrowser().catch(async (error) => {
    await rm(out, { recursive: true, force: true });
    throw error;
  });
  try {
    await copyGame(source, out);
    const entry = adapter?.entry ?? 'index.html';
    const compiled = await compileGame(browser, source, entry);
    const name = path.basename(source).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game';
    const id = 'wrap-' + name;
    const guessed = adapter ? null : await infer(browser, out, compiled, entry, id);
    if (args.probe) {
      console.log(JSON.stringify(guessed, null, 2));
      return guessed.randomTrial.error ? 1 : 0;
    }
    const confirmed = adapter ?? normalizeAdapter(guessed.adapter);
    const manifest = await emit(out, compiled, confirmed, id);
    const first = await trace(browser, out, manifest);
    const second = await trace(browser, out, manifest);
    assert(first.states.length === second.states.length && first.states.every((state, i) => state === second.states[i]),
    'Wrapped game diverged on the same seed and random trace');
    assert(first.states.length > 1, 'Game must be playing after reset');
    await writeFile(path.join(out, 'env-card.md'), envCard(manifest, confirmed, first.states.length - 1));
    keep = true;
    console.log(JSON.stringify({ out, id, testedSteps: first.states.length - 1, adapter: adapter ? 'provided' : 'inferred; review adapter.json' }));
    return 0;
  } finally {
    try { await browser.close(); }
    finally { if (!keep) await rm(out, { recursive: true, force: true }); }
  }
}
