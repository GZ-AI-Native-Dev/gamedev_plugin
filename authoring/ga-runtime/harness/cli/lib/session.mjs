// Launch the independent sessions the harness relies on (spec review, art review, blind play)
// on whichever coding agent the person uses. Prints the exact command; --run executes it.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, renameSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { loadPackage, serve, UsageError } from './runtime.mjs';
import { readTeamPlan, studioRoleReview } from './team.mjs';
import { importBlindPack, packageBytes, packageJSON, playableIdentity } from './blind.mjs';
import { verificationDigest } from './registry.mjs';
import { visualEvidenceProblems } from './art.mjs';
import { adapterEnvironment, isCommandHost, modelAttempt, modelHostAdapter } from './review-host.mjs';
import { findHost, hostCommands, REVIEW_HOSTS } from './hosts.mjs';

export const WORKBUDDY_BIN = hostCommands(findHost('workbuddy'))[0];
export const WORKBUDDY_ENV = findHost('workbuddy').cliEnv;
/** Hosts that can run a full review session. `command` runs GA_AGENT_COMMAND with the prompt as its last argument. */
export const SESSION_HOSTS = Object.freeze([...REVIEW_HOSTS, 'command', 'manual']);
/** Agent hosts with an adapter in sessionCommand below. */
export const SESSION_ADAPTERS = Object.freeze(['codex', 'claude', 'workbuddy']);

export function requireTrustedSessionPackage(args) {
  if (args.run && args['trusted-package'] !== true) {
    throw new UsageError('ga session --run requires --trusted-package even for games in this repository. Add it alongside --run, as in `ga session review <dir> --host codex --run --trusted-package`.');
  }
}

const shellQuote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const PLAYWRIGHT_HINT = (repo) => `To drive a browser from a Node .cjs script, load the automation library with require('node:module').createRequire(${JSON.stringify(path.join(repo, 'package.json'))})('playwright'). Take screenshots and look at them before each decision.`;

function browserDirectories() {
  const require = createRequire(import.meta.url);
  const playwright = require.resolve('playwright/package.json');
  const chromium = createRequire(playwright).resolve('playwright-core/package.json');
  return [path.dirname(playwright), path.dirname(chromium)];
}

const SOUND = 'Use the audio probes and recording spectrogram to assess loudness, silence, clipping and ceremony timing. The built-in recording is silent. The owner judges sound by listening. Leave hearing-dependent requirements pending if evidence is absent.';

