import { ruleSourceProblems } from '../../skills/ga-domain/rule-sources.mjs';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { checkManifest } from './assets.mjs';
import { BLIND_REPORT, playableIdentity } from './blind.mjs';
import { catalogueProblems } from './art.mjs';
import { stylePackDigest, styleReview } from './styles.mjs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { declaredLocaleProblems, localeConfig, manifestOptionsProblems, portfolioLocaleProblems } from './presentation.mjs';
import { productionContract } from './production.mjs';
import { externalEvidenceDirectory, packageLayoutProblems, releaseEvidenceDirectory } from './package-layout.mjs';

const schema = JSON.parse(readFileSync(new URL('../../kits/schemas/registry.schema.json', import.meta.url)));
// Classification also used by the community verifier to distinguish machine and review evidence.
export const REVIEW_GATES = Object.freeze(['art', 'spec', 'blind', 'firstlook']);

export const PLAYER_CHECKS = Object.freeze([
  { id: 'plays', en: 'Opens and plays', zh: '打得开，也玩得起来',
    suites: ['launch', 'render', 'input', 'restart', 'coreLoop', 'i18n', 'feel'] },
  { id: 'clear', en: 'A newcomer knows what to do', zh: '新手知道怎么玩',
    suites: ['onboarding', 'readability', 'copy', 'firstlook', 'blind', 'ux', 'notext'] },
  { id: 'looks', en: 'Looks good in the chosen style', zh: '选定的风格好看',
    suites: ['assets', 'anim', 'art', 'world', 'life'] },
  { id: 'fair', en: 'Fun and fair', zh: '好玩，也公平',
    suites: ['outcome', 'difficulty', 'blind', 'dominance', 'coverage'] },
  { id: 'grounded', en: 'Real rules decide the outcome', zh: '结果由领域的真实规则决定', suites: ['groundTruth'] },
  { id: 'trainable', en: 'Replays reliably and agents can train', zh: '能稳定复现，智能体也能训练',
    suites: ['determinism', 'env', 'mastery'] },
]);

const simplifiedSuites = [...new Set([...PLAYER_CHECKS.flatMap(({ suites }) => suites), 'spec'])];
export const PORTFOLIO_SUITES = Object.freeze(['production']);

const CLAIMS_BY_SUITE = { groundTruth: 'knowledge', determinism: 'agents', env: 'agents', mastery: 'agents' };
const CANVAS_DOM_SUITES = new Set(['copy', 'readability', 'notext', 'ux', 'feel']);

function claimResult(manifest, suite, portfolio = false) {
  const claim = suite === 'coverage' ? manifest.claims?.agents === false ? 'agents'
    : !manifest.coverage?.content?.length ? 'knowledge' : undefined : CLAIMS_BY_SUITE[suite];
  if (!claim || manifest.claims?.[claim] !== false) return;
  return { status: portfolio ? 'FAIL' : 'NOT_APPLICABLE',
    summary: portfolio ? `portfolio requires claims.${claim} to be true` : 'opted out in ga.json claims',
    details: { claim } };
}

export function suiteApplicability(manifest, suite, { portfolio = false, root } = {}) {
  const claim = claimResult(manifest, suite, portfolio);
  if (claim) return claim;
  const skip = (summary) => ({ status: 'NOT_APPLICABLE', summary, details: {} });
  if (suite === 'production') {
    if (!portfolio) return skip('Production artifact checks require --profile portfolio');
    if (!productionContract(manifest, root)) return skip('Package declares no ga-production workflow or milestone contract');
  }
  if (suite === 'notext' && manifest.notext?.textDriven === true) {
    return skip('ga.json notext.textDriven declares that reading or entering text is part of play');
  }
  if (suite === 'world' && manifest.world?.layout === 'non-spatial') {
    return skip('ga.json world.layout declares play without a spatial scene or board');
  }
  if (manifest.presentation === 'canvas' && CANVAS_DOM_SUITES.has(suite)) {
    return skip(`Canvas-only presentation: ${suite} requires inspectable DOM controls or text`);
  }
}

export function verificationStatus(results) {
  const statuses = Object.values(results).map(({ status }) => status);
  if (statuses.includes('FAIL')) return 'FAIL';
  if (!statuses.every((status) => status === 'PASS' || status === 'NOT_APPLICABLE')) return 'NOT_RUN';
  return statuses.every((status) => status === 'NOT_APPLICABLE') ? 'NOT_APPLICABLE' : 'PASS';
}

