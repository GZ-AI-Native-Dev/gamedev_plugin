import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { publicUrl } from './public-url.mjs';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path => fileURLToPath(new URL(path, import.meta.url));
const windows = process.platform === 'win32';
const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
const node = process.env.DSH_GAME_NODE || (windows ? join(programFiles, 'nodejs', 'node.exe') : 'node');
const chrome = process.env.DSH_GAME_CHROME || (windows
  ? join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe') : undefined);
const python = process.env.DSH_GAME_BROWSER_PYTHON || here('../../../work/cli-anything-venv/Scripts/python.exe');
const serverPath = here('../node_modules/@apireno/domshell/dist/index.js');
const proxyPath = here('../node_modules/@apireno/domshell/bin/domshell-proxy.js');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function runObserver(url, port, token, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(python, [here('./observe.py'), url.href], {
      cwd: here('../'), windowsHide: true, signal,
      env: { ...process.env, DSH_GAME_NODE: node, DSH_GAME_DOMSHELL_PROXY: proxyPath,
        DOMSHELL_PORT: String(port), DOMSHELL_TOKEN: token, PYTHONUTF8: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      if (output.length > 250000) child.kill();
    });
    child.once('error', reject);
    child.once('close', code => {
      try {
        const result = JSON.parse(output.trim());
        if (code || result.error) throw new Error(result.error || 'CLI-Anything browser observation failed.');
        resolve(result);
      } catch (error) {
        reject(error);
      }
    });
  });
}

export async function observeGame(input, signal) {
  const url = await publicUrl(input);
  if (!existsSync(python)) throw new Error('The CLI-Anything Browser Python runtime is unavailable.');
  const token = randomBytes(24).toString('hex');
  const [wsPort, httpPort] = await Promise.all([freePort(), freePort()]);
  const temp = await mkdtemp(join(tmpdir(), 'dsh-game-browser-'));
  const timeout = AbortSignal.timeout(40000);
  const operation = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const server = spawn(node, [serverPath, '--host', '127.0.0.1', '--port', String(wsPort),
    '--mcp-port', String(httpPort), '--domains', url.hostname, '--allow-write', '--log-file', join(temp, 'audit.log')],
  { env: { ...process.env, DOMSHELL_TOKEN: token }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let serverError;
  let connected = false;
  let bridgeOutput = '';
  server.once('error', error => { serverError = error; });
  server.stderr.setEncoding('utf8').on('data', data => {
    bridgeOutput = (bridgeOutput + data).slice(-4096);
    if (/Extension v\S+ connected/i.test(bridgeOutput)) connected = true;
  });
  const stopped = new Promise(resolve => server.once('close', resolve));
  let browser;
  try {
    browser = await chromium.launchPersistentContext(join(temp, 'profile'), { executablePath: chrome, headless: true, timeout: 12000,
      ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'] });
    const cdp = await browser.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: here('./domshell-extension') });
    const options = await browser.newPage();
    await options.goto(`chrome-extension://${id}/options.html`);
    await options.evaluate(values => chrome.storage.local.set(values),
      { ws_enabled: true, ws_token: token, ws_port: wsPort });
    await options.close();
    const deadline = Date.now() + 8000;
    while (!connected && Date.now() < deadline) {
      operation.throwIfAborted();
      if (serverError || server.exitCode !== null) throw serverError || new Error('DOMShell stopped during startup.');
      await delay(150, undefined, { signal: operation });
    }
    if (!connected) throw new Error('The isolated DOMShell extension did not complete its connection.');
    const observation = await runObserver(url, httpPort, token, operation);
    if (!observation.visibleText) {
      const openedPage = browser.pages().find(page => page.url() === observation.opened.url);
      if (openedPage) {
        const text = await openedPage.locator('body').innerText({ timeout: 3000 });
        observation.visibleText = text.trim().slice(0, 12500);
        observation.textSource = 'Rendered page opened by DOMShell';
      }
    }
    return observation;
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
    await stopped;
    if (dirname(resolve(temp)) === resolve(tmpdir())) {
      await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    }
  }
}
