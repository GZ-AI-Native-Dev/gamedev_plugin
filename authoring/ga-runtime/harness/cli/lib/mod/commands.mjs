import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { UsageError } from '../runtime.mjs';
import { buildCatalog, loadTemplate, readHosts } from './catalog.mjs';
import { match, requestProblems } from './match.mjs';
import { hostCheckStatus, hostCheckTemplate } from './verify.mjs';
import { ADAPTERS } from './adapters/index.mjs';
import { installGuide } from './install.mjs';
import { detect, openBase, readTree, treeDigest } from './remix.mjs';

const FIXED_TIME = new Date('2026-01-01T00:00:00Z');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const writeJson = (file, value) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); };

function readJson(file, label = path.basename(file)) {
  if (!existsSync(file)) throw new UsageError(`${label} not found at ${file}`);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (error) { throw new UsageError(`${label} is not valid JSON: ${error.message}`); }
}

/** Checks a value against a template parameter spec. */
export function paramProblems(spec, value, where = 'parameters') {
  const problems = [];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [`${where} must be an object`];
  for (const key of Object.keys(value)) if (!Object.hasOwn(spec, key)) problems.push(`${where}.${key} is not a template parameter`);
  for (const [key, rule] of Object.entries(spec)) {
    const at = `${where}.${key}`;
    const v = value[key];
    if (v === undefined) { problems.push(`${at} is required`); continue; }
    if (rule.type === 'integer' && !(Number.isInteger(v) && v >= rule.min && v <= rule.max)) problems.push(`${at} must be an integer from ${rule.min} to ${rule.max}`);
    if (rule.type === 'enum' && !rule.values.includes(v)) problems.push(`${at} must be one of ${rule.values.join(', ')}`);
    if (rule.type === 'string' && !(typeof v === 'string' && new RegExp(rule.pattern).test(v))) problems.push(`${at} must match ${rule.pattern}`);
    if (rule.type === 'array') {
      if (!Array.isArray(v) || v.length < rule.minItems || v.length > rule.maxItems) problems.push(`${at} must list ${rule.minItems} to ${rule.maxItems} items`);
      else v.forEach((item, i) => problems.push(...paramProblems(rule.items, item, `${at}[${i}]`)));
    }
  }
  return problems;
}

// Item fields a template may leave optional when another field determines them.
const optionalItemKeys = { 'redstone-gate': ['inputs', 'truth', 'output'] };
function templateParamProblems(loaded, params) {
  const spec = structuredClone(loaded.template.parameters);
  const optional = optionalItemKeys[loaded.template.id] ?? [];
  const relaxed = structuredClone(params);
  if (optional.length && Array.isArray(relaxed?.rounds)) {
    // Fill optional keys with a valid placeholder for the generic check; the template check decides.
    relaxed.rounds = relaxed.rounds.map((round) => ({ inputs: 2, truth: '0001', output: 'door', ...round }));
  }
  const problems = paramProblems(spec, relaxed);
  return problems.length ? problems : loaded.module.checkParams?.(params) ?? [];
}

function knowledgeProblems(knowledge) {
  const problems = [];
  if (knowledge?.version !== 1) problems.push('design/knowledge.json version must be 1');
  if (!String(knowledge?.goal ?? '').trim()) problems.push('design/knowledge.json needs a goal');
  if (!Array.isArray(knowledge?.rules) || !knowledge.rules.length) return [...problems, 'design/knowledge.json needs rules'];
  for (const rule of knowledge.rules) {
    for (const key of ['id', 'statement', 'kind', 'boundary', 'misconception']) if (!String(rule[key] ?? '').trim()) problems.push(`rule ${rule.id ?? '?'} needs ${key}`);
    if (!rule.source && !(rule.sourceId && rule.section)) problems.push(`rule ${rule.id} needs a source`);
  }
  return problems;
}

const PLAN_KEYS = ['schemaVersion', 'id', 'gameId', 'edition', 'templateId', 'locale', 'title', 'objective', 'firstAction', 'success', 'replay', 'bindings', 'target'];