export function verificationPlan(manifest, { portfolio = false } = {}) {
  const env = manifest.claims?.agents === false ? undefined : manifest.env;
  const witness = manifest.inputWitness !== undefined;
  const joint = env?.seats?.mode === 'simultaneous';
  const clock = env?.clock !== undefined;
  const structured = Object.values(env?.actionSpace ?? {}).some((action) => action?.params);
  const replay = env?.version === 2 || joint || structured || (env?.seats?.ids?.length ?? 1) > 1;
  const capabilities = [witness && 'live-input', replay && 'environment-replay', structured && 'structured-actions',
    joint && 'joint-actions', clock && 'fixed-clock'].filter(Boolean);
  const id = ['browser', ...capabilities].join('+');
  const names = portfolio ? [...simplifiedSuites, ...PORTFOLIO_SUITES] : [...simplifiedSuites];
  return {
    id, version: 2, capabilities, names,
    machineNames: names.filter((name) => !REVIEW_GATES.includes(name)),
    witnessIds: Array.isArray(manifest.inputWitness?.cases) ? manifest.inputWitness.cases.map((item) => item?.id) : [],
  };
}

export function evidenceSet(plan, buildDigest) {
  return { id: plan.id, version: plan.version, buildDigest };
}

export function pendingEvidence(plan, suites) {
  const pending = {};
  const has = (capability) => plan.capabilities.includes(capability);
  if (has('live-input') && suites.input?.status === 'PASS') {
    const witness = suites.input.details?.witness;
    if (witness?.version !== 2 || !Array.isArray(witness.records) || !plan.witnessIds.length
      || !plan.witnessIds.every((id) => witness.records?.some((record) =>
        record.id === id && record.status === 'PASS' && record.events?.length))) {
      pending.input = 'current live input evidence is missing';
    }
  }
  if (has('environment-replay') && suites.env?.status === 'PASS') {
    const proof = suites.env.details?.equivalence;
    if (!proof?.descriptor || proof.mismatchAt !== -1 || !proof.steps || !proof.continuedAfterRestore
      || (!proof.terminal && !proof.truncated) || (has('joint-actions') && !proof.joint)
      || (has('structured-actions') && !proof.structured) || (has('fixed-clock') && proof.clocked !== true)) {
      pending.env = 'current reset, step and snapshot-continuation evidence is incomplete';
    }
  }
  return pending;
}

export function evidenceSetProblems(plan, report, buildDigest) {
  const record = report?.evidenceSet;
  const problems = [];
  if (record?.id !== plan.id || record?.version !== plan.version || typeof buildDigest !== 'string'
        || record?.buildDigest !== buildDigest) {
    problems.push('verification: stale, incomplete or incompatible evidence set');
  }
  for (const [suite, reason] of Object.entries(pendingEvidence(plan, report?.suites ?? {}))) {
    problems.push(`verification: ${suite}: ${reason}`);
  }
  return problems;
}

export function playerCheckResults(suites) {
  return PLAYER_CHECKS.map(({ id, en, zh, suites: members }) => ({
    id, en, zh, status: verificationStatus(Object.fromEntries(members.map((name) =>
      [name, suites[name] ?? { status: 'NOT_RUN' }]))), suites: members,
  }));
}
const ASSET_LICENSES = new Set(schema.$defs.assetLicense.enum);
export const registryAssetLicense = (license) => ASSET_LICENSES.has(license);
const MiB = 1024 ** 2;
const MAX_PACKAGE = 256 * MiB;
const MAX_PLAYABLE = 128 * MiB;
const MAX_FILE = 64 * MiB;
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const result = (problems, extra) => ({ ok: problems.length === 0, problems, ...extra });

// The registry schema uses this subset of JSON Schema. File and report checks follow below.
function shape(value, rule, label) {
  if (rule.$ref) return shape(value, schema.$defs[rule.$ref.split('/').at(-1)], label);
  if (rule.oneOf) {
    const matches = rule.oneOf.filter((option) => !shape(value, option, label).length);
    return matches.length === 1 ? [] : [`${label}: invalid ${label.endsWith('.source') ? 'source declaration' : 'value'}`];
  }
  if (Object.hasOwn(rule, 'const') && value !== rule.const) return [`${label}: expected ${rule.const}`];
  if (rule.enum && !rule.enum.includes(value)) return [`${label}: unsupported value`];
  if (rule.type === 'string' && (typeof value !== 'string' ||
    (rule.maxLength && [...value].length > rule.maxLength) ||
    (rule.pattern && !new RegExp(rule.pattern, 'u').test(value)))) return [`${label}: invalid string`];
  if (rule.format === 'uri' && !https(value)) return [`${label}: expected a public HTTPS URL without credentials`];
  if (rule.type === 'array') {
    if (!Array.isArray(value) || value.length < rule.minItems) return [`${label}: invalid list`];
    const problems = value.flatMap((item, i) => shape(item, rule.items, `${label}[${i}]`));
    if (rule.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) {
      problems.push(`${label}: duplicate items`);
    }
    return problems;
  }
  if (rule.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [`${label}: expected object`];
    const problems = rule.required.filter((key) => !Object.hasOwn(value, key)).map((key) => `${label}.${key}: required`);
    if (rule.anyOf && !rule.anyOf.some(({ required }) => required.every((key) => Object.hasOwn(value, key)))) {
      problems.push(`${label}: domain is required`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (!Object.hasOwn(rule.properties, key)) problems.push(`${label}.${key}: unexpected field`);
      else problems.push(...shape(item, rule.properties[key], `${label}.${key}`));
    }
    return problems;
  }
  return [];
}

function https(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !url.includes('\\');
  } catch {
    return false;
  }
}

