import { readFileSync, createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerAuthoringTools } from './authoring/tools.mjs';
import { settingsServer } from './authoring/settings-server.mjs';
import { assetTypes } from './authoring/asset-types.mjs';

const host = '127.0.0.1';
const port = 31944;
const roots = {
  city: fileURLToPath(new URL('./city-runner', import.meta.url)),
  neon: fileURLToPath(new URL('./neon-runner', import.meta.url)),
};
const types = {
  ...assetTypes,
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

async function serve(req, res) {
  const fail = status => { res.statusCode = status; res.end(); };
  if (req.headers.host !== host + ':' + port) return fail(403);
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  try {
    const url = new URL(req.url, 'http://' + host);
    const route = url.pathname.match(/^\/(city|neon)(\/.*)?$/);
    const root = route ? roots[route[1]] : roots.neon;
    const path = decodeURIComponent(route ? route[2] || '/' : url.pathname);
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) return fail(404);
    const info = await stat(file);
    if (!info.isFile()) return fail(404);
    res.setHeader('Content-Type', types[extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Content-Length', info.size);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'");
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(file);
    stream.on('error', error => res.destroy(error));
    stream.pipe(res);
  } catch {
    fail(404);
  }
}

export const inject = ['skills'];

export function apply(ctx) {
  ctx.inject(['tools', 'workingDirectory'], registerAuthoringTools);
  const workflow = readFileSync(new URL('./authoring/craft-workflow.md', import.meta.url), 'utf8');
  ctx.skills.register({
    name: 'make-game',
    source: 'bundled',
    description: '贴上游戏链接，说「帮我复刻一下这个游戏」。完成后到游戏工具箱的「我的作品」试玩。',
    content: workflow,
    invocation: { modelInvocable: true, userInvocable: true },
  });
  ctx.effect(() => {
    const server = createServer(serve);
    server.on('error', error => console.error('[游戏工具箱] Neon Runner:', error.message));
    server.listen(port, host);
    server.unref();
    const settings = settingsServer();
    settings.on('error', error => console.error('[游戏工具箱] 设置:', error.message));
    settings.listen(31945, host);
    settings.unref();
    return () => {
      for (const listener of [server, settings]) {
        listener.close();
        listener.closeAllConnections();
      }
    };
  });
}
