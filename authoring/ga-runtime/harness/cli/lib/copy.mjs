import { openingEvidence } from './ux.mjs';
import { packageJSON } from './blind.mjs';
import { canvasTextSkipped, cjkLocale, declaredLocaleProblems, isCanvasOnly, readingSeconds, readingUnits, wordSegments } from './presentation.mjs';

const LIMITS = {
  alphabetic: { title: 8, sentence: 25 },
  cjk: { title: 14, sentence: 40 },
};
const MAX_TERMS = 3;
const MAX_DENSITY = 0.08;
const jargon = {
  en: ['attunement', 'chronoshard', 'manaflux', 'resonance', 'seventh seal', 'sigil', 'synergy', 'tide-power', 'transmutation'],
  'zh-CN': ['印契', '密印', '宪章', '时晶', '潮能', '潮压', '符印', '协同效能', '相位共振', '转化系数'],
};

const clean = (value) => value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
const word = (value) => typeof value === 'string' && /\p{L}/u.test(value);
const language = (locale) => locale.toLowerCase().split('-')[0];

function syllables(token) {
  const word = token.toLowerCase().replace(/[^a-z]/gu, '');
  if (word.length < 4) return 1;
  return Math.max(1, (word.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/u, '')
    .match(/[aeiouy]+/gu) || []).length);
}

function readability(line, lang) {
  const words = wordSegments(line, lang);
  // These are screening proxies. Short fragments have too few words for a useful score.
  if (words.length < 12) return null;
  if (language(lang) === 'en') {
    return Math.round(10 * (0.39 * words.length + 11.8 * words.reduce((sum, w) => sum + syllables(w), 0) /
      words.length - 15.59)) / 10;
  }
  if (language(lang) !== 'zh') return null;
  return words.filter((w) => (w.match(/\p{Script=Han}/gu) || []).length >= 4).length / words.length;
}

function matcher(term, lang) {
  const literal = clean(term).toLowerCase().replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const expr = !cjkLocale(lang) ? `(?<![\\p{L}\\p{N}])${literal}(?:s|es)?(?![\\p{L}\\p{N}])` : literal;
  const regex = new RegExp(expr, 'gu');
  return (line) => [...clean(line).toLowerCase().matchAll(regex)].length;
}

function leaves(value) {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(leaves);
  return [];
}

