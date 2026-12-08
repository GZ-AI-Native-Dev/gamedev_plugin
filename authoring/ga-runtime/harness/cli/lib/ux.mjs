// UX gates use only the public Game API and the rendered DOM.
import { isDeepStrictEqual } from 'node:util';
import { BROWSER_READY_MS, gameReady, openGame, RESULT_PRESENTATION_MS } from './runtime.mjs';
import { driveWitness, validWitnessCase } from './live-input.mjs';
import { scriptMatches } from './i18n.mjs';
import { canonicalLocale, gamePlatforms, inspectCanvasSurface, isCanvasOnly, orient, platformSkipped,
  platformViewport, VIEWPORTS as DEFAULT_VIEWS } from './presentation.mjs';

// Shared by first-minute and normal-mode label probes. This function runs in the browser.
export function playerCopy({ scan = true, ids = [] } = {}) {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const text = (value) => value.replace(/\s+/gu, ' ').trim();
  // browser automation’s visibility predicate accepts opacity:0, off-screen and screen-reader-only nodes.
  const visible = (el) => {
    if (getComputedStyle(el).visibility !== 'visible') return false;
    for (let item = el; item; item = item.parentElement) {
      const style = getComputedStyle(item);
      if (item.hidden || Number(style.opacity) <= 0.05 || style.contentVisibility === 'hidden') return false;
    }
    return true;
  };
  const painted = (style) => {
    const color = style.webkitTextFillColor || style.color;
    return parseFloat(style.fontSize) >= 12 && color !== 'transparent' && !/^rgba\(.*[,/]\s*0\s*\)$/u.test(color);
  };
  const inView = (r) => r.width >= 2 && r.height >= 2 && r.x >= -1 && r.y >= -1 &&
    r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const onScreen = (el, r) => {
    if (!inView(r)) return false;
    const root = document.documentElement;
    const rootStyle = getComputedStyle(root);
    for (let item = el; item; item = item.parentElement) {
      const style = getComputedStyle(item);
      if (style.clipPath === 'inset(50%)' || /rect\(0px, 0px, 0px, 0px\)/u.test(style.clip)) return false;
      // Root overflow clips at the viewport. Body overflow also propagates there when
      // root overflow is visible, even if the body only contains absolutely positioned UI.
      if (item === root || (item === document.body && rootStyle.overflow === 'visible')) continue;
      const box = item.getBoundingClientRect();
      if (style.overflowX !== 'visible' && (r.left < box.left - 1 || r.right > box.right + 1)) return false;
      if (style.overflowY !== 'visible' && (r.top < box.top - 1 || r.bottom > box.bottom + 1)) return false;
    }
    return true;
  };
  function fragments(root) {
    const pieces = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const value = text(node.data);
      if (!value || el.closest('script,style,template,noscript,canvas') || !visible(el) || !painted(getComputedStyle(el))) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      if (rects.length && rects.every((r) => onScreen(el, r))) pieces.push({ el, value });
    }
    return pieces;
  }
  const copy = scan ? fragments(document.body) : [];
  const within = (el) => (scan ? copy.filter((piece) => el.contains(piece.el)) : fragments(el))
    .map(({ value }) => value).join(' ');
  function pseudoLabel(el) {
    if (!inView(el.getBoundingClientRect())) return '';
    for (const pseudo of ['::before', '::after']) {
      const style = getComputedStyle(el, pseudo);
      if (style.visibility === 'visible' && Number(style.opacity) > 0.05 && painted(style) &&
        /^["'].*["']$/u.test(style.content)) {
        const value = text(style.content.slice(1, -1));
        if (/\p{L}/u.test(value)) return value;
      }
    }
    return '';
  }
  function point(el) {
    if (!visible(el) || el.matches(':disabled, [aria-disabled="true"]')) return null;
    const r = el.getBoundingClientRect();
    for (const fy of [0.5, 0.25, 0.75]) {
      for (const fx of [0.5, 0.25, 0.75]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y)?.closest('[data-ga-action]') === el) return { x, y };
      }
    }
    return null;
  }
  const actionIds = scan ? new Set(window.__GA__.legalActions().filter((a) => !a.idle).map(({ id }) => id)) : new Set(ids);
  const labels = new Map(all('[data-ga-label-for]').map((el) => [el.dataset.gaLabelFor, within(el)]).filter(([, label]) => label));
  const actions = all('[data-ga-action]').flatMap((el) => {
    const id = el.dataset.gaAction;
    const hit = actionIds.has(id) && point(el);
    if (!hit) return [];
    const label = [within(el), pseudoLabel(el), labels.get(id)].find((s) => /\p{L}/u.test(s || '')) || '';
    return [{ id, label, point: hit }];
  });
  if (!scan) return { actions };
  const tagged = (selector, key) => all(selector).flatMap((el) => {
    const value = within(el);
    if (!/\p{L}/u.test(value)) return [];
    const target = el.dataset[key];
    if (key !== 'gaPrompt') return [{ key: target, text: value }];
    const bounds = el.getBoundingClientRect();
    const nearAction = actions.some(({ id, point: { x, y } }) => id === target && Math.hypot(
      Math.max(bounds.left - x, x - bounds.right, 0), Math.max(bounds.top - y, y - bounds.bottom, 0)) <= 96);
    return [{ key: target, text: value, nearAction }];
  });
  const rows = new Map();
  for (const { el, value } of copy) {
    const line = el.closest('p,li,h1,h2,h3,button,label,[data-ga-goal],[data-ga-prompt],[data-ga-confirmed]') || el;
    rows.set(line, [rows.get(line), value].filter(Boolean).join(' '));
  }
  return {
    lang: document.documentElement.lang,
    actions,
    goals: tagged('[data-ga-goal]', 'gaGoal'),
    prompts: tagged('[data-ga-prompt]', 'gaPrompt'),
    confirmations: tagged('[data-ga-confirmed]', 'gaConfirmed'),
    introductions: tagged('[data-ga-world-object][data-ga-introduces]', 'gaIntroduces'),
    titles: tagged('[data-ga-copy="title"],[data-ga-copy="subtitle"]', 'gaCopy'),
    lines: [...new Set([...rows.values(), ...actions.map(({ label }) => label)])].filter((line) => /\p{L}/u.test(line)),
  };
}

const MINUTE = 60000;
const OPENING_CLOCK = Date.UTC(2026, 0, 1);

