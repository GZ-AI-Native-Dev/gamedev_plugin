import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkManifest, generationReadiness } from '../lib/assets.mjs';
import { blindSuite, importBlindPack, makeBlindPack, playableIdentity } from '../lib/blind.mjs';
import { skillInventory } from '../lib/doctor.mjs';
import { envSuite } from '../lib/envgate.mjs';
import { tableProblems } from '../lib/i18n.mjs';
import { packageDigest, verificationDigest } from '../lib/registry.mjs';
import { loadPackage, serve } from '../lib/runtime.mjs';
import { finishPreparedSession, finishSession, prepareSession } from '../lib/session.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value)); };
const run = (...params) => spawnSync(process.execPath, [path.join(repo, 'harness/cli', 'ga.mjs'), ...params], { encoding: 'utf8' });
const scratch = (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-harness-verify-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

function game(t, fixture = 'toy') {
  const dir = path.join(scratch(t), 'pkg');
  cpSync(path.join(repo, 'harness/cli', 'test', 'fixtures', fixture), dir, { recursive: true });
  return loadPackage(dir);
}

test('quiet full verification streams suite completions to stderr and keeps stdout JSON', (t) => {
  const pkg = game(t);
  const run = spawnSync(process.execPath, [path.join(repo, 'harness/cli', 'ga.mjs'), 'verify', pkg.root, '--json'], {
    encoding: 'utf8', env: { ...process.env, GA_BROWSER_ENGINE: 'unavailable-test-browser' },
  });
  assert.equal(run.status, 1, run.error?.message || run.stderr);
  const report = read(pkg.path('qa', 'verification.json'));
  assert.equal(report.scope, 'full');
  assert.equal(run.stdout, `${JSON.stringify(report, null, 1)}\n`);
  const lines = run.stderr.trim().split('\n');
  const suites = Object.entries(report.suites);
  assert.equal(lines.slice(0, suites.length).length, suites.length, run.stderr);
  assert.equal(lines[suites.length], `Report: ${pkg.path('qa', 'verification.json')}`);
  assert.match(lines.slice(suites.length).join('\n'), /Rerun: node .*cli\/ga.mjs.* verify .* --only launch/);
  for (const [index, [name, suite]] of suites.entries()) {
    const line = /^\[ga\] (\w+) (PASS|FAIL|NOT_RUN) in \d+ ms$/.exec(lines[index]);
    assert.deepEqual(line?.slice(1), [name, suite.status], lines[index]);
  }
});

test('blind pack hides RUN instructions, imports relative evidence, and rejects a mismatched build', async (t) => {
  const pkg = game(t);
  writeFileSync(pkg.path('RUN.md'), 'Use the yellow switch first. This is the answer.');
  const pack = makeBlindPack(pkg, repo, pkg.path('..', 'pack'));
  const manifest = read(path.join(pack, 'ga.json'));
  assert.deepEqual(Object.keys(manifest).sort(), ['entry', 'id', 'version']);
  assert.doesNotMatch(readFileSync(path.join(pack, 'RUN.md'), 'utf8'), /yellow switch/);
  assert.equal(existsSync(path.join(pack, 'design')), false);
  const dir = path.join(pack, 'shots');
  mkdirSync(dir);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/fa0AAAAASUVORK5CYII=', 'base64');
  for (const name of ['start', 'end', 'control', 'phone']) writeFileSync(path.join(dir, name + '.png'), png);
  const packId = read(path.join(pack, '.ga-blind.json')).packId;
  const report = {
    packId, player: 'Tester', reachedEnding: true, issues: [], narrowCheck: { endShot: 'shots/phone.png' },
    firstPlay: { goal: 'Reach harbour', firstAction: 'Open the wheel', startShot: 'shots/start.png' },
  };
  const file = path.join(pack, 'playtest.json');
  write(file, report);
  const pending = await importBlindPack(pkg, pack);
  assert.equal(pending.status, 'NOT_RUN');
  assert.match(pending.summary, /normal first play/);
  assert.ok(existsSync(pending.report));
  report.firstPlay.result = 'The gate opened';
  report.firstPlay.resultShot = 'shots/end.png';
  report.blocker = 'browser closed';
  write(file, report);
  assert.equal((await importBlindPack(pkg, pack)).status, 'NOT_RUN');
  delete report.blocker;
  report.firstPlay.resultShot = 'shots/absent.png';
  write(file, report);
  await assert.rejects(importBlindPack(pkg, pack), /ENOENT/);
  symlinkSync(path.join(dir, 'control.png'), path.join(dir, 'link.png'));
  report.firstPlay.resultShot = 'shots/link.png';
  write(file, report);
  await assert.rejects(importBlindPack(pkg, pack), /regular package file/);
  report.firstPlay.resultShot = 'shots/end.png';
  report.issues = [{ severity: 'P1', shot: 'shots/control.png' }];
  write(file, report);
  assert.equal((await importBlindPack(pkg, pack)).status, 'FAIL');
  report.issues = [];
  write(file, report);
  const passed = await importBlindPack(pkg, pack);
  assert.equal(passed.status, 'PASS');
  assert.match(read(passed.report).firstPlay.resultShot, /^qa\/blind\//);
  assert.match(read(passed.report).narrowCheck.endShot, /^qa\/blind\//);
  assert.equal(read(passed.report).shotPathsRelativeTo, 'game package root');
  assert.deepEqual(readFileSync(pkg.path(read(passed.report).firstPlay.startShot)), png);
  assert.equal((await blindSuite({ pkg })).status, 'PASS');
  writeFileSync(pkg.path(pkg.manifest.entry), '<body>Changed build</body>');
  await assert.rejects(importBlindPack(pkg, pack), /current playable build/);
  assert.equal((await blindSuite({ pkg })).status, 'NOT_RUN');
});

test('review rejects canonical leftovers, malformed or blocked output and preserves an authentic failure', async (t) => {
  const pkg = game(t);
  const context = { pkg, repo, builder: 'builder', entryURL: 'http://127.0.0.1:7443/game/index.html' };
  const session = prepareSession('review', context, 'manual');
  write(pkg.path('qa', 'review.json'), { verdicts: [] });
  await assert.rejects(finishSession(session), /missing current verdict/);
  writeFileSync(session.out, '{');
  await assert.rejects(finishSession(session), /cannot read current verdict/);
  const report = { builder: 'builder', reviewer: 'Reviewer', session: { ...session.identity, id: 'older' }, verdicts: [] };
  write(session.out, report);
  await assert.rejects(finishSession(session), /another session/);
  report.session = session.identity;
  report.blocker = 'cannot open browser';
  write(session.out, report);
  await assert.rejects(finishSession(session), /review blocked/);
  delete report.blocker;
  report.verdicts = [{ id: 'R99', status: 'broken' }];
  write(session.out, report);
  await assert.rejects(finishSession(session), /ENOENT/);
  write(session.receipt, { id: session.identity.id, url: context.entryURL, httpStatus: 200 });
  assert.equal((await finishPreparedSession('review', pkg, session.ticket)).status, 'FAIL');
  const next = prepareSession('review', { ...context, entryURL: undefined }, 'manual');
  write(next.out, { ...report, session: next.identity, verdicts: [] });
  assert.equal((await finishSession(next)).status, 'PASS');
});

test('a loopback preview serves the playable tree, withholds QA and supports a blind pack', async (t) => {
  const pkg = game(t);
  const pack = makeBlindPack(pkg, repo, pkg.path('..', 'pack'));
  for (const root of [pkg.root, pack]) {
    const server = await serve(root, { scope: 'game' });
    try {
      assert.equal((await fetch(server.base + '/game/index.html')).status, 200);
      assert.equal((await fetch(server.base + '/ga.json')).status, 404);
      assert.equal((await fetch(server.base + '/design/knowledge.json')).status, 404);
    } finally { await server.close(); }
  }
});

test('environment difficulty needs distinct setup inputs, even when both generators emit a changing spec', async (t) => {
  const pkg = game(t, 'env-market');
  // Solo has a profit target. Rival charges both stores the same rent and
  // compares their profits, so its window does not isolate this setup check.
  pkg.manifest.env.tasks.scenarios = ['solo'];
  write(pkg.path('ga.json'), pkg.manifest);
  const healthy = await envSuite({ pkg });
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.equal(healthy.details.tasks.length, 28);
  const rules = pkg.path('game', 'rules.js');
  const source = readFileSync(rules, 'utf8');
  assert.match(source, /s.rent = spec.rent/);
  writeFileSync(rules, source.replace('s.rent = spec.rent;', 's.difficulty = spec.rent;'));
  const mutant = await envSuite({ pkg });
  assert.equal(mutant.status, 'FAIL');
  assert.match(mutant.summary, /identical effective scenario inputs/);
});

test('table validation walks nested array shape, blank strings and stray Chinese', (t) => {
  const pkg = game(t, 'i18n-good');
  const dir = pkg.path('game', 'i18n');
  write(path.join(dir, 'zh-CN.json'), { hints: ['甲', '乙', ['丙']] });
  write(path.join(dir, 'en.json'), { hints: ['One', 'Two', ['Three']] });
  assert.deepEqual(tableProblems(pkg), []);
  write(path.join(dir, 'en.json'), { hints: [' ', ['误']] });
  const out = tableProblems(pkg).join('\n');
  assert.match(out, /missing keys/);
  assert.match(out, /empty strings/);
  assert.match(out, /Chinese text/);
  assert.match(out, /shape differs/);
});

test('verify subsets stamp the current playable build and leave full reports alone', (t) => {
  const pkg = game(t);
  const registry = pkg.path('..', 'registry.json');
  const previews = pkg.path('..', 'registry.preview.json');
  const qa = pkg.path('qa', 'verification.json');
  const saved = { status: 'PASS', suites: { blind: { status: 'PASS' } } };
  mkdirSync(path.dirname(qa), { recursive: true });
  write(qa, saved);
  const verify = () => {
    const subset = run('verify', pkg.root, '--only', 'blind', '--json');
    assert.equal(subset.status, 1, subset.stderr);
    const result = JSON.parse(subset.stdout);
    assert.equal(result.scope, 'subset');
    assert.match(subset.stderr, /blind started[\s\S]*blind NOT_RUN in \d+ ms/);
    const fresh = run('build-id', pkg.root);
    assert.equal(fresh.status, 0, fresh.stderr);
    assert.equal(result.buildDigest, JSON.parse(fresh.stdout).digest);
    assert.deepEqual(read(pkg.path('qa', 'subsets', 'blind', 'verification.json')), result);
    assert.deepEqual(read(qa), saved);
    return result.buildDigest;
  };
  const before = verify();
  writeFileSync(pkg.path(pkg.manifest.entry), 'changed');
  assert.notEqual(verify(), before);
  const publish = (file, ...flags) => run('publish', pkg.root, '--registry', file, ...flags);
  assert.equal(publish(registry).status, 1);
  assert.equal(publish(registry, '--preview', 'yes').status, 2);
  assert.equal(existsSync(registry), false);
  assert.equal(publish(previews, '--preview', 'yes').status, 0);
  assert.equal(read(previews).games[0].preview, true);
});

test('reused vendor code needs metadata, source, licence and any declared notices under game/', (t) => {
  const pkg = game(t);
  mkdirSync(pkg.path('game', 'vendor'), { recursive: true });
  mkdirSync(pkg.path('game', 'assets'), { recursive: true });
  const row = { path: 'vendor/lib.js', licenseFile: 'vendor/LICENSE.md', noticesFile: 'vendor/NOTICE.md', version: '1',
    source: { kind: 'reuse', license: 'MIT', author: 'Author', url: 'https://example.org/lib' } };
  const manifest = pkg.path('game', 'assets', 'manifest.json');
  write(manifest, { assets: [], reuse: [row] });
  for (const file of [row.path, row.licenseFile, row.noticesFile]) writeFileSync(pkg.path('game', file), 'fixture');
  assert.equal(checkManifest(pkg).ok, true);
  rmSync(pkg.path('game', row.path));
  rmSync(pkg.path('game', row.noticesFile));
  write(manifest, { assets: [], reuse: [{ ...row, source: { ...row.source, license: 'CC-BY-NC' }, licenseFile: '../ga.json' }] });
  const problems = checkManifest(pkg).problems.join('\n');
  for (const item of ['path', 'licenseFile', 'noticesFile', 'redistributable licence']) assert.match(problems, new RegExp(item));
});

test('generation provider readiness and repository skill count are distinct from host discovery', (t) => {
  const cwd = scratch(t);
  assert.equal(generationReadiness({}).cli.ok, false);
  const gen = generationReadiness({ OPENAI_API_KEY: 'synthetic-test-key' });
  assert.equal(gen.cli.ok, true);
  assert.equal(gen.host.status, 'unknown');
  assert.doesNotMatch(JSON.stringify(gen), /synthetic-test-key/);
  const before = skillInventory(cwd);
  assert.ok(before.source.count > 0);
  assert.equal(before.skills.codex.found, 0);
  const skill = path.join(cwd, '.agents', 'skills', 'ga-blind-playtest');
  mkdirSync(skill, { recursive: true });
  writeFileSync(path.join(skill, 'SKILL.md'), 'fixture');
  const after = skillInventory(cwd);
  assert.deepEqual(after.source, before.source);
  assert.equal(after.skills.codex.found, 1);
});

test('API reference uses the public env command and a package-relative informed baseline', (t) => {
  const pkg = game(t, 'env-market');
  const doc = readFileSync(path.join(repo, 'harness/kits/schemas', 'game-api.md'), 'utf8');
  assert.match(doc, /Headless environment for agent support/);
  assert.match(doc, /npx ga env <package>/);
  const manifest = JSON.parse(doc.match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.ok(existsSync(pkg.path(manifest.baselines.informed)));
  assert.match(doc, /self-contained|filesystem loader/);
  assert.match(doc, /byte|expected bytes/);
  const r = spawnSync(process.execPath, [path.join(repo, 'harness/cli', 'ga.mjs'), 'env', pkg.root], {
    input: '{"id":1,"op":"describe"}\n', encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).id, 1);
  assert.match(playableIdentity(pkg.root, pkg.manifest).digest, /^sha256:[a-f0-9]{64}$/);
});

test('scene init prints the reference level replacement checklist; plain init does not', (t) => {
  const work = scratch(t);
  const scene = run('init', path.join(work, 'scene'), '--id', 'scene', '--title', 'First Scene', '--engine', 'scene');
  assert.equal(scene.status, 0, scene.stderr);
  assert.match(scene.stdout, /playable reference level.*locale tables.*rules/);
  const plain = run('init', path.join(work, 'plain'), '--id', 'plain', '--title', 'First Game');
  assert.equal(plain.status, 0, plain.stderr);
  assert.doesNotMatch(plain.stdout, /reference level/);
});

test('RPG preproduction remains usable and explicit vertical-slice exit checks timed and replay evidence', (t) => {
  const pkg = game(t, 'prod-good');
  const manifest = { ...pkg.manifest, workflow: 'rpg' };
  cpSync(path.join(repo, 'harness/cli/test/fixtures/toy/game/index.html'), pkg.path(manifest.entry));
  write(pkg.path('ga.json'), manifest);
  const spec = read(path.join(repo, 'harness/skills', 'ga-production', 'workflows', 'rpg.json'));
  writeFileSync(pkg.path('design', 'rpg.md'), Object.keys(spec.documents['design/rpg.md']).map((header) =>
    '## ' + header + '\nThe port council grants access through signed commitments held by recurring allies. Each promise exposes a different route, oath and fallback through the charter.\n').join('\n'));
  write(pkg.path('game/data/archetypes.json'), ['broker', 'scout'].map((id) =>
    ({ id, role: 'crew', primaryVerb: 'trade', growthCurve: 'slow', counter: 'rival crew' })));
  write(pkg.path('game/data/quests.json'), ['ford', 'storm', 'council'].map((beat) =>
    ({ beat, location: 'port', objective: 'take charter', complication: 'rival bid', reward: 'access', failureState: 'appeal' })));
  write(pkg.path('game/data/encounters.json'), ['ford', 'council'].map((beat) =>
    ({ id: beat, beat, pressure: 'crowded quay', counterplay: 'call a witness', reward: 'a valid charter' })));
  const verify = (...args) => run('verify', pkg.root, '--only', 'production', '--json', ...args);
  const regular = verify();
  assert.equal(regular.status, 0, regular.stdout + regular.stderr);
  const milestone = ['--profile', 'portfolio', '--milestone', 'spring-council'];
  const missing = verify(...milestone);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stdout, /exit.json: missing file/);
  const directory = 'production/evidence/spring-council';
  mkdirSync(pkg.path(directory), { recursive: true });
  for (const filename of ['route.json', 'new.json', 'old.json']) write(pkg.path(directory, filename), { steps: ['witness'] });
  const record = {
    buildDigest: playableIdentity(pkg.root, manifest).digest,
    firstPlayer: { route: 'Port to council', start: 'Port', end: 'Charter passed', seconds: 600, uncoached: true, evidence: directory + '/route.json' },
    newContent: { data: 'game/data/encounters.json', id: 'council', outcome: 'Charter passed', evidence: directory + '/new.json' },
    regression: { seed: 17, outcome: 'Won', priorOutcome: 'Won', evidence: directory + '/old.json' },
  };
  const file = pkg.path(directory, 'exit.json');
  write(file, record);
  const result = verify(...milestone);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  record.firstPlayer.seconds = 0;
  record.regression.evidence = 'missing.json';
  record.buildDigest = 'stale';
  write(file, record);
  const bad = verify(...milestone);
  assert.equal(bad.status, 1, bad.stderr);
  for (const reason of ['stale or missing build digest', 'elapsed seconds', 'regression.evidence: missing file']) assert.ok(bad.stdout.includes(reason));
});

test('genre index routes settlement and freight to the corresponding cards', () => {
  const folder = path.join(repo, 'harness/skills/ga-game-design/genres');
  const index = readFileSync(path.join(folder, 'README.md'), 'utf8');
  assert.match(index, /^\| Domain \| Strongest genres/m);
  assert.match(index, /Physical and human geography.*city-builder\.md/);
  assert.doesNotMatch(index, /Physical and human geography.*builder-route\.md/);
  assert.match(index, /Economics and industrial engineering.*builder-route\.md/);
  assert.match(readFileSync(path.join(folder, 'city-builder.md'), 'utf8'), /^# City builder/);
  assert.match(readFileSync(path.join(folder, 'builder-route.md'), 'utf8'), /held-out layouts/);
  const workflows = readFileSync(path.join(repo, 'harness/skills/ga-production/workflows/README.md'), 'utf8');
  assert.match(workflows, /\[(?:City builder|城市建造|流域建造)\]\([^)]*\/city-builder\.md\)/);
  assert.doesNotMatch(workflows, /\[(?:City builder|城市建造|流域建造)\]\([^)]*\/builder-route\.md\)/);
});

test('A8 retries only out-of-window measurements and preserves actual static motion', async () => {
  const { measureArtFrame, evaluateArtFrames } = await import('../lib/artchecks.mjs');
  const motion = { intervalMs: 510, movingShare: 0, movingCells: 0 };
  const slow = { motionIntervalMs: 570, motion: null, motionReason: 'capture missed the 500–550 ms window' };
  const page = (frames) => ({ evaluate: async () => frames.shift() });
  const recovered = await measureArtFrame(page([slow, { motionIntervalMs: 510, motion }]));
  assert.deepEqual(recovered.motion, motion);
  assert.deepEqual(recovered.motionAttempts.map(({ intervalMs }) => intervalMs), [570, 510]);
  const missed = await measureArtFrame(page([slow, slow, slow, { motion }]));
  assert.equal(missed.motion, null);
  assert.equal(missed.motionAttempts.length, 3);
  const frame = { id: 'controlled', canvases: [], panels: [], outsideShare: 0 };
  assert.equal(evaluateArtFrames([{ ...frame, ...recovered }]).details.checks.A8.status, 'FAIL');
  assert.equal(evaluateArtFrames([{ ...frame, ...missed }]).details.checks.A8.status, 'NOT_RUN');
});

test('a read-only logged-out host check leaves the session pending before invoking the reviewer', (t) => {
  const pkg = game(t);
  const bin = scratch(t);
  writeFileSync(path.join(bin, 'codex'), '#!/bin/sh\nif [ "$1 $2" = "login status" ]; then echo "Not logged in"; exit 1; fi\necho "reviewer unexpectedly started" >&2\nexit 22\n', { mode: 0o755 });
  const child = spawnSync(process.execPath, [path.join(repo, 'harness/cli', 'ga.mjs'), 'session', 'review', pkg.root, '--host', 'codex', '--run', '--trusted-package'], {
    encoding: 'utf8', env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH },
  });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /authentication status is logged-out/);
  assert.doesNotMatch(child.stderr, /unexpectedly started/);
  assert.equal(existsSync(pkg.path('qa', 'sessions')), false);
});