const KINDS = {
  review: {
    cwd: (ctx) => ctx.pkg.root, out: 'qa/review.json',
    prompt: (ctx, { file, stale } = {}) => `You are the INDEPENDENT REQUIREMENTS REVIEWER. Follow "${path.join(ctx.repo, 'harness/skills', 'ga-review', 'SKILL.md')}" for the rubric.
Allowed materials: brief.md, requirements.json, design/knowledge.json, the playable preview, matching qa/shots and qa/video, and qa/audio.json. Read additional evidence below when the frozen requirement calls for it.
- production/milestones.json, production/STATE.md and the milestone plans under production/. Check that the plan covers the frozen scope and that playable increments have deliverables and exit criteria. Check actual play separately from planned work.
- RUN.md for requirements about launch instructions, content boundaries or safety disclosures. Check the required wording in the actual shipped instructions.
- game/assets/manifest.json and the workspace root THIRD_PARTY_NOTICES.md. Check asset origins, licences and attribution against the contract.
- ga.json (env block only, including env.capabilities), and the package's Markdown environment card (env-card.md if present, or the card named in permitted materials). Check the declared capability, difficulty settings and split boundaries against the contract.
${file ? `- ${file} contains the current qa/verification.json environment suite and its build identifiers. Check gameVersion against ${JSON.stringify(ctx.pkg.manifest.version)} and buildDigest against this session ticket's buildDigest. Use the task and verifier results, leak checks and browser/headless parity details to establish which claims were tested.` : '- Current-build environment verification is unavailable. Mark requirements that depend on those test results not_assessed.'}${stale ? '\n- The saved verification report has a stale playable buildDigest.' : ''}
Do not read game source (including game/*.js) or the builder's conversation or session logs. Use only the listed evidence to judge the contract. Cite the relevant evidence paths and findings in each verdict note. Mark requirements not_assessed when the evidence needed to judge them is unavailable or stale. Save evidence paths relative to the game package. Every built visual or play verdict needs a screenshot.
${SOUND}`,
  },
  'art-review': {
    cwd: (ctx) => ctx.pkg.root, out: 'qa/art-review.json',
    prompt: (ctx) => `Review the current build as described in "${path.join(ctx.repo, 'harness/skills', 'ga-art-review', 'SKILL.md')}". Get the visual reviewer's actual decision on the listed screenshots. Record visualReviewerDecided, visualEvidence, verdict and summary. If there is no decision, report it as pending.`,
  },
  blind: {
    cwd: (ctx) => ctx.pack, out: 'playtest.json',
    prompt: () => 'You are a first-time player. Follow the PLAYTEST.md in the pack. Play normally with the localized opening guidance enabled. Keep the source and strategy guides closed. Capture actual opening and result screenshots under shots/.',
  },
};

export function sessionCommand(host, cwd, promptFile, outFile, repo, kind, model, { studio, schemaFile, readRoot } = {}) {
  let bin;
  let args;
  let env = {};
  if (host === 'codex') {
    bin = 'codex';
    // The host configuration determines the sandbox: workspace-write cannot bind loopback or
    // start the browser, which the review uses to play the game.
    args = ['exec', '-C', cwd, '--skip-git-repo-check', '-o', outFile];
    if (studio) args.push('--ephemeral', '--ignore-user-config', '--ignore-rules', '--disable', 'hooks',
      '-s', 'read-only', '--output-schema', schemaFile);
    if (model) args.push('-m', model);
    // Host options for every review session (e.g. a pinned model, effort or service
    // tier), set by whoever runs the harness: GA_CODEX_ARGS="-m gpt-6.2-sol -c service_tier=default".
    if (!studio && process.env.GA_CODEX_ARGS) args.push(...process.env.GA_CODEX_ARGS.trim().split(/\s+/));
  } else if (host === 'claude' || host === 'workbuddy') {
    const dirs = browserDirectories();
    if (studio) dirs.push(readRoot);
    dirs.push(path.join(repo, 'harness/cli', 'lib'));
    if (kind !== 'blind') dirs.push(path.join(repo, 'harness/skills'), path.join(repo, 'harness/cli'));
    const tools = 'Bash,Read,Write,Edit,Glob,Grep';
    bin = host === 'claude' ? 'claude' : WORKBUDDY_BIN;
    args = ['-p', '--allowedTools', tools, '--add-dir', ...dirs];
    if (model) args.push('--model', model);
    if (host === 'workbuddy') {
      env = WORKBUDDY_ENV;
      args.push('--no-session-persistence', '--permission-mode', 'acceptEdits');
    }
  } else if (isCommandHost(host)) {
    const adapter = modelHostAdapter(host);
    const env = adapterEnvironment(adapter, kind, { GA_REVIEW_CWD: cwd, GA_REVIEW_PROMPT: promptFile,
      ...(schemaFile && { GA_REVIEW_SCHEMA: schemaFile }), ...(model && { GA_REVIEW_MODEL: model }) });
    const command = [adapter.bin, ...adapter.args].map(shellQuote).join(' ');
    return { ...adapter, cwd, env, host, stdinJSON: true,
      shell: `cd ${shellQuote(cwd)} && ${command} < ${shellQuote(promptFile)}` };
  } else if (host === 'command') {
    const own = process.env.GA_AGENT_COMMAND?.trim();
    if (!own) throw new UsageError('set GA_AGENT_COMMAND to the agent CLI that takes a prompt as its last argument');
    bin = '/bin/sh';
    args = ['-c', `${own} "$1"`, 'ga-agent'];
    env = { GA_REVIEW_CWD: cwd, GA_REVIEW_OUT: outFile, ...(model ? { GA_AGENT_MODEL: model } : {}) };
    const command = [...Object.entries(env).map(([key, value]) => key + '=' + shellQuote(value)),
      shellQuote(bin), ...args.map(shellQuote), `"$(cat ${shellQuote(promptFile)})"`];
    return { bin, args, cwd, env, host, shell: `cd ${shellQuote(cwd)} && ${command.join(' ')}` };
  } else {
    return null;
  }
  args.push('--');
  const command = [...Object.entries(env).map(([key, value]) => key + '=' + shellQuote(value)),
    shellQuote(bin), ...args.map(shellQuote), `"$(cat ${shellQuote(promptFile)})"`];
  return { bin, args, cwd, env, shell: `cd ${shellQuote(cwd)} && ${command.join(' ')}` };
}

function hostEnvironment(host, overrides) {
  const auth = host === 'claude' ? ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']
    : host === 'codex' ? ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_HOME'] : [];
  // The person's own agent command keeps its own credentials and GA_AGENT_* settings.
  const own = host === '/bin/sh' ? (key) => /^GA_AGENT_|_API_KEY$|_AUTH_TOKEN$|_CONFIG_DIR$/.test(key) : () => false;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    auth.includes(key) || own(key) || /^(?:PATH|HOME|USER|LOGNAME|SHELL|LANG|LANGUAGE|LC_[A-Z_]+|TERM|TMPDIR|TMP|TEMP|SYSTEMROOT|PATHEXT|PLAYWRIGHT_BROWSERS_PATH)$/i.test(key)));
  return { ...env, ...overrides };
}

export function hostLogin(host, cwd) {
  const probe = host === 'codex' ? ['codex', ['login', 'status']]
    : host === 'claude' ? ['claude', ['auth', 'status']] : null;
  if (!probe) return 'unknown';
  const result = spawnSync(...probe, { cwd, env: hostEnvironment(host), encoding: 'utf8', timeout: 5000 });
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
  if (host === 'codex') {
    if (/\bNot logged in\b/i.test(output)) return 'logged-out';
    if (result.status === 0 && /\bLogged in\b/i.test(output)) return 'logged-in';
  } else {
    try {
      const { loggedIn } = JSON.parse(result.stdout);
      if (typeof loggedIn === 'boolean') return loggedIn ? 'logged-in' : 'logged-out';
    } catch { /* No structured auth result. */ }
  }
  return result.error?.code === 'ENOENT' ? 'unavailable' : 'unknown';
}