async function openingPage(ctx, lang, run) {
  const context = await ctx.browser.newContext({ viewport: ctx.pkg.viewport, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    await page.clock.install({ time: OPENING_CLOCK });
    await page.clock.pauseAt(OPENING_CLOCK + 1000);
    const entry = ctx.pkg.manifest.entry.split('/').map(encodeURIComponent).join('/');
    const url = `${ctx.base}/${entry}?${new URLSearchParams({ seed: '1', lang })}`;
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: BROWSER_READY_MS });
    if (!response?.ok()) throw new Error(`entry returned HTTP ${response?.status()}`);
    const deadline = performance.now() + BROWSER_READY_MS;
    while (performance.now() < deadline) {
      await page.clock.runFor(50);
      if (await page.evaluate(gameReady)) {
        await page.clock.runFor(32);
        return await run(page);
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Game API never became ready');
  } finally {
    await context.close();
  }
}

async function openingTimeline(page, firstAction, click, images) {
  const read = async (ms) => ({ ms, ...await page.evaluate(playerCopy) });
  const start = await read(0);
  const samples = [start];
  const first = start.actions.find(({ id }) => id === firstAction);
  const openingPrompt = start.prompts.find(({ key, nearAction }) => key === firstAction && nearAction);
  if (click && images) images.opening = await page.screenshot({ scale: 'css', timeout: BROWSER_READY_MS });
  let before, after, previous = 0;
  const currentState = () => page.evaluate(() => window.__GA__.state());
  if (click && first?.label && openingPrompt) {
    before = await currentState();
    await page.mouse.click(first.point.x, first.point.y, { timeout: BROWSER_READY_MS });
  }
  let confirmed, next;
  const unexpectedNext = [];
  // Poll briskly while the response plays. Continue sampling both the acted and idle path.
  for (const ms of [100, 250, 500, ...Array.from({ length: MINUTE / 1000 }, (_, i) => (i + 1) * 1000)]) {
    const delta = ms - previous;
    if (ms <= 1000) await page.clock.runFor(delta);
    else await page.clock.fastForward(delta);
    previous = ms;
    const frame = await read(ms);
    samples.push(frame);
    if (!click || !first?.label || !openingPrompt || next) continue;
    const feedback = frame.confirmations.find(({ key, text }) =>
      key === firstAction && !start.confirmations.some((row) => row.key === key && row.text === text));
    const prompt = frame.prompts.find(({ key, nearAction }) =>
      key !== firstAction && nearAction && frame.actions.some(({ id, label }) => id === key && label));
    if (feedback && !confirmed) {
      after = await currentState();
      if (!isDeepStrictEqual(before, after)) confirmed = { ...feedback, ms };
    }
    if (prompt && !confirmed) unexpectedNext.push(prompt.key);
    // Keep the consequence in view as the next prompt appears, so a single still shows both.
    if (confirmed && feedback && prompt && !frame.prompts.some(({ key }) => key === firstAction)) {
      next = { ...prompt, ms };
      if (images) images.after = await page.screenshot({ scale: 'css', timeout: BROWSER_READY_MS });
      const target = frame.actions.find(({ id, label }) => id === next.key && label);
      // Continue through the next prompted action so early copy after it is sampled too.
      await page.mouse.click(target.point.x, target.point.y, { timeout: BROWSER_READY_MS });
    }
  }
  return { samples, confirmed, next, unexpectedNext: [...new Set(unexpectedNext)] };
}

export function openingEvidence(ctx) {
  return ctx._openingEvidence ??= (async () => {
    const firstAction = ctx.pkg.manifest.onboarding?.firstAction;
    if (typeof firstAction !== 'string' || !firstAction.trim()) {
      return { problems: ['declare ga.json onboarding.firstAction as a non-idle action ID'], unavailable: [], locales: [] };
    }
    const problems = [], unavailable = [], locales = [];
    const declared = ctx.pkg.languages.locales;
    const canvas = isCanvasOnly(ctx.pkg.manifest);
    if (!declared.length) problems.push('declare at least one i18n locale');
    for (const lang of declared) {
      ctx.progress?.(`opening: sampling ${lang} through the first minute`);
      const images = {};
      try {
        if (canvas) {
          await openingPage(ctx, lang, async (page) => {
            const problem = await page.evaluate(inspectCanvasSurface);
            if (problem) throw new Error(problem);
            images.opening = await page.screenshot({ scale: 'css' });
            await page.evaluate((id) => {
              const api = window.__GA__;
              if (!api.legalActions().some((action) => action.id === id && !action.idle)) throw new Error('First action is not legal');
              api.step(id);
            }, firstAction);
            await page.clock.runFor(500);
            images.after = await page.screenshot({ scale: 'css' });
          });
          locales.push({ lang, images, acted: { next: { ms: 500 } } });
          continue;
        }
        const acted = await openingPage(ctx, lang, (page) => openingTimeline(page, firstAction, true, images));
        const idle = await openingPage(ctx, lang, (page) => openingTimeline(page, firstAction, false));
        const [start] = acted.samples;
        const report = (message) => problems.push(`${lang}: ${message}`);
        const localized = (text) => scriptMatches(lang, text);
        if (canonicalLocale(start.lang) !== canonicalLocale(lang)) report(`document language is "${start.lang}", expected ${lang}`);
        if (!start.goals.some(({ text }) => localized(text))) report('show an explicit goal line [data-ga-goal] on the first screen in this language');
        if (start.prompts.length !== 1 || start.prompts[0].key !== firstAction || !start.prompts[0].nearAction ||
          !localized(start.prompts[0].text) || !start.actions.some(({ id, label }) => id === firstAction && label && localized(label))) {
          report(`show one visible prompt [data-ga-prompt="${firstAction}"] and a readable label at that clickable action`);
        }
        if (!acted.confirmed || !localized(acted.confirmed.text)) {
          report(`click "${firstAction}" must change game state and show [data-ga-confirmed="${firstAction}"] within 60 s in this language`);
        }
        if (acted.unexpectedNext.length) report('the next prompt appeared before the first action was confirmed');
        if (!acted.next || !localized(acted.next.text)) {
          report('replace the first prompt with a prompt for the next clickable, labelled action alongside the confirmation within 60 s in this language');
        }
        if (idle.samples.some(({ confirmations, prompts }) =>
          confirmations.some(({ key }) => key === firstAction) || prompts.some(({ key }) => key === acted.next?.key))) {
          report('confirmation and the next step must follow the player action');
        }
        locales.push({ lang, start, acted, idle, images });
      } catch (error) {
        unavailable.push(`${lang}: ${String(error.message || error).split('\n')[0]}`);
      }
    }
    return { problems, unavailable, locales };
  })();
}

function uxViewports(manifest, portfolio = false) {
  const platforms = gamePlatforms(manifest);
  const views = [];
  if (platforms.includes('desktop')) {
    views.push(platformViewport(manifest, 'desktop'));
    if (portfolio) views.push(orient(DEFAULT_VIEWS.reference, manifest.orientation), orient(DEFAULT_VIEWS.capture, manifest.orientation));
  }
  if (platforms.includes('phone')) {
    views.push({ ...platformViewport(manifest, 'phone'), phone: true });
    if (manifest.orientation !== 'portrait' && manifest.orientation !== 'landscape') {
      views.push({ ...orient(DEFAULT_VIEWS.phone, 'landscape'), phone: true, touchOnly: true });
    }
  }
  return views;
}
const LOSS_COUNT = 10;
const LATENCY_BUDGET = 100;
const LATENCY_TIMEOUT = 350;

async function withPage(ctx, viewport, fast, run, lang = ctx.pkg.languages.default, seed) {
  const game = await openGame(ctx.browser, ctx.pkg, ctx.base, { viewport, fast, lang, seed, hasTouch: Boolean(viewport.phone) });
  try {
    if (!game.apiReady) return null;
    if (fast && !game.agentReady) {
      throw new Error(`UX planning agent did not start (HTTP ${game.httpStatus}): ${[game.readinessError, ...game.errors].filter(Boolean).join('; ')}`);
    }
    await game.page.evaluate(installProbes);
    return await run(game.page);
  } finally {
    await game.context.close();
  }
}

function check(id, sampled, problems, missing, summary, details = {}) {
  const status = problems.length ? 'FAIL' : missing || !sampled ? 'NOT_RUN' : 'PASS';
  return {
    status,
    summary: `${id} ${status === 'FAIL' ? problems[0] : status === 'NOT_RUN' ? missing || 'no measurable samples' : summary}`,
    details: { sampled, failures: problems.length, problems: problems.slice(0, 25), ...details },
  };
}

function report(checks) {
  const rows = Object.values(checks);
  const status = rows.some((row) => row.status === 'FAIL') ? 'FAIL'
    : rows.some((row) => row.status === 'NOT_RUN') ? 'NOT_RUN'
      : rows.some((row) => row.status === 'PASS') ? 'PASS' : 'NOT_APPLICABLE';
  return { status, summary: rows.filter((row) => row.status === status).map((row) => row.summary).join(' | '),
    details: { checks } };
}

const uxSkipped = (id, summary) => ({
  status: 'NOT_APPLICABLE', summary: `${id} ${summary}`, details: {},
});

async function collect(ctx, includeLosses) {
  return withPage(ctx, uxViewports(ctx.pkg.manifest)[0], true, (page) => page.evaluate(({ playtest, rules, lossTarget }) => {
    const G = window.__GA__, A = window.__GA_AGENTS__;
    const episode = (agent, seed, rule) => {
      const run = A.episode(agent, seed, { ...playtest, rule, keepTrace: true });
      if (run.error) throw new Error(`${agent} seed ${seed}: ${run.error}`);
      return run;
    };
    const samples = [];
    for (const seed of [7, 19]) {
      for (const agent of ['informed', 'random']) {
        const { trace } = episode(agent, seed);
        const steps = new Set([0, 3, 10, 30, trace.length - 1, trace.length]);
        const phases = new Set();
        G.reset(seed);
        for (let step = 0; step <= trace.length; step++) {
          const phase = G.phase?.();
          if (steps.has(step) || !phases.has(phase)) samples.push({ seed, agent, step, phase, snapshot: G.snapshot() });
          phases.add(phase);
          if (step < trace.length) G.step(G.legalActions().find(({ id }) => id === trace[step]));
        }
      }
    }
    const losses = [];
    let attempts = 0;
    const policies = [{ agent: 'idle' }, { agent: 'random' },
      ...rules.map((rule) => ({ agent: 'misconception', rule }))];
    for (let i = 0; losses.length < lossTarget && i < Math.max(10, playtest.randomEpisodes); i++) {
      for (const policy of policies) {
        if (losses.length >= lossTarget) break;
        const run = episode(policy.agent, 1000 + i, policy.rule);
        attempts++;
        if (run.status === 'lost' && run.trace.length) losses.push(run);
      }
    }
    return { samples, losses, attempts };
  }, {
    playtest: ctx.pkg.playtest,
    rules: (ctx.pkg.knowledge?.rules || []).filter((rule) => rule.kind === 'skill').map((rule) => rule.id),
    lossTarget: includeLosses ? LOSS_COUNT : 0,
  }));
}

// This function is serialized by browser automation and runs in the game page.
function installProbes() {
  const G = window.__GA__;
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const frames = async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  };
  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2 || el.closest('[aria-hidden="true"]')) return false;
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible') return false;
    for (let e = el; e; e = e.parentElement) {
      if (Number(getComputedStyle(e).opacity) <= 0.05) return false;
    }
    return true;
  };
  const inView = (r) => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const readable = (el) => {
    if (!visible(el)) return false;
    const rects = [...el.getClientRects()];
    return rects.every((r) => {
      if (!inView(r)) return false;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        const clip = parent.getBoundingClientRect();
        if (style.overflowX !== 'visible' && (r.left < clip.left - 1 || r.right > clip.right + 1)) return false;
        if (style.overflowY !== 'visible' && (r.top < clip.top - 1 || r.bottom > clip.bottom + 1)) return false;
      }
      return true;
    });
  };
  const text = (el) => (el.innerText ?? el.textContent).trim().replace(/\s+/g, ' ');
  const family = (action) => action.type || action.id.replace(/-\d+$/, '');
  const stateValue = (state, path) => path?.split('.').reduce((value, key) =>
    value != null && Object.hasOwn(value, key) ? value[key] : undefined, state);
  const number = (value) => value?.trim() ? Number(value.replaceAll('−', '-')) : NaN;
  let formatter;
  try { formatter = new Intl.NumberFormat(document.documentElement.lang || undefined); }
  catch { formatter = new Intl.NumberFormat(); }
  const digits = new Map(Array.from({ length: 10 }, (_, digit) => [formatter.format(digit), String(digit)]));
  const parts = formatter.formatToParts(12345.6);
  const separator = (type) => parts.find((part) => part.type === type)?.value;
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const groups = separator('group');
  const decimal = separator('decimal');
  const grouping = groups && new RegExp(`(?<=\\d)${escape(groups)}(?=\\d{3}(?:\\D|$))`, 'g');
  const decimalPoint = decimal && decimal !== '.' && new RegExp(`(?<=\\d)${escape(decimal)}(?=\\d)`, 'g');
  const numericCopy = (value) => {
    let normalized = value.replace(/\p{Cf}/gu, '').replace(/\p{Nd}/gu, (digit) => digits.get(digit) ?? digit).replaceAll('−', '-');
    if (grouping) normalized = normalized.replace(grouping, '');
    if (decimalPoint) normalized = normalized.replace(decimalPoint, '.');
    return normalized;
  };
  const numbers = (value) => (numericCopy(value).match(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g) || []).map(Number);
  const enable = (el) => !el.matches(':disabled') && !el.closest('[aria-disabled="true"], [inert]');
  const actionNodes = () => all('[data-ga-action]').filter(visible);
  const label = (el) => {
    const visibleLabel = all('[data-ga-meter-label]', el).find(readable);
    if (visibleLabel) return text(visibleLabel);
    let copy = text(el);
    for (const warning of all('[data-ga-warning]', el).filter(readable)) copy = copy.replace(text(warning), '');
    return numericCopy(copy).replace(/[\d\s/+.%:()-]+$/g, '').trim();
  };
  const meters = () => {
    const result = new Map();
    for (const el of all('[data-ga-meter]')) {
      const key = el.dataset.gaMeter;
      const min = number(el.dataset.gaMin), max = number(el.dataset.gaMax);
      const threshold = number(el.dataset.gaThreshold), side = el.dataset.gaFail;
      const shown = visible(el);
      if (result.has(key) && !shown) continue;
      result.set(key, {
        el, shown, key, min, max, threshold, side,
        hasScale: el.hasAttribute('data-ga-min') && el.hasAttribute('data-ga-max'),
        hasThreshold: el.hasAttribute('data-ga-threshold') && el.hasAttribute('data-ga-fail'),
        timed: el.hasAttribute('data-ga-deadline') ? {
          clock: el.dataset.gaDeadline, due: number(el.dataset.gaDue), target: number(el.dataset.gaTarget),
          lastTurn: el.dataset.gaDeadlineDisplay === 'last-turn',
        } : null,
        level: el.dataset.gaLevel, name: shown ? label(el) : '',
      });
    }
    return [...result.values()];
  };
  const probe = (el) => {
    const r = el.getBoundingClientRect();
    const previous = el.getAttribute('style');
    const transparentMeter = !el.hasAttribute('data-ga-action') && getComputedStyle(el).pointerEvents === 'none';
    if (transparentMeter) el.style.setProperty('pointer-events', 'auto', 'important');
    try {
      const hits = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([x, y]) =>
        document.elementFromPoint(r.left + r.width * x, r.top + r.height * y));
      const misses = hits.filter((target) => !el.contains(target));
      const cover = misses.find(Boolean);
      return { hits: 5 - misses.length, cover: cover ? `${cover.localName}${cover.id ? '#' + cover.id : ''}` : 'no element' };
    } finally {
      if (transparentMeter) {
        if (previous === null) el.removeAttribute('style');
        else el.setAttribute('style', previous);
      }
    }
  };
  const nameOf = (el) => el.dataset.gaAction ?? el.dataset.gaMeter ?? text(el).slice(0, 50);
  const limitWords = /\b\d+\s+(?:uses?\s+)?left\b|\bonce\b|\b\d+\s+(?:uses?\s+)?per (?:day|turn)\b|(?:还可|剩|仅)\s*\d+|每(?:天|日|回合)\s*(?:\d+|一)/i;
  const limitRatio = /(\d+)\s*\/\s*(\d+)/g;
  const limitShown = (el, previews, requiredRatio) => {
    const markers = [...(el.hasAttribute('data-ga-limit') ? [el] : []), ...all('[data-ga-limit]', el)];
    const copy = numericCopy(previews.filter((preview) => el.contains(preview)).reduce((copy, preview) => copy.replace(text(preview), ''), text(el)));
    if (!markers.length) return !requiredRatio && ([...copy.matchAll(limitRatio)].length > 0 || limitWords.test(copy));
    return markers.some((marker) => {
      if (!readable(marker)) return false;
      if (requiredRatio && marker.dataset.gaLimit !== requiredRatio) return false;
      const match = /^(\d+)\/(\d+)$/.exec(marker.dataset.gaLimit);
      if (!match || +match[2] < 1 || +match[1] > +match[2]) return false;
      const shown = marker === el ? copy : numericCopy(text(marker));
      return [...shown.matchAll(limitRatio)].some(([, left, max]) => +left === +match[1] && +max === +match[2])
        || (limitWords.test(shown) && (numbers(shown).includes(+match[1]) || (+match[1] === 1 && /\bonce\b|一/.test(shown.toLowerCase()))));
    });
  };
  const previewsOf = (el) => [...new Set([
    ...all('[data-ga-preview]', el),
    ...(el.getAttribute('aria-describedby') || '').split(/\s+/).map((id) => document.getElementById(id))
      .filter((target) => target?.hasAttribute('data-ga-preview')),
  ])];

  function claimsFor(previews, problems) {
    const claims = new Map();
    for (const preview of previews.filter(readable)) {
      for (const el of all('[data-ga-delta]', preview).filter(readable)) {
        const key = el.dataset.gaDelta;
        const bounds = (el.dataset.gaValue || '').split('..').map(number);
        const shown = numbers(text(el));
        if (!key || bounds.length > 2 || !bounds.every((bound) => Number.isFinite(bound) && shown.includes(bound))
            || (bounds.length === 2 && bounds[0] > bounds[1])) {
          problems.push(`invalid or invisible numeric claim for "${key}"`);
        } else if (claims.has(key)) {
          problems.push(`multiple numeric claims for "${key}"`);
        } else {
          claims.set(key, bounds);
        }
      }
    }
    return claims;
  }

  async function scan(sample, viewport) {
    G.restore(sample.snapshot);
    await frames();
    const actions = actionNodes(), meterList = meters();
    const issues = { U8: [], U7: [], U3: [], U4: [], U6: [] };
    const counts = { actions: actions.length, meters: meterList.filter(({ shown }) => shown).length,
      decisions: 0, previews: 0, deltas: 0, scales: 0, turn: 0, limits: 0 };
    if (!viewport.touchOnly) {
      const doc = document.scrollingElement;
      if (doc.scrollWidth > innerWidth + 1) issues.U8.push(`horizontal overflow (${doc.scrollWidth}px for ${innerWidth}px)`);
      if (!viewport.phone && doc.scrollHeight > innerHeight + 1) issues.U8.push(`vertical document overflow (${doc.scrollHeight}px for ${innerHeight}px)`);
      const critical = all('[data-ga-meter], [data-ga-hud="critical"]').filter(visible);
      for (const el of new Set([...actions, ...critical])) {
        if (!inView(el.getBoundingClientRect())) issues.U8.push(`"${nameOf(el)}" is outside the viewport`);
        else {
          const hit = probe(el);
          if (hit.hits < 4) issues.U8.push(`"${nameOf(el)}" is covered by ${hit.cover} (${hit.hits}/5 probes hit)`);
        }
      }
    }
    if (viewport.phone) {
      const targets = actions.map((el) => ({ id: nameOf(el), rect: el.getBoundingClientRect() }));
      for (let i = 0; i < targets.length; i++) {
        const { id, rect: a } = targets[i];
        if (a.width < 44 || a.height < 44) issues.U7.push(`"${id}" is ${a.width.toFixed(1)}×${a.height.toFixed(1)} CSS px (need 44×44)`);
        for (const { id: other, rect: b } of targets.slice(i + 1)) {
          const gap = Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom, 0);
          if (gap < 8) issues.U7.push(`"${id}" and "${other}" are ${gap.toFixed(1)} CSS px apart (need 8)`);
        }
      }
    }
    if (viewport.touchOnly || G.status() !== 'playing') return { issues, counts };
    const before = G.state();
    const turnPath = document.documentElement.dataset.gaTurn;
    const turn = stateValue(before, turnPath);
    const singleActionTurn = document.documentElement.dataset.gaTurnBudget === '1';
    const phase = G.phase?.();
    const hasTurn = (Number.isFinite(turn) || (typeof turn === 'string' && turn.trim())) && phase != null;
    counts.turn = Number(Boolean(hasTurn));
    counts.scales = meterList.filter(({ hasScale }) => hasScale).length;
    const candidates = [];
    const stateMeters = meterList.map((meter) => ({ ...meter, value: stateValue(before, meter.key) }));
    for (const action of G.legalActions().filter((entry) => !entry.idle)) {
      const nodes = actions.filter((el) => el.dataset.gaAction === action.id && enable(el));
      if (!nodes.length) continue;
      const views = nodes.map((el) => {
        const previews = previewsOf(el);
        counts.decisions++;
        counts.previews += previews.length;
        counts.deltas += previews.reduce((n, p) => n + all('[data-ga-delta]', p).length, 0);
        if (!previews.some((p) => readable(p) && (/\p{N}|\b(?:low|medium|high)\b|[低中高]/iu.test(text(p)) ||
          (['low', 'medium', 'high'].includes(p.dataset.gaImpact) && /\p{L}/u.test(text(p)))))) {
          issues.U3.push(`"${action.id}" has no visible consequence before use`);
        }
        const problems = [];
        const claims = claimsFor(previews, problems);
        issues.U4.push(...problems.map((problem) => `"${action.id}": ${problem}`));
        return { claims, disclosed: limitShown(el, previews, singleActionTurn ? '1/1' : null) };
      });
      candidates.push({ action, views });
    }
    const snapshot = G.snapshot();
    for (const { action, views } of candidates) {
      try {
        G.step(action);
        const after = G.state();
        for (const { claims, disclosed } of views) {
          const prefix = `"${action.id}": `;
          for (const { key, min, max, value } of stateMeters) {
            const next = stateValue(after, key);
            const shown = claims.get(key);
            if (!Number.isFinite(value) || !Number.isFinite(next) || !(min < max) || !Number.isFinite(max - min)) {
              issues.U4.push(prefix + `meter "${key}" needs a numeric state path and a valid min/max`);
              continue;
            }
            const delta = next - value;
            if (!shown && Math.abs(delta) >= Math.max(0.5, 0.02 * (max - min))) {
              issues.U4.push(prefix + `missing delta for "${key}" (actual ${delta})`);
            }
            if (shown && (shown.length === 1 ? Math.abs(shown[0] - delta) > Math.max(0.5, 0.05 * Math.abs(delta))
              : delta < shown[0] || delta > shown[1])) {
              issues.U4.push(prefix + `"${key}" preview says ${shown.join('..')}, actual ${delta}`);
            }
          }
          for (const key of claims.keys()) {
            if (!stateMeters.some((meter) => meter.key === key)) issues.U4.push(prefix + `preview references undeclared meter "${key}"`);
          }
          const nextTurn = stateValue(after, turnPath);
          if (singleActionTurn) {
            counts.limits++;
            if (!Number.isInteger(turn) || nextTurn !== turn + 1) {
              issues.U6.push(prefix + 'declared one action per turn, but the move did not advance the turn once');
            }
            if (!disclosed) issues.U6.push(prefix + 'one-action turn has no visible 1/1 limit disclosure');
          } else if (hasTurn && G.status() === 'playing' && G.phase() === phase && nextTurn === turn
              && !G.legalActions().some((entry) => family(entry) === family(action))) {
            counts.limits++;
            if (!disclosed) issues.U6.push(prefix + 'last legal use in this turn has no visible limit disclosure');
          }
        }
      } finally {
        G.restore(snapshot);
      }
    }
    return { issues, counts };
  }

  const iconSelector = 'svg, img, [data-icon]';
  const icons = (el) => all(iconSelector, el).filter(readable).map((icon) =>
    icon.getAttribute('data-icon') || icon.getAttribute('alt') || icon.getAttribute('aria-label')
      || icon.getAttribute('src') || icon.innerHTML);
  const cueText = (el) => numericCopy(text(el)).replace(/[\d\s/+.%:()-]+/g, ' ').trim();
  const cue = (el) => JSON.stringify([cueText(el), icons(el)]);
  const hasCue = (el) => Boolean(cueText(el) || icons(el).some(Boolean)
    || (el.matches(iconSelector) && (el.getAttribute('aria-label') || el.getAttribute('data-icon')
      || el.getAttribute('src') || el.innerHTML)));

  function warning(meter, ok) {
    if (!readable(meter.el)) return false;
    const explicit = all('[data-ga-warning]', meter.el).filter(readable).some(hasCue);
    if (ok.has(meter.key)) return (explicit || hasCue(meter.el)) && cue(meter.el) !== ok.get(meter.key);
    return explicit;
  }

  function showsDeadline({ el, timed }, value) {
    if (!timed || !readable(el)) return false;
    const values = numbers(text(el));
    const labels = (el.getAttribute('aria-describedby') || '').split(/\s+/)
      .map((id) => document.getElementById(id)).filter((item) => item && readable(item));
    const dates = [...values, ...labels.flatMap((item) => numbers(text(item)))];
    return values.includes(value) && values.includes(timed.target)
      && dates.includes(timed.due - Number(timed.lastTurn));
  }

  function clickPoint(el) {
    if (!el || !enable(el) || !readable(el)) return null;
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
  }

  async function replayLoss({ seed, trace, presentationMs }) {
    G.reset(seed);
    await frames();
    const baseline = new Map();
    let thresholdDeclarations = 0, levelDeclarations = 0;
    for (const id of trace) {
      const action = G.legalActions().find((entry) => entry.id === id);
      if (G.status() !== 'playing' || !action) return { reason: `"${id}" was unavailable during the normal-speed replay` };
      const before = G.state();
      const list = meters();
      thresholdDeclarations += list.filter((meter) => meter.hasThreshold || meter.timed).length;
      levelDeclarations += list.filter((meter) => (meter.hasThreshold || meter.timed) && meter.level !== undefined).length;
      const current = list.map((meter) => {
        if (meter.level === 'ok' && readable(meter.el)) baseline.set(meter.key, cue(meter.el));
        const value = stateValue(before, meter.key);
        const valuesVisible = showsDeadline(meter, value);
        return { ...meter, value, warned: warning(meter, baseline), valuesVisible };
      });
      const target = actionNodes().find((el) => el.dataset.gaAction === id && enable(el));
      const potentialConfirm = target?.dataset.gaRisk === 'fatal'
        && current.some((meter) => meter.level === 'caution' && meter.warned);
      const preLoss = potentialConfirm ? G.snapshot() : null;
      G.step(action);
      const after = G.state();
      const lost = G.status() === 'lost';
      await frames();
      if (!lost) continue;
      // A result can follow an animated reveal. Inspect the real result when it
      // appears, using an independent timeout from the input feedback budget.
      let causes = all('[data-ga-cause]');
      const renderStarted = performance.now();
      const until = renderStarted + presentationMs;
      while (causes.length && !causes.some(readable) && performance.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        causes = all('[data-ga-cause]');
      }
      const causeWaitMs = Math.round(performance.now() - renderStarted);
      const crossed = current.flatMap(({ threshold, side, value, key, name, level, warned, timed, valuesVisible }) => {
        const next = stateValue(after, key);
        const sample = { key, name, level, warned, before: value, after: next };
        const numeric = [threshold, value, next].every(Number.isFinite) &&
          (side === 'below' ? value > threshold && next <= threshold : side === 'above' && value < threshold && next >= threshold);
        if (numeric) return [{ ...sample, kind: 'threshold', side, threshold }];
        if (!timed) return [];
        const { clock, due, target, lastTurn } = timed;
        const start = stateValue(before, clock), end = stateValue(after, clock);
        if (![due, target, start, end, value, next].every(Number.isFinite) ||
          start >= due || end < due || next >= target) return [];
        return [{ ...sample, kind: 'deadline', clock, due, target,
          valuesVisible: valuesVisible && (!lastTurn || (start === due - 1 && end === due)),
          clockBefore: start, clockAfter: end }];
      });
      const meterSamples = current.filter((meter) => meter.hasThreshold || meter.timed)
        .map(({ key, name, level, warned, value, threshold, side, timed }) =>
          ({ key, name, level, warned, before: value, after: stateValue(after, key), threshold, side, timed }));
      return { id, crossed, meterSamples, thresholdDeclarations, levelDeclarations, causes: causes.length, causeWaitMs,
        visibleCauses: causes.filter((el) => readable(el) && hasCue(el))
          .map((el) => ({ key: el.dataset.gaCause, text: text(el) })), preLoss };
    }
    return { reason: 'the fast loss did not reach a lost state at normal speed' };
  }

  const feedbackSelector = '[data-ga-feedback], [data-ga-hud], [data-ga-meter], [data-ga-cause], [data-ga-ui], [role="status"], [role="alert"], output, progress';
  function signature() {
    const action = actionNodes().map((el) => [el.dataset.gaAction, text(el),
      enable(el), el.getAttribute('aria-pressed'), el.getAttribute('aria-expanded')]);
    const feedback = all(feedbackSelector)
      .filter(readable).map((el) => [text(el), icons(el), el.getAttribute('data-ga-level'),
        el.hasAttribute('data-ga-feedback') ? [el.getAttribute('class'), el.getAttribute('style')] : null]);
    return [JSON.stringify(action), JSON.stringify(feedback)];
  }

  function worldReader() {
    const copy = document.createElement('canvas');
    copy.width = 32;
    copy.height = 18;
    const context = copy.getContext('2d', { willReadFrequently: true });
    return () => {
      const canvas = all('canvas[data-ga-world], [data-ga-world] canvas, canvas[data-ga-art-stage], [data-ga-art-stage] canvas').find(readable);
      if (!canvas) return null;
      try {
        context.clearRect(0, 0, copy.width, copy.height);
        context.drawImage(canvas, 0, 0, copy.width, copy.height);
        const { data } = context.getImageData(0, 0, copy.width, copy.height);
        // Transparent readbacks (including cleared WebGL buffers) cannot confirm a visible frame.
        if (!data.some((entry, index) => index % 4 === 3 && entry > 0)) return null;
        return data.reduce((hash, value) => Math.imul(hash ^ value, 16777619), 2166136261);
      } catch {
        return null;
      }
    };
  }

  let pendingLatency;
  async function armLatency(id, timeout, witnessEvent) {
    const canvas = worldReader();
    const signals = () => [...signature(), canvas()];
    const a = signals();
    await new Promise(requestAnimationFrame);
    const b = signals();
    await new Promise(requestAnimationFrame);
    const baseline = signals();
    const stable = baseline.map((value, i) => value !== null && value === a[i] && value === b[i]);
    const tagged = document.querySelector(feedbackSelector);
    const type = witnessEvent ?? 'pointerdown';
    let finishUnreached;
    const result = new Promise((resolve) => {
      let raf, timer;
      const finish = (result) => {
        clearTimeout(timer);
        cancelAnimationFrame(raf);
        document.removeEventListener(type, start, true);
        resolve(result);
      };
      const start = (event) => {
        if (!event.isTrusted || (!witnessEvent && event.target.closest?.('[data-ga-action]')?.dataset.gaAction !== id)) return;
        document.removeEventListener(type, start, true);
        finishUnreached = null;
        const t0 = event.timeStamp;
        const read = () => {
          const changes = signals();
          if (stable.some((value, i) => value && changes[i] !== null && changes[i] !== baseline[i])) {
            finish({ ms: performance.now() - t0 });
          } else {
            raf = requestAnimationFrame(read);
          }
        };
        timer = setTimeout(() => finish((stable[0] && baseline[0] !== '[]') || (stable[1] && tagged) || stable[2]
          ? { ms: null } : { reason: 'no stable tagged feedback or readable world canvas' }), timeout);
        raf = requestAnimationFrame(read);
      };
      finishUnreached = () => finish({ reason: `${type} did not reach the sampled action` });
      document.addEventListener(type, start, true);
    });
    pendingLatency = () => {
      // The host checks after dispatch. Time queued before pointerdown is outside the
      // acknowledgement measurement, and a click that missed the action is still reported.
      finishUnreached?.();
      return result;
    };
  }

  window.__GA_UX_PROBES__ = {
    scan, replayLoss, armLatency, frames,
    latency: () => pendingLatency(),
    restore: async (snap) => { G.restore(snap); await frames(); },
    actions: () => {
      if (G.status() !== 'playing') return [];
      const legal = G.legalActions();
      return actionNodes().flatMap((el) => {
        const action = legal.find(({ id }) => id === el.dataset.gaAction);
        const point = action && clickPoint(el);
        return point ? [{ id: action.id, kind: family(action), ...point }] : [];
      });
    },
    confirm: () => all('[data-ga-ui="confirm"]').map(clickPoint).find(Boolean),
  };
}

