import { createServer } from 'node:http';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { loadEnv } from '../../../lib/env.mjs';
import { openPackageFile } from '../../../lib/runtime.mjs';
import { createAgentSeat, openSeatPolicy } from '../../../../skills/ga-environment/kit/agent-seat.mjs';
import { marketView, seats, worldEvents } from './game/market-view.mjs';
import { materializeFixture } from '../materialize.mjs';
import { act as fallback } from '../env-market/agents/informed.mjs';

const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json' };

export async function serveMarket(dir, {
  seed = 700041, difficulty = 3, port = 0, policySpec = 'informed', allowModel = false,
  maxCalls = 42, timeoutMs = 5000, traceFile, policyFactory,
} = {}) {
  dir = await realpath(dir);
  const env = await loadEnv(dir);
  let controller;
  let history = [];
  let events = [];
  let match = 0;
  let busy = false;
  let ready = false;

  async function reset() {
    ready = false;
    await controller?.close();
    const policy = policyFactory ? await policyFactory()
      : policySpec === 'informed' ? { act: fallback }
        : await openSeatPolicy(policySpec, { dir, env, allowModel, timeoutMs });
    try {
      env.reset({ seed, split: 'showcase', scenario: 'rival', difficulty });
      await policy.reset?.(0x1ca12);
      controller = createAgentSeat({ env, seat: 'rival', policy, fallback, maxCalls, timeoutMs });
    } catch (error) {
      await policy.close?.();
      throw error;
    }
    match++;
    events = [];
    history = [];
    ready = true;
    await persist();
  }

  function view() {
    const active = env.active()[0];
    const outcomes = active ? null : Object.fromEntries(seats.map((seat) => [seat, env.verify(seat)]));
    const legal = active === 'player' ? env.legal('player') : [];
    return { match, ...marketView(env.api.snapshot(), legal, events, outcomes, history) };
  }

  async function persist() {
    if (traceFile) await writeFile(traceFile, JSON.stringify(controller.trace(), null, 2) + '\n', { mode: 0o600 });
  }

  const json = (res, status, body) => res.writeHead(status, {
    'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
  }).end(JSON.stringify(body));
  const server = createServer(async (req, res) => {
    const host = `127.0.0.1:${req.socket.localPort}`;
    if (req.headers.host !== host) return res.writeHead(400).end();
    const route = req.url.split('?')[0];
    if (route === '/live' && req.method === 'GET') {
      return ready && !busy ? json(res, 200, view()) : json(res, 409, { error: 'Match busy' });
    }
    if (route === '/live' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== 'http://' + host) return res.writeHead(403).end();
      if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();
      let message;
      try {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024) break;
        }
        message = body.length <= 1024 ? JSON.parse(body) : null;
      } catch { return json(res, 400, { error: 'Invalid request' }); }
      if (!message || !['reset', 'human', 'agent'].includes(message.op)) {
        return json(res, 400, { error: 'Invalid match operation' });
      }
      if (busy || !ready || message.match !== match || message.revision !== env.api.snapshot().turn) {
        return json(res, 409, { error: 'Match has moved' });
      }
      const { op, action } = message;
      const actor = op === 'human' ? 'player' : 'rival';
      if (op !== 'reset' && (env.active()[0] !== actor ||
          (op === 'human' && !env.legal(actor).some(({ id }) => action === id)))) {
        return json(res, 422, { error: 'Illegal move' });
      }
      busy = true;
      try {
        if (op === 'reset') await reset();
        else {
          const before = env.api.snapshot();
          if (op === 'human') controller.stepHuman(actor, action);
          else await controller.stepAgent();
          const after = env.api.snapshot();
          events = worldEvents(before, after, actor);
          history.push(...events);
          await persist();
        }
        return json(res, 200, view());
      } catch (error) {
        console.error(error.message);
        return json(res, 500, { error: 'Match unavailable' });
      } finally { busy = false; }
    }
    if (req.method !== 'GET') return res.writeHead(405).end();
    const file = route === '/' ? 'index.html' : route.replace(/^\/(?:game\/)?/, '');
    if (!/^(?:index\.html|style\.css|ga-kernel\.js|rules\.js|main\.mjs|local-match\.mjs|market-view\.mjs|informed\.mjs|i18n\/(?:en|zh-CN)\.json)$/.test(file)) {
      return res.writeHead(404).end();
    }
    try {
      const { handle } = await openPackageFile(dir, ['game', ...file.split('/')]);
      try {
        const body = await handle.readFile();
        res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'text/javascript',
          'x-content-type-options': 'nosniff' }).end(body);
      } finally { await handle.close(); }
    } catch { if (!res.headersSent) res.writeHead(404).end(); }
  });
  try {
    if (traceFile) await mkdir(path.dirname(traceFile), { recursive: true });
    await reset();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    try { await controller?.close(); } finally { env.close(); }
    throw error;
  }
  return {
    url: `http://127.0.0.1:${server.address().port}/?live=1`,
    trace: () => controller.trace(),
    async close() {
      const stopped = new Promise((resolve) => server.close(resolve));
      try { await stopped; await controller.close(); } finally { env.close(); }
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    seed: { type: 'string', default: '700041' },
    difficulty: { type: 'string', default: '3' },
    port: { type: 'string', default: '0' },
    policy: { type: 'string', default: 'informed' },
    'allow-model': { type: 'boolean' },
    'max-calls': { type: 'string' },
    'timeout-ms': { type: 'string', default: '5000' },
    trace: { type: 'string', default: '.ga-tmp/market-row-trace.json' },
  } });
  const scratch = await mkdtemp(path.join(tmpdir(), 'ga-market-row-'));
  const dir = path.join(scratch, 'env-market-duo');
  try {
    materializeFixture('env-market-duo', dir);
    const app = await serveMarket(dir, {
      seed: Number(values.seed), difficulty: Number(values.difficulty), port: Number(values.port),
      policySpec: values.policy, allowModel: values['allow-model'],
      maxCalls: Number(values['max-calls'] ?? (['codex', 'claude'].includes(values.policy) ? 8 : 42)),
      timeoutMs: Number(values['timeout-ms']), traceFile: values.trace,
    });
    console.log(app.url);
    const stop = async () => {
      try { await app.close(); } finally { await rm(scratch, { recursive: true, force: true }); }
    };
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
  } catch (error) {
    await rm(scratch, { recursive: true, force: true });
    throw error;
  }
}
