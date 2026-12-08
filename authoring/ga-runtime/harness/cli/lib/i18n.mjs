// Release locales replay the same decisions, at the sizes used by players.
import { mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { frameMetrics, artViewport } from './art.mjs';
import { canvasTextSkipped, declaredLocaleProblems, gamePlatforms, inspectCanvasSurface, isCanvasOnly,
  localeConfig, orient, platformSkipped, platformViewport, portfolioLocaleProblems, VIEWPORTS, wordSegments } from './presentation.mjs';
import { gameReady, openGame } from './runtime.mjs';

export const PSEUDO_LOCALE = 'en-XA';
const CJK = /[㐀-鿿豈-﫿]/g;
const LETTER = /\p{L}/u;
const PSEUDO_START = '⟦';
const PSEUDO_END = '⟧';
const SWITCH_LABEL_LIMIT = 8;
const ACCENTS = { a: 'á', e: 'ë', i: 'ï', o: 'ô', u: 'ü', c: 'ç', n: 'ñ' };
const placeholder = /\{\{[\w.-]+\}\}|\{[\w.-]+\}/gu;
const clean = (text) => text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
const folded = (text) => clean(text).toLowerCase();
const prose = (text) => clean(text.replace(placeholder, ' '));
const language = (locale) => locale.toLowerCase().split('-')[0];
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const pointerPart = (key) => key.replace(/~/gu, '~0').replace(/\//gu, '~1');
const relative = (file) => typeof file === 'string' &&
  file.split('/').every((part) => part && part !== '.' && part !== '..' && !/[\\:\0]/u.test(part));

const scripts = { Arab: /\p{Script=Arabic}/u, Hans: /\p{Script=Han}/u, Hant: /\p{Script=Han}/u,
  Jpan: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, Kore: /[\p{Script=Hangul}\p{Script=Han}]/u,
  Cyrl: /\p{Script=Cyrillic}/u, Hebr: /\p{Script=Hebrew}/u, Latn: /\p{Script=Latin}/u };
export function scriptMatches(locale, text) {
  try { return (scripts[new Intl.Locale(locale).maximize().script] ?? LETTER).test(text); }
  catch { return false; }
}

export function pseudoLocaleTable(value) {
  if (typeof value === 'string') {
    const tokens = /\{\{[\w.-]+\}\}|\{[\w.-]+\}|<\/?[a-z][^<>]*>|&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/giu;
    if (!LETTER.test(value.replace(tokens, ''))) return value;
    const expand = (text) => text.replace(/\p{L}+/gu, (word) => {
      const accented = word.replace(/[aeioucn]/gi, (ch) => {
        const accent = ACCENTS[ch.toLowerCase()];
        return ch === ch.toUpperCase() ? accent.toUpperCase() : accent;
      });
      return accented + 'ː'.repeat(Math.ceil([...word].length * 0.35));
    });
    let start = 0, result = '';
    for (const match of value.matchAll(tokens)) {
      result += expand(value.slice(start, match.index)) + match[0];
      start = match.index + match[0].length;
    }
    return PSEUDO_START + result + expand(value.slice(start)) + PSEUDO_END;
  }
  if (Array.isArray(value)) return value.map(pseudoLocaleTable);
  if (object(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, pseudoLocaleTable(child)]));
  return value;
}

function flatten(value, key = '', leaves = new Map(), pointer = '') {
  if (Array.isArray(value)) {
    leaves.set(key, { type: 'array', length: value.length });
    value.forEach((child, index) => flatten(child, `${key}[${index}]`, leaves, `${pointer}/${index}`));
  } else if (value && typeof value === 'object') {
    leaves.set(key, { type: 'object' });
    for (const [name, child] of Object.entries(value)) {
      flatten(child, `${key}[${JSON.stringify(name)}]`, leaves, `${pointer}/${pointerPart(name)}`);
    }
  } else {
    leaves.set(key, { type: value === null ? 'null' : typeof value, value, pointer });
  }
  return leaves;
}

function inspectTables(pkg, { deferSwitchLabels = false } = {}) {
  const cfg = pkg.languages ?? localeConfig(pkg.root, pkg.manifest);
  const tables = new Map();
  const switchLabels = new Map();
  const locales = cfg.locales;
  const problems = declaredLocaleProblems(pkg.manifest.i18n);
  if (!locales.length && !problems.length) problems.push('set the document language or supply a default locale table');
  if (problems.length) return { tables, problems, switchLabels };
  const dir = cfg.dir ?? 'game/i18n';
  if (!relative(dir)) {
    problems.push('i18n.dir must be a package-relative directory');
    return { tables, problems, switchLabels };
  }
  for (const lang of locales) {
    if (lang.toLowerCase() === PSEUDO_LOCALE.toLowerCase()) {
      problems.push(`${PSEUDO_LOCALE} is a QA locale. Use i18n.pseudo in a QA build.`);
      continue;
    }
    const file = `${dir}/${lang}.json`;
    try { tables.set(lang, flatten(JSON.parse(readFileSync(pkg.path(file), 'utf8')))); }
    catch (error) {
      if (error.code === 'ENOENT' && (pkg.manifest.i18n === undefined || isCanvasOnly(pkg.manifest))) continue;
      problems.push(error.code === 'ENOENT' ? `missing locale table ${file}` : `${file} is not valid JSON`);
    }
  }
  const base = tables.get(cfg.default || locales[0]);
  if (base && base.get('')?.type !== 'object') problems.push('the default locale table must be a JSON object');
  if (!base) return { tables, problems, switchLabels };
  // Bare names are top-level keys (including literal dots). Nested keys use JSON Pointers.
  const switchKeys = new Set((Array.isArray(cfg.switchKeys) ? cfg.switchKeys : [])
    .filter((key) => typeof key === 'string' && key.length)
    .map((key) => key.startsWith('/') ? key : `/${pointerPart(key)}`));
  for (const [lang, table] of tables) {
    const missing = [...base.keys()].filter((key) => !table.has(key));
    const extra = [...table.keys()].filter((key) => !base.has(key));
    const shape = [...table].filter(([key, leaf]) => base.has(key) &&
      (base.get(key).type !== leaf.type || base.get(key).length !== leaf.length)).map(([key]) => key);
    const strings = [...table].filter(([, leaf]) => leaf.type === 'string');
    const empty = strings.filter(([, { value }]) => !value.trim()).map(([key]) => key);
    const cjk = [];
    const candidates = [];
    if (language(lang) === 'en') {
      for (const [key, { value, pointer }] of strings) {
        if (!value.match(CJK)) continue;
        if (deferSwitchLabels && switchKeys.has(pointer) && [...value].length <= SWITCH_LABEL_LIMIT) {
          candidates.push({ key, label: value.trim() });
        } else cjk.push(key);
      }
      if (candidates.length) switchLabels.set(lang, candidates);
    }
    if (missing.length) problems.push(`${lang} is missing keys (${missing.slice(0, 3).join(', ')})`);
    if (extra.length) problems.push(`${lang} has unexpected keys (${extra.slice(0, 3).join(', ')})`);
    if (shape.length) problems.push(`${lang} shape differs at (${shape.slice(0, 3).join(', ')})`);
    if (empty.length) problems.push(`${lang} has empty strings (${empty.slice(0, 3).join(', ')})`);
    if (cjk.length) problems.push(`en table has Chinese text (${cjk.slice(0, 3).join(', ')})`);
  }
  return { tables, problems, switchLabels };
}

export function tableProblems(pkg) {
  return inspectTables(pkg).problems;
}

function syllables(token) {
  const word = token.toLowerCase().replace(/[^a-z]/gu, '');
  if (word.length < 4) return 1;
  return Math.max(1, (word.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/u, '')
    .match(/[aeiouy]+/gu) || []).length);
}

