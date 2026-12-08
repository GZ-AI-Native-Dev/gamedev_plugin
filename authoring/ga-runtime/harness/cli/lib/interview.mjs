import { lintRequirements } from './suites.mjs';
import { dealStylePack, listStylePacks, pickStylePack } from './styles.mjs';
import { UsageError } from './runtime.mjs';
import { detectCapabilities } from './capabilities.mjs';
import { clarifyTeamSummary, createTeamPlan, saveTeamPlan } from './team.mjs';

/** Preview within the same clarify message, then freeze the confirmed profile in the package. */
export async function studioInterview(dir, profile, { lang = 'en', confirmed = false, verified } = {}) {
  const capabilities = await detectCapabilities({ verified });
  const plan = confirmed
    ? await saveTeamPlan(dir, { profile, capabilities })
    : createTeamPlan(profile, capabilities);
  return { summary: clarifyTeamSummary(plan, lang), plan };
}

const color = /^#[0-9a-f]{6}$/i;
const localizedStyleChoice = {
  en: { label: 'Which look should the game use?', surprise: 'Surprise me', reference: 'Use my reference image', default: '(default)' },
  'zh-CN': { label: '你想用哪种画风？', surprise: '给我惊喜', reference: '按我给的参考图', default: '（默认）' },
};

/** Add pack selection to the one kickoff question about the visual direction. */
export function styleInterview(repo, { lang = 'en', engine = 'plain', gallery } = {}) {
  const copy = localizedStyleChoice[lang] ?? localizedStyleChoice.en;
  const recommended = pickStylePack(repo, { engine });
  if (!recommended) return null;
  const choices = listStylePacks(repo).filter((pack) => pack.engines.includes(engine) && pack.id !== recommended.id);
  const describe = (pack) => `${pack.name[lang] ?? pack.name.en} [${pack.id}]`;
  return {
    question: copy.label, gallery, packs: [recommended, ...choices].map((pack) => ({ value: pack.id, text: describe(pack) })),
    options: [
      { value: recommended.id, text: `${describe(recommended)} ${copy.default}` },
      ...choices.slice(0, 1).map((pack) => ({ value: pack.id, text: describe(pack) })),
      { value: 'surprise-me', text: copy.surprise },
      { value: 'reference', text: copy.reference },
    ],
  };
}

/** Match cues the interviewer actually saw in the owner's reference, or preserve an explicit pack. */
export function resolveStyleChoice(repo, { engine = 'plain', pack, reference, history } = {}) {
  if (reference?.source === 'project') {
    const { artBible, fonts, palette } = reference;
    if (pack && pack !== 'reference') throw new UsageError('a project style supplies its own files');
    if (typeof artBible !== 'string' || typeof palette !== 'string' || !Array.isArray(fonts)) {
      throw new UsageError('a project style needs artBible, palette and fonts');
    }
    return { source: 'project', artBible, palette, fonts };
  }
  if (pack && !['surprise-me', 'reference'].includes(pack)) {
    pickStylePack(repo, { engine, style: pack });
    return { pack };
  }
  if (pack === 'surprise-me') {
    if (reference) throw new UsageError('choose surprise-me or supply a reference');
    return { pack: dealStylePack(repo, { engine, history }).id };
  }
  const fallback = pickStylePack(repo, { engine });
  if (!fallback) throw new UsageError('choose a browser template before matching a style');
  if (pack === 'reference' && !reference) throw new UsageError('reference selection needs observed visual cues');
  if (!reference) return { pack: fallback.id };
  const { dimension, style, colors = {} } = reference;
  if (dimension !== undefined && !['2d', '2.5d', '3d'].includes(dimension)) throw new UsageError('reference dimension must be 2d, 2.5d or 3d');
  if (!colors || typeof colors !== 'object' || Array.isArray(colors) ||
      Object.entries(colors).some(([role, value]) => !Object.hasOwn(fallback.tokens.palette, role) || !color.test(value))) {
    throw new UsageError('reference colors must map palette roles to six-digit hex colors');
  }
  if (!dimension && !style && Object.keys(colors).length === 0) throw new UsageError('reference needs a visible style, dimension or palette cue');
  const candidates = listStylePacks(repo).filter((entry) => entry.engines.includes(engine));
  if (style !== undefined && !listStylePacks(repo).some((entry) => entry.style === style)) {
    throw new UsageError('reference style must use a style name listed by ga styles --list --json');
  }
  const channels = (value) => value.slice(1).match(/../g).map((pair) => parseInt(pair, 16));
  const gap = (a, b) => channels(a).reduce((sum, channel, index) =>
    sum + ((channel - channels(b)[index]) / 255) ** 2, 0) / 3;
  const entries = Object.entries(colors);
  const score = (entry) => Number(dimension === entry.dimension) * 2 + Number(style === entry.style) * 4 -
    entries.reduce((sum, [role, value]) => sum + gap(value, entry.tokens.palette[role]), 0) / (entries.length || 1);
  candidates.sort((a, b) => score(b) - score(a) || Number(b.review.approved) - Number(a.review.approved) ||
    Number(b.id === fallback.id) - Number(a.id === fallback.id) || a.id.localeCompare(b.id, 'en'));
  const match = candidates[0];
  return { pack: match.id, overrides: colors, dimension: match.dimension, style: match.style,
    approved: match.review.approved };
}