function stageReviewEnvironment(root, outputDir, build) {
  const file = path.join(root, 'qa', 'verification.json');
  let report;
  try {
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
    report = JSON.parse(readFileSync(file, 'utf8'));
    // The full digest also covers the environment declaration and baselines outside the playable tree.
    if (report?.version !== 1 || report.game !== build.game || report.scope !== 'full') return;
    if (Object.hasOwn(report, 'buildDigest') && report.buildDigest !== build.digest) return { stale: true };
    if (report.gameVersion !== build.version || report.infrastructureError || !['PASS', 'FAIL'].includes(report.suites?.env?.status) ||
      typeof report.digest !== 'string' || report.digest !== verificationDigest(root)) return;
  } catch {
    // Missing or unreadable machine evidence leaves its requirements pending.
    return;
  }
  const staged = path.join(outputDir, 'env-verification.json');
  writeFileSync(staged, JSON.stringify({
    game: report.game, gameVersion: report.gameVersion, buildDigest: build.digest,
    suites: { env: report.suites.env },
  }, null, 2), { flag: 'wx' });
  return { file: path.relative(root, staged).split(path.sep).join('/') };
}

export function prepareSession(kind, ctx, host, { model } = {}) {
  if (!Object.hasOwn(KINDS, kind)) {
    throw new Error(`unknown session kind ${kind}; known: ${Object.keys(KINDS).join(', ')}`);
  }
  const K = KINDS[kind];
  const cwd = K.cwd(ctx);
  // The blind reviewer writes only into the pack. Spec and art evidence paths remain package-relative.
  const stagingRoot = kind === 'blind' ? cwd : path.join(ctx.pkg.root, 'qa');
  const dir = path.join(stagingRoot, 'sessions');
  for (const folder of [stagingRoot, dir]) {
    try { mkdirSync(folder); } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (!lstatSync(folder).isDirectory()) throw new Error('Session output needs a real directory: ' + folder);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputDir = mkdtempSync(path.join(dir, `${kind}-${stamp}-`));
  const promptFile = path.join(outputDir, `${kind}.prompt.md`);
  const receipt = path.join(outputDir, 'browser.json');
  const out = path.join(outputDir, path.basename(K.out));
  const id = randomUUID();
  const build = playableIdentity(ctx.pkg.root, ctx.pkg.manifest);
  const identity = { id, buildDigest: build.digest };
  const envEvidence = kind === 'review' ? stageReviewEnvironment(ctx.pkg.root, outputDir, build) : undefined;
  const preview = ctx.entryURL
    ? `Open exactly ${ctx.entryURL}. First run the browser preflight in this session:
node ${[path.join(ctx.repo, 'harness/cli', 'lib', 'session-browser.mjs'), ctx.entryURL, receipt, id].map(shellQuote).join(' ')}
If this fails, stop and report the error as a blocker. A browser-less judgment is incomplete.`
    : kind === 'blind' ? `Start a loopback preview of this isolated folder with python3 -m http.server 0 --bind 127.0.0.1 and open /${build.entry} at its printed address.`
      : `Start a loopback preview with node ${shellQuote(path.join(ctx.repo, 'harness/cli', 'ga.mjs'))} serve . and use its printed URL for /${build.entry}.`;
  const pack = kind === 'blind' ? JSON.parse(readFileSync(path.join(cwd, '.ga-blind.json'), 'utf8')) : null;
  const prompt = `${K.prompt(ctx, envEvidence)}\n${preview}\n${PLAYWRIGHT_HINT(ctx.repo)}
${isCommandHost(host) ? 'Return the verdict as a JSON object on stdout and save the referenced evidence files.' : `Write the verdict to ${out} instead of the rubric's default path.`}
Include the top-level property "session": ${JSON.stringify(identity)}.
${pack ? `Include "packId": ${JSON.stringify(pack.packId)}.` : `Set "builder" to ${JSON.stringify(ctx.builder)} and "reviewer" to your own distinct session identity.`}
If unable to play or complete the review, include a top-level "blocker" and record the observations you have.\n`;
  writeFileSync(promptFile, prompt, { flag: 'wx' });
  const ticket = path.join(outputDir, 'session.json');
  writeFileSync(ticket, JSON.stringify({ kind, identity, entryURL: ctx.entryURL, builder: ctx.builder }), { flag: 'wx' });
  const lastMessage = path.join(outputDir, `${kind}.last.md`);
  const cmd = sessionCommand(host, cwd, promptFile, lastMessage, ctx.repo, kind, model);
  const manual = `Start a NEW chat/session in ${cwd}, paste the prompt from ${promptFile}, and let it write ${out}.`;
  return { kind, cwd, promptFile, lastMessage, cmd, manual, out, identity, receipt, ticket, entryURL: ctx.entryURL, pkg: ctx.pkg, builder: ctx.builder };
}

export async function finishPreparedSession(kind, pkg, ticketPath) {
  if (!Object.hasOwn(KINDS, kind)) throw new Error(`unknown session kind ${kind}`);
  const ticket = path.resolve(ticketPath);
  const dir = path.dirname(ticket);
  const cwd = kind === 'blind' ? path.dirname(path.dirname(dir)) : pkg.root;
  const expectedParent = path.join(cwd, ...(kind === 'blind' ? [] : ['qa']), 'sessions');
  if (path.dirname(dir) !== expectedParent || path.basename(ticket) !== 'session.json') {
    throw new Error('expected the session.json ticket from the prepared session');
  }
  const saved = await packageJSON(cwd, path.relative(cwd, ticket).split(path.sep).join('/'));
  if (saved.kind !== kind) throw new Error(`ticket belongs to ${saved.kind}`);
  return finishSession({ ...saved, cwd, pkg, out: path.join(dir, path.basename(KINDS[kind].out)), receipt: path.join(dir, 'browser.json') });
}

export async function finishSession(s) {
  const relative = (file) => path.relative(s.cwd, file).split(path.sep).join('/');
  let report;
  try { report = await packageJSON(s.cwd, relative(s.out)); }
  catch (error) { throw new Error(error.code === 'ENOENT' ? `missing current verdict at ${s.out}` : `cannot read current verdict at ${s.out}: ${error.message}`); }
  if (report?.session?.id !== s.identity.id || report.session.buildDigest !== s.identity.buildDigest ||
    playableIdentity(s.pkg.root, s.pkg.manifest).digest !== s.identity.buildDigest) {
    throw new Error('verdict is from another session or playable build');
  }
  if (report.blocker && s.kind !== 'blind') throw new Error(`review blocked: ${report.blocker}`);
  if (s.entryURL && !report.blocker) {
    const receipt = await packageJSON(s.cwd, relative(s.receipt));
    if (receipt?.id !== s.identity.id || receipt.url !== s.entryURL || receipt.httpStatus !== 200) {
      throw new Error('browser preflight receipt is missing or invalid');
    }
  }
  if (s.kind === 'blind') {
    return importBlindPack(s.pkg, s.cwd, { reportPath: relative(s.out), session: s.identity });
  }
  if (typeof report.reviewer !== 'string' || !report.reviewer.trim() || report.builder !== s.builder ||
    report.reviewer.trim().toLowerCase() === s.builder.trim().toLowerCase()) throw new Error('independent reviewer identity required');
  let failed;
  if (s.kind === 'review') {
    const reviewable = s.pkg.requirements?.requirements?.filter(({ check }) => check.kind !== 'state') ?? [];
    if (!Array.isArray(report.verdicts) || new Set(report.verdicts.map(({ id }) => id)).size !== report.verdicts.length ||
      reviewable.some(({ id }) => !report.verdicts.some((row) => row.id === id)) ||
      report.verdicts.some(({ status }) => !['built', 'broken', 'missing', 'not_assessed'].includes(status))) {
      throw new Error('missing or malformed requirement verdicts');
    }
    for (const row of report.verdicts.filter(({ status }) => status === 'built')) await packageBytes(s.cwd, row.evidence);
    failed = report.verdicts.some(({ status }) => status === 'broken' || status === 'missing');
    if (!failed && report.verdicts.some(({ status }) => status === 'not_assessed')) {
      return { status: 'NOT_RUN', summary: 'some requirements are pending assessment', report: s.out };
    }
  } else {
    const problems = await visualEvidenceProblems(s.pkg.root, report.visualEvidence, s.pkg.languages.locales, s.pkg.manifest);
    if (report.visualReviewerDecided !== true || problems.length || !['pass', 'fail'].includes(report.verdict)) {
      throw new Error(problems.join('; ') || 'the current art verdict needs a visual reviewer decision');
    }
    failed = report.verdict === 'fail';
  }
  const destination = path.join(s.cwd, KINDS[s.kind].out);
  renameSync(s.out, destination);
  return { status: failed ? 'FAIL' : 'PASS', report: destination };
}

export async function runSession(s) {
  const prompt = readFileSync(s.promptFile, 'utf8');
  if (s.cmd.stdinJSON) {
    const { stdout, outcome } = await modelAttempt(s.cmd.bin, s.cmd.args, prompt, {
      cwd: s.cmd.cwd, env: s.cmd.env, timeout: s.modelTimeout ?? 120_000,
    });
    if (outcome !== 'ok') {
      console.error(`session pending: command host ${outcome}`);
      return 1;
    }
    let report;
    try { report = JSON.parse(stdout); } catch { /* Invalid host output leaves the verdict pending. */ }
    if (!report || Array.isArray(report) || typeof report !== 'object') {
      console.error('session pending: command host returned no JSON object');
      return 1;
    }
    writeFileSync(s.out, JSON.stringify(report), { flag: 'wx' });
    return 0;
  }
  return new Promise((resolve, reject) => {
    const log = createWriteStream(s.promptFile.replace(/\.prompt\.md$/, '.log'), { flags: 'wx', mode: 0o600 });
    log.on('error', reject);
    log.once('open', () => {
      let child;
      try {
        child = spawn(s.cmd.bin, [...s.cmd.args, prompt], {
          shell: false,
          cwd: s.cmd.cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: hostEnvironment(s.cmd.bin, s.cmd.env),
          signal: s.signal,
        });
      } catch (error) {
        log.destroy();
        reject(error);
        return;
      }
      child.stdout.pipe(log, { end: false });
      child.stderr.pipe(log, { end: false });
      child.on('error', (err) => log.write(err.message + '\n'));
      child.on('close', (code) => log.end(() => resolve(code ?? 1)));
    });
  });
}

// A studio verdict stays beside its evidence. It does not replace any existing ga verify report.
export async function runStudioRoleSession(kind, dir, repo, args) {
  const phase = args.phase ?? 'slice';
  const host = args.host ?? 'manual';
  if (!SESSION_HOSTS.includes(host) && !isCommandHost(host)) throw new UsageError(`unknown review host ${host}`);
  requireTrustedSessionPackage(args);
  if (args.run && (host === 'manual' || !args.model)) {
    throw new UsageError('studio role --run needs a supported --host and --model. Run ga doctor to check available hosts');
  }
  if (args.finish) throw new UsageError('a studio verdict stays in its session directory for the checkpoint owner');
  const root = await realpath(dir);
  const evidence = args.evidence?.split(',').map((entry) => entry.trim()).filter(Boolean)
    ?? (phase === 'target' ? ['production/evidence/target.png'] : []);
  if (!evidence.length) throw new UsageError('supply current package-relative artifacts via --evidence file[,file]');
  const plan = await readTeamPlan(root);
  const hash = createHash('sha256').update(JSON.stringify([kind, phase, plan]));
  for (const file of evidence) {
    const bytes = await packageBytes(root, file);
    hash.update(JSON.stringify([file, bytes.length])).update(bytes);
  }
  const playable = ['greybox', 'slice', 'release'].includes(phase);
  const pkg = playable ? loadPackage(root) : null;
  if (pkg) hash.update(playableIdentity(root, pkg.manifest).digest);
  const revision = hash.digest('hex');
  const role = studioRoleReview(plan, kind, { phase, revision });
  for (const name of ['qa', 'qa/sessions']) {
    const folder = path.join(root, name);
    try { mkdirSync(folder); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!lstatSync(folder).isDirectory()) throw new UsageError('session output needs a real directory');
  }
  const cwd = mkdtempSync(path.join(root, 'qa', 'sessions', `${role.id}-${phase}-`));
  const identity = randomUUID();
  const promptFile = path.join(cwd, 'role.prompt.md');
  const out = path.join(cwd, 'verdict.json');
  const lastMessage = host === 'codex' ? out : path.join(cwd, 'role.last.md');
  const schemaFile = path.join(cwd, 'schema.json');
  const line = { type: 'string' };
  const lines = { type: 'array', items: line };
  const fields = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
  writeFileSync(schemaFile, JSON.stringify(fields({
    role: { enum: [kind] }, phase: { enum: [phase] }, revision: { enum: [revision] },
    verdict: { enum: ['APPROVE', 'CONCERNS', 'REJECT'] }, checked: lines, missing: lines,
    findings: { type: 'array', items: fields({ criterion: line, observed: line, evidence: line, fix: line }) },
  })), { flag: 'wx' });
  let preview;
  try {
    let previewHint = '';
    if (pkg && args.run) {
      const scope = pkg.manifest.entry.split('/')[0];
      preview = await serve(root, { scope });
      const entry = pkg.manifest.entry.split('/').map(encodeURIComponent).join('/');
      previewHint = `Play the scoped browser build at ${preview.base}/${entry}. Use both base locales when the role requires them. ${PLAYWRIGHT_HINT(repo)}`;
    }
    writeFileSync(promptFile, `${role.prompt}
Trusted package under review (do not modify): ${root}
Evidence to read:
${evidence.map((file) => path.join(root, file)).join('\n')}
${previewHint}
Session ${identity}. Use exact role ID "${kind}", phase "${phase}" and revision "${revision}".
Return raw JSON conforming to ${schemaFile}.${host === 'codex' || isCommandHost(host) ? '' : ` Also save it to ${out}.`}
`, { flag: 'wx' });
    const cmd = sessionCommand(host, cwd, promptFile, lastMessage, repo, kind, args.model,
      { studio: true, schemaFile, readRoot: root });
    console.log(`prompt: ${promptFile}\nverdict: ${out}${cmd ? `\ncommand: ${cmd.shell}` : ''}`);
    if (!args.run) return 0;
    const login = hostLogin(host, cwd);
    if (login === 'logged-out' || login === 'unavailable') throw new UsageError(`${host} login: ${login}`);
    if (await runSession({ cmd, promptFile, out }) !== 0) throw new Error('review host failed; see the session log');
    const report = await packageJSON(root, path.relative(root, out).split(path.sep).join('/'));
    const findingKeys = ['criterion', 'observed', 'evidence', 'fix'];
    if (!report || report.role !== kind || report.phase !== phase || report.revision !== revision ||
        !['APPROVE', 'CONCERNS', 'REJECT'].includes(report.verdict) ||
        !Array.isArray(report.checked) || !Array.isArray(report.missing) || !Array.isArray(report.findings) ||
        report.findings.some((row) => !findingKeys.every((key) => typeof row?.[key] === 'string' && row[key].trim()))) {
      throw new Error('missing, malformed or stale studio verdict');
    }
    const current = createHash('sha256').update(JSON.stringify([kind, phase, await readTeamPlan(root)]));
    for (const file of evidence) {
      const bytes = await packageBytes(root, file);
      current.update(JSON.stringify([file, bytes.length])).update(bytes);
    }
    if (pkg) current.update(playableIdentity(root, loadPackage(root).manifest).digest);
    if (current.digest('hex') !== revision) throw new Error('studio evidence changed while the review was running');
    console.log(`${report.verdict} · ${kind} · ${phase} · ${out}`);
    return report.verdict === 'APPROVE' ? 0 : 1;
  } finally {
    await preview?.close();
  }
}