async function framesAt(ctx, samples) {
  const rows = [];
  const unavailable = [];
  const contract = ctx.pkg.manifest.ux ?? {};
  for (const viewport of uxViewports(ctx.pkg.manifest, ctx.portfolio)) {
    for (const lang of ctx.pkg.languages.locales.length ? ctx.pkg.languages.locales : [undefined]) {
      const size = `${viewport.width}×${viewport.height}`;
      const scans = await withPage(ctx, viewport, true, async (page) => {
        const results = [];
        for (const sample of samples) {
          const scan = await page.evaluate(([sample, viewport]) => window.__GA_UX_PROBES__.scan(sample, viewport),
            [sample, viewport]);
          results.push({ ...scan, size, lang, sample, viewport });
        }
        return results;
      }, lang);
      if (scans) rows.push(...scans);
      else unavailable.push({ size, viewport, lang });
    }
  }
  const sum = (key, pool = rows) => pool.reduce((n, row) => n + row.counts[key], 0);
  const issues = (id) => rows.flatMap(({ size, lang, sample, issues }) => issues[id].map((problem) =>
    `${size}, ${lang ? lang + ', ' : ''}${sample.agent} seed ${sample.seed} step ${sample.step}: ${problem}`));
  const layout = rows.filter(({ viewport }) => !viewport.touchOnly);
  const touch = rows.filter(({ viewport }) => viewport.phone);
  const decisions = sum('decisions');
  const limits = sum('limits');
  const incomplete = (filter) => {
    const sizes = unavailable.filter(({ viewport }) => filter(viewport)).map(({ size }) => size);
    return sizes.length ? `Game API unavailable at ${sizes.join(', ')}` : '';
  };
  const missingLayout = incomplete((viewport) => !viewport.touchOnly);
  const missingTouch = incomplete((viewport) => viewport.phone);
  const u3Absent = !sum('previews') ? 'no [data-ga-preview] on sampled non-idle actions' : '';
  const u4Absent = !sum('scales') ? 'no [data-ga-meter] with data-ga-min and data-ga-max'
    : !sum('deltas') ? 'no [data-ga-delta] on sampled non-idle action previews' : '';
  const u6Absent = !sum('turn') ? 'no usable [data-ga-turn] state path and phase()'
    : !limits ? 'no sampled action exhausted its family or closed a declared one-action turn' : '';
  return {
    U8: check('U8', layout.length, issues('U8'), missingLayout || (!sum('actions', layout) ? 'no visible [data-ga-action]'
      : contract.numericMeters !== false && !sum('meters', layout) ? 'no visible [data-ga-meter] for meter layout coverage' : ''),
    `layout passed across ${layout.length} frames`),
    U7: !gamePlatforms(ctx.pkg.manifest).includes('phone') ? platformSkipped('phone') : check('U7', sum('actions', touch), issues('U7'), missingTouch || (!sum('actions', touch) ? 'no visible phone [data-ga-action]' : ''),
      `44×44 CSS px targets and 8px spacing across ${touch.length} phone frames`),
    U3: contract.consequences === 'reaction' ? uxSkipped('U3', 'ga.json declares reaction-based play without advance previews')
      : check('U3', decisions, u3Absent ? [] : issues('U3'), missingLayout || u3Absent,
      `${decisions} action previews visible before use`),
    U4: contract.numericMeters === false
      ? (sum('scales') || sum('deltas') ? check('U4', decisions, ['numeric meter previews contradict ga.json ux.numericMeters: false'])
        : uxSkipped('U4', 'ga.json declares play without numeric meter deltas'))
      : check('U4', decisions, u4Absent ? [] : issues('U4'), missingLayout || u4Absent,
      `${decisions} action previews match state deltas`),
    U6: contract.turnLimits === false
      ? (limits ? check('U6', limits, ['sampled turn limits contradict ga.json ux.turnLimits: false'])
        : uxSkipped('U6', 'ga.json declares no per-turn limits'))
      : check('U6', limits, issues('U6'), missingLayout || u6Absent, `${limits} limits disclosed before use`),
  };
}

