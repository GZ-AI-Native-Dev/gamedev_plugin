import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import vm from 'node:vm';
import { MessageChannel, receiveMessageOnPort, Worker, workerData } from 'node:worker_threads';

import { runtimeSource } from '../../agent-api/js/env-runtime.mjs';
export { seededRandom, stateHash } from '../../agent-api/js/env-runtime.mjs';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const check = (condition, message) => { if (!condition) throw new Error(message); };

const VM_CPU_LIMIT_US = 1_000_000;
// Node's VM watchdog counts wall time. Leave room for scheduler stalls while
// bounding hangs (including on Node releases without threadCpuUsage).
const VM_WALL_LIMIT_MS = 5000;
const WORKER_TIMEOUT = 10_000;
const MAX_SOURCE_BYTES = 4 * 1024 * 1024;
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
const API_METHODS = ['reset', 'state', 'status', 'legalActions', 'step', 'progress', 'snapshot', 'restore', 'actionTags', 'phase'];
const ENV_METHODS = ['reset', 'observe', 'legal', 'tools', 'step', 'snapshot', 'restore', 'verify', 'leakCheck', 'active', 'seats', 'hash'];
const idleWorkers = new FinalizationRegistry((worker) => { void worker.terminate(); });

export function waitForWorkerReply(port, latch, timeout) {
  const deadline = performance.now() + timeout;
  // The latch only wakes this thread; the queued reply decides. The worker posts before it sets the latch,
  // so the set from an earlier message (such as the ready signal) can land after this request cleared it.
  // A set latch with no reply is therefore cleared and waited on again until the deadline.
  for (;;) {
    const reply = receiveMessageOnPort(port);
    if (reply) return reply.message;
    Atomics.store(latch, 0, 0);
    const queued = receiveMessageOnPort(port);
    if (queued) return queued.message;
    const remaining = deadline - performance.now();
    if (remaining <= 0 || Atomics.wait(latch, 0, 0, remaining) === 'timed-out') return;
  }
}

// This function and the runtime below it execute in the guest realm. The only values passed
// between the worker and the guest on each operation are primitive JSON strings.
function createBridge() {
  const parse = JSON.parse;
  const stringify = JSON.stringify;
  let runtime;
  return (wire, namespace) => {
    try {
      const [op, args] = parse(wire);
      if (op === 'init') {
        const [manifest, identity] = args;
        const name = manifest.env?.rulesGlobal;
        const rules = namespace ? namespace.rules ?? namespace.default
          : name ? window[name] : window.GAME_RULES ?? window.Switchyard;
        runtime = createRuntime(manifest, identity, window.GAKernel, rules);
        return stringify({ ok: true, value: { mode: runtime.mode, version: runtime.api.version } });
      }
      const receiver = op.startsWith('api.') ? runtime.api : runtime;
      const method = op.startsWith('api.') ? op.slice(4) : op;
      return stringify({ ok: true, value: receiver[method](...args) });
    } catch (error) {
      return stringify({ ok: false, message: typeof error?.message === 'string' ? error.message : 'Rules operation failed' });
    }
  };
}

