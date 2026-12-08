import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { shootRound, buildBoard, worldSuite } from '../lib/art.mjs';
import { outcome, dominance, restart, spec } from '../lib/suites.mjs';
import { playableIdentity } from '../lib/blind.mjs';
import { AGENT_SCRIPT, loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';
import { checkAudioCompanion, record, trustedStep } from '../lib/record.mjs';
import { readCatalogConfig } from '../lib/registry.mjs';
import { ux } from '../lib/ux.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const exec = promisify(execFile);
let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser?.close(); });

async function fixture(t, name) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-browser-verify-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(path.join(root, 'harness/cli', 'test', 'fixtures', name), dir, { recursive: true });
  const pkg = loadPackage(dir);
  const server = await serve(pkg.root, { scope: 'game' });
  t.after(() => server.close());
  return { pkg, browser, base: server.base, server, agentScript: AGENT_SCRIPT, thresholds: pkg.thresholds, shotsDir: pkg.path('qa', 'shots') };
}

test('every launch game ships the player Restart marker', () => {
  const { firstParty } = readCatalogConfig(root);
  assert.ok(firstParty.length > 0, 'the launch catalogue is empty');
  for (const id of firstParty) {
    const pkg = loadPackage(path.join(root, 'games', id));
    const html = readFileSync(pkg.path(pkg.manifest.entry), 'utf8');
    if (/<button\b[^>]*\bdata-ga-ui="restart"/.test(html)) continue;

    // Some games create the result button when they render the result.
    const hasMarker = readdirSync(pkg.path('game'), { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.m?js$/.test(entry.name))
      .some(({ name }) => /setAttribute\('data-ga-ui',\s*'restart'\)/
        .test(readFileSync(pkg.path('game', name), 'utf8')));
    assert.ok(hasMarker, `${id} is missing the player Restart marker`);
  }
});

test('restart checks the live result button as well as deterministic reset and restore', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-restart-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const game = path.join(dir, 'bakery');
  await exec(process.execPath, [path.join(root, 'harness/cli/ga.mjs'), 'init', game,
    '--id', 'bakery', '--title', 'Bakery', '--template', 'room-management']);
  const pkg = loadPackage(game);
  const server = await serve(game, { scope: 'game' });
  t.after(() => server.close());
  const ctx = { pkg, browser, base: server.base };
  const healthy = await restart(ctx);
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.equal(healthy.details.playerRestart.statusAfter, 'playing');

  const file = pkg.path('game/shell.js');
  const shell = readFileSync(file, 'utf8');
  const binding = 'ui.restart.onclick = ui.reset.onclick = restart;';
  assert.ok(shell.includes(binding));
  writeFileSync(file, shell.replace(binding, 'ui.reset.onclick = restart;'));
  const broken = await restart(ctx);
  assert.equal(broken.status, 'FAIL', broken.summary);
  assert.equal(broken.details.h0, broken.details.h1);
  assert.equal(broken.details.restoreOk, true);
  assert.equal(broken.details.playerRestart.statusAfter, 'lost');
});

test('restart waits for the real result after an animated reveal', async (t) => {
  const pkg = loadPackage(path.join(root, 'games/weather'));
  const server = await serve(pkg.root, { scope: 'game' });
  t.after(() => server.close());
  const report = await restart({ pkg, browser, base: server.base });
  assert.equal(report.status, 'PASS', JSON.stringify(report));
  assert.equal(report.details.playerRestart.statusBefore, 'lost');
  assert.equal(report.details.playerRestart.statusAfter, 'playing');
});

test('browser preflight writes a receipt for the exact entry and rejects an inaccessible route', async (t) => {
  const { pkg, base } = await fixture(t, 'toy');
  const helper = path.join(root, 'harness/cli/lib/session-browser.mjs');
  const receipt = pkg.path('receipt.json');
  const url = base + '/game/index.html';
  await exec(process.execPath, [helper, url, receipt, 'test-id']);
  assert.deepEqual(JSON.parse(readFileSync(receipt, 'utf8')), { id: 'test-id', url, httpStatus: 200 });
  await assert.rejects(exec(process.execPath, [helper, base + '/ga.json', pkg.path('missing.json'), 'test-id']), /HTTP 404/);
});