async function confirmsLoss(page, row) {
  await page.evaluate((snap) => window.__GA_UX_PROBES__.restore(snap), row.preLoss);
  const original = await page.evaluate(() => JSON.stringify(window.__GA__.state()));
  const point = (await page.evaluate(() => window.__GA_UX_PROBES__.actions())).find(({ id }) => id === row.id);
  if (!point) return false;
  await page.mouse.click(point.x, point.y);
  const confirm = await page.evaluate(async (original) => {
    await window.__GA_UX_PROBES__.frames();
    if (window.__GA__.status() !== 'playing' || JSON.stringify(window.__GA__.state()) !== original) return null;
    return window.__GA_UX_PROBES__.confirm();
  }, original);
  if (!confirm) return false;
  await page.mouse.click(confirm.x, confirm.y);
  return page.evaluate(() => window.__GA__.status() === 'lost');
}

async function lossChecks(ctx, losses, attempts) {
  const lossModel = ctx.pkg.manifest.ux?.loss ?? 'meter';
  if (lossModel === 'none') {
    return Object.fromEntries(['U9', 'U20'].map((id) => [id, losses.length
      ? check(id, losses.length, ['sampled losses contradict ga.json ux.loss: none'])
      : uxSkipped(id, 'ga.json declares no loss outcome')]));
  }
  const rows = losses.length ? await withPage(ctx, uxViewports(ctx.pkg.manifest)[0], false, async (page) => {
    const results = [];
    for (const run of losses) {
      const row = await page.evaluate((run) => window.__GA_UX_PROBES__.replayLoss(run),
        { ...run, presentationMs: RESULT_PRESENTATION_MS });
      let confirmation = 'not sampled';
      if (row.preLoss && row.crossed.some(({ level, warned }) => level === 'caution' && warned)) {
        confirmation = await confirmsLoss(page, row) ? 'confirmed' : 'failed';
      }
      const { preLoss, ...evidence } = row;
      results.push({ ...evidence, confirmation, run: { agent: run.agent, seed: run.seed, steps: run.trace.length } });
    }
    return results;
  }) : [];
  const warningProblems = [], causeProblems = [], replayProblems = [];
  const rendered = (rows || []).filter((row) => !row.reason);
  const hasThresholds = rendered.some((row) => row.thresholdDeclarations);
  const hasLevel = rendered.some((row) => row.levelDeclarations);
  const hasCauses = rendered.some((row) => row.causes);
  const normalized = (text) => text.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
  for (const row of rows || []) {
    const location = `${row.run.agent} seed ${row.run.seed} step ${row.run.steps}`;
    if (row.reason) {
      replayProblems.push(`${location}: ${row.reason}`);
      continue;
    }
    if (!row.crossed.length) warningProblems.push(`${location}: loss has no meter crossing its threshold or deadline with an unmet target`);
    for (const { key, level, warned, kind, valuesVisible } of row.crossed) {
      if (kind === 'deadline' && !valuesVisible) warningProblems.push(`${location}: "${key}" did not show its deadline, actual and target values`);
      if (!warned || !(level === 'danger' || (level === 'caution' && row.confirmation === 'confirmed'))) {
        warningProblems.push(`${location}: "${key}" lacked a visible warning before loss (level ${level ?? 'missing'}, visible cue ${warned}, confirmation ${row.confirmation})`);
      }
    }
    if (!row.crossed.some(({ name, key, kind }) => name && row.visibleCauses.some((cause) =>
      (kind !== 'deadline' || cause.key === key) && normalized(cause.text).includes(normalized(name))))) {
      causeProblems.push(`${location}: visible loss cause did not name a crossed meter (${row.crossed.map(({ name, key }) => name || key).join(', ') || 'none'})`);
    }
  }
  const shortage = rows === null ? 'Game API unavailable at normal render speed'
    : rendered.length < LOSS_COUNT ? `only ${rendered.length}/${LOSS_COUNT} losses reproduced (from ${attempts} candidate episodes)` : '';
  const details = { attempts, normalSpeedLosses: rendered.length, replayProblems, losses: rendered };
  if (lossModel === 'event') {
    const contradictions = rendered.filter(({ crossed }) => crossed.length).map(({ id }) => `"${id}" crossed a loss meter`);
    const missing = rendered.filter(({ visibleCauses }) => !visibleCauses.length)
      .map(({ id }) => `"${id}" did not show a readable [data-ga-cause]`);
    return {
      U9: contradictions.length ? check('U9', rendered.length, contradictions, '', '', details)
        : uxSkipped('U9', 'ga.json declares event losses without meter or deadline warning thresholds'),
      U20: check('U20', rendered.length, missing, shortage, `${rendered.length} losses showed an event cause`, details),
    };
  }
  return {
    U9: check('U9', rendered.length, hasThresholds && hasLevel ? warningProblems : [],
      shortage || (!hasThresholds ? 'no [data-ga-meter] with data-ga-threshold and data-ga-fail'
        : !hasLevel ? 'no data-ga-level on sampled meters' : ''), `${rendered.length} losses gave a visible warning`, details),
    U20: check('U20', rendered.length, hasThresholds && hasCauses ? causeProblems : [],
      shortage || (!hasThresholds ? 'no [data-ga-meter] with data-ga-threshold and data-ga-fail'
        : !hasCauses ? 'no [data-ga-cause] on sampled loss screens' : ''), `${rendered.length} loss screens named the measured cause`, details),
  };
}

