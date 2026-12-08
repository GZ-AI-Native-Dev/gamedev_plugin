import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const VIEWPORTS = Object.freeze({
  desktop: Object.freeze({ width: 1280, height: 800, dpr: 1 }),
  phone: Object.freeze({ width: 390, height: 844, dpr: 3 }),
  art: Object.freeze({ width: 1600, height: 900, dpr: 2 }),
  capture: Object.freeze({ width: 1280, height: 720, dpr: 1 }),
  narrow: Object.freeze({ width: 320, height: 568, dpr: 2 }),
  reference: Object.freeze({ width: 1920, height: 1080, dpr: 1 }),
});

export const PORTFOLIO_LOCALES = Object.freeze(['en', 'zh-CN']);
const PLATFORM_NAMES = Object.freeze(['desktop', 'phone']);
export const gamePlatforms = (manifest) => manifest.platforms ?? PLATFORM_NAMES;

export function orient(viewport, orientation) {
  const { width, height } = viewport;
  if ((orientation === 'portrait' && width > height) || (orientation === 'landscape' && height > width)) {
    return { ...viewport, width: height, height: width };
  }
  return { ...viewport };
}

export function platformViewport(manifest, platform) {
  return orient(VIEWPORTS[platform], manifest.orientation);
}

export function captureViewport(manifest) {
  const base = gamePlatforms(manifest).includes('desktop') ? VIEWPORTS.capture : VIEWPORTS.phone;
  const { width, height } = orient({ ...base, ...manifest.viewport }, manifest.orientation);
  return { width, height };
}

export const platformSkipped = (platform) => ({
  status: 'NOT_APPLICABLE', summary: `${platform} is outside the ga.json platforms declaration`, details: {},
});

export function canonicalLocale(locale) {
  if (typeof locale !== 'string' || !/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(locale)) return null;
  try { return Intl.getCanonicalLocales(locale)[0] ?? null; }
  catch { return null; }
}

export function declaredLocaleProblems(config) {
  if (config === undefined) return [];
  if (!Array.isArray(config?.locales) || !config.locales.length) return ['i18n.locales must declare at least one locale'];
  const canonical = config.locales.map(canonicalLocale);
  const problems = [];
  if (canonical.some((locale) => !locale || locale === 'en-XA')) problems.push('i18n.locales must contain shipped locale identifiers (en-XA is reserved for QA)');
  if (new Set(canonical).size !== canonical.length) problems.push('i18n.locales repeats a locale');
  if (!config.locales.includes(config.default)) problems.push('i18n.default must be one of i18n.locales');
  return problems;
}