test('verify reports the playable file that changed while a suite was running', async (t) => {
  const { pkg } = await fixture(t, 'toy');
  const data = pkg.path('game', 'data.json');
  writeFileSync(data, '[]');
  const run = exec(process.execPath, [path.join(root, 'harness/cli/ga.mjs'), 'verify', pkg.root, '--only', 'launch', '--json']);
  run.child.stderr.once('data', () => writeFileSync(data, '[1]'));
  await assert.rejects(run, (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /launch started/);
    const result = JSON.parse(error.stdout);
    assert.equal(result.status, 'FAIL');
    assert.equal(result.suites.launch.status, 'PASS');
    assert.deepEqual(result.changedFiles, ['game/data.json']);
    assert.equal(result.infrastructureError, 'playable build changed during verification: game/data.json');
    return true;
  });
});

test('the session launcher verifies actual browser preflight from the dispatched host process', async (t) => {
  const { pkg } = await fixture(t, 'toy');
  const bin = pkg.path('test-bin');
  mkdirSync(bin);
  const helper = path.join(root, 'harness/cli/lib/session-browser.mjs');
  const host = `#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const path = require('node:path');
if (process.argv.slice(2).join(' ') === 'login status') {
  console.log('Logged in');
  process.exit(0);
}
const prompt = process.argv.at(-1);
const url = prompt.match(/^Open exactly (.+)\\. First run/m)[1];
const output = prompt.match(/^Write the verdict to (.+) instead of/m)[1];
const session = JSON.parse(prompt.match(/^Include the top-level property "session": (\\{.+\\})\\.$/m)[1]);
execFileSync(process.execPath, [${JSON.stringify(helper)}, url, path.join(path.dirname(output), 'browser.json'), session.id]);
writeFileSync(output, JSON.stringify({ session, builder: 'original builder', reviewer: 'independent test host', verdicts: [] }));
`;
  writeFileSync(path.join(bin, 'codex'), host, { mode: 0o755 });
  const result = await exec(process.execPath, [path.join(root, 'harness/cli/ga.mjs'), 'session', 'review',
    pkg.root, '--host', 'codex', '--run', '--trusted-package', '--builder', 'original builder'], {
    env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH },
  });
  assert.match(result.stdout, /PASS: independent verdict imported/);
  assert.match(result.stderr, /codex login: logged-in/);
  assert.equal(JSON.parse(readFileSync(pkg.path('qa/review.json'), 'utf8')).reviewer, 'independent test host');
});

test('a session-bound spec verdict stops applying when the playable bytes change', async (t) => {
  const ctx = await fixture(t, 'toy');
  const { pkg } = ctx;
  pkg.requirements = { version: 1, frozen: true, userWords: 'Show the farm', requirements: [
    { id: 'R1', source: 'user', quote: 'Show the farm', check: { kind: 'visual' } },
  ] };
  const game = await openGame(browser, pkg, ctx.base);
  try { await game.page.screenshot({ path: pkg.path('qa/review.png') }); }
  finally { await game.context.close(); }
  writeFileSync(pkg.path('qa/review.json'), JSON.stringify({ builder: 'builder', reviewer: 'reviewer',
    session: { buildDigest: playableIdentity(pkg.root, pkg.manifest).digest },
    verdicts: [{ id: 'R1', status: 'built', evidence: 'qa/review.png' }],
  }));
  assert.equal((await spec(ctx)).status, 'PASS');
  const file = pkg.path(pkg.manifest.entry);
  writeFileSync(file, readFileSync(file, 'utf8') + '<!-- newer build -->');
  const stale = await spec(ctx);
  assert.equal(stale.status, 'FAIL');
  assert.match(stale.details.rows[0].note, /older playable build/);
});