/** Reads and checks a workspace. Throws UsageError for a missing workspace. */
export async function readWorkspace(dir) {
  const root = path.resolve(dir);
  const request = readJson(path.join(root, 'request.json'));
  const plan = readJson(path.join(root, 'plan.json'));
  const params = readJson(path.join(root, 'parameters.json'));
  const knowledge = readJson(path.join(root, 'design', 'knowledge.json'), 'design/knowledge.json');
  const hosts = readHosts();
  const problems = requestProblems(request, { hosts }).map((p) => `request.json: ${p}`);
  for (const key of PLAN_KEYS) if (plan[key] === undefined || plan[key] === '') problems.push(`plan.json: ${key} is required`);
  if (plan.id && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plan.id)) problems.push('plan.json: id must be a slug');
  const host = hosts.find((row) => row.gameId === plan.gameId && row.edition === plan.edition);
  if (!host) problems.push(`plan.json: no host ${plan.gameId}/${plan.edition}`);
  else if (!ADAPTERS[host.adapter]) problems.push(`plan.json: ${plan.gameId}/${plan.edition} has no adapter yet`);
  const loaded = plan.templateId && /^[a-z0-9-]+$/.test(plan.templateId) ? await loadTemplate(plan.templateId) : null;
  if (!loaded) problems.push(`plan.json: unknown template "${plan.templateId}"`);
  else {
    if (loaded.template.gameId !== plan.gameId || loaded.template.edition !== plan.edition) problems.push('plan.json: template does not belong to this host');
    problems.push(...templateParamProblems(loaded, params).map((p) => `parameters.json: ${p}`));
  }
  if (host?.target && JSON.stringify(plan.target) !== JSON.stringify(host.target)) problems.push(`plan.json: target must be the tested combination ${JSON.stringify(host.target)}`);
  problems.push(...knowledgeProblems(knowledge));
  const ruleIds = new Set((knowledge.rules ?? []).map((rule) => rule.id));
  if (!Array.isArray(plan.bindings) || !plan.bindings.length) problems.push('plan.json: bindings must not be empty');
  for (const [i, binding] of (plan.bindings ?? []).entries()) {
    for (const key of ['ruleId', 'action', 'stateChange', 'feedback', 'counterexample']) if (!String(binding[key] ?? '').trim()) problems.push(`plan.json: bindings[${i}].${key} is required`);
    if (binding.ruleId && !ruleIds.has(binding.ruleId)) problems.push(`plan.json: bindings[${i}] cites unknown rule ${binding.ruleId}`);
  }
  if (request.locale && plan.locale && request.locale !== plan.locale) problems.push('plan.json: locale differs from request.json');
  let base = null;
  if (plan.remix !== undefined) {
    const baseDir = path.join(root, 'base');
    if (!existsSync(baseDir)) problems.push('plan.json: remix needs the base mod in base/');
    else {
      base = readTree(baseDir);
      const found = detect(base, plan.remix?.baseName ?? '');
      if (found?.adapter !== host?.adapter) problems.push(`base/: the mod is not for ${plan.gameId}/${plan.edition}`);
      if (!plan.remix?.baseName || plan.remix.baseName !== found?.baseName) problems.push('plan.json: remix.baseName does not match base/');
      if (plan.remix?.sha256 !== treeDigest(base)) problems.push('base/ changed since ga mod remix; run it again');
    }
  }
  return { root, request, plan, params, knowledge, host, loaded, base, problems };
}

