import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { playableIdentity } from '../lib/blind.mjs';
import { verificationDigest } from '../lib/registry.mjs';
import { prepareSession, runSession, sessionCommand, WORKBUDDY_BIN } from '../lib/session.mjs';

const require = createRequire(import.meta.url);

test('all independent session kinds launch fresh in the desktop host and keep the same output contracts', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga session-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'game'));
  writeFileSync(path.join(root, 'game', 'index.html'), '<body>Playable</body>');
  const ctx = {
    pkg: { root, manifest: { id: 'test', version: '1', entry: 'game/index.html' } },
    pack: path.join(root, 'isolated pack'),
    repo: path.join(root, "harness 'with spaces'"),
    builder: 'builder-id',
  };
  mkdirSync(ctx.pack);
  writeFileSync(path.join(ctx.pack, '.ga-blind.json'), JSON.stringify({ packId: 'test-pack' }));
  for (const [kind, output] of [
    ['review', 'qa/review.json'],
    ['art-review', 'qa/art-review.json'],
    ['blind', 'playtest.json'],
  ]) {
    const { cwd, cmd, out, promptFile } = prepareSession(kind, ctx, 'workbuddy');
    assert.equal(cwd, kind === 'blind' ? ctx.pack : root);
    assert.equal(cmd.cwd, cwd);
    assert.equal(path.basename(out), path.basename(output));
    assert.ok(out.startsWith(path.join(cwd, ...(kind === 'blind' ? [] : ['qa']), 'sessions') + path.sep));
    assert.equal(cmd.bin, '/Applications/WorkBuddy AI.app/Contents/Resources/app.asar.unpacked/cli/bin/codebuddy');
    assert.deepEqual(cmd.env, { CODEBUDDY_FORCE_LITE_WB_BUNDLE: '1' });
    const dirs = ['playwright', 'playwright-core'].map((pkg) => path.dirname(require.resolve(`${pkg}/package.json`)));
    dirs.push(path.join(ctx.repo, 'harness/cli', 'lib'));
    if (kind !== 'blind') dirs.push(path.join(ctx.repo, 'harness/skills'), path.join(ctx.repo, 'harness/cli'));
    assert.deepEqual(cmd.args, [
      '-p', '--allowedTools', 'Bash,Read,Write,Edit,Glob,Grep',
      '--add-dir', ...dirs,
      '--no-session-persistence', '--permission-mode', 'acceptEdits', '--',
    ]);
    assert.ok(cmd.shell.includes(`CODEBUDDY_FORCE_LITE_WB_BUNDLE='1' '${WORKBUDDY_BIN}' '-p'`));
    if (kind !== 'blind') assert.ok(cmd.shell.includes("harness '\\''with spaces'\\''"));
    const prompt = readFileSync(promptFile, 'utf8');
    assert.ok(prompt.includes(out));
    if (kind === 'blind') {
      assert.match(prompt, /Play normally with the localized opening guidance/);
      assert.match(prompt, /Capture actual opening and result screenshots/);
    } else if (kind === 'review') {
      assert.match(prompt, /audio probes and recording spectrogram.*owner judges sound/i);
    } else {
      assert.match(prompt, /Get the visual reviewer's actual decision/);
    }
  }
});

test('spec review prompt admits the frozen contract evidence and forbids game source and builder history', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga session-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'game'));
  writeFileSync(path.join(root, 'game', 'index.html'), '<body>Playable</body>');
  const ctx = {
    pkg: { root, manifest: { id: 'test', version: '1', entry: 'game/index.html' } },
    repo: root,
    builder: 'builder-id',
  };
  const { promptFile } = prepareSession('review', ctx, 'manual');
  const prompt = readFileSync(promptFile, 'utf8');

  assert.match(prompt, /production\/milestones\.json.*production\/STATE\.md/);
  assert.match(prompt, /RUN\.md for requirements about launch instructions, content boundaries or safety disclosures/);
  assert.match(prompt, /game\/assets\/manifest\.json and the workspace root THIRD_PARTY_NOTICES\.md/);
  assert.doesNotMatch(prompt, /game\/CREDITS\.md/);
  assert.match(prompt, /ga\.json \(env block only, including env\.capabilities\)/);
  assert.match(prompt, /Current-build environment verification is unavailable.*not_assessed/);
  assert.match(prompt, /env-card\.md/);
  assert.match(prompt, /Do not read game source \(including game\/\*\.js\) or the builder's conversation or session logs/);
  assert.match(prompt, /Every built visual or play verdict needs a screenshot/);
});

function reviewFixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga session-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const entry = 'game/index.html';
  const manifest = { id: 'test', version: '1', entry, env: { version: 1 } };
  mkdirSync(path.join(root, 'game'));
  mkdirSync(path.join(root, 'qa'));
  writeFileSync(path.join(root, entry), '<body>Playable</body>');
  writeFileSync(path.join(root, 'ga.json'), JSON.stringify(manifest));
  const build = playableIdentity(root, manifest);
  const report = {
    version: 1, game: manifest.id, gameVersion: manifest.version, scope: 'full',
    status: 'FAIL', digest: verificationDigest(root),
    suites: { env: { status: 'PASS', details: { parity: true } }, spec: { status: 'NOT_RUN' } },
  };
  return { ctx: { pkg: { root, manifest }, repo: root, builder: 'builder-id' }, build, report };
}

test('spec review stages only the environment suite from matching builds', async (t) => {
  for (const explicitDigest of [false, true]) {
    await t.test(explicitDigest ? 'report with buildDigest' : 'report with existing full package digest', (t) => {
      const { ctx, build, report } = reviewFixture(t);
      if (explicitDigest) {
        report.buildDigest = build.digest;
        report.suites.env.status = 'FAIL';
      }
      writeFileSync(path.join(ctx.pkg.root, 'qa', 'verification.json'), JSON.stringify(report));
      const { promptFile, ticket } = prepareSession('review', ctx, 'manual');
      const prompt = readFileSync(promptFile, 'utf8');
      const { identity } = JSON.parse(readFileSync(ticket, 'utf8'));
      const stagedFile = path.join(path.dirname(ticket), 'env-verification.json');
      assert.ok(prompt.includes(path.relative(ctx.pkg.root, stagedFile).split(path.sep).join('/')));
      assert.match(prompt, /Check gameVersion against "1" and buildDigest against this session ticket's buildDigest/);
      assert.deepEqual(JSON.parse(readFileSync(stagedFile, 'utf8')), {
        game: 'test', gameVersion: '1', buildDigest: identity.buildDigest, suites: { env: report.suites.env },
      });
    });
  }
});

test('spec review leaves requirements pending for stale or unavailable environment results', async (t) => {
  const cases = {
    'playable bytes changed at the same version': ({ ctx }) => {
      writeFileSync(path.join(ctx.pkg.root, ctx.pkg.manifest.entry), '<body>New build</body>');
    },
    'environment declaration changed at the same version': ({ ctx, build, report }) => {
      report.buildDigest = build.digest;
      ctx.pkg.manifest.env = { version: 1, tasks: { difficulties: [1, 2] } };
      writeFileSync(path.join(ctx.pkg.root, 'ga.json'), JSON.stringify(ctx.pkg.manifest));
    },
    'different game': ({ report }) => { report.game = 'another-game'; },
    'different version': ({ report }) => { report.gameVersion = '2'; },
    'different explicit buildDigest': ({ report }) => { report.buildDigest = 'sha256:wrong'; },
    'package changed during verification': ({ report }) => { report.infrastructureError = 'package changed during verification'; },
    'environment suite was not run': ({ report }) => { report.suites.env.status = 'NOT_RUN'; },
  };
  for (const [name, change] of Object.entries(cases)) {
    await t.test(name, (t) => {
      const fixture = reviewFixture(t);
      const { ctx, report } = fixture;
      change(fixture);
      writeFileSync(path.join(ctx.pkg.root, 'qa', 'verification.json'), JSON.stringify(report));
      const { promptFile, ticket } = prepareSession('review', ctx, 'manual');
      const prompt = readFileSync(promptFile, 'utf8');
      assert.match(prompt, /Current-build environment verification is unavailable.*not_assessed/);
      if (name === 'different explicit buildDigest') assert.match(prompt, /saved verification report has a stale playable buildDigest/);
      assert.doesNotMatch(prompt, /qa\/verification\.json|env-verification\.json/);
      assert.equal(existsSync(path.join(path.dirname(ticket), 'env-verification.json')), false);
    });
  }
});

test('session dispatch sends the full prompt and the desktop host environment to a child', async (t) => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'ga session-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const promptFile = path.join(cwd, "don't expand $(anything).prompt.md");
  const prompt = 'First line\nSecond line with "quotes" and a $ sign.\n';
  writeFileSync(promptFile, prompt);
  const cmd = sessionCommand('workbuddy', cwd, promptFile, path.join(cwd, 'last.md'), cwd, 'blind');
  const marker = 'GA_TEST_UNRELATED_HOST_ENV';
  const previous = process.env[marker];
  process.env[marker] = 'session-test-placeholder';
  t.after(() => { if (previous === undefined) delete process.env[marker]; else process.env[marker] = previous; });
  const fixture = [
    'if (process.env.GA_TEST_UNRELATED_HOST_ENV !== undefined) process.exit(17);',
    'console.log(JSON.stringify([process.cwd(), process.env.CODEBUDDY_FORCE_LITE_WB_BUNDLE, process.argv.slice(1)]));',
    'console.error("diagnostic");',
  ].join('\n');
  const code = await runSession({ promptFile, cmd: { ...cmd, bin: process.execPath, args: ['-e', fixture, '--', ...cmd.args] } });
  assert.equal(code, 0);
  const log = readFileSync(promptFile.replace('.prompt.md', '.log'), 'utf8').split('\n');
  assert.deepEqual(JSON.parse(log.find((line) => line.startsWith('['))), [realpathSync(cwd), '1', [...cmd.args, prompt]]);
  assert.ok(log.includes('diagnostic'));
});