export async function ux(ctx) {
  const corpus = await collect(ctx, true);
  if (!corpus) return report(Object.fromEntries(['U8', 'U7', 'U3', 'U4', 'U6', 'U9', 'U20'].map((id) =>
    [id, check(id, 0, [], 'no Game API')])));
  const frames = await framesAt(ctx, corpus.samples);
  const losses = await lossChecks(ctx, corpus.losses, corpus.attempts);
  return report({ ...frames, ...losses });
}

async function latencySamples(ctx, samples, viewport) {
  return withPage(ctx, viewport, false, async (page) => {
    const restore = (snap) => page.evaluate((snap) => window.__GA_UX_PROBES__.restore(snap), snap);
    const actions = () => page.evaluate(() => window.__GA_UX_PROBES__.actions());
    const kinds = new Map();
    for (const { snapshot } of samples) {
      await restore(snapshot);
      for (const { id, kind } of await actions()) {
        if (!kinds.has(kind)) kinds.set(kind, { snapshot, id });
      }
    }
    const rounds = [];
    for (let round = 0; round < 3; round++) {
      const trials = [];
      for (const [kind, { snapshot, id }] of kinds) {
        for (let n = 0; n < 3; n++) {
          await restore(snapshot);
          const point = (await actions()).find((entry) => entry.id === id);
          if (!point) {
            trials.push({ id, kind, reason: 'sampled action was not clickable' });
            continue;
          }
          if (!viewport.phone) await page.mouse.move(point.x, point.y);
          await page.evaluate(([id, timeout]) => window.__GA_UX_PROBES__.armLatency(id, timeout), [id, LATENCY_TIMEOUT]);
          if (viewport.phone) await page.touchscreen.tap(point.x, point.y);
          else await page.mouse.click(point.x, point.y);
          trials.push({ id, kind, ...await page.evaluate(() => window.__GA_UX_PROBES__.latency()) });
        }
      }
      rounds.push(trials);
    }
    return { kinds: [...kinds.keys()], rounds };
  });
}