async function startEnvWorker() {
  const { sources, initial, port, latch } = workerData;
  const context = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate',
  });
  const checkCpu = (start) => {
    if (!start) return;
    const { user, system } = process.threadCpuUsage(start);
    check(user + system <= VM_CPU_LIMIT_US, 'Environment exceeded its 1 s CPU execution budget');
  };
  const runScript = (script) => {
    const start = process.threadCpuUsage?.();
    const result = script.runInContext(context, { timeout: VM_WALL_LIMIT_MS });
    checkCpu(start);
    return result;
  };
  const run = (code, filename) => runScript(new vm.Script(code, { filename }));
  const dispatch = new vm.Script('__gaDispatch(__gaInput, globalThis.__gaModule)', { filename: 'ga-env-operation' });
  const fail = (message) => JSON.stringify({ ok: false, fatal: true, message });
  const invoke = (input) => {
    let output;
    try {
      Object.defineProperty(context, '__gaInput', { value: input, configurable: true });
      output = runScript(dispatch);
    } catch {
      // A value thrown by a game may have getters. Keep its inspection inside the VM.
      return fail('Environment operation timed out or could not complete inside the sandbox');
    }
    if (typeof output !== 'string' || Buffer.byteLength(output) > MAX_MESSAGE_BYTES) {
      return fail('Invalid environment response or response exceeds 8 MiB');
    }
    return output;
  };
  let stage = 'could not initialize its sandbox';
  try {
    run(`var window = Object.create(null);
      delete globalThis.SharedArrayBuffer;
      delete globalThis.Atomics;
      delete globalThis.WebAssembly;
      const __gaDispatch = (() => {
        ${runtimeSource}
        return (${createBridge.toString()})();
      })();`, 'ga-env-bootstrap');
    stage = 'could not load game/ga-kernel.js within its execution budget';
    run(sources[0], 'game/ga-kernel.js');
    stage = 'could not load game/rules.js within its execution budget';
    let classic;
    try { classic = new vm.Script(sources[1], { filename: 'game/rules.js' }); }
    catch (error) {
      if (!/^export\s/m.test(sources[1])) throw error;
    }
    if (classic) runScript(classic);
    else {
      stage = 'ES module rules require node --experimental-vm-modules';
      check(vm.SourceTextModule, stage);
      stage = 'could not load self-contained ES module rules within their execution budget';
      const module = new vm.SourceTextModule(sources[1], { context, identifier: 'game/rules.js' });
      await module.link(() => { throw new Error('Bundle rule imports into game/rules.js'); });
      const start = process.threadCpuUsage?.();
      await module.evaluate({ timeout: VM_WALL_LIMIT_MS });
      checkCpu(start);
      Object.defineProperty(context, '__gaModule', { value: module.namespace });
    }
    stage = 'could not build its rules runtime within the execution or message budget';
    port.postMessage(invoke(initial));
  } catch {
    port.postMessage(fail('Environment ' + stage));
    port.close();
    return;
  }
  port.on('message', (input) => {
    // Publish the reply before marking this request complete.
    port.postMessage(invoke(input));
    Atomics.store(latch, 0, 1);
    Atomics.notify(latch, 0);
  });
}

if (workerData?.gaHeadlessEnv === true) await startEnvWorker();

async function openEnvWorker(sources, manifest, identity) {
  const { port1, port2 } = new MessageChannel();
  const latch = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { gaHeadlessEnv: true, sources, port: port2, latch, initial: JSON.stringify(['init', [manifest, identity]]) },
    transferList: [port2], env: {}, execArgv: vm.SourceTextModule ? ['--experimental-vm-modules'] : [],
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
  });
  let fault;
  function close() {
    fault ??= new Error('Environment worker is closed');
    port1.close();
    void worker.terminate();
  }
  function decode(wire) {
    const result = JSON.parse(wire);
    if (!result.ok) {
      const error = new Error(result.message);
      if (result.fatal) { fault = error; close(); }
      throw error;
    }
    return result.value;
  }
  let meta;
  try {
    const wire = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Environment worker startup timed out')), WORKER_TIMEOUT);
      const finish = (callback) => (value) => { clearTimeout(timer); callback(value); };
      const rejectStartup = finish(reject);
      worker.on('error', (error) => { fault = error; rejectStartup(error); });
      worker.once('exit', (code) => {
        fault ??= new Error('Environment worker exited (' + code + ')');
        rejectStartup(fault);
      });
      port1.once('message', finish(resolve));
    });
    meta = decode(wire);
  } catch (error) {
    close();
    throw error;
  }
  worker.unref();
  port1.unref();

  function call(op, args) {
    if (fault) throw fault;
    const wire = JSON.stringify([op, args]);
    check(Buffer.byteLength(wire) <= MAX_MESSAGE_BYTES, 'Environment request exceeds 8 MiB');
    Atomics.store(latch, 0, 0);
    port1.postMessage(wire);
    const reply = waitForWorkerReply(port1, latch, WORKER_TIMEOUT);
    if (reply === undefined) {
      fault = new Error('Environment worker exceeded its time or memory budget');
      close();
      throw fault;
    }
    return decode(reply);
  }
  idleWorkers.register(call, worker, call);
  const methods = (names, prefix = '') => Object.fromEntries(names.map((name) => [name, (...args) => call(prefix + name, args)]));
  return {
    manifest, identity, mode: meta.mode, api: { version: meta.version, ...methods(API_METHODS, 'api.') },
    ...methods(ENV_METHODS), close: () => { idleWorkers.unregister(call); close(); },
  };
}