function readingHints(strings, lang) {
  const locale = language(lang);
  const english = locale === 'en', chinese = locale === 'zh';
  // Keep these advisory table hints aligned with the opening-copy guideposts.
  const sentenceLimit = english ? 25 : chinese ? 40 : null;
  const densityLimit = english ? 9 : chinese ? 0.25 : null;
  const metric = english ? 'estimated Flesch–Kincaid grade' : chinese ? 'share of words with 4+ Han characters' : null;
  const findings = [];
  let longest = 0, maxScore = null;
  for (const [key, value] of strings) {
    for (const part of value.replace(placeholder, ' ').split(/[.!?。！？\r\n]+/u)) {
      const sentence = clean(part);
      if (!LETTER.test(sentence)) continue;
      const tokens = wordSegments(sentence, lang);
      const length = chinese ? (sentence.match(/\p{Script=Han}|[\p{Script=Latin}\d]+/gu) || []).length : tokens.length;
      longest = Math.max(longest, length);
      let score = null;
      if (tokens.length >= 12 && english) {
        score = Math.round(10 * (0.39 * tokens.length +
          11.8 * tokens.reduce((sum, token) => sum + syllables(token), 0) / tokens.length - 15.59)) / 10;
      }
      if (tokens.length >= 12 && chinese) {
        score = tokens.filter((token) => (token.match(/\p{Script=Han}/gu) || []).length >= 4).length / tokens.length;
      }
      if (score !== null) maxScore = maxScore === null ? score : Math.max(maxScore, score);
      if ((sentenceLimit !== null && length > sentenceLimit) || (score !== null && score > densityLimit)) {
        findings.push({ key, length, score, excerpt: sentence.slice(0, 120) });
      }
    }
  }
  return { units: chinese ? 'Han characters and Latin/number runs' : 'words', longest, sentenceLimit, metric, densityLimit, maxScore, findings };
}

