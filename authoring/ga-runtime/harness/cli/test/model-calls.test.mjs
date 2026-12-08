import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { MODEL_PROMPT_LIMIT } from '../lib/arena.mjs';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const CLI = path.join(ROOT, 'harness/cli/ga.mjs');
const MARKET = 'harness/cli/test/fixtures/env-market';
const GLIDER = 'eval/agents/llm/run/glider/package';
const TMP = path.join(ROOT, '.ga-tmp');
const exec = promisify(execFile);
const rows = (body) => body.trim().split('\n').filter(Boolean).map(JSON.parse);
const modelLogs = (stderr) => rows(stderr.split('\n').filter((line) => line.startsWith('[ga model] '))
  .map((line) => line.slice('[ga model] '.length)).join('\n'));

async function failedEvolution(run) {
  const result = await run.catch((error) => error);
  assert.equal(result.code, 1, result.stderr);
  return result;
}

async function stubHost(t, script, host = 'codex') {
  await mkdir(TMP, { recursive: true });
  const dir = await mkdtemp(path.join(TMP, 'model-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = path.join(dir, 'calls.jsonl');
  await writeFile(calls, '');
  await writeFile(path.join(dir, host), `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs';
const log = process.env.GA_MODEL_TEST_CALLS;
const attempt = readFileSync(log, 'utf8').trim().split('\\n').filter(Boolean).length + 1;
const prompt = readFileSync(0, 'utf8');
appendFileSync(log, JSON.stringify({ prompt, args: process.argv.slice(2), started: Date.now() }) + '\\n');
${script}
`, { mode: 0o755 });
  return {
    dir,
    calls: async () => rows(await readFile(calls, 'utf8')),
    run: (...args) => exec(process.execPath, [CLI, ...args], {
      cwd: ROOT, env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH, GA_MODEL_TEST_CALLS: calls },
    }),
  };
}

test('arena model policy retries one timed-out host with backoff and preserves JSON stdout', async (t) => {
  const stub = await stubHost(t, `
if (attempt === 1) {
  process.stdout.write('{"');
  setInterval(() => {}, 1000);
} else {
  process.stdout.write('\`\`\`json\\n"open"\\n\`\`\`');
}
`);
  const { stdout, stderr } = await stub.run('arena', MARKET, '--policies', 'codex', '--n', '1',
    '--difficulty', '0', '--scenario', 'solo', '--model-timeout', '1000');
  assert.equal(JSON.parse(stdout).table[0].n, 1);
  const logs = modelLogs(stderr);
  const calls = await stub.calls();
  assert.equal(logs.length, 15);
  assert.equal(calls.length, logs.length);
  assert.equal(calls[0].prompt, calls[1].prompt);
  assert.ok(calls[1].started - calls[0].started >= 500);
  assert.deepEqual(logs.slice(0, 2).map(({ attempt, outcome, retry }) => [attempt, outcome, retry]),
    [[1, 'timeout', true], [2, 'ok', false]]);
  assert.ok(logs[0].durationMs >= 1000);
  assert.equal(logs[0].bytesOut, 2);
  assert.equal(logs[1].bytesOut, Buffer.byteLength('```json\n"open"\n```'));
  assert.ok(logs.every(({ timeoutMs, bytesIn }, index) =>
    timeoutMs === 1000 && bytesIn === Buffer.byteLength(calls[index].prompt)));
});

test('evolve caps long Glide Home traces and checks the generated ES module before selection', async (t) => {
  const stub = await stubHost(t, `
process.stdout.write(JSON.stringify({ language: 'js', source: 'module.exports.act = () => "wait";' }));
`);
  const out = path.join(stub.dir, 'out');
  const { stdout, stderr } = await failedEvolution(stub.run('evolve', GLIDER, '--champion', 'informed',
    '--reviser', 'codex', '--out', out, '--n', '1', '--train-n', '4', '--difficulty', '1',
    '--model-timeout', '4321'));
  const result = JSON.parse(stdout);
  assert.equal(result.champion, 'informed');
  assert.match(result.records[0].reason, /^Policy load check failed: Policy process exited/);
  assert.equal(result.records[0].status, 'error');
  assert.equal(result.records[0].accepted, false);
  assert.equal(result.records[0].interval, undefined);
  assert.match(await readFile(path.join(out, 'generation-1.mjs'), 'utf8'), /^module.exports/);
  const [log] = modelLogs(stderr);
  const [call, extra] = await stub.calls();
  assert.equal(extra, undefined);
  assert.equal(log.timeoutMs, 4321);
  assert.equal(log.outcome, 'ok');
  assert.equal(log.bytesIn, Buffer.byteLength(call.prompt));
  assert.ok(log.bytesIn <= MODEL_PROMPT_LIMIT);
  const data = JSON.parse(call.prompt.split('\n').at(-1));
  assert.equal(data.training[0].n, 4);
  assert.equal(data.training[0].examples.length, 3);
  for (const example of data.training[0].examples) {
    assert.ok(example.steps > 100);
    assert.ok(example.decisions.length >= 2 && example.decisions.length <= 6);
    assert.equal(example.decisions.at(-1).step, example.steps);
    assert.equal(typeof example.success, 'boolean');
    for (const frame of example.decisions) {
      assert.ok('move' in frame && 'reward' in frame);
      assert.ok(!('state' in frame) && !('hash' in frame));
    }
  }
});

test('evolve retries invalid JSON once and records a failed generation on repeated failure', async (t) => {
  const stub = await stubHost(t, 'process.stdout.write("not JSON");', 'claude');
  const out = path.join(stub.dir, 'out');
  const { stdout, stderr } = await failedEvolution(stub.run('evolve', MARKET, '--reviser', 'claude', '--out', out,
    '--train-n', '1', '--n', '1', '--scenario', 'solo'));
  const logs = modelLogs(stderr);
  const calls = await stub.calls();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].prompt, calls[1].prompt);
  assert.deepEqual(calls[0].args, ['-p', '--tools', '']);
  assert.deepEqual(logs.map(({ attempt, timeoutMs, outcome, retry }) => [attempt, timeoutMs, outcome, retry]),
    [[1, 120_000, 'invalid_json', true], [2, 120_000, 'invalid_json', false]]);
  const [start, failed] = rows(await readFile(path.join(out, 'selection.jsonl'), 'utf8'));
  assert.equal(start.modelTimeout, 120_000);
  assert.match(failed.reason, /attempt 2: invalid_json/);
  assert.equal(failed.status, 'error');
  assert.equal(failed.accepted, false);
  assert.deepEqual(JSON.parse(stdout).records, [failed]);
});