export async function loadEnv(dir) {
  const root = await realpath(dir);
  const { openPackageFile } = await import('./runtime.mjs');
  async function read(parts) {
    let opened;
    try { opened = await openPackageFile(root, parts); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      throw new Error(`Headless environments require ${parts.join('/')} in ${dir}`);
    }
    const { handle, size, file } = opened;
    try {
      check(size <= MAX_SOURCE_BYTES, 'Environment source exceeds 4 MiB: ' + file);
      const data = Buffer.alloc(size + 1);
      let offset = 0;
      while (offset < data.length) {
        const { bytesRead } = await handle.read(data, offset, data.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      check(offset === size, 'Environment source changed while reading: ' + file);
      return data.toString('utf8', 0, size);
    } finally { await handle.close(); }
  }
  const [manifestText, ...sources] = await Promise.all([
    read(['ga.json']), read(['game', 'ga-kernel.js']), read(['game', 'rules.js']),
  ]);
  const manifest = JSON.parse(manifestText);
  const digest = createHash('sha256').update(JSON.stringify([sources, manifest.env ?? null])).digest('hex');
  const identity = Object.freeze({ id: manifest.id, version: manifest.version, digest });
  return openEnvWorker(sources, manifest, identity);
}

const MAX_REQUEST = 4 * 1024 * 1024;
function protocol(env) {
  let closed = false;
  return function request(message) {
    const id = message?.id ?? null;
    try {
      check(isRecord(message) && !closed, 'Expected a request on an open environment');
      const p = message.params ?? {};
      check(isRecord(p), 'Expected object params');
      let result;
      switch (message.op) {
        case 'describe': result = { ...env.identity, ...(env.manifest.env ?? {}) }; break;
        case 'reset': result = env.reset(p); break;
        case 'observe': result = env.observe(p.seat, p.view); break;
        case 'legal': result = env.legal(p.seat); break;
        case 'seats': result = env.seats(); break;
        case 'tools': result = env.tools(p.seat, p.legal !== false); break;
        case 'step': result = env.step(p); break;
        case 'snapshot': result = env.snapshot(); break;
        case 'restore': result = env.restore(p.snapshot); break;
        case 'verify': result = env.verify(p.seat); break;
        case 'leak-check': result = env.leakCheck(); break;
        case 'close': result = null; closed = true; break;
        default: throw new Error('Unknown operation');
      }
      return { id, result };
    } catch (error) {
      return { id, error: { message: error.message } };
    }
  };
}

function parseRequest(body, request) {
  try {
    check(Buffer.byteLength(body) <= MAX_REQUEST, 'Request exceeds 4 MiB');
    return request(JSON.parse(body));
  } catch (error) { return { id: null, error: { message: error.message } }; }
}

export async function serveStdio(env, input = process.stdin, output = process.stdout) {
  const lines = createInterface({ input, crlfDelay: Infinity });
  const request = protocol(env);
  for await (const line of lines) {
    let closed = false;
    const response = parseRequest(line, (message) => {
      const result = request(message);
      closed = message?.op === 'close' && !result.error;
      return result;
    });
    await new Promise((resolve, reject) => output.write(JSON.stringify(response) + '\n',
      (error) => error ? reject(error) : resolve()));
    if (closed) { lines.close(); break; }
  }
}

export async function serveHTTP(env, port = 0) {
  const request = protocol(env);
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.host !== '127.0.0.1:' + req.socket.localPort || req.method !== 'POST' || req.url !== '/' || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
      res.writeHead(400).end(JSON.stringify({ id: null, error: { message: 'POST JSON to /' } }));
      return;
    }
    let body = '', size = 0, closed = false;
    req.setEncoding('utf8');
    try {
      for await (const chunk of req) {
        size += Buffer.byteLength(chunk);
        if (size <= MAX_REQUEST) body += chunk;
      }
      if (size > MAX_REQUEST) {
        res.writeHead(413).end(JSON.stringify({ id: null, error: { message: 'Request exceeds 4 MiB' } }));
        return;
      }
      const response = parseRequest(body, (message) => {
        const result = request(message);
        closed = message?.op === 'close' && !result.error;
        return result;
      });
      res.end(JSON.stringify(response), () => { if (closed) server.close(); });
    } catch { res.destroy(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/',
    closed: new Promise((resolve) => server.once('close', resolve)),
    close: () => new Promise((resolve, reject) => server.close((error) =>
      error && error.code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve())),
  };
}