export async function copySuite(ctx) {
  if (isCanvasOnly(ctx.pkg.manifest)) return canvasTextSkipped();
  const configProblems = declaredLocaleProblems(ctx.pkg.manifest.i18n);
  if (configProblems.length) return { status: 'FAIL', summary: configProblems[0], details: { problems: configProblems } };
  const opening = await openingEvidence(ctx);
  const problems = [...opening.problems];
  const locales = {};
  const dir = ctx.pkg.manifest.i18n?.dir ?? 'game/i18n';
  const glossaries = ctx.pkg.manifest.copy?.terms;
  for (const lang of ctx.pkg.languages.locales) {
    const report = (message) => problems.push(`${lang}: ${message}`);
    const observed = opening.locales.find((row) => row.lang === lang);
    let table;
    try { table = await packageJSON(ctx.pkg.root, `${dir}/${lang}.json`); }
    catch (error) {
      if (ctx.pkg.manifest.i18n !== undefined || error.code !== 'ENOENT') {
        report(`cannot read the locale table ${dir}/${lang}.json`);
        continue;
      }
      if (!observed) continue;
      table = Object.fromEntries(observed.start.titles.map(({ key, text }) => [key, text]));
    }
    const base = language(lang), cjk = cjkLocale(lang);
    const limits = LIMITS[cjk ? 'cjk' : 'alphabetic'];
    const unit = cjk ? 'characters' : 'words';
    const terms = glossaries?.[lang] ?? [];
    const validTerms = Array.isArray(terms) && terms.every(word);
    const declared = new Set(validTerms ? terms.map((term) => clean(term).toLowerCase()) : []);
    if (!validTerms || declared.size !== terms.length || declared.size > MAX_TERMS) {
      report(`copy.terms.${lang} must contain at most ${MAX_TERMS} distinct term strings`);
    }
    const used = new Map([...(jargon[base === "zh" ? "zh-CN" : base] ?? []), ...declared].map((term) => [term, matcher(term, lang)]));
    for (const key of ['title', 'subtitle']) {
      if (!word(table?.[key])) { report(`locale table needs a nonempty "${key}" string`); continue; }
      if (observed && !observed.start.titles.some((row) => row.key === key && clean(row.text) === clean(table[key]))) {
        report(`show the localized ${key} on the first screen with [data-ga-copy="${key}"]`);
      }
    }
    if (word(table?.title) && (readingUnits(table.title, lang) > limits.title ||
      [...used.values()].some((count) => count(table.title)))) {
      report(`title needs everyday words (≤ ${limits.title} ${unit})`);
    }

    const tracks = observed ? [observed.idle.samples, observed.acted.samples] : [];
    const visibleLines = new Set(tracks.flatMap((track) => track.flatMap(({ lines }) => lines)));
    const lines = new Set([...leaves(table), ...visibleLines].flatMap((line) => line.split(/\r?\n/u)).map(clean).filter(word));
    const matches = new Map();
    let totalWords = 0, termCount = 0, maxSentence = 0, maxReadingScore = null, estimatedLongestLineSeconds = 0;
    const long = [], dense = [];
    for (const line of lines) {
      const words = wordSegments(line, lang);
      estimatedLongestLineSeconds = Math.max(estimatedLongestLineSeconds, readingSeconds(line, lang));
      totalWords += words.length;
      for (const [term, count] of used) {
        const n = count(line);
        termCount += n;
        if (n) matches.set(term, (matches.get(term) || 0) + n);
      }
      for (const sentence of line.split(/[.!?。！？]+/u).filter(word)) {
        const size = readingUnits(sentence, lang);
        const score = readability(sentence, lang);
        maxSentence = Math.max(maxSentence, size);
        if (size > limits.sentence) long.push(sentence);
        if (score !== null) {
          maxReadingScore = Math.max(maxReadingScore ?? 0, score);
          if (score > (base === 'en' ? 9 : 0.25)) dense.push(sentence);
        }
      }
    }
    if (long.length) report(`sentence exceeds ${limits.sentence} ${unit}: "${long[0]}"`);
    if (dense.length) report(`sentence reads above the plain-language limit: "${dense[0]}"`);
    const density = termCount / Math.max(25, totalWords);
    if (density > MAX_DENSITY) report(`jargon density ${(density * 100).toFixed(1)}% > ${MAX_DENSITY * 100}%`);
    for (const term of matches.keys()) {
      if (!declared.has(term)) report(`replace jargon "${term}" or declare and introduce it in the world`);
    }
    const unexplained = new Map();
    for (const track of tracks) {
      const introduced = new Set();
      for (const frame of track) {
        for (const { key, text } of frame.introductions) {
          const term = clean(key).toLowerCase();
          const match = used.get(term);
          if (declared.has(term) && match(text) && wordSegments(text, lang).length > wordSegments(term, lang).length) introduced.add(term);
        }
        for (const [term, count] of used) {
          if (!introduced.has(term) && !unexplained.has(term) && frame.lines.some(count)) {
            unexplained.set(term, frame.ms);
          }
        }
      }
    }
    for (const [term, ms] of unexplained) report(`"${term}" appears at ${ms / 1000}s before a visible world introduction`);
    locales[lang] = { lines: lines.size, sampledFrames: tracks.reduce((sum, track) => sum + track.length, 0),
      maxSentence, estimatedLongestLineSeconds,
      readingMetric: base === 'en' ? 'estimated Flesch–Kincaid grade' : base === 'zh' ? 'share of words with 4+ Han characters' : null,
      maxReadingScore, knownTermCounts: Object.fromEntries(matches), jargonDensity: density, unexplained: Object.fromEntries(unexplained) };
  }
  const status = problems.length ? 'FAIL' : opening.unavailable.length ? 'NOT_RUN' : 'PASS';
  return { status, summary: problems[0] || opening.unavailable[0] || 'shipped locales have plain titles and short copy with terms introduced in the world',
    details: { problems, unavailable: opening.unavailable, locales } };
}