function matchesTerm(text, term) {
  const normalized = folded(term);
  const pattern = normalized.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const edge = '[\\p{L}\\p{M}\\p{N}]';
  const bounded = /^[\p{Script=Latin}\p{M}\d]/u.test(normalized) && /[\p{Script=Latin}\p{M}\d]$/u.test(normalized);
  return new RegExp(bounded ? `(?<!${edge})${pattern}(?!${edge})` : pattern, 'u').test(prose(text).toLowerCase());
}

function checkGlossary(pkg, strings) {
  const file = pkg.manifest.i18n?.glossary;
  const shared = new Map(), findings = [];
  const result = { file: typeof file === 'string' ? file : null, findings };
  if (file === undefined) return { result, shared };
  const issue = (message, fields = {}) => findings.push({ ...fields, message });
  let glossary;
  try {
    if (!relative(file)) throw new Error('expected a package-relative file');
    // Match the preview server's rejection of links and paths outside the package.
    const absolute = pkg.path(file);
    if (realpathSync(absolute) !== path.join(realpathSync(pkg.root), file)) throw new Error('expected a regular package file');
    if (!statSync(absolute).isFile()) throw new Error('expected a regular package file');
    glossary = JSON.parse(readFileSync(absolute, 'utf8'));
    if (!object(glossary)) throw new Error('expected a JSON object');
  } catch (error) {
    issue(`Cannot read i18n.glossary: ${error.code || error.message}`);
    return { result, shared };
  }
  const forms = (list) => Array.isArray(list) && list.every((item) => typeof item === 'string' && LETTER.test(item));
  const termEntries = glossary.terms ?? {};
  if (!object(termEntries)) issue('Glossary terms must be an object keyed by concept ID.');
  for (const [term, entry] of Object.entries(object(termEntries) ? termEntries : {})) {
    if (!Array.isArray(entry?.keys) || !entry.keys.length ||
        !entry.keys.every((key) => typeof key === 'string' && key.startsWith('/')) || !object(entry.locales)) {
      issue('Give this concept string keys (JSON Pointers) and locale forms.', { term });
      continue;
    }
    for (const [lang, lines] of strings) {
      const { preferred, variants = [], avoid = [] } = entry.locales[lang] ?? {};
      if (typeof preferred !== 'string' || !LETTER.test(preferred) || !forms(variants) || !forms(avoid)) {
        issue('Give this locale a preferred form and valid variant and avoid lists.', { term, lang });
        continue;
      }
      for (const key of entry.keys) {
        const value = lines.get(key);
        if (value === undefined) {
          issue('Glossary key does not point to a string.', { term, lang, key });
          continue;
        }
        const forbidden = avoid.find((form) => matchesTerm(value, form));
        if (forbidden || ![preferred, ...variants].some((form) => matchesTerm(value, form))) {
          issue(forbidden ? `Found “${forbidden}”. Use “${preferred}”.` : `Use “${preferred}” or an approved variant here.`, { term, lang, key });
        }
      }
    }
  }
  const sharedEntries = glossary.shared ?? {};
  if (!object(sharedEntries)) issue('Glossary shared must be an object keyed by string pointer.');
  for (const [key, entry] of Object.entries(object(sharedEntries) ? sharedEntries : {})) {
    const { locales, reason } = entry ?? {};
    if (!Array.isArray(locales) || new Set(locales).size < 2 || !locales.every((lang) => strings.get(lang)?.has(key)) ||
        typeof reason !== 'string' || !reason.trim()) {
      issue('List at least two supported locales that share this string and give a reason.', { key });
      continue;
    }
    if (new Set(locales.map((lang) => folded(strings.get(lang).get(key)))).size !== 1) {
      issue('Shared forms differ. Update this entry or use the same form.', { key });
      continue;
    }
    shared.set(key, new Set(locales));
  }
  return { result, shared };
}

