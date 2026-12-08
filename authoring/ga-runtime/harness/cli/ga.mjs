#!/usr/bin/env node
// ga: the Game-Anything gate CLI. Exit 0 = pass, 1 = a check failed, 2 = usage / setup error.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_SCRIPT, launchBrowser, loadPackage, openBrowser, serve, UsageError } from './lib/runtime.mjs';
import { SUITES, capturePath, lintRequirements } from './lib/suites.mjs';
import { artLines, checkManifest, checkPixels, generateAsset } from './lib/assets.mjs';
import { artSuite, buildBoard, referenceArtSuite, reviewedLook, shootRound, worldSuite } from './lib/art.mjs';
import { ux, feel } from './lib/ux.mjs';
import { notext } from './lib/notext.mjs';
import { lifeSuite } from './lib/life.mjs';
import { production } from './lib/production.mjs';
import { envSuite } from './lib/envgate.mjs';
import { i18nSuite } from './lib/i18n.mjs';
import { mastery } from './lib/mastery.mjs';
import { coverage } from './lib/coverage.mjs';
import { adoptTarget, initGame } from './lib/init.mjs';
import { a11ySuite } from './lib/a11y.mjs';
import { perfSuite } from './lib/perf.mjs';
import { runVisualJudge } from './lib/judge.mjs';
import { isCommandHost } from './lib/review-host.mjs';
import { formatTeam, readTeamPlan, saveTeamPlan, STUDIO_ROSTER } from './lib/team.mjs';
import { anim } from './lib/anim.mjs';
import { record } from './lib/record.mjs';
import { doctor } from './lib/doctor.mjs';
import { buildStyleGallery, initWithStyle, listStylePacks, pickStylePack, refreshStylePack, styleConformance, styleLanguage, stylePackDigest, styleReview, verifyStyleIntegrity } from './lib/styles.mjs';
import { resolveStyleChoice, styleInterview, studioInterview } from './lib/interview.mjs';
import { fetchAsset } from './lib/assets-fetch.mjs';
import { importAsset } from './lib/asset-import.mjs';
import { checkAssetLicenses, checkPreviewEntry, checkRegistry, detachedEvidenceDigest, machinePortions, packageInventory, portfolioGateProblems, registryAdmission, evidenceSet, evidenceSetProblems, pendingEvidence, portfolioPeers, readRegistry, playerCheckResults, suiteApplicability, verificationDigest, verificationPlan, verificationStatus } from './lib/registry.mjs';
import { externalEvidenceDirectory, packageLayoutProblems, releaseEvidenceDirectory } from './lib/package-layout.mjs';
import { readCommand, renderHelp } from './lib/command-meta.mjs';
import * as envCmds from './lib/commands-env.mjs';
import { checkContent, serveEditor } from './lib/editor/index.mjs';
import { artChecks } from './lib/artchecks.mjs';
import { importBlindPack, makeBlindPack, packageBytes, packageJSON, playableIdentity } from './lib/blind.mjs';
import { finishPreparedSession, finishSession, hostLogin, prepareSession, requireTrustedSessionPackage,
  runSession, runStudioRoleSession, SESSION_HOSTS } from './lib/session.mjs';