export async function modInit(requestFile, dir, args, base = null) {
  const request = readJson(path.resolve(requestFile), 'request');
  const hosts = readHosts();
  const problems = requestProblems(request, { hosts });
  if (problems.length) throw new UsageError(`request: ${problems.join('; ')}`);
  const { catalog } = buildCatalog();
  const baseHost = base && hosts.find((row) => row.adapter === base.adapter);
  if (baseHost && request.gameId && request.gameId !== baseHost.gameId) throw new UsageError(`the request is for ${request.gameId}, but the mod is for ${baseHost.gameId}`);
  const fits = (id) => !baseHost || catalog.templates.some((row) => row.id === id && row.gameId === baseHost.gameId && row.edition === baseHost.edition);
  const templateId = args.template ?? request.templateId ?? match(request, catalog).candidates.find((row) => row.canGenerate && fits(row.templateId))?.templateId
    ?? (baseHost && catalog.templates.find((row) => fits(row.id))?.id);
  if (!templateId) throw new UsageError('No generator fits this request. Pass --template <id> or narrow the topic.');
  const loaded = await loadTemplate(templateId);
  if (!loaded) throw new UsageError(`unknown template "${templateId}"`);
  const root = path.resolve(dir);
  if (existsSync(root) && readdirSync(root).length) throw new UsageError(`${root} is not empty`);
  const host = hosts.find((row) => row.gameId === loaded.template.gameId && row.edition === loaded.template.edition);
  if (baseHost && host !== baseHost) throw new UsageError(`template ${templateId} is for ${host.gameId}/${host.edition}, but the mod is for ${baseHost.gameId}/${baseHost.edition}`);
  const card = loaded.template.card[request.locale];
  writeJson(path.join(root, 'request.json'), request);
  writeJson(path.join(root, 'design', 'knowledge.json'), loaded.knowledge);
  writeJson(path.join(root, 'parameters.json'), loaded.template.defaults);
  writeJson(path.join(root, 'plan.json'), {
    schemaVersion: 1, id: args.id ?? (path.basename(root).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || templateId),
    gameId: host.gameId, edition: host.edition, templateId, locale: request.locale,
    title: card.title, objective: card.objective, firstAction: card.firstAction, success: card.success, replay: card.replay,
    bindings: loaded.template.bindings, target: host.target,
    ...(base ? { remix: { baseName: base.baseName, sha256: treeDigest(base.files) } } : {}),
  });
  if (base) {
    for (const [name, body] of base.files) {
      mkdirSync(path.dirname(path.join(root, 'base', name)), { recursive: true });
      writeFileSync(path.join(root, 'base', name), body);
    }
  }
  return { root, templateId, ...(base ? { base: { game: `${host.gameId}/${host.edition}`, name: base.baseName, files: base.files.size } } : {}) };
}

/** Files the remix copied from the player's mod unchanged: carried over, not judged by our linters. */
function carriedOver(files, base) {
  const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
  return new Set([...files.keys()].filter((name) => [...base].some(([rel, body]) => name.endsWith(`/${rel}`) && same(body, files.get(name)))));
}

function zipDeterministic(stage, files, archive) {
  for (const file of files) utimesSync(path.join(stage, file), FIXED_TIME, FIXED_TIME);
  execFileSync('zip', ['-X', '-D', '-9', '-q', archive, ...files], { cwd: stage });
}