function copyDiagnostics(pkg, tables) {
  const strings = new Map([...tables].map(([lang, table]) =>
    [lang, new Map([...table.values()].filter(({ type }) => type === 'string').map(({ pointer, value }) => [pointer, value]))]));
  const { result: glossary, shared } = checkGlossary(pkg, strings);
  const untranslated = [];
  const locales = [...strings.keys()];
  for (const [index, lang] of locales.entries()) {
    for (const [key, value] of strings.get(lang)) {
      const text = prose(value);
      if (!LETTER.test(text)) continue;
      const alsoIn = locales.slice(index + 1).filter((other) => {
        if (language(other) === language(lang) || (shared.get(key)?.has(lang) && shared.get(key).has(other))) return false;
        const otherText = strings.get(other).get(key);
        return otherText !== undefined && folded(value) === folded(otherText);
      });
      if (alsoIn.length) untranslated.push({ kind: 'identical', key, locales: [lang, ...alsoIn] });
      if (language(lang) === 'zh' && !shared.get(key)?.has(lang) &&
          /^(?:[\p{Script=Latin}\p{M}\p{N}\p{P}\p{S}\s])+$/u.test(text) &&
          (text.match(/\p{Script=Latin}+/gu) || []).filter((word) => word.length > 1).length > 1) {
        untranslated.push({ kind: 'latin-only', key, locales: [lang] });
      }
    }
  }
  const reading = Object.fromEntries([...strings].map(([lang, lines]) => [lang, readingHints(lines, lang)]));
  return { untranslated, glossary, reading };
}

export function localizationDiagnostics(pkg) {
  return copyDiagnostics(pkg, inspectTables(pkg).tables);
}

function viewportPlan(pkg) {
  const { phone, landscape } = pkg.languages.viewports ?? {};
  const platforms = gamePlatforms(pkg.manifest);
  const views = {};
  if (platforms.includes('desktop')) views.desktop = artViewport(pkg.manifest, 'desktop');
  if (platforms.includes('phone')) {
    views.phone = phone ? orient(phone, pkg.manifest.orientation) : platformViewport(pkg.manifest, 'phone');
    if (landscape && pkg.manifest.orientation !== 'portrait') {
      views.landscape = landscape === true ? orient(VIEWPORTS.phone, 'landscape') : landscape;
    }
  }
  return views;
}

async function inLocale(ctx, lang, viewport, seed, run) {
  const { width, height, dpr = 1 } = viewport;
  const game = await openGame(ctx.browser, ctx.pkg, ctx.base, {
    lang, seed, viewport: { width, height }, deviceScaleFactor: dpr,
  });
  try {
    if (!game.agentReady) throw new Error(`HTTP ${game.httpStatus}: ${[game.readinessError, ...game.errors].filter(Boolean).join('; ')}`);
    const result = await run(game.page);
    return { ...result, errors: game.errors };
  } finally { await game.context.close(); }
}