function gestureEvent({ kind, phase, button }) {
  if (kind === 'key') return phase === 'up' ? 'keyup' : 'keydown';
  if (kind === 'submit') return button ? 'pointerdown' : 'keydown';
  if (kind === 'axis') return 'pointerup';
  if (kind === 'pointer') return 'pointermove';
  return 'pointerdown';
}

async function witnessLatency(ctx, viewport, spec) {
  if (spec?.version !== 2 || !spec.cases?.length || !Array.isArray(spec.cases) ||
      !spec.cases.every(validWitnessCase) || new Set(spec.cases.map(({ id }) => id)).size !== spec.cases.length) {
    return { kinds: [], reason: 'invalid live input witness declaration' };
  }
  const rounds = [];
  for (let round = 0; round < 3; round++) {
    const trials = [];
    for (const { id, events, seed = 17 } of spec.cases) {
      for (let n = 0; n < 3; n++) {
        try {
          const trial = await withPage(ctx, viewport, false, async (page) => {
            await driveWitness(page, events, { arm: (gesture) => page.evaluate(([id, timeout, type]) =>
              window.__GA_UX_PROBES__.armLatency(id, timeout, type), [id, LATENCY_TIMEOUT, gestureEvent(gesture)]) });
            return page.evaluate(() => window.__GA_UX_PROBES__.latency());
          }, ctx.pkg.languages.default, seed);
          trials.push({ id, kind: id, ...(trial ?? { reason: 'Game API unavailable in live input case' }) });
        } catch (error) {
          trials.push({ id, kind: id, reason: String(error.message || error).split('\n')[0] });
        }
      }
    }
    rounds.push(trials);
  }
  return { kinds: spec.cases.map(({ id }) => id), rounds, witness: true };
}

