import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MAP_COLUMNS, MAP_ROWS } from '../content.mjs';
import { openBrowser, serve } from '../runtime.mjs';
import { difficulty } from '../suites.mjs';
import { EditorError, LEVELS, MAX_TEXT, openWorkspace } from './workspace.mjs';

export { checkContent } from './workspace.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/editor.css', ['editor.css', 'text/css']],
  ['/editor.js', ['editor.js', 'text/javascript']],
  ['/json-fields.js', ['json-fields.js', 'text/javascript']],
  ['/world.js', ['world.js', 'text/javascript']],
  ['/level-map.js', ['level-map.js', 'text/javascript']],
  ['/copy.js', ['copy.js', 'text/javascript']],
]);
const routes = new Set(['/api/inspect', '/api/save', '/api/difficulty', '/api/test-draft']);

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
}

async function payload(req) {
  let size = 0;
  const chunks = [];
  // Escapes in JSON can take up to six bytes per input character.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_TEXT * 6 + 4096) {
      req.resume();
      throw new EditorError('Request is too large', 413);
    }
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new EditorError('Expected a JSON request object', 400);
  }
}

async function measure({ pkg, text }, base, browser) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-editor-'));
  try {
    const file = path.join(dir, 'levels.json');
    await writeFile(file, text);
    const candidate = { ...pkg, path: (...parts) => parts.join('/') === LEVELS ? file : pkg.path(...parts) };
    return await difficulty({ pkg: candidate, browser, base, policyConcurrency: 1 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function serveEditor(dir, { browser: sharedBrowser } = {}) {
  const workspace = await openWorkspace(dir);
  const scope = workspace.pkg.manifest.entry.split('/')[0];
  // Preview data stays in the playable tree. Workspace documents use the editor API.
  if (!scope || scope.startsWith('.') || ['design', 'production', 'qa'].includes(scope) ||
      !workspace.pkg.manifest.entry.includes('/')) throw new EditorError('Expected a separate playable directory', 400);
  const preview = await serve(workspace.pkg.root, { scope, responseHeaders: { 'cache-control': 'no-store' } });
  const entry = workspace.pkg.manifest.entry.split('/').map(encodeURIComponent).join('/');
  const previewUrl = preview.base + '/' + entry + '?editor=1';
  let ownedBrowser;
  let measuring;
  const server = createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    const host = '127.0.0.1:' + req.socket.localPort;
    if (req.headers.host !== host) return json(res, 400, { error: 'Expected the loopback editor address' });
    const url = req.url.split('?')[0];
    try {
      if (req.method === 'GET' && assets.has(url)) {
        const [file, type] = assets.get(url);
        const body = await readFile(new URL(file, import.meta.url));
        res.setHeader('content-security-policy', "default-src 'self'; frame-src " + preview.base +
          "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        return res.writeHead(200, { 'content-type': type + '; charset=utf-8' }).end(body);
      }
      const lang = new URLSearchParams(req.url.split('?')[1]).get('lang');
      if (req.method === 'GET' && url === '/api/workspace') {
        return json(res, 200, {
          title: workspace.pkg.manifest.title, previewUrl, grid: { columns: MAP_COLUMNS, rows: MAP_ROWS },
          documents: await workspace.load(lang),
        });
      }
      if (!routes.has(url)) return json(res, 404, { error: 'Route not found' });
      if (req.method !== 'POST') return json(res, 405, { error: 'Expected POST' });
      if (req.headers.origin !== 'http://' + host) return json(res, 403, { error: 'Expected the editor origin' });
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(res, 415, { error: 'Expected application/json' });
      }
      const draft = await payload(req);
      if (url === '/api/inspect') return json(res, 200, await workspace.inspect(draft, lang));
      if (url === '/api/test-draft') {
        const result = await workspace.testDraft(draft, lang);
        return json(res, result.ok ? 200 : 422, result);
      }
      if (url === '/api/save') {
        const result = await workspace.save(draft, lang);
        return json(res, result.ok ? 200 : 422, result);
      }
      if (measuring) return json(res, 409, { error: 'A difficulty run is already in progress' });
      measuring = workspace.difficultyDraft(draft).then(async (candidate) => {
        if (!sharedBrowser && !ownedBrowser?.isConnected()) ownedBrowser = await openBrowser();
        return measure(candidate, preview.base, sharedBrowser ?? ownedBrowser);
      });
      try {
        return json(res, 200, await measuring);
      } finally {
        measuring = undefined;
      }
    } catch (error) {
      return json(res, error.status ?? 500, { error: error.message });
    }
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
  } catch (error) {
    await preview.close();
    throw error;
  }

  return {
    base: 'http://127.0.0.1:' + server.address().port,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      try {
        await ownedBrowser?.close();
      } finally {
        await preview.close();
      }
    },
  };
}