function layoutEvidence(allowedLabels = []) {
  const api = window.__GA__;
  const visible = (el) => {
    const style = getComputedStyle(el);
    return style.visibility === 'visible' && style.display !== 'none' && +style.opacity > 0.05 &&
      !el.closest('script,style,[aria-hidden="true"],[hidden]');
  };
  const clipped = new Set(), visibleText = [], switchLabels = new Set();
  const lines = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement, words = node.textContent.trim();
    if (!words || !el || !visible(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue;
      const onScreen = rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
      if (!onScreen) continue;
      lines.push({ el, words, rect });
      for (let parent = el; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        const clipX = /^(hidden|clip)$/.test(style.overflowX), clipY = /^(hidden|clip)$/.test(style.overflowY);
        if (!clipX && !clipY) continue;
        const box = parent.getBoundingClientRect();
        const x = box.left + parent.clientLeft, y = box.top + parent.clientTop;
        if ((clipX && (rect.left < x - 2 || rect.right > x + parent.clientWidth + 2)) ||
          (clipY && (rect.top < y - 2 || rect.bottom > y + parent.clientHeight + 2))) clipped.add(words.slice(0, 70));
      }
      if ((el.closest('[data-ga-action],[data-ga-locale-switch]') || document.documentElement.scrollWidth > innerWidth) &&
        (rect.left < -2 || rect.right > innerWidth + 2)) clipped.add(words.slice(0, 70));
    }
  }
  // Text is paint even when clicks pass through it. Sample within the clipped line
  // boxes with pointer transparency disabled, as the art text occlusion probe does.
  const forceHitTest = document.createElement('style');
  forceHitTest.textContent = '* { pointer-events: auto !important }';
  document.head.append(forceHitTest);
  try {
    for (const { el, words, rect } of lines) {
      const left = Math.max(0, rect.left), right = Math.min(innerWidth, rect.right);
      const y = (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2;
      if (![.5, .15, .85].some((ratio) => {
        const top = document.elementFromPoint(left + (right - left) * ratio, y);
        return top && (el.contains(top) || top.contains(el));
      })) continue;
      // A short span marked with another language is quoted subject matter (e.g. a hanzi glyph in English mode);
      // anything longer than 4 characters still counts as untranslated UI copy.
      const own = el.closest('[lang]'), base = (tag) => (tag || '').split('-')[0].toLowerCase();
      const quoted = own && own !== document.documentElement && base(own.lang) !== base(document.documentElement.lang) &&
        [...words].length <= 4;
      const control = allowedLabels.length ? el.closest('[data-ga-locale-switch]') : null;
      const label = control?.textContent.trim();
      if (allowedLabels.includes(label) && control.innerText?.trim() === label) switchLabels.add(label);
      else if (!quoted) visibleText.push(words);
    }
  } finally { forceHitTest.remove(); }
  const legal = new Set(api.legalActions().map(({ id }) => id));
  const blocked = new Map();
  for (const el of document.querySelectorAll('[data-ga-action]')) {
    const id = el.getAttribute('data-ga-action');
    if (!legal.has(id) || !visible(el) || el.disabled) continue;
    const rect = el.getBoundingClientRect();
    const left = Math.max(0, rect.left), right = Math.min(innerWidth, rect.right);
    const top = Math.max(0, rect.top), bottom = Math.min(innerHeight, rect.bottom);
    if (right <= left || bottom <= top) continue;
    const ok = el.hasAttribute('aria-keyshortcuts') || [.25, .5, .75].some((ratio) =>
      el.contains(document.elementFromPoint(left + (right - left) * ratio, top + (bottom - top) * ratio)));
    blocked.set(id, (blocked.get(id) || false) || ok);
  }
  return { text: visibleText.join(' '), lang: document.documentElement.lang, switchLabels: [...switchLabels],
    clipped: [...clipped], blocked: [...blocked].filter(([, ok]) => !ok).map(([id]) => id) };
}

function stepState() {
  const api = window.__GA__;
  return { hash: window.__GA_AGENTS__.hash(api.state()), phase: api.phase?.() ?? null,
    status: api.status(), legal: api.legalActions().map(({ id }) => id).sort() };
}

async function advance(page, id, step) {
  const allowed = await page.evaluate((action) => {
    const api = window.__GA__;
    if (!api.legalActions().some(({ id }) => id === action)) return false;
    api.step(action);
    return true;
  }, id);
  if (!allowed) throw new Error(`replay action "${id}" is illegal at step ${step}`);
}

async function makeRoutes(ctx, seed) {
  const expected = ctx.pkg.languages.default;
  return inLocale(ctx, undefined, Object.values(viewportPlan(ctx.pkg))[0], seed, async (page) => {
    const actual = await page.evaluate(() => document.documentElement.lang);
    if (actual.toLowerCase() !== expected.toLowerCase()) throw new Error(`default document language must be ${expected}`);
    const routes = await page.evaluate(([seed, playtest]) => ['informed', 'idle'].map((policy) => {
      const result = window.__GA_AGENTS__.episode(policy, seed, { ...playtest, keepTrace: true });
      return { policy, ...result };
    }), [seed, ctx.pkg.playtest]);
    const informed = routes[0];
    if (informed.error || !informed.trace.length || informed.status === 'playing') throw new Error('informed route did not reach an ending');
    return { routes: routes.filter((route, i) => i === 0 ||
      (!route.error && route.trace.length && route.status !== 'playing' && route.status !== informed.status)) };
  });
}

async function switchLanguage(page, before, lang, locales) {
  const otherLocales = locales.filter((locale) => locale !== lang);
  const selector = '[data-ga-locale-switch], a[href], button#locale, select#locale';
  const candidate = await page.evaluate(({ selector, otherLocales }) => {
    const controls = [...document.querySelectorAll(selector)];
    const routes = controls.flatMap((element, index) => {
      const marked = element.hasAttribute('data-ga-locale-switch') || element.id === 'locale';
      if (element instanceof HTMLAnchorElement) {
        const target = new URL(element.href);
        const next = target.searchParams.get('lang');
        if (target.origin === location.origin && target.pathname === location.pathname && otherLocales.includes(next)) return [{ index, next }];
      }
      if (marked && element instanceof HTMLSelectElement) {
        const next = otherLocales.find((locale) => [...element.options].some((option) => option.value === locale && !option.disabled));
        return [{ index, next }];
      }
      if (marked) {
        const target = element.getAttribute('data-ga-locale-switch');
        return [{ index, next: target || undefined }];
      }
      return [];
    });
    if (!routes.length) return null;
    return routes.find(({ index }) => controls[index].getClientRects().length &&
      getComputedStyle(controls[index]).visibility === 'visible') ?? { index: -1 };
  }, { selector, otherLocales });
  if (candidate === null) return null;
  if (candidate.index < 0) throw new Error('the declared in-game language control is hidden');
  const control = page.locator(selector).nth(candidate.index);
  const { next } = candidate;
  if (next && !otherLocales.includes(next)) throw new Error('language control targets an undeclared locale');
  const initialText = (await page.evaluate(layoutEvidence)).text;
  // Use trusted input against the text-hidden control as a mechanical affordance check.
  const style = await page.addStyleTag({ content: '*{ -webkit-text-fill-color:transparent!important;text-shadow:none!important }' });
  try {
    if (await control.evaluate((el) => el.tagName === 'SELECT')) {
      if (!next) throw new Error('language selector has no other declared locale');
      await control.selectOption(next, { timeout: 2000 });
    }
    else await control.click({ timeout: 2000 });
    await page.waitForFunction((targets) => targets.includes(document.documentElement.lang),
      next ? [next] : otherLocales, { polling: 50, timeout: 3000 });
    await page.waitForFunction(gameReady, null, { polling: 50, timeout: 3000 });
  } finally { await style.evaluate((element) => element.remove()).catch(() => {}); }
  // A correctly resumed saved run can also survive navigation.
  const after = await page.evaluate(() => {
    const api = window.__GA__;
    return { state: api.state(), phase: api.phase?.() ?? null, status: api.status(), legal: api.legalActions().map(({ id }) => id).sort() };
  });
  const { text: afterText, lang: target } = await page.evaluate(layoutEvidence);
  return { from: lang, to: target, preserved: isDeepStrictEqual(before, after),
    translated: clean(afterText) !== clean(initialText) && scriptMatches(target, afterText) };
}

export async function i18nSuite(ctx) {
  const { problems, tables, switchLabels } = inspectTables(ctx.pkg, { deferSwitchLabels: true });
  const { pkg } = ctx;
  const canvas = isCanvasOnly(pkg.manifest);
  const diagnostics = canvas ? { text: canvasTextSkipped() } : copyDiagnostics(pkg, tables);
  if (ctx.portfolio) problems.push(...portfolioLocaleProblems(pkg.languages));
  const profiles = Object.fromEntries(['desktop', 'phone'].map((platform) =>
    [platform, gamePlatforms(pkg.manifest).includes(platform) ? { status: 'NOT_RUN' } : platformSkipped(platform)]));
  if (problems.length) return { status: 'FAIL', summary: problems.slice(0, 2).join('; '), details: { problems, diagnostics, profiles } };
  const samples = {};
  const locales = [pkg.languages.default, ...pkg.languages.locales.filter((lang) => lang !== pkg.languages.default)];
  const pseudo = !canvas && pkg.languages.pseudo === true ? { locale: PSEUDO_LOCALE, problems: [], samples: {} } : null;
  if (pseudo) {
    diagnostics.pseudo = pseudo;
    locales.push(PSEUDO_LOCALE);
  }
  const shotsDir = ctx.shotsDir && path.join(ctx.shotsDir, 'i18n');
  if (shotsDir) mkdirSync(shotsDir, { recursive: true });
  const seeds = pkg.languages.seeds ?? [1001];
  if (!Array.isArray(seeds) || !seeds.length || seeds.some((seed) => !Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff)) {
    return { status: 'FAIL', summary: 'i18n.seeds must contain integer replay seeds', details: { diagnostics } };
  }
  const views = viewportPlan(ctx.pkg);
  // Full Chrome is used for GPU-heavy exports. Two rendering contexts can
  // compete enough to outweigh overlapping their settle waits.
  const replayLimit = ctx.browserChannel === 'chrome' ? 1 : 2;
  const seenSwitches = new Map([...switchLabels.keys()].map((lang) => [lang, new Set()]));
  for (const seed of seeds) {
    let routes;
    try { ({ routes } = await makeRoutes(ctx, seed)); }
    catch (error) { problems.push(`seed ${seed}: ${error.message}`); continue; }
    for (const route of routes) {
      let reference;
      const jobs = Object.entries(views).flatMap(([size, viewport]) => {
        const baseText = new Map();
        return locales.map((lang) => ({
          size, viewport, lang, baseText, key: `${seed}/${route.policy}/${size}/${lang}`,
          allowedLabels: switchLabels.get(lang)?.map(({ label }) => label) ?? [],
        }));
      });
      const captureReplay = ({ lang, viewport, size, allowedLabels }) => {
        const isPseudo = lang === PSEUDO_LOCALE;
        return inLocale(ctx, lang, viewport, seed, async (page) => {
          const shots = [], states = [], texts = [];
          const stops = new Set([0, Math.min(8, route.trace.length), Math.floor(route.trace.length / 2), route.trace.length]);
          const sampledPhases = new Set();
          for (let step = 0; step <= route.trace.length; step++) {
            if (step) await advance(page, route.trace[step - 1], step);
            const state = await page.evaluate(stepState);
            states.push(state);
            if (reference && !isDeepStrictEqual(state, reference[step])) {
              throw new Error(`state, phase or legal actions differ at replay step ${step}`);
            }
            if (stops.has(step) || !sampledPhases.has(state.phase) || state.status !== 'playing') {
              await page.waitForTimeout(300);
              const frame = await page.evaluate(layoutEvidence, allowedLabels);
              if (canvas) {
                const problem = await page.evaluate(inspectCanvasSurface);
                if (problem) throw new Error(problem);
              }
              if (!isPseudo) texts.push(clean(frame.text));
              const { textOverlaps = [], textOcclusions = [] } = canvas ? {} : await frameMetrics(page, { textOnly: true });
              const shot = { step, phase: state.phase, status: state.status, cjk: (frame.text.match(CJK) || []).length,
                overlaps: textOverlaps, occlusions: textOcclusions, clipped: frame.clipped, blocked: frame.blocked };
              if (frame.switchLabels.length) shot.switchLabels = frame.switchLabels;
              shot.lang = frame.lang;
              if (isPseudo) shot.pseudoText = frame.text.includes(PSEUDO_START) && frame.text.includes('ː');
              if (shotsDir) {
                const file = path.join(shotsDir, `${seed}-${route.policy}-${size}-${lang}-${step}.jpg`);
                await page.screenshot({ path: file, type: 'jpeg', quality: 65 });
                shot.file = path.relative(ctx.pkg.root, file);
              }
              shots.push(shot);
              sampledPhases.add(state.phase);
            }
          }
          if (states.at(-1).status !== route.status) throw new Error('replay did not reach the planned ending');
          let languageSwitch = null;
          if (!canvas && !isPseudo && pkg.languages.locales.length > 1 && route.policy === 'informed' && route.trace.length > 1) {
            await page.evaluate((seed) => window.__GA__.reset(seed), seed);
            const stop = Math.max(1, Math.floor(route.trace.length / 2));
            for (let i = 0; i < stop; i++) await advance(page, route.trace[i], i + 1);
            await page.waitForTimeout(300);
            const before = await page.evaluate(() => {
              const api = window.__GA__;
              return { state: api.state(), phase: api.phase?.() ?? null, status: api.status(), legal: api.legalActions().map(({ id }) => id).sort() };
            });
            languageSwitch = await switchLanguage(page, before, lang, pkg.languages.locales);
          }
          return { states, shots, languageSwitch, texts };
        });
      };

      // Establish parity against the first successful replay in profile and locale order.
      // Then overlap settle waits when the browser profile allows a second context.
      // Record results in the original order so baselines and diagnostics are stable.
      for (let index = 0; index < jobs.length;) {
        const batch = jobs.slice(index, index + (reference ? replayLimit : 1));
        const results = await Promise.allSettled(batch.map(captureReplay));
        for (const [i, result] of results.entries()) {
          const { lang, viewport, key, baseText } = batch[i];
          const isPseudo = lang === PSEUDO_LOCALE;
          const layoutProblems = isPseudo ? pseudo.problems : problems;
          try {
            if (result.status === 'rejected') throw result.reason;
            const sample = result.value;
            reference ||= sample.states;
            const { shots, languageSwitch, errors, texts } = sample;
            const seen = seenSwitches.get(lang);
            for (const shot of shots) {
              for (const label of shot.switchLabels ?? []) seen?.add(label);
            }
            const records = isPseudo ? pseudo.samples : samples;
            records[key] = { viewport, shots, languageSwitch, errors };
            const bad = shots.find(({ overlaps, clipped, blocked }) => overlaps.length || clipped.length || blocked.length);
            if (bad) {
              const issues = [...bad.overlaps, ...bad.clipped.map((text) => `“${text}” clips`),
                ...bad.blocked.map((id) => `${id} is obstructed`)];
              layoutProblems.push(`${key} step ${bad.step}: ${issues.join(', ')}`);
            }
            if (!canvas && !isPseudo && !texts.some((line) => scriptMatches(lang, line))) problems.push(`${key}: shows no text in the expected script`);
            if (language(lang) === 'en' && !isPseudo && shots.some(({ cjk }) => cjk > 2)) problems.push(`${key}: still shows Chinese text`);
            if (shots.some((shot) => shot.lang.toLowerCase() !== lang.toLowerCase())) {
              layoutProblems.push(`${key}: expected document language ${lang} in every sampled frame`);
            }
            if (!canvas && !isPseudo && texts.some((line) => LETTER.test(line))) {
              for (const [other, otherTexts] of baseText) {
                if (language(lang) !== language(other) && isDeepStrictEqual(texts, otherTexts)) {
                  diagnostics.untranslated.push({ kind: 'rendered-fallback', sample: key, locales: [lang, other] });
                  problems.push(`${key}: visible text duplicates the ${other} replay`);
                }
              }
              baseText.set(lang, texts);
            }
            if (isPseudo && !shots.some(({ pseudoText }) => pseudoText)) layoutProblems.push(`${key}: no expanded text from the pseudo table was visible`);
            if (languageSwitch && (!languageSwitch.preserved || !languageSwitch.translated)) problems.push(`${key}: in-game switch did not preserve the run or translate the screen`);
            if (errors.length) layoutProblems.push(`${key}: ${errors[0]}`);
          } catch (error) { layoutProblems.push(`${key}: ${error.message.split('\n')[0]}`); }
        }
        index += batch.length;
      }
    }
  }
  for (const [lang, candidates] of switchLabels) {
    for (const { key, label } of candidates) {
      if (!seenSwitches.get(lang)?.has(label)) {
        problems.push(`${lang} table has Chinese text at ${key} without a visible matching data-ga-locale-switch label`);
      }
    }
  }
  for (const [profile, viewport] of Object.entries(views)) {
    const ran = Object.keys(samples).some((key) => key.includes('/' + profile + '/'));
    const failed = problems.some((problem) => problem.split(' ')[0].includes('/' + profile + '/'));
    profiles[profile] = { status: failed ? 'FAIL' : ran ? 'PASS' : 'NOT_RUN', viewport };
  }
  if (pseudo) pseudo.status = pseudo.problems.length ? 'FAIL' : Object.keys(pseudo.samples).length ? 'PASS' : 'NOT_RUN';
  return { status: problems.length ? 'FAIL' : 'PASS',
    summary: problems.length ? problems.slice(0, 2).join('; ') : `${new Intl.ListFormat('en').format(locales.filter((lang) => lang !== PSEUDO_LOCALE))} replay the same runs across supported viewports`,
    details: { problems, samples, diagnostics, profiles } };
}