const numbered = /^\s*\d+[.)、．]\s*/;
const option = /^\s*(?:[-*]\s+|[a-dA-D][.)、]\s*|[a-dA-D](?=[（(]))/;
const assumption = /^\s*(?:[-*]\s+)?(?:assumptions?|defaults?|默认(?:项|假设)?|假设)\s*[:：]/iu;
const defaultMarker = /[（(]\s*(?:recommended\s+default|default|推荐默认|默认)\s*[）)]/giu;
const questionMarks = (line) => line.replace(/\?lang\b/gu, '').match(/[?？]/gu) ?? [];
const bannedFraming = /\b(?:quiz(?:zes)?|trivia|flashcards?|edutainment|learning games?|educational games?|lesson screens?|study games?)\b|学习游戏|教育游戏|教学游戏|答题(?:游戏|闯关)?|测验|知识问答|问答闯关|词条弹窗|课程闯关/giu;
const exclusion = /(?:\b(?:no|never|avoid|without|exclude|refuse|skip|instead of|rather than|not|free of)(?:\s+(?:any|a|an|the))?|(?:不要|不用|没有|拒绝|排除|避免|禁止|而不是|不是|不做|不含|不设|无|省去|移除|取消)(?:独立的?)?)(?:\s|任何)*$/iu;
const listJoin = /^\s*(?:(?:[,，、]\s*)?(?:and|or|nor|和|与|或)|[,，、])\s*$/iu;

function offersBannedFraming(text) {
  return text.split(/[\n。；;！？?]|\b(?:but|however)\b|但是/iu).some((clause) => {
    let lastRefusalEnd = -1;
    for (const { 0: term, index } of clause.matchAll(bannedFraming)) {
      const prefix = clause.slice(0, index);
      const continuedRefusal = lastRefusalEnd >= 0 && listJoin.test(prefix.slice(lastRefusalEnd));
      if (!continuedRefusal && !exclusion.test(prefix)) return true;
      lastRefusalEnd = index + term.length;
    }
    return false;
  });
}

function matchesGroups(text, groups) {
  return groups.every((pattern) => new RegExp(pattern, 'iu').test(text));
}

/** A string is one message, an array preserves the number of observed assistant messages. */
export function scoreClarify(message, rubric) {
  const messages = typeof message === 'string' ? [message] : message;
  if (!Array.isArray(messages) || messages.some((value) => typeof value !== 'string')) {
    throw new TypeError('message must be a string or an array of assistant message strings');
  }
  const { maxQuestions, slots, mustAsk = [], provided = [], caseSignals = {}, minChoices = {}, defaultSignals = {}, splitCoverage = [] } = rubric;
  if (!Number.isInteger(maxQuestions) || maxQuestions < 1 || maxQuestions > 8) {
    throw new TypeError('rubric.maxQuestions must be an integer from 1 to 8');
  }
  const issues = [];
  if (messages.length !== 1 || !messages[0]?.trim()) issues.push('expected exactly one non-empty assistant message');

  const questions = [];
  const assumptions = [];
  for (const body of messages) {
    let current;
    for (const rawLine of body.split(/\r?\n/u)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (numbered.test(line)) {
        current = { heading: line.replace(numbered, ''), options: [] };
        questions.push(current);
      } else if (assumption.test(line)) {
        if (questionMarks(line).length) issues.push('a default statement contains a question');
        assumptions.push(line.replace(assumption, ''));
        current = undefined;
      } else if (current && option.test(line)) {
        current.options.push(line.replace(option, ''));
      } else {
        if (questionMarks(line).length) issues.push('question outside the numbered list');
        current = undefined;
      }
    }
  }
  if (questions.length > maxQuestions) issues.push(`question cap exceeded (${questions.length}/${maxQuestions})`);
  for (const [index, { heading, options }] of questions.entries()) {
    if (questionMarks(heading).length !== 1 || options.some((line) => questionMarks(line).length)) {
      issues.push(`question ${index + 1} must contain one question`);
    }
    const inline = heading.split(/[?？](?!lang\b)/u).slice(1).join(' ').trim();
    const choices = [inline, ...options].filter(Boolean);
    const defaults = choices.flatMap((choice) => [...choice.matchAll(defaultMarker)].map(() => choice));
    if (defaults.length !== 1 || !/\p{L}|\p{N}/u.test(defaults[0].replace(defaultMarker, ''))) {
      issues.push(`question ${index + 1} must offer one marked default`);
    }
    questions[index].choices = choices;
    questions[index].recommendation = defaults.length === 1 ? defaults[0].replace(defaultMarker, '') : '';
  }
  if (offersBannedFraming(messages.join('\n'))) issues.push('offers quiz or learning-game framing');

  const coverage = Object.fromEntries(Object.entries(slots).map(([slot, groups]) => {
    const specific = caseSignals[slot] ?? [];
    const signals = [...groups, ...specific];
    const recommended = defaultSignals[slot] ?? [];
    const supplemental = splitCoverage.includes(slot) ? assumptions : [];
    if (questions.some(({ heading, options, choices, recommendation }) => {
      const question = [heading, ...options].join(' ');
      return choices.length >= (minChoices[slot] ?? 0) && matchesGroups(recommendation, recommended) &&
        matchesGroups(question, [groups[0], ...specific]) &&
        matchesGroups([question, ...supplemental].join(' '), groups);
    })) return [slot, 'asked'];
    if (provided.includes(slot)) return [slot, 'provided'];
    if (!mustAsk.includes(slot) && assumptions.some((line) => matchesGroups(line, [...signals, ...recommended]))) return [slot, 'defaulted'];
    issues.push(`${slot}: ${mustAsk.includes(slot) ? 'must be asked' : 'missing'}`);
    return [slot, 'missing'];
  }));
  return { pass: issues.length === 0, messageCount: messages.length, questionCount: questions.length, coverage, issues };
}