export async function modBuild(dir) {
  const ws = await readWorkspace(dir);
  if (ws.problems.length) return { status: 'fail', problems: ws.problems };
  const { plan, params, loaded, host } = ws;
  const adapter = ADAPTERS[host.adapter];
  const content = loaded.module.content(params, plan.locale, ws.base ? { baseName: plan.remix.baseName } : {});
  let { files, root: folder } = adapter.files({ plan, params, content, title: plan.title });
  let ignore = new Set();
  let checkRoot = folder;
  if (ws.base) {
    let merged;
    try { merged = adapter.merge({ base: ws.base, ours: { files, root: folder }, plan, baseName: plan.remix.baseName }); } catch (error) { return { status: 'fail', problems: [`remix: ${error.message}`] }; }
    ({ files, root: folder } = merged);
    checkRoot = merged.checkRoot ?? folder;
    ignore = carriedOver(files, ws.base);
  }
  files.set('INSTALL.md', installGuide({ plan, host, card: loaded.template.card[plan.locale], folder, steps: adapter.installSteps(plan, folder), base: plan.remix?.baseName }));
  const lint = adapter.check(files, plan, checkRoot, { ignore });
  if (lint.length) return { status: 'fail', problems: lint };
  const stage = mkdtempSync(path.join(tmpdir(), 'ga-mod-'));
  try {
    const names = [...files.keys()].sort();
    for (const name of names) {
      mkdirSync(path.dirname(path.join(stage, name)), { recursive: true });
      writeFileSync(path.join(stage, name), files.get(name));
    }
    const archive = path.join(stage, '..', `${path.basename(stage)}.zip`);
    zipDeterministic(stage, names, archive);
    const bytes = readFileSync(archive);
    const digest = sha(bytes);
    const out = path.join(ws.root, 'builds', digest);
    if (!existsSync(path.join(out, 'player.zip'))) {
      const temp = `${out}.partial`;
      rmSync(temp, { recursive: true, force: true });
      mkdirSync(temp, { recursive: true });
      cpSync(archive, path.join(temp, 'player.zip'));
      writeJson(path.join(temp, 'files.json'), names.map((name) => ({ path: name, bytes: Buffer.byteLength(files.get(name)), sha256: sha(Buffer.from(files.get(name))) })));
      writeJson(path.join(temp, 'release.json'), {
        id: `${plan.id}-${digest.slice(0, 12)}`, templateId: plan.templateId, gameId: plan.gameId, edition: plan.edition,
        target: plan.target, locales: [plan.locale], title: plan.title, firstAction: plan.firstAction,
        installRole: plan.target.installRole, root: folder, checkRoot, ...(plan.remix ? { remixOf: plan.remix } : {}), bytes: bytes.length, sha256: digest,
      });
      renameSync(temp, out);
    }
    rmSync(archive, { force: true });
    writeJson(path.join(ws.root, 'builds', 'latest.json'), { sha256: digest });
    const check = path.join(ws.root, 'qa', digest, 'host-check.json');
    if (!existsSync(check)) writeJson(check, hostCheckTemplate(digest, plan.target, plan.locale));
    return { status: 'pass', problems: [], zip: path.join(out, 'player.zip'), sha256: digest, bytes: bytes.length, hostCheck: check };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

/** Content checks on the built ZIP, then the in-game record for those exact bytes. */
export async function modVerify(dir) {
  const ws = await readWorkspace(dir);
  const checks = [];
  const add = (id, problems, extra = {}) => checks.push({ id, status: problems.length ? 'fail' : 'pass', problems, ...extra });
  add('workspace', ws.problems);
  const latest = path.join(ws.root, 'builds', 'latest.json');
  if (!existsSync(latest)) {
    add('package', ['no build yet: run ga mod build']);
    return { status: 'fail', checks };
  }
  const { sha256 } = readJson(latest);
  const out = path.join(ws.root, 'builds', sha256);
  const zip = path.join(out, 'player.zip');
  const pkg = [];
  const release = existsSync(path.join(out, 'release.json')) ? readJson(path.join(out, 'release.json')) : null;
  const listed = existsSync(path.join(out, 'files.json')) ? readJson(path.join(out, 'files.json')) : [];
  let bytes = null;
  if (!existsSync(zip)) pkg.push('player.zip is missing');
  else {
    bytes = readFileSync(zip);
    if (sha(bytes) !== sha256) pkg.push('player.zip does not match its build digest');
    if (release?.sha256 !== sha256 || release?.bytes !== bytes.length) pkg.push('release.json does not describe this ZIP');
  }
  const stage = mkdtempSync(path.join(tmpdir(), 'ga-mod-verify-'));
  try {
    if (bytes && !pkg.length) {
      try { execFileSync('unzip', ['-q', zip, '-d', stage]); } catch { pkg.push('player.zip cannot be extracted'); }
    }
    if (!pkg.length) {
      const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n').sort();
      if (JSON.stringify(names) !== JSON.stringify(listed.map((row) => row.path).sort())) pkg.push('ZIP contents differ from files.json');
      for (const row of listed) {
        if (row.path.includes('..') || path.isAbsolute(row.path)) pkg.push(`unsafe path ${row.path}`);
        else if (sha(readFileSync(path.join(stage, row.path))) !== row.sha256) pkg.push(`${row.path} differs from files.json`);
      }
      if (!names.includes('INSTALL.md')) pkg.push('missing INSTALL.md');
      const adapter = ADAPTERS[ws.host?.adapter];
      if (adapter && !pkg.length) {
        const files = new Map(names.map((name) => [name, readFileSync(path.join(stage, name))]));
        pkg.push(...adapter.check(files, ws.plan, release?.checkRoot ?? release?.root, { ignore: ws.base ? carriedOver(files, ws.base) : new Set() }));
      }
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  add('package', pkg, { sha256 });
  const checkFile = path.join(ws.root, 'qa', sha256, 'host-check.json');
  const host = hostCheckStatus(existsSync(checkFile) ? readJson(checkFile) : null, sha256);
  checks.push({ id: 'in-game', status: host.status, problems: host.problems, missing: host.missing, record: checkFile });
  const status = checks.some((row) => row.status === 'fail') ? 'fail' : host.status;
  return { status, checks, sha256 };
}

export async function modMatch(requestFile) {
  const request = readJson(path.resolve(requestFile), 'request');
  const { catalog } = buildCatalog();
  const problems = requestProblems(request, catalog);
  if (problems.length) throw new UsageError(`request: ${problems.join('; ')}`);
  return match(request, catalog);
}

function print(result, args, lines) {
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else console.log(lines.filter(Boolean).join('\n'));
}

/** Dispatches `ga mod <action>`. Exit 0 pass, 1 check failed or in-game run pending, 2 usage. */
export async function modCommand(action, positionals, args) {
  if (action === 'match') {
    const result = await modMatch(positionals[0]);
    print(result, args, [
      ...result.candidates.map((row, i) => `${i + 1}. ${row.title}  [${row.gameId}/${row.edition} · ${row.templateId}]  ${row.reason}${row.untestedVersion ? ' · version not tested' : ''}`),
      result.reason && `reason: ${result.reason}`, `next: ${result.nextAction}`]);
    return 0;
  }
  if (action === 'init') {
    const result = await modInit(positionals[0], positionals[1], args);
    print(result, args, [`Created ${result.root} from template ${result.templateId}.`, `Next: edit parameters.json, then ga mod plan ${positionals[1]}`]);
    return 0;
  }
  if (action === 'remix') {
    if (positionals.length < 3) throw new UsageError('usage: ga mod remix <request.json> <mod-folder-or-zip> <dir>');
    let base;
    try { base = openBase(positionals[1]); } catch (error) { throw new UsageError(error.message); }
    const result = await modInit(positionals[0], positionals[2], args, base);
    print(result, args, [`Created ${result.root} on top of ${result.base.name} (${result.base.game}, ${result.base.files} files) with template ${result.templateId}.`, `Next: edit parameters.json, then ga mod plan ${positionals[2]}`]);
    return 0;
  }
  if (action === 'plan') {
    const ws = await readWorkspace(positionals[0]);
    const result = { status: ws.problems.length ? 'fail' : 'pass', problems: ws.problems };
    print(result, args, [ws.problems.length ? 'FAIL plan' : 'PASS plan', ...ws.problems.map((p) => '  ' + p)]);
    return ws.problems.length ? 1 : 0;
  }
  if (action === 'build') {
    try { execFileSync('zip', ['-v'], { stdio: 'ignore' }); } catch { throw new UsageError('ga mod build needs the zip command'); }
    const result = await modBuild(positionals[0]);
    print(result, args, result.status === 'pass'
      ? [`Built ${result.zip}`, `sha256 ${result.sha256} (${result.bytes} bytes)`, `Play it, then record the run in ${result.hostCheck}`]
      : ['FAIL build', ...result.problems.map((p) => '  ' + p)]);
    return result.status === 'pass' ? 0 : 1;
  }
  if (action === 'verify') {
    const result = await modVerify(positionals[0]);
    print(result, args, [
      ...result.checks.map((row) => `${row.status.toUpperCase().padEnd(7)} ${row.id}${row.problems.length ? '\n' + row.problems.map((p) => '  ' + p).join('\n') : ''}`),
      result.status === 'not_run' && 'Content checks passed. Play the build in the game and fill in the host check to mark it verified.',
    ]);
    return result.status === 'pass' ? 0 : 1;
  }
  throw new UsageError(`unknown mod operation "${action}"`);
}