test('numeric readiness polling works without rAF, and failed injection is reported separately', async (t) => {
  const ctx = await fixture(t, 'toy');
  const file = ctx.pkg.path('game', 'delayed.html');
  const manifest = { ...ctx.pkg.manifest, entry: 'game/delayed.html' };
  const pkg = { ...ctx.pkg, manifest };
  const setup = 'window.requestAnimationFrame = () => 0; setTimeout(() => window.__GA__ = {version: 1}, 100);';
  writeFileSync(file, '<script>' + setup + '</script>');
  let game = await openGame(browser, pkg, ctx.base, { timeout: 2500 });
  try { assert.equal(game.apiReady, true, game.readinessError); assert.equal(game.agentReady, true, game.readinessError); }
  finally { await game.context.close(); }
  writeFileSync(file, '<meta http-equiv="Content-Security-Policy" content="script-src \'nonce-test\'"><script nonce="test">' + setup + '</script>');
  game = await openGame(browser, pkg, ctx.base, { timeout: 2500 });
  try {
    assert.equal(game.apiReady, true, game.readinessError);
    assert.equal(game.agentReady, false);
    assert.ok(game.readinessError);
    assert.match(game.errors.join('\n'), /Content Security Policy/i);
  } finally { await game.context.close(); }
});

test('outcome and dominance require valid corpora, and policy context concurrency follows the setting', async (t) => {
  const ctx = await fixture(t, 'toy');
  let active = 0, peak = 0;
  ctx.browser = { async newContext(opts) {
    peak = Math.max(peak, ++active);
    const context = await browser.newContext(opts);
    context.once('close', () => active--);
    return context;
  } };
  ctx.policyConcurrency = 2;
  assert.equal((await outcome(ctx)).status, 'PASS');
  assert.equal(peak, 2);
  const pkg = { ...ctx.pkg, manifest: { ...ctx.pkg.manifest, entry: 'game/absent.html' } };
  const absent = { ...ctx, pkg, _runs: undefined, policyConcurrency: 1 };
  peak = 0;
  const noOutcome = await outcome(absent);
  assert.equal(noOutcome.status, 'NOT_RUN');
  assert.equal((await dominance(absent)).status, 'NOT_RUN');
  assert.equal(peak, 1);
  assert.ok(noOutcome.details.corpus.every((sample) => sample.requested > 0 && sample.completed === 0 && sample.errors[0].httpStatus === 404));
});

test('named controls sharing a semantic verb are grouped without changing their replay IDs', async (t) => {
  const ctx = await fixture(t, 'toy');
  const file = ctx.pkg.path(ctx.pkg.manifest.entry);
  const original = readFileSync(file, 'utf8');
  const edited = original.replace("{id:'plant',label:", "{id:'plant',type:'tend',label:").replace("{id:'harvest',label:", "{id:'harvest',type:'tend',label:");
  assert.notEqual(edited, original);
  writeFileSync(file, edited);
  const grouped = await dominance(ctx);
  assert.ok(grouped.details.rows.some(({ type }) => type === 'tend'));
  assert.ok(!grouped.details.rows.some(({ type }) => ['plant', 'harvest'].includes(type)));
  assert.ok(ctx._runs.informed.flatMap(({ trace }) => trace).includes('harvest'));
  writeFileSync(file, original);
  const originalTypes = await dominance({ ...ctx, _runs: undefined });
  assert.ok(originalTypes.details.rows.some(({ type }) => type === 'plant'));
  assert.ok(originalTypes.details.rows.some(({ type }) => type === 'harvest'));
});