export function checkEntryShape(entry) {
  const problems = shape(entry, schema.$defs.game, 'entry');
  if (!problems.length) {
    if (entry.domain != null && entry.subject != null && entry.domain !== entry.subject) {
      problems.push('domain conflicts with its legacy alias');
    }
    for (const name of [entry.entry, entry.cover, entry.license.file]) {
      problems.push(...shape(name, schema.$defs.path, 'file path'));
    }
    if (entry.source.kind === 'standalone') {
      const { source_url: url } = entry.source;
      if (!https(url) || /[?#]/.test(url)) problems.push('source_url must be a public HTTPS Git URL without credentials, query or fragment');
    } else if (entry.source.path.split('/').some((part) => part.startsWith('.') || part === 'node_modules')) {
      problems.push('in-repo path must name a visible package directory');
    }
  }
  return result(problems);
}

export function contributorProblems(value) {
  return shape(value, schema.$defs.game.properties.contributors, 'contributors');
}

export function readRegistry(root, name = 'registry.json', { requireFile = false } = {}) {
  const file = path.join(root, name);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat && requireFile) throw new Error(`Registry file does not exist: ${file}`);
  if (!stat) return { version: 1, games: [] };
  if (!stat.isFile()) throw new Error(`${name} must be a regular file`);
  return json(file);
}

function duplicateListings(registry) {
  const problems = [];
  const ids = new Set();
  const paths = new Set();
  for (const entry of registry.games) {
    if (ids.has(entry.id)) problems.push(`duplicate game id: ${entry.id}`);
    ids.add(entry.id);
    if (entry.source.kind === 'in-repo') {
      if (paths.has(entry.source.path)) problems.push(`duplicate package path: ${entry.source.path}`);
      paths.add(entry.source.path);
    }
  }
  return problems;
}

export function registryShapeProblems(registry) {
  const problems = shape(registry, schema, 'registry');
  return problems.length ? problems : duplicateListings(registry);
}

function visiblePackagePath(relative, root) {
  if (typeof relative !== 'string' || !relative.split('/').every((part) =>
    part && !part.startsWith('.') && part !== 'node_modules' && !/[\\:\0]/.test(part))) {
    throw new Error('path must name a visible package directory relative to the registry');
  }
  return directoryPath(relative, root);
}

function directoryPath(relative, root) {
  let cursor = realpathSync(root);
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part);
    if (!lstatSync(cursor).isDirectory()) throw new Error(`${relative} must be a real directory`);
  }
  return cursor;
}

export function packagePath(entry, root) {
  if (entry.source.kind === 'in-repo') return visiblePackagePath(entry.source.path, root);
  if (typeof entry.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id)) throw new Error('invalid standalone id');
  const relative = `.ga-tmp/community-sources/${entry.id}`;
  try { return directoryPath(relative, root); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error(`standalone checkout missing at ${relative}. Stage the pinned source with verify-games.mjs fetch and pass --standalone-root.`);
  }
}

export function readCatalogConfig(root) {
  const file = path.join(root, 'gamehub', 'catalog.config.json');
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return { firstParty: [], featured: null };
  if (!stat.isFile()) throw new Error('gamehub/catalog.config.json must be a regular file');
  const config = json(file);
  const validId = (id) => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
  if (!Array.isArray(config?.firstParty) || !config.firstParty.every(validId) ||
      new Set(config.firstParty).size !== config.firstParty.length ||
      (config.featured != null && !validId(config.featured))) throw new Error('gamehub/catalog.config.json: invalid firstParty or featured game ID');
  return config;
}

export function packageInventory(root) {
  return inventory(root, true);
}

