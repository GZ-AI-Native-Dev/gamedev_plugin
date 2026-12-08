// Shared by the CLI and the GameHub mods section: no Node imports.
export const LOCALES = ['zh-CN', 'en'];
const MAX_TOPIC_CANDIDATES = 3;

const clean = (value) => String(value ?? '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
const cjk = /[㐀-鿿]/;

function hit(text, term) {
  const needle = clean(term);
  if (!needle || !text) return false;
  if (text.includes(needle)) return true;
  // A short query such as "logic" or "电路" may sit inside a longer catalogue term.
  const minimum = cjk.test(text) ? 2 : 4;
  return text.length >= minimum && needle.includes(text);
}

/** Checks a mod request. Returns a list of problems; empty means valid. */
export function requestProblems(request, catalog) {
  const problems = [];
  if (!request || typeof request !== 'object' || Array.isArray(request)) return ['request must be a JSON object'];
  if (request.schemaVersion !== 1) problems.push('schemaVersion must be 1');
  if (!['topic', 'game'].includes(request.entry)) problems.push('entry must be "topic" or "game"');
  if (!LOCALES.includes(request.locale)) problems.push(`locale must be one of ${LOCALES.join(', ')}`);
  const ids = new Set(catalog.hosts.map((host) => host.gameId));
  if (request.entry === 'topic' && !clean(request.topic)) problems.push('a topic request needs a nonempty topic');
  if (request.entry === 'game' && !ids.has(request.gameId)) problems.push(`gameId must be one of ${[...ids].join(', ')}`);
  if (request.gameId !== undefined && !ids.has(request.gameId)) problems.push(`unknown gameId "${request.gameId}"`);
  if (request.ownedGames !== undefined && (!Array.isArray(request.ownedGames) || request.ownedGames.some((id) => !ids.has(id)))) {
    problems.push('ownedGames must list known game IDs');
  }
  if (request.minutes !== undefined && !(Number.isInteger(request.minutes) && request.minutes > 0)) problems.push('minutes must be a positive integer');
  if (request.templateId !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(request.templateId))) {
    problems.push('templateId must be a template ID, not a path');
  }
  for (const key of ['topic', 'notes', 'edition', 'gameVersion', 'platform']) {
    if (request[key] !== undefined && typeof request[key] !== 'string') problems.push(`${key} must be a string`);
  }
  return problems;
}

// Every distinct matching term counts, weighted by field, so a request that names the
// specific confusion ("add vans or add bays") outranks one that only shares the broad topic.
function relevance(template, text) {
  if (!text) return { score: 0, why: null };
  let score = 0;
  let why = null;
  const seen = new Set();
  for (const [weight, field] of [[3, 'objectiveTags'], [2, 'aliases'], [1, 'actions']]) {
    for (const locale of LOCALES) {
      for (const term of (template[field]?.[locale] ?? []).filter((value) => hit(text, value))) {
        if (seen.has(term)) continue;
        seen.add(term);
        score += weight;
        why ??= { field, term };
      }
    }
  }
  return { score, why };
}

function release(catalog, template, request, host) {
  return catalog.releases.find((row) => row.templateId === template.id && row.gameId === template.gameId
    && (!request.edition || request.edition === host.edition)
    && (!request.gameVersion || request.gameVersion === row.target.gameVersion)
    && row.locales.includes(request.locale)) ?? null;
}

/**
 * Ranks playable plans for a request.
 * @param {object} request A valid learn request.
 * @param {object} catalog {hosts, templates, releases}.
 * @returns {{candidates: object[], reason: string|null, nextAction: string}}
 */
export function match(request, catalog) {
  const hosts = new Map(catalog.hosts.map((host) => [host.gameId, host]));
  const text = clean([request.topic, request.notes].filter(Boolean).join(' '));
  const owned = new Set(request.ownedGames ?? []);
  if (request.gameId && owned.size && !owned.has(request.gameId)) {
    return { candidates: [], reason: 'game-not-owned', nextAction: 'choose-owned-game' };
  }
  const host = request.gameId ? hosts.get(request.gameId) : null;
  if (host && request.edition && request.edition !== host.edition) {
    return { candidates: [], reason: 'edition-unsupported', nextAction: 'change-edition' };
  }
  const rows = catalog.templates
    .filter((template) => !request.gameId || template.gameId === request.gameId)
    .map((template) => {
      const target = hosts.get(template.gameId);
      const { score, why } = relevance(template, text);
      const found = release(catalog, template, request, target);
      const canGenerate = template.stage !== 'planned' && Boolean(target.adapter);
      const untestedVersion = Boolean(request.gameVersion && target.target && request.gameVersion !== target.target.gameVersion);
      return {
        gameId: template.gameId, edition: template.edition, templateId: template.id, releaseId: found?.id ?? null,
        stage: template.stage, score, matched: why, owned: owned.has(template.gameId),
        canGenerate, canDownload: Boolean(found), untestedVersion,
        title: template.card[request.locale].title,
        action: template.actions[request.locale][0],
        feedback: template.card[request.locale].feedback,
      };
    })
    .filter((row) => request.entry === 'game' || row.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.owned) - Number(a.owned) || Number(b.canDownload) - Number(a.canDownload)
      || Number(b.canGenerate) - Number(a.canGenerate) || a.templateId.localeCompare(b.templateId));
  const candidates = request.entry === 'topic' ? rows.slice(0, MAX_TOPIC_CANDIDATES) : rows;
  for (const row of candidates) {
    row.reason = row.canDownload ? 'verified-release' : row.canGenerate ? 'agent-can-generate' : 'planned';
  }
  if (!candidates.length) return { candidates, reason: 'no-match', nextAction: 'ask-agent' };
  const covered = !text || candidates.some((row) => row.score > 0);
  if (!covered) return { candidates, reason: 'topic-not-covered', nextAction: 'ask-agent' };
  const best = candidates[0];
  return { candidates, reason: null, nextAction: best.canDownload ? 'download' : best.canGenerate ? 'generate' : 'save-request' };
}