test('dominance passes a sequence of different moves and catches a shortcut absent from informed choices', async (t) => {
  const ctx = await fixture(t, 'toy');
  const file = ctx.pkg.path(ctx.pkg.manifest.entry);
  const source = (shortcut) => `<!doctype html><html lang="en"><title>Switches</title>
    <script>
    let turn, status;
    window.__GA__ = {
      version: 1,
      reset() { turn = 0; status = 'playing'; },
      state: () => ({ turn, status }),
      snapshot: () => ({ turn, status }),
      restore(snap) { ({ turn, status } = snap); },
      status: () => status,
      progress: () => turn / 3,
      legalActions: () => status === 'playing'
        ? [{id:'wait', idle:true}, {id:'a'}, {id:'b'}, {id:'shortcut'}] : [],
      actionTags(a) { return a.id === 'shortcut' ? ['K1:violate'] : []; },
      step({id}) {
        if (${shortcut} && id === 'shortcut') { status = 'won'; return; }
        if (id !== ['a', 'b', 'a'][turn]) { status = 'lost'; return; }
        if (++turn === 3) status = 'won';
      }
    };
    window.__GA__.reset();
    </script></html>`;
  writeFileSync(file, source(false));
  const healthy = await dominance(ctx);
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.ok(healthy.details.rows.every(({ win }) => win < 0.5));
  assert.ok(healthy.details.rows.some(({ type }) => type === 'shortcut'));

  writeFileSync(file, source(true));
  const broken = await dominance({ ...ctx, _runs: undefined });
  assert.equal(broken.status, 'FAIL', broken.summary);
  assert.match(broken.summary, /always "shortcut" wins 100%/);
  assert.equal(broken.details.rows.find(({ type }) => type === 'shortcut').win, 1);

  ctx.pkg.manifest.balance = { strategy: 'scripted' };
  const falseDeclaration = await dominance({ ...ctx, _runs: undefined });
  assert.equal(falseDeclaration.status, 'FAIL', falseDeclaration.summary);
  assert.match(falseDeclaration.summary, /offered 3 non-idle actions/);
  writeFileSync(file, source(false).replace("{id:'a'}, {id:'b'}, {id:'shortcut'}", "{id:['a','b','a'][turn]}"));
  const scripted = await dominance({ ...ctx, _runs: undefined });
  assert.equal(scripted.status, 'NOT_APPLICABLE', scripted.summary);
});

test('world measures a full DOM board and rejects a tiny scene with off-board controls', async (t) => {
  const ctx = await fixture(t, 'toy');
  ctx.pkg.manifest.platforms = ['desktop'];
  ctx.pkg.manifest.orientation = 'portrait';
  const file = ctx.pkg.path(ctx.pkg.manifest.entry);
  const original = readFileSync(file, 'utf8');
  const board = original.replace('<body><canvas', '<body><div id="board" data-ga-world-surface></div><canvas')
    .replace('</style>', '#c{display:none} #board{position:fixed;inset:0;background:#976e41}</style>');
  writeFileSync(file, board);
  const healthy = await worldSuite(ctx);
  assert.equal(healthy.status, 'PASS', healthy.summary);
  assert.ok(healthy.details.shots.every(({ worldShare, actions, actionsInWorld }) => worldShare >= 0.6 && actionsInWorld === actions));
  writeFileSync(file, board.replace('inset:0;background:#976e41', 'top:0;right:0;width:20vw;height:20vh;background:#976e41'));
  const tiny = await worldSuite(ctx);
  assert.equal(tiny.status, 'FAIL', tiny.summary);
  assert.match(tiny.details.problems.join('\n'), /game world fills|of actions sit on things in the world/);
});

test('art shot metadata covers fixed positions, phases and endings, and rejects missing required visits', async (t) => {
  const ctx = await fixture(t, 'toy');
  ctx.pkg.manifest.shots = { seeds: [1001], steps: [0, 'end'], visits: [{ kind: 'phase', id: 'mid', seed: 1001 }] };
  const shots = await shootRound(ctx, 95);
  assert.ok(shots.some(({ reasons, phase }) => reasons.includes('phase mid') && phase === 'mid'));
  assert.ok(shots.some(({ reasons, status }) => reasons.includes('end') && status === 'won'));
  ctx.pkg.manifest.shots.visits.push({ kind: 'event', id: 'nonexistent' });
  await assert.rejects(shootRound(ctx, 96), /never visited event nonexistent/);
  ctx.pkg.manifest.shots.visits = [];
  const file = ctx.pkg.path(ctx.pkg.manifest.entry);
  const source = readFileSync(file, 'utf8');
  const invalid = source
    .replace('window.__GA__={', 'let replayResets = 0; window.__GA__={')
    .replace('reset:(s)=>{reset(s);draw()}', 'reset:(s)=>{replayResets++; reset(s);draw()}')
    .replace('legalActions:legal,step,', "legalActions:()=>legal().filter((action) => replayResets < 2 || action.id !== 'plant'),step,");
  assert.notEqual(invalid, source);
  writeFileSync(file, invalid);
  await assert.rejects(shootRound(ctx, 97), /replay action "plant" unavailable/);
});