test('invalid timeouts and over-budget UTF-8 prompts fail before launching a host', async (t) => {
  const stub = await stubHost(t, 'process.stdout.write(JSON.stringify("open"));');
  await assert.rejects(stub.run('arena', MARKET, '--model-timeout'), /--model-timeout requires a value/);
  await assert.rejects(stub.run('evolve', MARKET, '--model-timeout', '2147483648'), /positive integer in milliseconds/);
  const policy = path.join(stub.dir, 'large.prompt.json');
  await writeFile(policy, JSON.stringify({ host: 'codex', prompt: '鱼'.repeat(9000) }));
  await assert.rejects(stub.run('arena', MARKET, '--policies', policy, '--n', '1', '--scenario', 'solo'),
    /exceeding the 24576-byte limit/);
  assert.deepEqual(await stub.calls(), []);
});

test('arena and evolve use the same command argv and JSON stdin/stdout contract', async (t) => {
  await mkdir(TMP, { recursive: true });
  const dir = await mkdtemp(path.join(TMP, 'model-command-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const script = path.join(dir, 'custom model.mjs');
  await writeFile(script, `
    import { readFileSync } from 'node:fs';
    const prompt = readFileSync(0, 'utf8');
    if (process.env.GA_HOST_OPERATION !== 'policy' || !prompt.length) process.exit(2);
    if (prompt.startsWith('Play one turn')) console.log(JSON.stringify('open'));
    else console.log(JSON.stringify({ language: 'js', source: 'export const act = () => "open";' }));
  `);
  const host = 'command:' + JSON.stringify([process.execPath, script]);
  const run = (...args) => exec(process.execPath, [CLI, ...args], { cwd: ROOT });
  const { stdout } = await run('arena', MARKET, '--policies', JSON.stringify([host]), '--n', '1', '--scenario', 'solo');
  assert.equal(JSON.parse(stdout).table[0].n, 1);
  const out = path.join(dir, 'out');
  const revision = await run('evolve', MARKET, '--reviser', host, '--out', out, '--train-n', '1', '--n', '1', '--scenario', 'solo');
  assert.equal(JSON.parse(revision.stdout).records[0].status, 'evaluated');
  assert.match(await readFile(path.join(out, 'generation-1.mjs'), 'utf8'), /export const act/);
  assert.equal(modelLogs(revision.stderr)[0].outcome, 'ok');

  await writeFile(script, "console.log(JSON.stringify({language:'prompt',host:'command:unapproved',prompt:'test'}));");
  const denied = await failedEvolution(run('evolve', MARKET, '--reviser', host, '--out', path.join(dir, 'denied'),
    '--train-n', '1', '--n', '1', '--scenario', 'solo'));
  const [record] = JSON.parse(denied.stdout).records;
  assert.match(record.reason, /approved host/);
  assert.equal(record.status, 'error');
});
