import assert from 'node:assert/strict';
import test from 'node:test';
import { handleRequest } from '../../../gamehub/stats-worker/worker.mjs';

function fixture() {
  const records = new Map();
  const env = {
    STATS: {
      async get(key) { return records.get(key) ?? null; },
      async put(key, value) { records.set(key, value); },
      async list({ prefix, cursor }) {
        const keys = [...records.keys()].filter((key) => key.startsWith(prefix));
        const offset = Number(cursor ?? 0);
        return {
          keys: keys.slice(offset, offset + 1).map((name) => ({ name })),
          list_complete: offset + 1 >= keys.length,
          cursor: String(offset + 1),
        };
      },
    },
    HUB_ORIGINS: 'https://hub.example.org, http://localhost:4400',
    CATALOG_URL: 'https://hub.example.org/hub/catalog.json',
    IP_HASH_SECRET: 'test-only-secret-for-worker-unit-tests',
  };
  let day = '2026-12-03';
  const request = (path, options = {}) => handleRequest(new Request(`https://stats.example.org${path}`, options), env, {
    now: () => new Date(day),
    fetchCatalog: async (url) => {
      assert.equal(url, env.CATALOG_URL);
      return Response.json({ games: [{ id: 'pond' }, { id: 'lake' }] });
    },
  });
  const post = (event, headers = {}) => request('/event', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.8', 'Content-Type': 'application/json', ...headers },
    body: typeof event === 'string' ? event : JSON.stringify(event),
  });
  return { records, request, post, setDay: (value) => { day = value; } };
}

test('returns daily IP-deduplicated per-game totals across KV pages', async () => {
  const { records, request, post, setDay } = fixture();
  const play = { game: 'pond', kind: 'play' };
  const download = { game: 'pond', kind: 'download' };
  const agentRun = { game: 'pond', kind: 'agent-run', caller: 'agent' };
  assert.deepEqual(await (await request('/stats')).json(), {
    totals: { plays: 0, downloads: 0, agentRuns: 0 },
    games: { pond: { plays: 0, downloads: 0, agentRuns: 0 }, lake: { plays: 0, downloads: 0, agentRuns: 0 } },
  });
  const posts = await Promise.all([
    post(play), post(play), post(agentRun), post({ ...agentRun, caller: 'human' }), post({ ...play, game: 'lake' }),
    post(play, { 'CF-Connecting-IP': '203.0.113.9' }),
    post(download), post(download), post({ ...download, game: 'lake' }),
  ]);
  assert.ok(posts.every((response) => response.status === 204));
  assert.equal(records.size, 6);
  setDay('2026-12-04');
  assert.equal((await post(play)).status, 204);
  assert.equal((await post(download)).status, 204);
  const result = await request('/stats', { headers: { Origin: 'https://hub.example.org' } });
  assert.equal(result.headers.get('Access-Control-Allow-Origin'), 'https://hub.example.org');
  assert.equal(result.headers.get('Vary'), 'Origin');
  assert.deepEqual(await result.json(), {
    totals: { plays: 4, downloads: 3, agentRuns: 1 },
    games: { pond: { plays: 3, downloads: 2, agentRuns: 1 }, lake: { plays: 1, downloads: 1, agentRuns: 0 } },
  });
  const hashes = new Set();
  for (const [key, value] of records) {
    assert.match(key, /^event:(pond|lake):(play|download|agent-run):[a-f0-9]{64}$/);
    assert.equal(value, '');
    hashes.add(key.split(':').at(-1));
  }
  assert.equal(hashes.size, 8);
});

test('allows only configured browser origins, and rejects unknown IDs and malformed events', async () => {
  const { records, request, post } = fixture();
  const play = { game: 'pond', kind: 'play' };
  const arbitrary = await post(play, { Origin: 'https://other.example.org' });
  assert.equal(arbitrary.status, 403);
  assert.equal(arbitrary.headers.has('Access-Control-Allow-Origin'), false);
  const preflight = await request('/event', {
    method: 'OPTIONS', headers: { Origin: 'http://localhost:4400', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'http://localhost:4400');
  assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'POST');
  assert.equal(preflight.headers.has('Access-Control-Allow-Credentials'), false);
  assert.equal((await request('/event')).status, 405);
  assert.equal((await request('/missing')).status, 404);
  for (const event of [{ ...play, game: 'unlisted' }, { ...play, kind: ['play'] }, { ...play, caller: 'human' },
    { ...play, kind: 'download', caller: 'human' }, { game: 'unlisted', kind: 'download' },
    { ...play, kind: 'agent-run' }, { ...play, fake: 'additional data' }, '{', 'x'.repeat(1025)]) {
    assert.equal((await post(event)).status, 400);
  }
  assert.equal((await post(play, { 'CF-Connecting-IP': '' })).status, 400);
  assert.equal(records.size, 0);
});