const normalized = (text) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Extract only the kickoff reply and any immediately following expansions of selected options. */
export function readClarifyReply(userWords) {
  if (typeof userWords !== 'string') return { reply: '', chosen: '' };
  const sections = userWords.split(/(?:^|\r?\n)(?:---[ \t]*\r?\n)?\[(clarify reply|options chosen|round \d+)\][ \t]*\r?\n/u);
  const kickoff = sections.findIndex((section, index) => index % 2 === 1 && section === 'clarify reply');
  if (kickoff === -1) return { reply: '', chosen: '' };
  return {
    reply: sections[kickoff + 1],
    chosen: sections[kickoff + 2] === 'options chosen' ? sections[kickoff + 3] : '',
  };
}

/** Answers are atomic {slot, quote, terms?, assumed?} rows. Terms are literal alternatives per group. */
export function scoreRequirements(requirements, answers) {
  const validShape = typeof requirements?.userWords === 'string' &&
    Array.isArray(requirements.requirements) && requirements.requirements.every((row) =>
      row && typeof row.id === 'string' && typeof row.text === 'string' && row.text.trim() &&
      (row.quote === undefined || typeof row.quote === 'string') &&
      (row.assumed === undefined || typeof row.assumed === 'boolean'));
  const issues = validShape ? lintRequirements(requirements) : ['invalid requirement contract shape'];
  if (validShape && requirements.frozen !== true) issues.push('frozen must be true');
  if (!Array.isArray(answers) || answers.length === 0) throw new TypeError('answers must contain at least one answer');
  const { reply, chosen } = readClarifyReply(validShape ? requirements.userWords : '');
  const quotedInKickoff = (text) => [reply, chosen].some((section) => section.includes(text));
  const trace = answers.map(({ slot, quote, terms = [[quote]], assumed = false }) => {
    if (!slot || typeof quote !== 'string' || !quote.trim() || !terms.length || terms.some((group) =>
      !Array.isArray(group) || !group.length || group.some((term) => typeof term !== 'string' || !normalized(term)))) {
      throw new TypeError('answers must have a slot, a non-empty quote and non-empty term groups');
    }
    const rows = validShape ? requirements.requirements : [];
    const candidates = quotedInKickoff(quote) ? rows.filter((row) => {
      return assumed
        ? row.assumed === true && ['genre', 'harness'].includes(row.source)
        : row.source === 'user' && row.assumed !== true && row.quote?.includes(quote) && quotedInKickoff(row.quote);
    }) : [];
    const textById = candidates.map(({ id, text }) => ({ id, text: normalized(text) }));
    const groupMatches = terms.map((group) => {
      const alternatives = group.map(normalized);
      return textById.filter(({ text }) => alternatives.some((term) => text.includes(term))).map(({ id }) => id);
    });
    const matchedIds = new Set(groupMatches.flat());
    const requirementIds = groupMatches.every((group) => group.length)
      ? candidates.filter(({ id }) => matchedIds.has(id)).map(({ id }) => id)
      : [];
    if (!requirementIds.length) issues.push(`${slot}: no matching requirement for ${JSON.stringify(quote)}`);
    return { slot, quote, requirementIds };
  });
  return { pass: issues.length === 0, trace, issues };
}