function inventory(root, communityBudget) {
  const files = new Map();
  let bytes = 0;
  let playableBytes = 0;
  function visit(dir, prefix = '') {
    for (const name of readdirSync(dir).sort()) {
      if (!prefix && name === '.git' && lstatSync(path.join(dir, name)).isDirectory()) continue;
      const relative = prefix + name;
      const file = path.join(dir, name);
      const stat = lstatSync(file);
      if (stat.isDirectory()) visit(file, relative + '/');
      else if (stat.isFile()) {
        if (communityBudget && stat.size > MAX_FILE) throw new Error(`${relative} exceeds the 64 MiB file budget`);
        bytes += stat.size;
        if (relative.startsWith('game/')) playableBytes += stat.size;
        if (communityBudget && (bytes > MAX_PACKAGE || playableBytes > MAX_PLAYABLE)) throw new Error('exceeds the 256 MiB package or 128 MiB playable budget');
        files.set(relative, file);
      } else throw new Error(`${relative} must be a regular file or directory`);
    }
  }
  if (!lstatSync(root).isDirectory()) throw new Error('package must be a real directory');
  visit(root);
  return { files, bytes, playableBytes };
}

// These names are reserved for ga pack outputs and storefront key art.
const storefrontMedia = /^store\/(?:play\.(?:gif|webp)|(?:play|pack)-sheet\.jpg|cover-(?:16x9|3x4)\.(?:en|zh-CN)\.(?:png|webp)|hub-cover\.(?:en|zh-CN)\.webp|keyart-(?:16x9|3x4)\.(?:png|webp|jpg))$/;

