import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const defaultCommand = fileURLToPath(new URL('../../cli/lib/commands-env.mjs', import.meta.url));

class GAClient {
  #id = 0;
  #pending = Promise.resolve();
  constructor(exchange) { this.exchange = exchange; }
  request(op, params = {}) {
    const id = ++this.#id;
    const result = this.#pending.then(async () => {
      const reply = await this.exchange({ id, op, params });
      if (reply.id !== id) throw new Error('Environment response id mismatch');
      if (reply.error) throw new Error(reply.error.message);
      return reply.result;
    });
    this.#pending = result.catch(() => {});
    return result;
  }
  describe() { return this.request('describe'); }
  reset(options) { return this.request('reset', options); }
  observe(seat) { return this.request('observe', { seat }); }
  legal(seat) { return this.request('legal', { seat }); }
  step(action, seat, clock) { return this.request('step', { ...clock, action, seat }); }
  stepMoves(moves, clock) { return this.request('step', { ...clock, moves }); }
  snapshot() { return this.request('snapshot'); }
  restore(snapshot) { return this.request('restore', { snapshot }); }
  verify(seat) { return this.request('verify', { seat }); }
  close() { return this.request('close'); }
}

export function connectHTTP(url) {
  return new GAClient(async (message) => {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message),
    });
    return response.json();
  });
}

export function connectStdio(dir, { command = process.execPath, args = [defaultCommand, 'env', dir] } = {}) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const iterator = lines[Symbol.asyncIterator]();
  let fault;
  child.on('error', (error) => { fault = error; });
  child.stdin.on('error', (error) => { fault = error; });
  const client = new GAClient(async (message) => {
    if (fault) throw fault;
    child.stdin.write(JSON.stringify(message) + '\n');
    const { value, done } = await iterator.next();
    if (done) throw fault || new Error('Environment process exited');
    return JSON.parse(value);
  });
  const close = client.close.bind(client);
  const ended = new Promise((resolve) => child.once('close', resolve));
  client.close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      try { await close(); }
      finally { child.stdin.end(); }
    }
    await ended;
  };
  return client;
}
