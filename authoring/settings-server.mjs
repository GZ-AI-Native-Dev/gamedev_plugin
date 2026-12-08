import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { providerSettings, saveProvider, testProvider } from './craft-provider.mjs';
import { buildStatus, startProviderCheck } from './craft-build.mjs';
import { rawVerification, startVerification, verificationGames, verificationStatus } from './full-verification.mjs';

export function settingsServer(port = 31945) {
  const host = '127.0.0.1:' + port;
  let workspace;
  let check;
  let starting = false;

  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'");
    function json(status, data) {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(data));
    }
    if (req.headers.host !== host) return json(403, { error: '无效的访问来源。' });
    try {
      const pages = { '/': 'settings-ui.html', '/settings-ui.js': 'settings-ui.js',
        '/verify': 'verification-ui.html', '/verification-ui.js': 'verification-ui.js' };
      if (req.method === 'GET' && Object.hasOwn(pages, req.url)) {
        const file = pages[req.url];
        res.setHeader('Content-Type', file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8');
        return res.end(await readFile(new URL('./' + file, import.meta.url)));
      }
      if (req.headers['x-dsh-game-settings'] !== '1'
        || (req.method === 'POST' && req.headers.origin !== 'http://' + host)) {
        return json(403, { error: '请从游戏工作台打开设置。' });
      }
      if (req.method === 'GET' && req.url === '/api/verify-games') return json(200, await verificationGames());
      const audit = /^\/api\/verify\/([a-z][a-z0-9-]{1,47})(\/report)?$/.exec(req.url);
      if (audit) {
        const [, id, report] = audit;
        if (req.method === 'POST' && !report) return json(202, await startVerification(id));
        if (req.method === 'GET' && !report) return json(200, await verificationStatus(id));
        if (req.method === 'GET' && report) {
          const result = await rawVerification(id);
          return result ? json(200, result) : json(404, { error: '验收报告尚未生成。' });
        }
      }
      if (req.method === 'GET' && req.url === '/api/settings') return json(200, await providerSettings());
      if (req.method === 'POST' && req.url === '/api/save') {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 8192) return json(413, { error: '设置内容太长。' });
          chunks.push(chunk);
        }
        return json(200, await saveProvider(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
      }
      if (req.method === 'POST' && req.url === '/api/test') return json(200, await testProvider());
      if (req.method === 'POST' && req.url === '/api/build') {
        if (starting) return json(409, { error: '构建测试正在启动。' });
        starting = true;
        try {
          if (check && (await buildStatus(check, workspace)).running) {
            return json(409, { error: '构建测试已在运行。' });
          }
          workspace ||= await mkdtemp(join(tmpdir(), 'dsh-craft-check-'));
          check = (await startProviderCheck(workspace)).id;
        } finally {
          starting = false;
        }
      } else if (req.method !== 'GET' || req.url !== '/api/build') {
        return json(404, { error: '找不到此操作。' });
      }
      if (!check) return json(200, { running: false, status: 'idle' });
      const result = await buildStatus(check, workspace);
      return json(200, { running: result.running, status: result.status, stage: result.stage,
        validGame: Boolean(result.appFolder), generatedDraft: Boolean(result.draftFolder), note: result.note });
    } catch (error) {
      return json(400, { error: error.message });
    }
  });
}