test('session dispatch reports a missing host executable as a nonzero exit', async (t) => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'ga session-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const promptFile = path.join(cwd, 'review.prompt.md');
  writeFileSync(promptFile, 'Review');
  const code = await runSession({ promptFile, cmd: { bin: path.join(cwd, 'absent'), args: [], cwd } });
  assert.notEqual(code, 0);
  assert.match(readFileSync(path.join(cwd, 'review.log'), 'utf8'), /ENOENT/);
});

test('any agent CLI runs a session through GA_AGENT_COMMAND with the prompt as its last argument', async (t) => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'ga command-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const promptFile = path.join(cwd, 'blind.prompt.md');
  const prompt = 'Play it with "quotes" and $HOME left alone.\n';
  writeFileSync(promptFile, prompt);
  const script = path.join(cwd, 'agent.js');
  writeFileSync(script, `require('fs').writeFileSync(process.env.GA_REVIEW_OUT, JSON.stringify({ arg: process.argv.at(-1), model: process.env.GA_AGENT_MODEL, leak: process.env.GA_SESSION_LEAK ?? null }));`);
  const before = [process.env.GA_AGENT_COMMAND, process.env.GA_SESSION_LEAK];
  process.env.GA_AGENT_COMMAND = `${JSON.stringify(process.execPath)} ${JSON.stringify(script)}`;
  process.env.GA_SESSION_LEAK = 'x';
  t.after(() => {
    if (before[0] === undefined) delete process.env.GA_AGENT_COMMAND; else process.env.GA_AGENT_COMMAND = before[0];
    if (before[1] === undefined) delete process.env.GA_SESSION_LEAK; else process.env.GA_SESSION_LEAK = before[1];
  });
  const out = path.join(cwd, 'last.md');
  const cmd = sessionCommand('command', cwd, promptFile, out, cwd, 'blind', 'my-model');
  assert.equal(await runSession({ promptFile, cmd }), 0);
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')), { arg: prompt, model: 'my-model', leak: null });
  delete process.env.GA_AGENT_COMMAND;
  assert.throws(() => sessionCommand('command', cwd, promptFile, out, cwd, 'blind'), /GA_AGENT_COMMAND/);
});

test('command review sessions stage valid stdout JSON and leave malformed responses pending', async (t) => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'ga command review '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const promptFile = path.join(cwd, 'prompt.md');
  const outfile = path.join(cwd, 'verdict.json');
  const script = path.join(cwd, 'review host.mjs');
  writeFileSync(promptFile, 'Review these screenshots.');
  writeFileSync(script, `
    import { readFileSync } from 'node:fs';
    const prompt = readFileSync(0, 'utf8');
    if (process.env.GA_HOST_OPERATION !== 'blind') process.exit(3);
    console.log(process.argv[2] === 'bad' ? 'bad' : JSON.stringify({ prompt, verdict: 'pass' }));
  `);
  const command = (mode) => sessionCommand('command:' + JSON.stringify([process.execPath, script, mode]),
    cwd, promptFile, outfile, cwd, 'blind');
  assert.equal(await runSession({ promptFile, cmd: command('bad'), out: outfile }), 1);
  assert.equal(existsSync(outfile), false);
  assert.equal(await runSession({ promptFile, cmd: command('good'), out: outfile }), 0);
  assert.deepEqual(JSON.parse(readFileSync(outfile, 'utf8')), { prompt: 'Review these screenshots.', verdict: 'pass' });
});