function latencyCheck(measured, viewport) {
  const input = measured?.witness ? 'live input' : viewport.phone ? 'tap' : 'click';
  if (!measured?.kinds.length) return check('U18', 0,
    measured && !measured.reason ? [`no ${input} target [data-ga-action] at normal render speed`] : [],
    measured?.reason ?? 'no Game API');
  const { kinds, rounds } = measured;
  const trials = rounds.flat();
  const measuredCount = trials.filter(({ reason }) => !reason).length;
  const perRoundP95 = rounds.map((round) => {
    if (round.some(({ reason }) => reason)) return undefined;
    const latencies = round.map(({ ms }) => ms ?? Infinity).sort((a, b) => a - b);
    return latencies[Math.ceil(0.95 * latencies.length) - 1];
  });
  const missing = trials.find(({ reason }) => reason);
  const p95 = missing ? undefined : [...perRoundP95].sort((a, b) => a - b)[1];
  const show = (ms) => ms === Infinity ? `>${LATENCY_TIMEOUT}` : ms?.toFixed(1);
  const problems = missing ? [`"${missing.id}": ${missing.reason}`]
    : p95 > LATENCY_BUDGET ? [`p95 ${input} acknowledgement ${show(p95)} ms exceeds ${LATENCY_BUDGET} ms`] : [];
  return check('U18', measuredCount, problems, '',
    `p95 ${input} acknowledgement ${show(p95)} ms across ${measuredCount} trials`, {
      budgetMs: LATENCY_BUDGET, timeoutMs: LATENCY_TIMEOUT, p95Ms: Number.isFinite(p95) ? p95 : null,
      p95TimedOut: p95 === Infinity, perRoundP95: perRoundP95.map((ms) => Number.isFinite(ms) ? ms : null), kinds, rounds,
    });
}

export async function feel(ctx) {
  const corpus = await collect(ctx, false);
  const profiles = [];
  for (const viewport of uxViewports(ctx.pkg.manifest).filter(({ touchOnly }) => !touchOnly)) {
    let measured = corpus && await latencySamples(ctx, corpus.samples, viewport);
    if (measured && !measured.kinds.length && ctx.pkg.manifest.inputWitness !== undefined) {
      measured = await witnessLatency(ctx, viewport, ctx.pkg.manifest.inputWitness);
    }
    const check = latencyCheck(measured, viewport);
    profiles.push({ platform: viewport.phone ? 'phone' : 'desktop', viewport, ...check });
  }
  const selected = profiles.find(({ status }) => status === 'FAIL')
    ?? profiles.find(({ status }) => status === 'NOT_RUN') ?? profiles[0];
  const { details, summary, status } = selected;
  return report({ U18: { status, summary: `${selected.platform}: ${summary}`, details: { ...details, profiles } } });
}