SUITES.assets = async (ctx) => {
  const r = checkManifest(ctx.pkg);
  const px = r.ok && ctx.browser ? await checkPixels(ctx.pkg, ctx.browser) : [];
  const licensing = ctx.portfolio ? checkAssetLicenses(ctx.pkg.root, ctx.pkg.manifest) : [];
  const problems = [...new Set([...r.problems, ...licensing, ...px])];
  if (ctx.browserUnavailable && !problems.length && r.stats.pixelFiles) {
    return { status: 'NOT_RUN', summary: `Asset ledger passed; pixel checks pending. ${ctx.browserUnavailable.message}`, details: r };
  }
  return { status: problems.length ? 'FAIL' : 'PASS', summary: problems.length ? problems.slice(0, 3).join('; ') : r.notes.join('; '), details: { problems, notes: r.notes, stats: r.stats } };
};
SUITES.world = async (ctx) => worldSuite({ ...ctx, agentScript: AGENT_SCRIPT });
SUITES.ux = ux;
SUITES.feel = feel;
SUITES.notext = notext;
SUITES.life = lifeSuite;
SUITES.production = production;
SUITES.env = async (ctx) => {
  const report = await envSuite(ctx);
  if (report.status !== 'PASS' || !(ctx.fullVerification || ctx.portfolio)) return report;
  const card = await packageBytes(ctx.pkg.root, 'env-card.md').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  return card?.toString('utf8').trim() ? report
    : { ...report, status: 'NOT_RUN', summary: 'Record the commands, seeds and baseline policies in env-card.md' };
};
SUITES.i18n = i18nSuite;
SUITES.mastery = mastery;
SUITES.coverage = coverage;
SUITES.anim = anim;
SUITES.a11y = a11ySuite;
SUITES.perf = perfSuite;
SUITES.style = (ctx) => styleConformance(REPO, ctx);
SUITES.art = async (ctx) => {
  const { pkg, portfolio } = ctx;
  const record = artSuite(pkg, { portfolio, peers: portfolio ? portfolioPeers(pkg, ctx.standaloneRoot) : [] });
  const parts = { record, ...await artChecks(ctx) };
  const { source, pack } = ctx.pkg.manifest.style ?? {};
  if (portfolio) parts.review = await reviewedLook(pkg);
  parts.style = await SUITES.style(ctx);
  if (portfolio && pack && source !== 'project') {
    if (parts.style.status === 'PASS') parts.styleReview = styleReview(REPO, pack);
    parts.visual = await referenceArtSuite(pkg, () => judgeGameContext(pkg));
  }
  const failed = Object.entries(parts).filter(([, r]) => r.status === 'FAIL');
  const notRun = Object.entries(parts).filter(([, r]) => r.status === 'NOT_RUN');
  return { status: failed.length ? 'FAIL' : notRun.length ? 'NOT_RUN' : 'PASS',
    summary: (failed.length ? failed : notRun.length ? notRun : Object.entries(parts))
      .map(([k, r]) => `${k}: ${r.summary}`)
      .concat((failed.length || notRun.length) ?
        [...record.details.warnings.map((warning) => `warning: ${warning}`),
          ...(parts.style.status === 'PASS' ? parts.style.details.warnings ?? [] : []).map(({ id, message }) => `warning: ${id} · ${message}`)] : [])
      .join(' | '),
    details: Object.fromEntries(Object.entries(parts).map(([k, r]) => [k, r])) };
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

function judgeGameContext(pkg) {
  const style = pkg.manifest.style?.pack;
  if (!style) throw new UsageError('the game must declare style.pack');
  const pack = pickStylePack(REPO, { style, engine: pkg.manifest.engine ?? 'plain' });
  return { buildDigest: playableIdentity(pkg.root, pkg.manifest).digest, pack, packDigest: stylePackDigest(REPO, style),
    manifest: pkg.manifest, locales: pkg.languages.locales };
}
const GROUPS = {
  validate: ['launch', 'render', 'input', 'determinism', 'restart', 'readability', 'onboarding', 'world'],
  playtest: ['coreLoop', 'outcome', 'groundTruth', 'difficulty', 'dominance'],
  'spec-check': ['spec'],
  verify: verificationPlan({}).names,
  'art-check': ['assets', 'art'],
};

const suiteFixes = {
  launch: 'Check the entry URL and page errors, then expose window.__GA__ when the first frame is ready.',
  render: 'Fix the opening frame or missing API on the reported viewport. Diagnose startup with --only launch.',
  input: 'Make the reported action clickable or fix the configured live input witness.',
  restart: 'Make reset and snapshot restoration reproduce initial state. Diagnose the API with --only launch.',
  coreLoop: 'Replay the reported policy seed and repair invalid state, missing actions or the terminal condition.',
  onboarding: 'Show the first decision in the playable scene and check onboarding.firstAction and design/levels.json.',
  readability: 'Fix occluded, small or low-contrast text in the reported frame.',
  copy: 'Correct the reported text or missing locale key in the shipped copy.',
  firstlook: 'Prepare the first-look evidence and select an independent provider with --firstlook-provider.',
  blind: 'Run `npx ga session blind <dir> --host manual`, have a newcomer reach an ending and import the current review.',
  assets: 'Update the asset ledger and repair the named image or provenance issue.',
  anim: 'Correct anim.cases and capture the action and reduced-motion states called for by the case.',
  art: 'Open the recorded art evidence and fix the first failing frame or obtain the pending independent review.',
  style: 'Repair the declared project style or refresh the selected pack and review its current evidence.',
  world: 'Bring the reported actions onto world objects and check world coverage on the failing viewport.',
  life: 'Stage a visible response at the object or speaker involved in the action and record its witness.',
  notext: 'Capture the reported action and feedback in the requested viewport with text hidden.',
  ux: 'Repair the measured interaction or layout issue on the stated viewport.',
  feel: 'Fix the named input delay, feedback or result screen and replay that path.',
  outcome: 'Replay the reported browser episode seeds and rebalance legal choices and winning paths.',
  difficulty: 'Check the measured tiers and make the declared progression change real decisions.',
  dominance: 'Replay the shortcut and ensure the recorded rules change its result.',
  groundTruth: 'Tie the reported rule or misconception to a reproducible consequence and record its source.',
  mastery: 'Run the declared policies on held-out tasks and update the build-bound evidence.',
  coverage: 'Exercise the uncovered rule families and attach current replay records.',
  spec: 'Fix the reported requirement ID or run `npx ga session review <dir> --host manual` for independent evidence.',
  production: 'Supply the named ga.json workflow, milestone file or current checkpoint evidence.',
  determinism: 'Replay the reported seed and make state transitions depend only on seed and actions.',
  env: 'Check the task, policy or replay in the report and keep browser and headless rules in sync.',
  i18n: 'Fix the reported locale key, clipped text or state divergence on language change.',
  a11y: 'Fix the reported accessible name, focus or input obstacle.',
  perf: 'Apply the fix attached to the failing measurement.',
  soak: 'Replay the reported iteration and correct its save, resource or state failure.',
};

function printNextActions(results, context, log = console.log) {
  if (!context) return;
  const { reportPath, packageRoot, evidenceRoot, reruns, rerun } = context;
  log(`Report: ${reportPath}`);
  const failed = Object.entries(results.suites).filter(([, suite]) => ['FAIL', 'NOT_RUN'].includes(suite.status));
  for (const [name, suite] of failed) {
    const hint = suite.details?.reason === 'not_installed' || suite.details?.reason === 'startup_timeout' ? suite.summary
      : suite.details?.replayCommand ?? suiteFixes[name] ?? 'Review the named diagnostic and rerun the suite.';
    log(`${name} ${suite.status} · ${suite.summary || 'Required evidence is missing.'} · Fix: ${hint}`);
    log(`  Rerun: ${reruns[name]}`);
    if (suite.details?.replayFile) {
      log(`  Replay: ${cliInvocation.join(' ')} replay ${quoteWord(packageRoot)} ${quoteWord(path.join(evidenceRoot, suite.details.replayFile))}`);
    }
  }
  if (!failed.length || results.infrastructureError || results.status !== 'PASS') {
    log(`Verification command: ${rerun}`);
  }
}

function printSuites(results, { json, details }, nextActions) {
  if (results.checks && !json && !details) {
    const labels = { NOT_APPLICABLE: 'Not applicable / 不适用', PASS: 'Pass / 通过', FAIL: 'Fail / 未通过', NOT_RUN: 'Pending / 待验证' };
    for (const { en, zh, status } of results.checks) console.log(`${en} / ${zh}  [${labels[status]}]`);
    if (results.infrastructureError) {
      console.log(`Build changed during verification (${results.changedFiles.join(', ') || results.infrastructureError}). Run it again. / 检查时版本发生变化，请重新运行。`);
    } else if (results.suites.spec?.status !== 'PASS') {
      console.log('Owner requirements still need evidence or fixes. / 需求仍需补充证据或修正。');
    }
    console.log(`Verification / 检查结果  [${labels[results.status]}]`);
    printNextActions(results, nextActions);
    return;
  }

  if (json) {
    console.log(JSON.stringify(results, null, 1));
    printNextActions(results, nextActions, console.error);
    return;
  }
  const icon = { NOT_APPLICABLE: '·', PASS: '✓', FAIL: '✗', NOT_RUN: '·' };
  const print = (name) => {
    const r = results.suites[name];
    if (!r) return;
    console.log(`${icon[r.status]} ${name.padEnd(12)} ${r.status.padEnd(7)} ${r.summary}`);
  };
  const grouped = new Set();
  for (const { en, zh, status, suites } of results.checks ?? []) {
    console.log(`\n${en} / ${zh}  [${status}]`);
    for (const suite of suites) {
      print(suite);
      grouped.add(suite);
    }
  }
  for (const name of Object.keys(results.suites)) if (!grouped.has(name)) print(name);
  if (results.infrastructureError) console.log(results.infrastructureError);
  console.log(`\n${results.status}`);
  printNextActions(results, nextActions);
}

const suiteTimeoutMs = () => Math.max(0.001, Number(process.env.GA_SUITE_TIMEOUT_MIN) || 60) * 60000;
function withTimeout(promise, ms, name) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`timed out after ${+(ms / 60000).toFixed(3)} min (suite did not return a result)`), { suiteTimeout: true, suite: name })), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function runSuites(pkg, names, options) {
  const progress = options.quiet ? () => {} : (message) => console.error(`[ga] ${message}`);
  const suites = {};
  const ctx = { pkg, shotsDir: options.shotsDir, thresholds: pkg.thresholds,
    progress, policyConcurrency: options.policyConcurrency,
    milestone: options.milestone, firstlookProvider: options.firstlookProvider,
    fullVerification: options.fullVerification, portfolio: options.portfolio, trustedPackage: options.trustedPackage,
    standaloneRoot: options.standaloneRoot };
  const staticSuites = new Set(['production', 'blind', 'mastery', 'coverage']);
  let server, startup;
  async function startRuntime() {
    const { browser, ...availability } = await launchBrowser(undefined, { manifest: pkg.manifest });
    if (!browser) throw Object.assign(new Error(availability.message), availability);
    ctx.browser = browser;
    ctx.browserChannel = availability.channel;
    progress(`browser started: ${availability.engine}${availability.channel ? ` (channel: ${availability.channel})` : ''}`);
    server = await serve(pkg.root);
    ctx.base = server.base;
  }
  try {
    for (const n of names) {
      const start = performance.now();
      progress(`${n} started`);
      try {
        const applicability = suiteApplicability(pkg.manifest, n, { portfolio: ctx.portfolio, root: pkg.root });
        if (applicability) suites[n] = applicability;
        else {
          let suiteContext = ctx;
          if (!staticSuites.has(n)) {
            try { await (startup ??= startRuntime()); }
            catch (error) {
              if (error.gateStatus !== 'NOT_RUN' || !['env', 'assets', 'spec'].includes(n)) throw error;
              suiteContext = { ...ctx, browserUnavailable: error };
            }
          }
          suites[n] = await withTimeout(SUITES[n](suiteContext), suiteTimeoutMs(), n);
        }
      } catch (error) {
        if (error?.suiteTimeout) {
          // A hung suite must not hold the shared browser: drop it so the next suite starts fresh.
          await ctx.browser?.close().catch(() => {});
          await server?.close().catch?.(() => {});
          ctx.browser = undefined; server = undefined; startup = undefined;
        }
        suites[n] = error?.gateStatus === 'NOT_RUN'
          ? { status: 'NOT_RUN', summary: error.message, details: { engine: error.engine, channel: error.channel, reason: error.reason } }
          : { status: 'FAIL', summary: `${error?.suiteTimeout ? "suite" : "suite crashed:"} ${String(error.message || error).split('\n')[0]}`, details: {} };
      }
      console.error(`[ga] ${n} ${suites[n].status} in ${Math.round(performance.now() - start)} ms${options.quiet ? '' : `: ${suites[n].summary}`}`);
    }
    if (options.pathShots) {
      const start = performance.now();
      progress('path capture started');
      try {
        await (startup ??= startRuntime());
        ctx.pathShots = await capturePath(ctx);
      }
      catch (error) { ctx.shotsError = String(error.message || error).split('\n')[0]; }
      progress(`path capture ${ctx.shotsError || `saved ${ctx.pathShots.length} shots`} in ${Math.round(performance.now() - start)} ms`);
    }
    return { suites, ctx };
  } finally {
    await ctx.browser?.close().catch(() => {});
    await server?.close();
  }
}