export function localeConfig(root, manifest) {
  if (manifest.i18n !== undefined) {
    return { ...manifest.i18n, locales: Array.isArray(manifest.i18n?.locales) ? manifest.i18n.locales : [] };
  }
  // An undeclared build serves only its opening locale. Do not assume every table is shipped.
  const entry = typeof manifest.entry === 'string' ? path.resolve(root, manifest.entry) : path.resolve(root);
  let html;
  if (entry.startsWith(path.resolve(root) + path.sep)) {
    try {
      const realRoot = realpathSync(root);
      if (realpathSync(entry) === path.join(realRoot, path.relative(path.resolve(root), entry))) html = readFileSync(entry, 'utf8');
    }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const opening = html?.replace(/<!--[\s\S]*?-->/g, '').match(/<html\b[^>]*>/i)?.[0];
  const lang = opening?.match(/\s+lang\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i)?.slice(1).find(Boolean);
  const htmlLocale = canonicalLocale(lang);
  if (htmlLocale && htmlLocale !== 'en-XA') return { default: lang, locales: [lang] };
  let tables = [];
  try { tables = readdirSync(path.join(root, 'game/i18n'), { withFileTypes: true }); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const locales = tables.filter((entry) => entry.isFile() && entry.name.endsWith('.json')).map(({ name }) => name.slice(0, -5))
    .filter((locale) => canonicalLocale(locale) && canonicalLocale(locale) !== 'en-XA');
  const inferred = locales.length === 1 ? locales[0] : undefined;
  return { default: inferred, locales: inferred ? [inferred] : [] };
}

export function shippedLocale(config, requested) {
  const canonical = canonicalLocale(requested);
  return canonical && config.locales.find((locale) => canonicalLocale(locale) === canonical);
}

export function portfolioLocaleProblems(config) {
  return PORTFOLIO_LOCALES.every((locale) => shippedLocale(config, locale))
    ? [] : ['portfolio requires both en and zh-CN'];
}

export const isCanvasOnly = (manifest) => manifest.presentation === 'canvas';
export const canvasTextSkipped = () => ({
  status: 'NOT_APPLICABLE', summary: 'Canvas-only export: the browser cannot inspect text drawn into pixels', details: {},
});

export function manifestOptionsProblems(manifest) {
  const problems = [];
  const { claims, platforms, orientation, presentation } = manifest;
  if (claims !== undefined && (!claims || typeof claims !== 'object' || Array.isArray(claims) ||
      Object.entries(claims).some(([key, value]) => !['knowledge', 'agents'].includes(key) || typeof value !== 'boolean'))) {
    problems.push('ga.json claims must contain only boolean knowledge and agents keys');
  }
  if (platforms !== undefined && (!Array.isArray(platforms) || !platforms.length ||
      new Set(platforms).size !== platforms.length || platforms.some((p) => !PLATFORM_NAMES.includes(p)))) {
    problems.push('ga.json platforms must list desktop, phone, or both without duplicates');
  }
  if (orientation !== undefined && !['any', 'landscape', 'portrait'].includes(orientation)) {
    problems.push('ga.json orientation must be any, landscape or portrait');
  }
  if (presentation !== undefined && !['dom', 'canvas'].includes(presentation)) {
    problems.push('ga.json presentation must be dom or canvas');
  }
  const option = (group, key, values) => {
    const config = manifest[group];
    if (config === undefined) return;
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      const message = `ga.json ${group} must be an object`;
      if (!problems.includes(message)) problems.push(message);
    } else if (Object.hasOwn(config, key) && !values.includes(config[key])) {
      problems.push(`ga.json ${group}.${key} must be one of ${values.join(', ')}`);
    }
  };
  option('balance', 'strategy', ['choice', 'scripted']);
  option('notext', 'textDriven', [true, false]);
  option('notext', 'endings', ['win-loss', 'single']);
  option('world', 'layout', ['spatial', 'non-spatial']);
  option('life', 'cast', ['scene', 'solo', 'ensemble']);
  option('life', 'dialogue', ['none', 'barks', 'npc-exchange']);
  option('life', 'depth', ['flat', 'spatial']);
  const dialogueSample = manifest.life?.dialogueSampleStartMs;
  if (dialogueSample !== undefined && (!Number.isSafeInteger(dialogueSample) || dialogueSample < 0 || dialogueSample > 8000)) {
    problems.push('ga.json life.dialogueSampleStartMs must be an integer from 0 to 8000');
  }
  option('ux', 'consequences', ['preview', 'reaction']);
  option('ux', 'numericMeters', [true, false]);
  option('ux', 'turnLimits', [true, false]);
  option('ux', 'loss', ['meter', 'event', 'none']);
  return problems;
}

const segmenters = new Map();
export function wordSegments(text, locale) {
  if (!segmenters.has(locale)) segmenters.set(locale, new Intl.Segmenter(canonicalLocale(locale) ?? 'und', { granularity: 'word' }));
  return [...segmenters.get(locale).segment(text)].filter(({ isWordLike, segment }) =>
    isWordLike && /\p{L}/u.test(segment)).map(({ segment }) => segment);
}

const cjkScripts = new Set(['Hans', 'Hant', 'Hani', 'Jpan', 'Kore', 'Kana', 'Hrkt', 'Hang']);
export function cjkLocale(locale) {
  const tag = canonicalLocale(locale);
  return !!tag && cjkScripts.has(new Intl.Locale(tag).maximize().script);
}

export function readingUnits(text, locale) {
  if (!cjkLocale(locale)) return wordSegments(text, locale).length;
  // Preserve Han and Latin/number budgets and count kana and Hangul as CJK units.
  return (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{Script=Latin}\p{N}]+/gu) ?? []).length;
}

const READING_SPEED = { cjk: 8, alphabetic: 3 }; // opening reading budget, units per second
export function readingSeconds(text, locale) {
  return readingUnits(text, locale) / READING_SPEED[cjkLocale(locale) ? 'cjk' : 'alphabetic'];
}

export function inspectCanvasSurface() {
  const canvases = [...document.querySelectorAll('canvas')];
  const shown = canvases.some((canvas) => {
    const rect = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    return rect.width > 0 && rect.height > 0 && style.visibility === 'visible' && style.display !== 'none' && +style.opacity > 0;
  });
  const renderedText = document.body.innerText.trim();
  return shown && !renderedText ? null : 'Canvas presentation requires a visible canvas and no rendered DOM text';
}
