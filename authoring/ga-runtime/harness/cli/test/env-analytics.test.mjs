import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { detectCaller, reportAgentRun } from '../lib/env-analytics.mjs';

const origin = 'https://stats.example.org';

function stateHome(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'ga-analytics-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('classifies agent hosts, scripts and an interactive human', async () => {
  assert.equal(await detectCaller({ CURSOR_TRACE_ID: 'present' }, true, () => []), 'agent');
  assert.equal(await detectCaller({}, true, () => ['zsh', 'codex-cli']), 'agent');
  assert.equal(await detectCaller({}, false, () => []), 'agent');
  assert.equal(await detectCaller({}, true, () => ['zsh', 'Terminal']), 'human');
});

test('agent telemetry honors opt-outs, minimizes payload and tolerates sender failure', async (t) => {
  const state = stateHome(t);
  const messages = [];
  const calls = [];
  const sender = (url, event) => {
    calls.push({ url, event });
    throw new Error('service unreachable');
  };
  const options = { sender, notice: (message) => messages.push(message), isTTY: true, parents: () => [] };
  for (const env of [{}, { GA_HUB_STATS: origin + '/' }, { GA_HUB_STATS: origin, GA_NO_ANALYTICS: '1' },
    { GA_HUB_STATS: origin, DO_NOT_TRACK: '1' }, { GA_HUB_STATS: origin, GA_ENV_ANALYTICS_HANDLED: '1' }]) {
    await reportAgentRun('pond', { ...options, env: { ...env, XDG_STATE_HOME: state } });
  }
  assert.equal(calls.length, 0);
  assert.equal(messages.length, 0);
  await reportAgentRun('pond', { ...options, env: { GA_HUB_STATS: origin, XDG_STATE_HOME: state } });
  await reportAgentRun('lake', { ...options, env: { GA_HUB_STATS: origin, XDG_STATE_HOME: state, CODEX: 'present' } });
  assert.deepEqual(calls, [
    { url: origin + '/event', event: { game: 'pond', kind: 'agent-run', caller: 'human' } },
    { url: origin + '/event', event: { game: 'lake', kind: 'agent-run', caller: 'agent' } },
  ]);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /GA_NO_ANALYTICS=1 or DO_NOT_TRACK=1/);
  assert.equal(readFileSync(path.join(state, 'game-anything/analytics-notice'), 'utf8'), '');
});

test('ga env reports once and keeps stdout reserved for environment protocol messages', (t) => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const packageDir = path.join(import.meta.dirname, 'fixtures/env-market');
  const sender = `globalThis.fetch = async (url, request) => {
    process.stderr.write(JSON.stringify({ url, event: JSON.parse(request.body) }) + '\\n');
    return new Response(null, { status: 204 });
  };`;
  const preload = 'data:text/javascript;base64,' + Buffer.from(sender).toString('base64');
  const state = stateHome(t);
  const invoke = () => spawnSync(process.execPath, ['--import', preload, 'harness/cli/ga.mjs', 'env', packageDir], {
    cwd: root, encoding: 'utf8', input: '{"id":1,"op":"describe"}\n{"id":2,"op":"close"}\n', timeout: 10000,
    env: { ...process.env, GA_HUB_STATS: origin, GA_NO_ANALYTICS: '0', DO_NOT_TRACK: '0',
      GA_ENV_ANALYTICS_HANDLED: '0', XDG_STATE_HOME: state },
  });
  const child = invoke();
  assert.equal(child.status, 0, child.stderr);
  const responses = child.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(responses.length, 2);
  assert.equal(responses[0].result.id, 'env-market');
  assert.equal(responses[1].id, 2);
  const [notice, reported] = child.stderr.trim().split('\n');
  assert.match(notice, /GameHub counts an agent environment download/);
  assert.deepEqual(JSON.parse(reported), {
    url: origin + '/event', event: { game: 'env-market', kind: 'agent-run', caller: 'agent' },
  });
  const next = invoke();
  assert.equal(next.status, 0, next.stderr);
  assert.equal(next.stderr.trim(), reported);
});