// Hash stable inputs, excluding generated QA and storefront outputs.
export function packageDigest(root, { files } = packageInventory(root), fingerprints) {
  const hash = createHash('sha256');
  for (const relative of [...files.keys()].sort()) {
    if (storefrontMedia.test(relative) || relative === 'store/pack-report.json' ||
        relative === 'qa/verification.json' || /^qa\/(shots|video|subsets|sessions)\//.test(relative)) continue;
    const content = readFileSync(files.get(relative));
    hash.update(JSON.stringify([relative, content.length]) + '\n').update(content);
    fingerprints?.set(relative, createHash('sha256').update(content).digest('hex'));
  }
  return `sha256:${hash.digest('hex')}`;
}

// Local verification records identity without applying the community registry's upload limits.
export function verificationDigest(root, fingerprints) {
  return packageDigest(root, inventory(root, false), fingerprints);
}

export function detachedEvidenceDigest(root, fingerprints) {
  const files = exists(root) ? inventory(root, false).files : new Map();
  return packageDigest(root, { files }, fingerprints);
}

const exists = (file) => Boolean(lstatSync(file, { throwIfNoEntry: false }));

function requiredFile(files, relative) {
  if (!files.has(relative)) throw new Error(`missing ${relative}`);
  return files.get(relative);
}

export function checkAssetLicenses(root, manifest, { files } = packageInventory(root)) {
  const { problems } = checkManifest({ manifest, path: (...parts) => path.join(root, ...parts) });
  const ledger = files.get('game/assets/manifest.json');
  const assets = ledger ? json(ledger).assets : [];
  if (!Array.isArray(assets)) return [...problems, 'asset manifest requires an assets array'];
  const listed = new Set();
  for (const row of assets) {
    const name = row.path;
    const file = `game/assets/${name}`;
    if (shape(name, schema.$defs.path, 'asset path').length || !files.has(file) || listed.has(file)) {
      problems.push(`invalid or duplicate asset path: ${name}`);
    }
    listed.add(file);
    if (row.source?.kind === 'owner-authorized' && row.source.scope !== 'public') {
      problems.push(`${file}: private owner-authorized assets cannot be distributed`);
    }
    if (!registryAssetLicense(row.source?.license)) problems.push(`${file}: community submissions need an approved SPDX asset licence`);
    if (/^CC-BY/.test(row.source?.license || '') && (!row.source.author || !row.source.url)) {
      problems.push(`${file}: CC attribution requires author and source URL`);
    }
  }
  for (const file of files.keys()) {
    if ((file.startsWith('game/assets/') && file !== 'game/assets/manifest.json') ||
      (/^game\//.test(file) && /\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp[34]|aac|flac|m4a|wav|ogg|opus|webm|woff2?|ttf|otf|glb|gltf|obj|ktx2?)$/i.test(file))) {
      if (!listed.has(file)) problems.push(`${file}: move file assets into game/assets/ and list each file in the manifest`);
    }
  }
  return problems;
}

const ART_REVIEW_PROBLEM = /^(no independent art review \(qa\/art-review\.json\)$|the art review must come from someone other than the builder$|the art review read round \d+, the latest is \d+$|independent art review verdict: )/;
export function machinePortions(suites, requirements) {
  const art = suites?.art?.details;
  const spec = suites?.spec?.details?.rows;
  const artPass = art?.live?.status === 'PASS' && art?.shots?.status === 'PASS' &&
    (!art.style || art.style.status === 'PASS') &&
    Array.isArray(art?.record?.details?.problems) && art.record.details.problems.every((problem) => ART_REVIEW_PROBLEM.test(problem));
  const contract = requirements.requirements;
  const stateChecks = Array.isArray(contract) ? contract.filter((row) => row?.check?.kind === 'state') : [];
  const specPass = Array.isArray(contract) && Array.isArray(spec) && spec.length === contract.length &&
    stateChecks.every((check) => spec.some((row) => row.id === check.id && row.kind === 'state' && row.status === 'built'));
  return { art: artPass ? 'PASS' : 'FAIL', spec: specPass ? 'PASS' : 'FAIL' };
}
export function portfolioGateProblems(manifest, plan, suites, community, level, root) {
  const gates = level === 'reviewed' ? plan.names : plan.machineNames;
  const problems = [];
  for (const gate of gates) {
    const verdict = suites?.[gate];
    const exempt = suiteApplicability(manifest, gate, { portfolio: true, root })?.status === 'NOT_APPLICABLE'
      || (gate === 'dominance' && manifest.balance?.strategy === 'scripted' && verdict?.details?.episodes > 0);
    if (!(verdict?.status === 'PASS' ||
          (verdict?.status === 'NOT_APPLICABLE' && exempt && typeof verdict.summary === 'string' && verdict.summary.trim()))) {
      problems.push(`verification: ${gate} did not pass`);
    }
  }
  if (community?.art !== 'PASS' || community?.spec !== 'PASS') {
    problems.push('verification: the machine checks inside art and spec did not pass');
  }
  return problems;
}

export function verificationProblems(entry, report, buildDigest, plan = verificationPlan({}, { portfolio: true }), manifest = {}, root) {
  const problems = [];
  if (report?.version !== 1 || report.game !== entry.id || report.gameVersion !== entry.version ||
    !Number.isFinite(Date.parse(report.at)) || report.digest !== entry.digest || report.status !== 'PASS' || report.infrastructureError) {
    problems.push('verification report must be a passing ga report for this game, version and package digest');
  }
  if (report?.scope !== 'full' || !['auto', 'reviewed'].includes(report.level) ||
    (entry.verification.level === 'reviewed' && report.level !== 'reviewed')) {
    problems.push(`verification: run ga verify <dir> --profile portfolio --level ${entry.verification.level}`);
  }
  if (report?.profile !== 'portfolio') {
    problems.push('verification: catalogue submissions require ga verify <dir> --profile portfolio');
  }
  problems.push(...portfolioGateProblems(manifest, plan, report?.suites, report?.community, entry.verification.level, root));
  if (buildDigest !== undefined && report?.buildDigest !== buildDigest) {
    problems.push('verification: stale or missing playable buildDigest');
  }
  return [...problems, ...evidenceSetProblems(plan, report, buildDigest)];
}

function acceptanceProblems(files, buildDigest) {
  const label = 'qa/acceptance.json';
  const file = files.get(label);
  if (!file) return [`${label}: missing play-first acceptance decision`];
  let decision;
  try { decision = json(file); }
  catch { return [`${label}: cannot read play-first acceptance decision`]; }
  if (decision?.version !== 1) return [`${label}: expected a version 1 play-first acceptance decision`];
  if (decision.buildDigest !== buildDigest) return [`${label}: stale or missing playable buildDigest`];

  const problems = [];
  for (const grade of ['stability', 'playability', 'visuals', 'interactionFeedback']) {
    const value = decision.grades?.[grade];
    if (value === 'C' || value === 'D') problems.push(`${label}: ${grade} grade ${value} is below B`);
    else if (!['S', 'A', 'B'].includes(value)) problems.push(`${label}: ${grade} grade is missing, pending or invalid`);
  }
  for (const [record, person, name] of [
    ['visualReview', 'reviewer', 'visual review'],
    ['ownerAcceptance', 'owner', 'owner acceptance'],
  ]) {
    const approval = decision[record];
    if (approval?.verdict !== 'pass') problems.push(`${label}: ${name} requires a passing verdict`);
    else if (typeof approval[person] !== 'string' || !approval[person].trim()) {
      problems.push(`${label}: ${name} requires a named ${person}`);
    }
  }
  return problems;
}

function reviewProblems(entry, files, evidence, buildDigest) {
  const read = (name) => json(requiredFile(evidence, `qa/${name}.json`));
  const spec = read('review');
  const art = read('art-review');
  const blind = json(requiredFile(evidence, BLIND_REPORT));
  const maintainer = read('maintainer-review');
  const requirementFile = json(requiredFile(files, 'requirements.json'));
  const reviewable = requirementFile.requirements.filter(({ check }) => check.kind !== 'state');
  const problems = [];
  if (typeof spec.builder !== 'string' || !spec.builder.trim() || art.builder !== spec.builder) {
    problems.push('review and art-review must identify the same builder session');
  }
  const sessions = [spec.builder, spec.reviewer, art.reviewer, blind.player];
  if (sessions.some((name) => typeof name !== 'string' || !name.trim()) ||
    new Set(sessions.map((name) => String(name).trim().toLowerCase())).size !== sessions.length) {
    problems.push('review, art review and blind play must identify separate sessions outside the builder session');
  }
  if (!Array.isArray(spec.verdicts) || reviewable.some(({ id }) => !spec.verdicts.some((verdict) =>
    verdict.id === id && verdict.status === 'built' && (evidence.has(verdict.evidence) || files.has(verdict.evidence))))) {
    problems.push('reviewed requires an evidenced built verdict for every visual and play requirement');
  }
  if (art.verdict !== 'pass' || blind.isolated !== true || blind.reachedEnding !== true ||
    blind.pack?.game !== entry.id || blind.pack.version !== entry.version ||
    !Array.isArray(blind.issues) || blind.issues.some((issue) => ['P0', 'P1'].includes(issue.severity))) {
    problems.push('reviewed requires a passing art review and blind pack play with an ending and no P0/P1');
  }
  if (maintainer.verdict !== 'pass' || typeof maintainer.maintainer !== 'string' || !maintainer.maintainer.trim() ||
    !Number.isFinite(Date.parse(maintainer.at)) || maintainer.game !== entry.id || maintainer.version !== entry.version) {
    problems.push('reviewed requires a maintainer approval for this game and version');
  }
  for (const [file, review] of [['review', spec], ['art-review', art]]) {
    if (review.session?.buildDigest !== undefined && review.session.buildDigest !== buildDigest) {
      problems.push(`qa/${file}.json: stale playable buildDigest`);
    }
  }
  if (blind.pack?.digest !== buildDigest) problems.push(BLIND_REPORT + ': stale or missing playable build digest');
  return problems;
}

function registryPeers(entries, root, standaloneRoot) {
  const peers = [];
  for (const entry of entries) {
    if (!checkEntryShape(entry).ok) continue;
    try {
      const dir = packagePath(entry, entry.source.kind === 'standalone' ? standaloneRoot : root);
      const file = path.join(dir, 'ga.json');
      if (!lstatSync(file).isFile()) continue;
      const manifest = json(file);
      if (manifest?.id === entry.id) peers.push({ dir, manifest, name: entry.id });
    } catch {
      // The entry's own check reports missing packages and unreadable manifests.
    }
  }
  return peers;
}

export function cataloguePeers(entries, root, standaloneRoot = root) {
  const peers = registryPeers(entries, root, standaloneRoot);
  const registered = new Set(entries.map(({ id }) => id));
  for (const id of readCatalogConfig(root).firstParty) {
    if (registered.has(id)) continue;
    try {
      const dir = visiblePackagePath(`games/${id}`, root);
      const file = path.join(dir, 'ga.json');
      if (!lstatSync(file).isFile()) continue;
      const manifest = json(file);
      if (manifest.id === id) peers.push({ dir, manifest, name: id });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return peers;
}

export function portfolioPeers(pkg, standaloneRoot) {
  const parent = path.dirname(pkg.root);
  for (let root = pkg.root; ; root = path.dirname(root)) {
    const hasRegistry = lstatSync(path.join(root, 'registry.json'), { throwIfNoEntry: false });
    if (hasRegistry || parent === path.join(root, 'games')) {
      const registry = readRegistry(root);
      const problems = registryShapeProblems(registry);
      if (problems.length) throw new Error(`registry.json: ${problems.join('; ')}`);
      return cataloguePeers(registry.games, root, standaloneRoot).filter(({ dir, name }) =>
        dir !== pkg.root && name !== pkg.manifest.id);
    }
    if (root === path.dirname(root)) return [];
  }
}

export function checkEntry(entry, root, { standaloneRoot = root, registry, peers,
  evidenceRoot = path.join(root, '.ga-tmp', 'release-evidence') } = {}) {
  const checked = checkEntryShape(entry);
  if (!checked.ok) return checked;
  const problems = [];
  try {
    const dir = packagePath(entry, entry.source.kind === 'standalone' ? standaloneRoot : root);
    const inventory = packageInventory(dir);
    const { files } = inventory;
    if (entry.source.kind === 'standalone') {
      const pin = json(path.join(dir, '..', `${entry.id}.pin.json`));
      if (pin.source_url !== entry.source.source_url || pin.commit !== entry.source.commit) throw new Error('standalone checkout does not match the registry pin');
    }
    const manifest = json(requiredFile(files, 'ga.json'));
    const processPaths = packageLayoutProblems(dir, manifest);
    if (processPaths.length) {
      problems.push(...processPaths.map((file) => `${file}: process path; move it outside the game package`));
    }
    if (files.has('requirements.json')) {
      const contract = json(files.get('requirements.json'));
      problems.push(...ruleSourceProblems(contract, { publicRelease: true }));
    }
    problems.push(...manifestOptionsProblems(manifest), ...declaredLocaleProblems(manifest.i18n),
      ...portfolioLocaleProblems(localeConfig(dir, manifest)));
    for (const claim of ['knowledge', 'agents']) {
      if (manifest.claims?.[claim] === false) problems.push(`catalogue requires claims.${claim} to be true`);
    }
    if (!peers) {
      const current = registry ?? readRegistry(root);
      const invalid = registryShapeProblems(current);
      if (invalid.length) problems.push(...invalid);
      peers = invalid.length ? [] : cataloguePeers(current.games, root, standaloneRoot);
    }
    problems.push(...catalogueProblems(dir, manifest, peers.filter((peer) =>
      peer.dir !== dir && peer.name !== entry.id)));
    for (const key of ['id', 'title', 'version', 'entry', 'cover']) {
      if (entry[key] !== manifest[key]) problems.push(`${key} differs from ga.json`);
    }
    if (manifest.genre !== undefined && !isDeepStrictEqual(entry.genre, manifest.genre)) {
      problems.push('genre differs from ga.json');
    }
    if (manifest.engine != null && entry.engine !== manifest.engine) problems.push('engine differs from ga.json');
    const domain = manifest.domain ?? manifest.subject;
    if (manifest.domain != null && manifest.subject != null && manifest.domain !== manifest.subject) {
      problems.push('ga.json domain conflicts with its legacy alias');
    }
    if (domain != null && (entry.domain ?? entry.subject) !== domain) problems.push('domain differs from ga.json');
    requiredFile(files, entry.entry);
    requiredFile(files, entry.cover);
    if (!statSync(requiredFile(files, entry.license.file)).size) problems.push('code licence file is empty');
    problems.push(...checkAssetLicenses(dir, manifest, inventory));
    const ids = manifest.env?.capabilities?.map((item) => item.id);
    if (!ids?.length || new Set(ids).size !== ids.length ||
      JSON.stringify([...ids].sort()) !== JSON.stringify([...entry.capabilities].sort())) {
      problems.push('capabilities must match ga.json env.capabilities');
    }
    if (packageDigest(dir, inventory) !== entry.digest) problems.push('package digest mismatch');
    const buildDigest = playableIdentity(dir, manifest).digest;
    const evidenceDir = externalEvidenceDirectory(dir, releaseEvidenceDirectory(evidenceRoot, entry.id));
    const evidence = exists(evidenceDir) ? packageInventory(evidenceDir).files : new Map();
    const file = evidence.get(entry.verification.report);
    if (!file) throw new Error(`missing ${entry.verification.report} in ${evidenceDir}; run ga verify with --evidence-dir ${evidenceDir}`);
    const report = json(file);
    if (report.evidenceDigest !== packageDigest(evidenceDir, { files: evidence })) {
      problems.push('verification: detached evidence changed since verification');
    }
    problems.push(...verificationProblems(entry, report, buildDigest, verificationPlan(manifest, { portfolio: true }), manifest, dir));
    problems.push(...acceptanceProblems(evidence, buildDigest));
    const pack = manifest.style?.pack;
    if (pack || files.has('game/style-pack/entry.css')) {
      const diagnostics = (report.suites?.art ?? report.hybridSuites?.art)?.details;
      const styleRoot = fileURLToPath(new URL('../../../', import.meta.url));
      const packDigest = pack && stylePackDigest(styleRoot, pack);
      if (!pack || diagnostics?.style?.status !== 'PASS' || diagnostics.style.details?.pack !== pack ||
          diagnostics.style.details?.packDigest !== packDigest ||
          diagnostics?.styleReview?.status !== 'PASS' || styleReview(styleRoot, pack).status !== 'PASS') {
        problems.push('verification: selected style pack needs pack conformance and visual-reviewer art approval');
      }
      if (pack && entry.verification.level === 'reviewed') {
        const { status, details } = diagnostics?.visual ?? {};
        const plan = requiredFile(evidence, 'qa/visual-judge.json');
        const planDigest = createHash('sha256').update(readFileSync(plan)).digest('hex');
        if (status !== 'PASS' || details?.buildDigest !== buildDigest || details?.packId !== pack ||
            details?.packDigest !== packDigest || details?.planDigest !== planDigest) {
          problems.push('reviewed release requires current visual comparison evidence in the art result');
        }
      }
    }
    if (entry.verification.level === 'reviewed') problems.push(...reviewProblems(entry, files, evidence, buildDigest));
  } catch (error) {
    problems.push(error.message);
  }
  return result(problems);
}

export function checkPreviewEntry(entry, root) {
  try {
    if (entry?.preview !== true || typeof entry.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id)) {
      throw new Error('preview and id must identify a local preview');
    }
    const directory = visiblePackagePath(entry.path, root);
    const file = (relative) => {
      if (typeof relative !== 'string' || !relative.split('/').every((part) =>
        part && !part.startsWith('.') && !/[\\:\0]/.test(part))) throw new Error('invalid relative file path');
      const parent = path.posix.dirname(relative);
      const dir = parent === '.' ? directory : visiblePackagePath(parent, directory);
      const target = path.join(dir, path.posix.basename(relative));
      if (!lstatSync(target).isFile()) throw new Error(`${relative} must be a regular file`);
      return target;
    };
    const manifest = json(file('ga.json'));
    for (const key of ['id', 'title', 'version', 'entry', 'cover']) {
      if ((entry[key] ?? null) !== (manifest[key] ?? null)) throw new Error(`${key} differs from ga.json`);
    }
    if (!/^game\/[a-zA-Z0-9._/-]+\.html$/.test(entry.entry)) throw new Error('entry must be an HTML file inside game/');
    file(entry.entry);
    if (entry.cover != null) {
      if (!/^game\/assets\/.+\.(webp|png|jpe?g|avif)$/.test(entry.cover)) throw new Error('cover must be an image inside game/assets/');
      file(entry.cover);
    }
    return result([], { directory, manifest });
  } catch (error) {
    return result([error.message]);
  }
}

export function registryAdmission(root, { standaloneRoot = root, name = 'registry.json', preview = false, registry, evidenceRoot, requireFile = false } = {}) {
  const problems = [];
  const accepted = [];
  try {
    if (!statSync(root).isDirectory()) throw new Error(`${root} must be a directory`);
    registry ??= readRegistry(root, name, { requireFile });
  } catch (error) {
    return result([`${name}: ${error.message}`], { accepted, entries: [], count: 0, unreadable: true });
  }
  const entries = Array.isArray(registry?.games) ? registry.games : [];
  if (preview) {
    if (registry?.version !== 1 || !Array.isArray(registry.games)) problems.push(`${name}: expected version 1 and a games array`);
  } else {
    problems.push(...registryShapeProblems(registry));
  }
  // A malformed community catalogue is rejected as a whole. Reserve its identifiers
  // even on failure so a rejected entry cannot reappear by another route.
  if (problems.length) return result(problems, { accepted, entries, count: entries.length });
  let peers;
  try { peers = preview ? [] : cataloguePeers(entries, root, standaloneRoot); }
  catch (error) { return result([error.message], { accepted, entries, count: entries.length }); }
  for (const entry of entries) {
    const checked = preview ? checkPreviewEntry(entry, root) : checkEntry(entry, root, { standaloneRoot, peers, evidenceRoot });
    if (preview && entries.filter((row) => row?.id === entry?.id).length > 1) {
      checked.problems.push('duplicate game id');
    }
    if (checked.problems.length) problems.push(...checked.problems.map((problem) => `${entry?.id ?? name}: ${problem}`));
    else accepted.push({ entry, directory: checked.directory ?? packagePath(entry, entry.source.kind === 'standalone' ? standaloneRoot : root),
      manifest: checked.manifest });
  }
  return result(problems, { accepted, entries, count: entries.length });
}

export function checkRegistry(root, options) {
  const { accepted, entries, unreadable, ...verdict } = registryAdmission(root, options);
  return verdict;
}