test('recording reports the device and browser errors when planning passed but capture startup failed', async (t) => {
  const ctx = await fixture(t, 'toy');
  const file = ctx.pkg.path(ctx.pkg.manifest.entry);
  const source = readFileSync(file, 'utf8');
  writeFileSync(file, source.replace('window.__GA__={', "if (!P.has('fast')) throw Error('renderer broke'); window.__GA__={"));
  await assert.rejects(record(ctx, { seed: 1001, serial: true, ffmpeg: false }),
    /desktop recording startup failed \(planned won on seed 1001, HTTP 200\).*renderer broke/);
});

test('recording input must be trusted and reproduce the planned state transition', async (t) => {
  const ctx = await fixture(t, 'toy');
  const game = await openGame(browser, ctx.pkg, ctx.base);
  try {
    const id = 'plant';
    const expected = await game.page.evaluate((id) => {
      const api = window.__GA__, hash = window.__GA_AGENTS__.hash;
      const initial = hash(api.state()), snapshot = api.snapshot();
      api.step(id);
      const next = hash(api.state());
      api.restore(snapshot);
      document.addEventListener('click', (event) => { window.clickWasTrusted = event.isTrusted; });
      return { initial, hash: next };
    }, id);
    await trustedStep(game.page, id, false, expected);
    assert.equal(await game.page.evaluate(() => window.clickWasTrusted), true);
    await assert.rejects(trustedStep(game.page, id, false, expected), /begins in a different state/);
  } finally { await game.context.close(); }
});

test('an audio companion binds event times and rejects skew; the art board labels the API replay', async (t) => {
  const ctx = await fixture(t, 'toy');
  const { pkg } = ctx;
  const dir = pkg.path('qa', 'video');
  mkdirSync(dir, { recursive: true });
  // Unit fixture for linkage checks. Recorder integration captures real video in record.test.mjs.
  writeFileSync(path.join(dir, 'sound.ogg'), 'OggS');
  const probe = pkg.path('qa', 'audio.json');
  const checks = { 'A8.ceremonies': { status: 'PASS' } };
  writeFileSync(probe, JSON.stringify({ game: pkg.manifest.id, checks }));
  const evidence = 'qa/video/companion.json';
  const item = { file: 'qa/video/sound.ogg', probe: 'qa/audio.json', events: [{ step: 3, audioSeconds: 2.08 }] };
  const clip = { outcome: 'won', device: 'desktop', steps: 5, timeline: [{ step: 3, time: 2.1, events: ['signal'] }] };
  const save = () => writeFileSync(pkg.path(evidence), JSON.stringify({ clips: { 'win-desktop': item } }));
  save();
  const audioCompanion = await checkAudioCompanion(pkg.root, evidence, [clip]);
  assert.equal(audioCompanion.clips['win-desktop'].events[0].videoSourceSeconds, 2.1);
  writeFileSync(path.join(dir, 'recording.json'), JSON.stringify({ audio: false, input: 'api', audioCompanion }));
  assert.match(readFileSync(buildBoard(pkg), 'utf8'), /API 回放 · 无声 · 有独立声音证据/);
  item.events[0].audioSeconds = 2.9;
  save();
  await assert.rejects(checkAudioCompanion(pkg.root, evidence, [clip]), /out of sync/);
  writeFileSync(probe, JSON.stringify({ game: 'another-package', checks }));
  await assert.rejects(checkAudioCompanion(pkg.root, evidence, [clip]), /needs probe results for toy/);
});