const overall = (suites) => {
  const status = verificationStatus(suites);
  return status === 'NOT_APPLICABLE' ? 'PASS' : status;
};

const quoteWord = (word) => `'${String(word).replaceAll("'", "'\\''")}'`;

const cliInvocation = REPO.split(path.sep).includes('node_modules')
  ? ['npx', 'ga']
  : ['node', quoteWord(fileURLToPath(import.meta.url))];

function changedPaths(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].filter((file) => before.get(file) !== after.get(file));
}

async function main() {
  const argv = process.argv.slice(2);
  const parsed = readCommand(argv, STUDIO_ROSTER.map(({ id }) => id));
  if (parsed.help) { console.log(parsed.help); return 0; }
  const { args } = parsed;
  const [cmd, dir, dir2] = args._;
  if (cmd === 'help') { console.log(renderHelp('help', STUDIO_ROSTER.map(({ id }) => id), args.all)); return 0; }
  if (cmd === 'mod') {
    const { modCommand } = await import('./lib/mod/commands.mjs');
    return modCommand(dir, args._.slice(2), args);
  }
  if (cmd === 'runcard') {
    const { runCard } = await import('./lib/runcard.mjs');
    try { return await runCard(dir, args); }
    catch (error) { throw new UsageError(error.message); }
  }
  if (cmd === 'showcase') {
    const { showcaseCommand } = await import('./lib/showcase.mjs');
    await showcaseCommand(dir, args);
    return 0;
  }
  if (cmd === 'pack') {
    const { packCommand } = await import('./lib/pack.mjs');
    await packCommand(dir, args);
    return 0;
  }
  if (cmd === 'style') {
    const pkg = loadPackage(dir2);
    refreshStylePack(REPO, pkg);
    console.log(pkg.path('game', 'style-pack', 'pack.json'));
    return 0;
  }
  if (args.profile && cmd !== 'team' && (cmd !== 'verify' || args.profile !== 'portfolio')) {
    throw new UsageError('--profile portfolio is available for ga verify');
  }

  if (cmd === 'playtest-summary') {
    if (!dir || dir2) throw new UsageError('ga playtest-summary <session.json>');
    const { parseSession, summarizeSession } = await import('./lib/telemetry.mjs');
    try {
      const session = parseSession(readFileSync(path.resolve(dir), 'utf8'));
      console.log(JSON.stringify(summarizeSession(session), null, 2));
    } catch (error) {
      throw new UsageError(`Could not read playtest session: ${error.message}`);
    }
    return 0;
  }

  if (cmd === 'init') {
    if (!args.template && args.theme) throw new UsageError('--theme requires --template');
    if (args['title-zh'] && args.engine && args.engine !== 'plain') throw new UsageError('--title-zh requires the plain engine template or a genre template');
    if (args.template && args.engine && args.engine !== 'plain') throw new UsageError('--template uses the built-in Canvas engine');
    const init = (destination, options, log) => options.template && !options.style && !options['style-overrides']
      ? initGame(REPO, destination, options, log)
      : initWithStyle(REPO, destination, options, log);
    if (args.adopt) await adoptTarget(dir, args, init);
    else await init(dir, args);
    return 0;
  }

  if (cmd === 'styles') {
    const modes = ['list', 'serve', 'match', 'check', 'question', 'deal'];
    if (dir || modes.filter((mode) => args[mode]).length > 1) throw new UsageError('choose a single ga styles operation');
    const lang = styleLanguage(args.lang ?? 'en');
    if (args.lang && !['en', 'zh'].includes(new Intl.Locale(args.lang).language)) {
      console.error(`Style gallery UI is using English for ${args.lang}.`);
    }
    if (args.match) {
      const reference = JSON.parse(readFileSync(path.resolve(args.match), 'utf8'));
      console.log(JSON.stringify(resolveStyleChoice(REPO, { engine: args.engine, reference }), null, 2));
      return 0;
    }
    if (args.deal) {
      console.log(JSON.stringify(resolveStyleChoice(REPO, { engine: args.engine, pack: 'surprise-me' })));
      return 0;
    }
    if (args.question) {
      console.log(JSON.stringify(styleInterview(REPO, { engine: args.engine, lang, gallery: args.gallery }), null, 2));
      return 0;
    }
    if (args.check) {
      const results = await verifyStyleIntegrity(REPO);
      if (args.json) console.log(JSON.stringify(results, null, 2));
      else for (const row of results) console.log(`${row.pack} ${row.ok ? `PASS (${row.pins} pins)` : `FAIL ${row.error}`}`);
      return results.every(({ ok }) => ok) ? 0 : 1;
    }
    const packs = listStylePacks(REPO).map(({ id, name, dimension, style, engines, review }) =>
      ({ id, name: name[lang], dimension, style, engines, review, sampleDigest: stylePackDigest(REPO, id) }));
    const gallery = args.list ? null : await buildStyleGallery(REPO, { dest: args.out, lang });
    const server = args.serve && !gallery.warnings.length ? await serve(gallery.root) : null;
    const url = server ? server.base + '/' : undefined;
    if (args.json) console.log(JSON.stringify({ packs, gallery: gallery?.root, url, warnings: gallery?.warnings }, null, 2));
    else {
      for (const pack of packs) console.log(`${pack.id.padEnd(16)} ${pack.name} · ${pack.dimension} · ${pack.review.approved ? 'approved' : 'preview'}${pack.review.score === null ? '' : ` · ${pack.review.score}/5`}`);
      if (gallery) console.log(url ?? `Gallery at ${gallery.root} (use --serve for a local preview)`);
      for (const warning of gallery?.warnings ?? []) console.warn(`Asset preview: ${warning}`);
    }
    if (server) await new Promise((resolve) => {
      const stop = () => { server.close().then(resolve); };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
    return gallery?.warnings.length ? 1 : 0;
  }

  if (cmd === 'team') {
    if (!dir || dir2 || (args.plan && !args.profile)) throw new UsageError('ga team <dir> [--profile <file> [--plan]] [--json]');
    if (args.profile && !args.plan) {
      const profile = JSON.parse(readFileSync(path.resolve(args.profile), 'utf8'));
      const { plan, summary } = await studioInterview(dir, profile, { lang: args.lang });
      console.log(args.json ? JSON.stringify(plan, null, 2) : summary);
      return 0;
    }
    const plan = args.plan ? await saveTeamPlan(dir, { profilePath: args.profile }) : await readTeamPlan(dir);
    console.log(args.json ? JSON.stringify(plan, null, 2) : formatTeam(plan));
    return args.plan && plan.blockers.length ? 1 : 0;
  }

  if (cmd === 'where') { console.log(REPO); return 0; }
  if (cmd === 'registry') {
    // ga registry check [repo-root]: validate registry.json entries (community submissions)
    const file = args.registry ? path.resolve(args.registry) : path.resolve(dir2 || '.', 'registry.json');
    const name = path.basename(file);
    if (args.preview && name === 'registry.json') throw new UsageError('use a separate registry file for previews');
    const evidenceRoot = args['evidence-root'] ?? process.env.GA_RELEASE_EVIDENCE_ROOT;
    const r = checkRegistry(path.dirname(file), { name, requireFile: args.registry !== undefined,
      preview: args.preview === true || args.preview === 'yes' || name === 'registry.preview.json',
      evidenceRoot: evidenceRoot && path.resolve(evidenceRoot),
      standaloneRoot: args['standalone-root'] && path.resolve(args['standalone-root']) });
    const probs = r.problems || r.errors || [];
    console.log(args.json ? JSON.stringify(r, null, 1) : (probs.length ? probs.map((x) => `✗ ${typeof x === 'string' ? x : JSON.stringify(x)}`).join('\n') : `✓ registry ok (${r.count} entries checked)`));
    return probs.length || r.ok === false ? 1 : 0;
  }
  if (cmd === 'doctor') {
    const directory = path.resolve(dir ?? '.');
    const pkg = existsSync(path.join(directory, 'ga.json')) ? directory : undefined;
    const report = await doctor({ cwd: pkg ? process.cwd() : directory, pkg, host: args.host,
      requireBrowser: args['require-browser'], ...(args.json && { log: () => {} }) });
    if (args.json) console.log(JSON.stringify(report, null, 2));
    return report.ok ? 0 : 1;
  }
  if (cmd === 'wrap') {
    if (!dir || dir2) throw new UsageError('ga wrap <game-dir> --out <dir> [--adapter adapter.json] or ga wrap --probe <game-dir>');
    const { wrapCommand } = await import('./lib/wrap.mjs');
    return wrapCommand(dir, args);
  }
  if (['env', 'arena', 'window', 'evolve'].includes(cmd)) {
    if (!dir) throw new UsageError(`ga ${cmd} <game-dir> [options]`);
    const { isWrappedPackage, wrappedEnvCommand } = await import('./lib/wrap-env.mjs');
    if (await isWrappedPackage(dir)) return wrappedEnvCommand(cmd, path.resolve(dir), args);
    const r = await envCmds[cmd](path.resolve(dir), args);
    if (r !== undefined && typeof r !== 'number') console.log(JSON.stringify(r, null, 1));
    return typeof r === 'number' ? r : 0;
  }

  if (cmd === 'edit') {
    if (!dir || dir2) throw new UsageError('ga edit <game-dir>');
    const editor = await serveEditor(dir);
    console.log(editor.base);
    await new Promise(() => {});
  }

  if (cmd === 'content') {
    if (dir !== 'check' || !dir2 || args._.length > 3) {
      throw new UsageError('ga content check <game-dir> [--json]');
    }
    const report = await checkContent(dir2);
    if (args.json) console.log(JSON.stringify(report, null, 2));
    else for (const { id, problems } of report.files) {
      console.log((problems.length ? 'FAIL ' : 'PASS ') + id);
      for (const problem of problems) console.log('  ' + problem);
    }
    return report.ok ? 0 : 1;
  }

  if (cmd === 'hub') {
    const { serveHub } = await import('../../gamehub/serve.mjs');
    if (dir || (process.argv.includes('--root') && (!args.root || args.root.startsWith('--')))) {
      throw new UsageError('ga hub [--root <workspace>]');
    }
    const hub = await serveHub(0, { root: args.root, standaloneRoot: args['standalone-root'],
      previewRegistry: args['preview-registry'] });
    console.log(hub.url);
    await new Promise(() => {});
  }

  if (cmd === 'checkpoint') {
    const { checkpointCommand } = await import('./lib/checkpoint.mjs');
    return checkpointCommand(dir, dir2, args);
  }

  if (cmd === 'blind-import') {
    if (!dir || !dir2) throw new UsageError('ga blind-import <pack> <game-dir>');
    const result = await importBlindPack(loadPackage(dir2), path.resolve(dir));
    console.log(`${result.status}: ${result.summary}; report: ${result.report}`);
    return result.status === 'PASS' ? 0 : 1;
  }

  if (!dir) throw new UsageError('provide a package directory');
  if (cmd === 'spec-check' && args.lint) {
    if (dir2) throw new UsageError('ga spec-check <dir> --lint');
    const requirements = await packageJSON(path.resolve(dir), 'requirements.json').catch((error) => {
      if (error.code === 'ENOENT') throw new UsageError('requirements.json is missing');
      throw new UsageError(`cannot read requirements.json: ${error.message}`);
    });
    const lint = lintRequirements(requirements);
    if (args.json) console.log(JSON.stringify({ ok: !lint.length, lint }));
    else console.log(lint.length ? lint.map((l) => `✗ ${l}`).join('\n') : '✓ contract is well formed');
    return lint.length ? 1 : 0;
  }
  if (cmd === 'judge') {
    if (!dir || dir2) throw new UsageError('ga judge <dir> | ga judge calibrate --judge-plan <file>');
    const target = dir === 'calibrate' ? null : loadPackage(dir);
    const planFile = args['judge-plan'] ?? target?.path('qa', 'visual-judge.json');
    if (!planFile) throw new UsageError('ga judge calibrate requires --judge-plan');
    const out = args.out ?? target?.path('qa', 'shots', 'visual-judge') ?? '.ga-tmp/visual-calibration';
    if (target && args['judge-evidence-root']) throw new UsageError('game review evidence stays inside the game package');
    if (args['judge-model'] && (args['judge-host'] ?? 'human') === 'human') throw new UsageError('choose a model adapter with --judge-host to send the stills. See ga doctor for the available hosts');
    const result = await runVisualJudge({ evidenceRoot: target?.root ?? args['judge-evidence-root'], planFile: path.resolve(planFile), out: path.resolve(out),
      game: target && judgeGameContext(target), host: args['judge-host'], model: args['judge-model'],
      allowSameModel: args['allow-same-judge-model'], ballots: args['judge-ballots'],
      timeout: args['judge-timeout'] === undefined ? undefined : Number(args['judge-timeout']),
      progress: (pair) => console.error('[ga] judge ' + pair),
    });
    if (args.json) console.log(JSON.stringify(result, null, 2));
    else console.log([result.status, result.unavailable, result.board].filter(Boolean).join(' · '));
    return result.status === 'pass' ? 0 : result.status === 'fail' ? 1 : 2;
  }

  if (cmd === 'serve' && args.raw) {
    const server = await serve(dir);
    console.log(server.base);
    await new Promise(() => {});
  }

  let packageDir = dir;
  if (cmd === 'serve') {
    const { materializeTemplatePreview, templateFromSourceDirectory } = await import('../kits/genre-templates/build.mjs');
    const template = templateFromSourceDirectory(dir);
    if (template) packageDir = materializeTemplatePreview(template);
  }
  const pkg = cmd === 'assets' || cmd === 'session' ? null : loadPackage(packageDir, { evidenceDir: args['evidence-dir'] });

  if (cmd === 'trust') {
    const { policyTrustCommand } = await import('./lib/policy-trust.mjs');
    console.log(JSON.stringify(await policyTrustCommand(pkg, args), null, 2));
    return 0;
  }

  if (cmd === 'record') {
    const server = await serve(pkg.root);
    try {
      const r = await record({ pkg, base: server.base, agentScript: AGENT_SCRIPT, progress: (message) => console.error(`[ga] ${message}`) }, {
        channel: args.channel,
        seed: args.seed, round: args.round, losing: !!args.losing, refs: args.refs, ceremonyStep: args['ceremony-step'],
        ffmpeg: args.ffmpeg, serial: args.serial, trustedInput: args['trusted-input'], tickMs: args['tick-ms'], audioEvidence: args['audio-evidence'],
      });
      console.log(args.json ? JSON.stringify(r, null, 1) : `recorded → ${r.dir || ''}`);
      if (!args.json) for (const warning of r.warnings) console.warn(warning);
      return 0;
    } catch (error) {
      if (error?.gateStatus !== 'NOT_RUN') throw error;
      const pending = { status: 'NOT_RUN', summary: error.message };
      console.log(args.json ? JSON.stringify(pending) : `NOT_RUN ${pending.summary}`);
      return 1;
    } finally { await server.close(); }
  }
  if (cmd === 'serve') {
    const server = await serve(pkg.root);
    const entry = pkg.manifest.entry.split('/').map(encodeURIComponent).join('/');
    console.log(`${server.base}/${entry}`);
    await new Promise(() => {});
  }

  if (cmd === 'build-id') { console.log(JSON.stringify(playableIdentity(pkg.root, pkg.manifest))); return 0; }

  if (cmd === 'blind-pack') {
    console.log(makeBlindPack(pkg, REPO, args.out));
    return 0;
  }

  if (cmd === 'assets') {
    const sub = dir; const target = ['lines', 'fetch', 'import'].includes(sub) ? null : loadPackage(dir2 || '.');
    if (sub === 'import') {
      if (!dir2 || args._.length !== 4) {
        throw new UsageError('ga assets import <game-dir> <source> [--kind atlas|sprite|model|audio]');
      }
      const r = await importAsset(loadPackage(dir2), {
        source: args._[3], kind: args.kind, recipe: args.recipe, grid: args.grid, name: args.name,
        license: args.license, author: args.author, sourceUrl: args['source-url'], sourceKind: args['source-kind'],
        rightsHolder: args['rights-holder'], authorizationEvidence: args['authorization-evidence'], scope: args.scope,
        fromGen: args['from-gen'], anchor: args.anchor, derivedFrom: args['derived-from'],
        provider: args.provider, prompt: args.prompt, termsUrl: args['terms-url'], at: args.at,
      });
      console.log(args.json ? JSON.stringify(r, null, 2)
        : `${r.reused ? 'reused' : 'imported'} ${r.entries.length} files → ${r.preview}`);
      return 0;
    }
    if (sub === 'fetch') {
      // ga assets fetch <url> <game-dir> --license <id> --author <name> [--out p] [--kind k] [--source-url u]
      const url = dir2; const target2 = loadPackage(args._[3] || '.');
      const r = await fetchAsset(target2, { url, license: args.license, author: args.author, out: args.out, kind: args.kind, sourceUrl: args['source-url'] });
      console.log(`fetched → ${r.file}`);
      return 0;
    }
    if (sub === 'lines') {
      const lines = await artLines();
      for (const k of ['code', 'open']) {
        const status = lines[k];
        console.log(`${status.ok ? '✓' : '✗'} ${k.padEnd(5)} ${status.why}`);
      }
      console.log(`· gen CLI: ${lines.gen.cli.why}`);
      console.log(`· gen host tools: ${lines.gen.host.status} (${lines.gen.host.why})`);
      return 0;
    }
    if (sub === 'check') {
      const r = checkManifest(target);
      console.log([...r.problems.map((x) => `✗ ${x}`), ...r.notes.map((x) => `· ${x}`)].join('\n') || '✓ ok');
      return r.ok ? 0 : 1;
    }
    if (sub === 'gen') {
      const r = await generateAsset(target, { provider: args.provider, prompt: args.prompt, out: args.out, kind: args.kind, derivedFrom: args['derived-from'], size: args.size, yes: args.yes === 'yes' || args.yes === true });
      console.log(`✓ ${r.file} ${r.size ? `${r.size.w}×${r.size.h}` : ''}`);
      return 0;
    }
    throw new UsageError('ga assets lines|fetch|import|check|gen');
  }

  if (cmd === 'art-shots') {
    if (!args.round) throw new UsageError('ga art-shots <dir> --round N [--all]');
    const browser = await openBrowser();
    const server = await serve(pkg.root);
    try {
      const shots = await shootRound({ pkg, browser, base: server.base, agentScript: AGENT_SCRIPT }, Number(args.round), { all: !!args.all });
      for (const s of shots) console.log(`${s.file}  flat ${Math.round(s.flatShare * 100)}%${s.textOverlaps.length ? `  text overlaps ${s.textOverlaps.length}` : ''}${s.errors.length ? '  ERRORS' : ''}`);
    } finally { await browser.close(); await server.close(); }
    return 0;
  }

  if (cmd === 'art-board') { console.log(buildBoard(pkg)); return 0; }

  if (cmd === 'session') {
    const kind = dir;
    if (STUDIO_ROSTER.some(({ id }) => id === kind)) {
      if (!dir2) throw new UsageError('ga session <role> <dir> --phase <phase>');
      return runStudioRoleSession(kind, dir2, REPO, args);
    }
    const target = loadPackage(dir2 || '.');

    if (args.finish) {
      const result = await finishPreparedSession(kind, target, args.finish);
      console.log(`${result.status}: ${result.summary || 'independent verdict imported'}; report: ${result.report}`);
      return result.status === 'PASS' ? 0 : 1;
    }
    const host = args.host || 'manual';
    if (!SESSION_HOSTS.includes(host) && !isCommandHost(host)) throw new UsageError(`unknown review host ${host} (use ${SESSION_HOSTS.join(', ')})`);
    requireTrustedSessionPackage(args);
    if (args.run && host === 'manual') {
      const runnable = SESSION_HOSTS.filter((name) => name !== 'manual');
      throw new UsageError(`--run requires --host ${runnable.slice(0, -1).join(', ')} or ${runnable.at(-1)}`);
    }
    const ctx = { pkg: target, repo: REPO, builder: args.builder || 'builder session' };
    let preview;
    try {
      if (args.run) {
        const login = hostLogin(host, target.root);
        if (login === 'logged-out' || login === 'unavailable') {
          console.error(`session pending: ${host} authentication status is ${login}`);
          return 1;
        }
        console.error(`[ga] ${host} login: ${login}`);
      }
      if (kind === 'blind') ctx.pack = makeBlindPack(target, REPO, args.out, ctx);
      if (args.run) {
        const scope = target.manifest.entry.split('/')[0];
        preview = await serve(ctx.pack || target.root, { scope });
        ctx.entryURL = preview.base + '/' + target.manifest.entry.split('/').map(encodeURIComponent).join('/');
      }
      const sess = prepareSession(kind, ctx, host, { model: args.model });
      console.log(`prompt:  ${sess.promptFile}\nwrites:  ${sess.out}\nticket:  ${sess.ticket}`);
      if (!sess.cmd) { console.log(sess.manual); return 0; }
      console.log(`command: ${sess.cmd.shell}`);
      if (!args.run) return 0;
      console.log(`running at ${ctx.entryURL}…`);
      const code = await runSession(sess);
      const log = sess.promptFile.replace('.prompt.md', '.log');
      if (code !== 0) {
        console.error(`session pending: host exited ${code}; log: ${log}`);
        return 1;
      }
      const result = await finishSession(sess);
      console.log(`${result.status}: ${result.summary || 'independent verdict imported'}; report: ${result.report}`);
      return result.status === 'PASS' ? 0 : 1;
    } catch (error) {
      console.error(`session pending: ${error.message}`);
      return 1;
    } finally {
      await preview?.close();
    }
  }

  if (cmd === 'replay') {
    const { replayCommand } = await import('./lib/replay.mjs');
    return replayCommand(pkg, dir2);
  }

  if (cmd === 'shots') {
    const browser = await openBrowser();
    const server = await serve(pkg.root);
    try {
      const files = await capturePath({ pkg, browser, base: server.base, shotsDir: pkg.path('qa', 'shots'), thresholds: pkg.thresholds });
      console.log(files.join('\n'));
    } finally { await browser.close(); await server.close(); }
    return 0;
  }

  if (cmd === 'publish') {
    const preview = args.preview === true || args.preview === 'yes';
    const level = args.level ?? 'auto';
    if (!['auto', 'reviewed'].includes(level)) throw new UsageError(`invalid --level ${level}`);
    const m = pkg.manifest;
    const file = path.resolve(args.registry || (preview ? 'registry.preview.json' : 'registry.json'));
    const name = path.basename(file);
    if (preview && name === 'registry.json') throw new UsageError('use a separate registry file for previews');
    const root = realpathSync(path.dirname(file));
    const regPath = path.join(root, name);
    const reg = readRegistry(root, name);
    if (reg?.version !== 1 || !Array.isArray(reg.games)) throw new UsageError('expected a version 1 registry with a games array');
    if (preview && reg.games.some((game) => game?.preview !== true)) throw new UsageError('use a separate registry file for previews');
    const relative = path.relative(root, realpathSync(pkg.root)).split(path.sep).join('/');
    const standaloneRoot = args['standalone-root'] && path.resolve(args['standalone-root']);
    const evidenceRoot = path.resolve(args['evidence-root'] ?? process.env.GA_RELEASE_EVIDENCE_ROOT ??
      path.join(root, '.ga-tmp', 'release-evidence'));
    const evidenceDir = preview && !args['evidence-root'] && !process.env.GA_RELEASE_EVIDENCE_ROOT ? pkg.root :
      externalEvidenceDirectory(pkg.root, releaseEvidenceDirectory(evidenceRoot, m.id));
    const extra = [...(standaloneRoot ? ['--standalone-root', standaloneRoot] : []),
      ...(evidenceDir !== pkg.root ? ['--evidence-dir', evidenceDir] : [])];
    const rerun = [...cliInvocation, 'verify', quoteWord(pkg.root), '--profile', 'portfolio', '--level', level,
      ...extra.map((arg, index) => index % 2 ? quoteWord(arg) : arg)].join(' ');
    if (!preview) {
      const processPaths = packageLayoutProblems(pkg.root, m);
      if (processPaths.length) {
        for (const file of processPaths) console.log(`✗ ${file}: move this process path outside the game package`);
        return 1;
      }
      if (!existsSync(path.join(evidenceDir, 'qa', 'acceptance.json'))) {
        console.log(`✗ missing play-first acceptance decision at ${path.join(evidenceDir, 'qa', 'acceptance.json')}`);
        return 1;
      }
      if (!existsSync(path.join(evidenceDir, 'qa', 'verification.json'))) {
        const verify = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'verify', pkg.root,
          '--profile', 'portfolio', '--level', level, ...extra], { stdio: 'inherit' });
        if (verify.error) throw verify.error;
        if (verify.status !== 0) return 1;
      }
    }
    const v = await packageJSON(evidenceDir, 'qa/verification.json').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return {};
    });
    let entry;
    if (preview) {
      const buildDigest = playableIdentity(pkg.root, m).digest;
      const current = v?.version === 1 && v.game === m.id && v.gameVersion === m.version &&
        v.scope === 'full' && v.status === 'PASS' && Number.isFinite(Date.parse(v.at)) &&
        !v.infrastructureError && v.digest === verificationDigest(pkg.root) && v.buildDigest === buildDigest &&
        !evidenceSetProblems(verificationPlan(m), v, buildDigest).length;
      entry = { id: m.id, title: m.title, tagline: m.tagline || '',
        domain: pkg.domain, playerCapability: pkg.playerCapability,
        genre: m.genre,
        minutes: m.minutes || null, path: relative, entry: m.entry, cover: m.cover || null, version: m.version,
        verification: { status: current ? 'PASS' : 'NOT_RUN', at: v?.at || null,
          suites: Object.fromEntries(Object.entries(v?.suites || {}).map(([k, s]) => [k, s.status])) }, preview: true };
    } else {
      entry = { id: m.id, title: m.title, domain: pkg.domain, genre: m.genre, engine: m.engine,
        version: m.version, digest: v?.digest, entry: m.entry, cover: m.cover, contributors: m.contributors,
        license: m.license, source: { kind: 'in-repo', path: relative }, contentRating: m.contentRating,
        original: m.original, capabilities: m.env?.capabilities?.map(({ id }) => id),
        verification: { report: 'qa/verification.json', level } };
    }
    reg.games = [...reg.games.filter((game) => game?.id !== m.id), entry];
    const checked = preview ? checkPreviewEntry(entry, root) : registryAdmission(root, { registry: reg, name, standaloneRoot, evidenceRoot });
    if (!checked.ok) {
      console.log(checked.problems.map((problem) => `✗ ${problem}`).join('\n'));
      if (!preview) console.log(`After fixing the reported issue, run: ${rerun}`);
      return 1;
    }
    writeFileSync(regPath, JSON.stringify(reg, null, 2));
    console.log(`✓ ${m.id} → ${regPath}${preview ? ' (preview)' : ''}`);
    return 0;
  }

  const selected = args.only?.split(',');
  const portfolio = args.profile === 'portfolio';
  const level = args.level ?? 'reviewed';
  const standaloneRoot = args['standalone-root'] && path.resolve(args['standalone-root']);
  if (standaloneRoot && !portfolio) throw new UsageError('--standalone-root requires --profile portfolio');
  if (args.level && (!portfolio || !['auto', 'reviewed'].includes(args.level))) {
    throw new UsageError('--level auto|reviewed requires --profile portfolio');
  }
  const plan = verificationPlan(pkg.manifest, { portfolio });
  const names = selected || (cmd === 'verify' ? plan.names : GROUPS[cmd]);
  if (!GROUPS[cmd] || !names?.length || names.some((name) => !Object.hasOwn(SUITES, name))) {
    throw new UsageError(`unknown command or suite selection "${cmd}": ${names?.filter((name) => !Object.hasOwn(SUITES, name)).join(', ')}`);
  }
  if (args.milestone && !names.includes('production')) throw new UsageError('--milestone requires the production suite');
  if (args['firstlook-provider'] && !names.includes('firstlook')) throw new UsageError('--firstlook-provider requires the firstlook suite');
  const full = cmd === 'verify' && !selected && !args.milestone;
  const partial = cmd === 'verify' && !full;
  const partialLabel = [selected?.join('-') || 'all', args.milestone && encodeURIComponent(args.milestone),
    portfolio && 'portfolio'].filter(Boolean).join('-');
  const concurrency = Number(args['policy-concurrency'] ?? 1);
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) throw new UsageError('--policy-concurrency needs a positive integer');
  const initialFiles = new Map();
  const initialEvidenceFiles = new Map();
  const initialPlayableFiles = new Map();
  const detached = pkg.evidenceRoot !== pkg.root;
  if (detached) mkdirSync(pkg.evidenceRoot, { recursive: true });
  if (full && portfolio) packageInventory(pkg.root);
  const digest = full ? verificationDigest(pkg.root, initialFiles) : undefined;
  const evidenceDigest = full && detached ? detachedEvidenceDigest(pkg.evidenceRoot, initialEvidenceFiles) : undefined;
  const initialBuildDigest = cmd === 'verify' ? playableIdentity(pkg.root, pkg.manifest, initialPlayableFiles).digest : undefined;
  const { suites, ctx } = await runSuites(pkg, names, {
    shotsDir: partial ? pkg.path('qa', 'subsets', partialLabel, 'shots') : pkg.path('qa', 'shots'),
    pathShots: full || !!args['path-shots'], policyConcurrency: concurrency, milestone: args.milestone,
    quiet: full && !args.details,
    firstlookProvider: args['firstlook-provider'], fullVerification: full, portfolio,
    trustedPackage: args['trusted-package'] === true, standaloneRoot,
  });
  if (cmd === 'verify') {
    if (suites.launch) {
      const processPaths = packageLayoutProblems(pkg.root, pkg.manifest);
      if (processPaths.length) {
        const fix = 'Move these files outside the game package. Use --evidence-dir for verification evidence.';
        suites.launch.details = { ...suites.launch.details, packageLayout: { status: 'WARNING', processPaths, fix } };
        suites.launch.summary += ` · Package layout WARNING: ${processPaths.join(', ')} · Fix: ${fix}`;
        if (full && !args.details && !args.json) console.error(`[ga] launch: ${suites.launch.summary}`);
      }
    }
    for (const [name, summary] of Object.entries(pendingEvidence(plan, suites))) {
      suites[name] = { ...suites[name], status: 'NOT_RUN', summary };
    }
  }
  const results = { version: 1, game: pkg.manifest.id, gameVersion: pkg.manifest.version, at: new Date().toISOString(),
    scope: full ? 'full' : partial ? 'subset' : undefined, status: overall(suites), suites, digest, evidenceDigest };
  let nextActions;
  if (cmd === 'verify') {
    results.profile = portfolio ? 'portfolio' : 'default';
    const currentFiles = new Map();
    const currentEvidenceFiles = new Map();
    const currentPlayableFiles = new Map();
    const currentDigest = full ? verificationDigest(pkg.root, currentFiles) : undefined;
    const currentEvidenceDigest = full && detached ? detachedEvidenceDigest(pkg.evidenceRoot, currentEvidenceFiles) : undefined;
    let currentManifest, unreadableBuild;
    try {
      currentManifest = JSON.parse(readFileSync(pkg.path('ga.json'), 'utf8'));
      results.buildDigest = playableIdentity(pkg.root, currentManifest, currentPlayableFiles).digest;
    } catch (error) {
      unreadableBuild = error.message;
    }
    results.evidenceSet = evidenceSet(plan, initialBuildDigest);
    if (ctx.pathShots || ctx.shotsError) {
      results.shots = ctx.pathShots ?? [];
      if (ctx.shotsError) results.shotsError = ctx.shotsError;
    }
    if (results.buildDigest !== initialBuildDigest || currentDigest !== digest || currentEvidenceDigest !== evidenceDigest) {
      const manifestChanged = ['id', 'version', 'entry'].some((key) => currentManifest?.[key] !== pkg.manifest[key]);
      const changedFiles = [...new Set([
        ...changedPaths(initialFiles, currentFiles),
        ...changedPaths(initialEvidenceFiles, currentEvidenceFiles).map((file) => `evidence/${file}`),
        ...(currentManifest ? changedPaths(initialPlayableFiles, currentPlayableFiles) : []),
        ...(manifestChanged ? ['ga.json'] : []),
      ])].sort();
      results.status = 'FAIL';
      results.changedFiles = changedFiles;
      const scope = results.buildDigest !== initialBuildDigest ? 'playable build' :
        currentDigest !== digest ? 'package' : 'detached evidence';
      results.infrastructureError = `${scope} changed during verification: ${changedFiles.join(', ')}`;
      if (unreadableBuild) results.infrastructureError += ` (${unreadableBuild})`;
      if (scope === 'playable build') results.initialBuildDigest = initialBuildDigest;
    }
    // The full art and spec suites include their machine checks.
    if (full) {
      results.checks = playerCheckResults(suites);
      if (portfolio) {
        results.level = level;
        results.community = machinePortions(suites, pkg.requirements ?? {});
        results.admissionProblems = portfolioGateProblems(pkg.manifest, plan, suites, results.community, level);
        if (!results.infrastructureError) {
          if (!results.admissionProblems.length) results.status = 'PASS';
          else if (results.status === 'PASS') results.status = 'FAIL';
          else if (level === 'auto') {
            const machine = Object.fromEntries(plan.machineNames.map((name) => [name, suites[name]]));
            results.status = overall(machine) === 'NOT_RUN' ? 'NOT_RUN' : 'FAIL';
          }
        }
      }
    }

    const base = [...cliInvocation, 'verify', quoteWord(pkg.root)];
    if (portfolio) base.push('--profile', 'portfolio', '--level', level);
    if (standaloneRoot) base.push('--standalone-root', quoteWord(standaloneRoot));
    if (detached) base.push('--evidence-dir', quoteWord(pkg.evidenceRoot));
    if (args['trusted-package']) base.push('--trusted-package');
    const reruns = Object.fromEntries(names.map((name) => [name, [...base, '--only', name,
      ...(name === 'production' && args.milestone ? ['--milestone', quoteWord(args.milestone)] : []),
      ...(name === 'firstlook' && args['firstlook-provider'] ? ['--firstlook-provider', quoteWord(args['firstlook-provider'])] : []),
    ].join(' ')]));
    const rerun = [...base, ...(selected ? ['--only', selected.join(',')] : []),
      ...(args.milestone ? ['--milestone', quoteWord(args.milestone)] : []),
      ...(args['firstlook-provider'] ? ['--firstlook-provider', quoteWord(args['firstlook-provider'])] : []),
    ].join(' ');
    const out = partial ? pkg.path('qa', 'subsets', partialLabel, 'verification.json') : pkg.path('qa', 'verification.json');
    if (partial) {
      results.reportFile = `qa/subsets/${partialLabel}/verification.json`;
      results.savedFullReport = existsSync(pkg.path('qa', 'verification.json')) ? 'qa/verification.json' : null;
    }
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(results, null, 2));
    nextActions = { reportPath: out, packageRoot: pkg.root, evidenceRoot: pkg.evidenceRoot, rerun, reruns };
    if (partial) {
      const archive = results.savedFullReport ? ` Saved full run: ${results.savedFullReport}.` : '';
      console.error(`[ga] Current subset report: ${results.reportFile}.${archive}`);
    }
  }
  printSuites(results, args, nextActions);
  return results.status === 'PASS' ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (e) {
  console.error(e instanceof UsageError ? `ga: ${e.message}` : e);
  process.exitCode = 2;
}