test('local identity remains available beyond the community upload budget', (t) => {
  const pkg = game(t);
  const before = verificationDigest(pkg.root);
  const log = pkg.path('qa', 'sessions', 'large.log');
  mkdirSync(path.dirname(log), { recursive: true });
  writeFileSync(log, '');
  truncateSync(log, 65 * 1024 * 1024);
  assert.throws(() => packageDigest(pkg.root), /64 MiB file budget/);
  assert.equal(verificationDigest(pkg.root), before);
});

test('storefront refreshes leave verification and registry digests stable while game changes invalidate them', (t) => {
  const pkg = game(t);
  const store = pkg.path('store');
  mkdirSync(store);
  const cover = path.join(store, 'cover-16x9.en.webp');
  const unreserved = path.join(store, 'cover.webp');
  writeFileSync(cover, 'first cover');
  writeFileSync(unreserved, 'package input');
  const before = verificationDigest(pkg.root);
  const playable = playableIdentity(pkg.root, pkg.manifest).digest;
  assert.equal(packageDigest(pkg.root), before);
  writeFileSync(cover, 'new cover');
  writeFileSync(path.join(store, 'play.gif'), 'new preview');
  assert.equal(verificationDigest(pkg.root), before);
  assert.equal(packageDigest(pkg.root), before);
  assert.equal(playableIdentity(pkg.root, pkg.manifest).digest, playable);
  writeFileSync(unreserved, 'changed package input');
  const afterInputChange = verificationDigest(pkg.root);
  assert.notEqual(afterInputChange, before);
  assert.equal(packageDigest(pkg.root), afterInputChange);
  assert.equal(playableIdentity(pkg.root, pkg.manifest).digest, playable);
  writeFileSync(pkg.path(pkg.manifest.entry), 'updated game');
  assert.notEqual(verificationDigest(pkg.root), afterInputChange);
  assert.notEqual(playableIdentity(pkg.root, pkg.manifest).digest, playable);
});

test('a hung suite is cut by the per-suite watchdog and the next suite still runs', (t) => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-watchdog-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(path.join(here, 'fixtures', 'i18n-good'), root, { recursive: true });
  const run = spawnSync('node', [path.join(here, '..', 'ga.mjs'), 'verify', root, '--only', 'launch,determinism', '--json'],
    { encoding: 'utf8', env: { ...process.env, GA_SUITE_TIMEOUT_MIN: '0.0005' } });
  const suites = JSON.parse(run.stdout).suites;
  assert.equal(suites.launch.status, 'FAIL');
  assert.match(suites.launch.summary, /^suite timed out after/);
  assert.equal(suites.determinism.status, 'FAIL');
  assert.match(suites.determinism.summary, /timed out/);
});