test('deadline loss needs a warning and a matching visible compound cause', async (t) => {
  const ctx = await fixture(t, 'ux-good');
  const file = ctx.pkg.path('game', 'desk.js');
  const original = readFileSync(file, 'utf8');
  const turnAdvance = "    state.day += variant === 'one-action-turn-wrong-clock' && state.status === 'won' ? 2 : 1;\n";
  assert.ok(original.includes(turnAdvance), 'deadline fixture must remove the normal turn increment');
  const changed = original
    .replace(turnAdvance, '')
    .replace("if (state.resources.confidence <= 0)", "state.day++;\n  if (state.day >= 4 && state.resources.capital < 15)")
    .replace("resources.confidence <= 10 && variant !== 'no-warning'", "state.day === 3 && resources.capital < 15")
    .replace('data-ga-threshold="0" data-ga-fail="below" data-ga-level="${danger ? \'danger\' : \'ok\'}"', '')
    .replace('data-ga-max="25">Capital ${resources.capital} / 25', `data-ga-max="25"
      data-ga-deadline="day" data-ga-due="4" data-ga-target="15" data-ga-level="${'${danger ? \'danger\' : \'ok\'}'}">
      <span data-ga-meter-label>Capital</span> ${'${resources.capital}'} / 15 by day 4
      ${'${danger ? \'<strong data-ga-warning>Deadline nearing</strong>\' : \'\'}'}`)
    .replace('<p data-ga-cause>${cause}</p>', '<p data-ga-cause="resources.capital">Capital fell short at the deadline.</p>');
  writeFileSync(file, changed);
  const good = await ux(ctx);
  assert.equal(good.details.checks.U9.status, 'PASS', good.details.checks.U9.summary);
  assert.equal(good.details.checks.U20.status, 'PASS', good.details.checks.U20.summary);
  assert.ok(good.details.checks.U9.details.losses.every(({ crossed, confirmation }) =>
    crossed[0]?.kind === 'deadline' && crossed[0].level === 'danger' && crossed[0].warned && confirmation === 'not sampled'));
  writeFileSync(file, changed.replace(' / 15 by day 4', ' by the deadline').replace('data-ga-cause="resources.capital"', 'data-ga-cause="unrelated"'));
  const bad = await ux(ctx);
  assert.equal(bad.details.checks.U9.status, 'FAIL', bad.details.checks.U9.summary);
  assert.equal(bad.details.checks.U20.status, 'FAIL', bad.details.checks.U20.summary);
});

test('restart clicks a result-only button and reaches an ending with the informed policy when random never ends', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-restart-ending-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cases = [
    // Genetics creates its Play again button when it renders the result.
    ['genetics', "again.addEventListener('click', () => {", "again.addEventListener('click', () => { return;", 'random'],
    // Random play in Orbit does not end within its step budget.
    ['orbit', "$('replay').addEventListener('click', () => {", "$('replay').addEventListener('click', () => { return;", 'informed'],
  ];
  for (const [id, handler, disabled, policy] of cases) {
    for (const broken of [false, true]) {
      const game = path.join(dir, `${id}-${broken ? 'broken' : 'healthy'}`);
      cpSync(path.join(root, 'games', id), game, { recursive: true });
      if (broken) {
        const file = path.join(game, 'game', 'main.js');
        const source = readFileSync(file, 'utf8');
        assert.ok(source.includes(handler), `${id} Restart handler moved`);
        writeFileSync(file, source.replace(handler, disabled));
      }
      const pkg = loadPackage(game);
      const server = await serve(game, { scope: 'game' });
      try {
        const r = await restart({ pkg, browser, base: server.base });
        assert.equal(r.details.playerRestart?.policy, policy, `${id}: ${r.summary}`);
        assert.equal(r.status, broken ? 'FAIL' : 'PASS', `${id}: ${r.summary}`);
      } finally {
        await server.close();
      }
    }
  }
});
