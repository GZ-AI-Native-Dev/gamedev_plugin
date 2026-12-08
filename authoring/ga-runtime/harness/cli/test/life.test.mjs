import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { lifeSuite } from '../lib/life.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { Cast } from '../../skills/ga-build/kit/life/cast.js';
import { Dialogue, diorama } from '../../skills/ga-build/kit/life/stage.js';

test('cast follows routed goals, faces partners and recovers from reactions', () => {
  const cast = new Cast([
    { id: 'porter', at: [0, 0], speed: 2 },
    { id: 'keeper', at: [2, 2] },
  ], { route: (_from, goal) => [[0, 1], goal] });
  cast.send('porter', [2, 1], { object: 'winch', arrive: 'work' });
  const a = cast.get('porter');
  assert.equal(a.state, 'walk');
  assert.deepEqual(a.facing, [0, 1]);
  cast.advance(1000);
  assert.deepEqual(a.at, [1, 1]);
  cast.advance(500);
  assert.deepEqual(a.at, [2, 1]);
  assert.equal(a.state, 'work');
  assert.equal(a.goal.object, 'winch');
  cast.cue('porter', 'fail', { action: 'release', look: 'keeper', duration: 300 });
  assert.equal(a.clip.action, 'release');
  assert.deepEqual(a.facing, [0, 1]);
  cast.advance(299);
  assert.equal(a.state, 'fail');
  cast.advance(1);
  assert.equal(a.state, 'work');
  cast.reset();
  assert.equal(a.clip, null);
  assert.deepEqual(a.at, [0, 0]);
  const stage = diorama();
  assert.ok(stage.depth(1, 1) > stage.depth(0, 1));
  assert.ok(stage.point(1, 1, 18).y < stage.point(1, 1).y);
});

test('dialogue plays in order, shares an exchange ID, and skips immediately', () => {
  const talk = new Dialogue();
  const a = { speaker: 'porter', to: 'keeper', key: 'lines.porter' };
  const b = { speaker: 'keeper', to: 'porter', key: 'lines.keeper' };
  assert.ok(talk.say([a, b]));
  const exchange = talk.active.exchange;
  assert.equal(talk.active.key, a.key);
  assert.equal(talk.say([b]), false);
  talk.advance(1800);
  assert.equal(talk.active.key, b.key);
  assert.equal(talk.active.exchange, exchange);
  talk.clear();
  assert.equal(talk.active, null);
  assert.ok(talk.say([b]));
  assert.equal(talk.active.kind, 'bark');
  assert.notEqual(talk.active.exchange, exchange);
});

test('ga init can ship self-contained, current copies of the life kit', () => {
  const script = new URL('../../skills/ga-build/kit/life/sync.mjs', import.meta.url);
  const result = spawnSync(process.execPath, [fileURLToPath(script), '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('life gate calibrates against a living diorama and a static board', { timeout: 60000 }, async (t) => {
  const browser = await openBrowser();
  try {
    for (const fixture of ['diorama', 'static']) {
      const dir = fileURLToPath(new URL(`./fixtures/life-${fixture}/`, import.meta.url));
      const server = await serve(dir);
      try {
        const pkg = loadPackage(dir);
        if (fixture === 'static') pkg.manifest.life = { cast: 'ensemble', dialogueSampleStartMs: 100 };
        const result = await lifeSuite({ pkg, browser, base: server.base });
        t.diagnostic(`${fixture}: ${result.status} ${result.summary}`);
        if (fixture === 'diorama') {
          assert.equal(result.status, 'PASS', JSON.stringify(result.details));
          assert.equal(result.details.npcInteractions, 1);
          assert.equal(result.details.largestCast, 3);
          assert.ok(result.details.stateChanges > 0);
          assert.ok(result.details.actions.every((a) => a.reactions.some((r) => r.prompt)));
          assert.deepEqual(result.details.depthModes, ['isometric']);
        } else {
          assert.equal(result.status, 'FAIL');
          assert.match(result.summary, /fewer than two visible characters/);
          assert.match(result.summary, /no reciprocal NPC exchange shown/);
          assert.match(result.summary, /no measurable world depth/);
        }
      } finally {
        await server.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test('a declared idle dialogue window captures a staged bark without changing action timing', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-life-dialogue-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  await cp(new URL('./fixtures/life-diorama/', import.meta.url), root, { recursive: true });
  const pkg = loadPackage(root);
  pkg.manifest.life = { cast: 'ensemble', dialogueSampleStartMs: 3800 };
  const source = pkg.path('game.js');
  const original = await readFile(source, 'utf8');
  const edited = original.replace('speaking ?? (turn ? actors[0] : null)',
    'speaking ?? (turn === 0 && now - started >= 4400 ? actors[0] : null)');
  assert.notEqual(edited, original);
  await writeFile(source, edited);
  const browser = await openBrowser();
  const server = await serve(root);
  try {
    const result = await lifeSuite({ pkg, browser, base: server.base });
    assert.equal(result.status, 'PASS', result.summary);
    assert.equal(result.details.barks, 1);
    assert.equal(result.details.dialogueSampleStartMs, 3800);
    assert.equal(result.details.responseMs, 300);
    assert.ok(result.details.actions.every(({ reactions }) => reactions.some(({ prompt }) => prompt)));
  } finally {
    await browser.close();
    await server.close();
  }
});

test('an abstract board passes on visible idle motion and a frozen board fails', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-life-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  await cp(new URL('./fixtures/life-static/', import.meta.url), root, { recursive: true });
  const pkg = loadPackage(root);
  pkg.manifest.life = { cast: 'scene' };
  pkg.manifest.platforms = ['desktop'];
  const entry = pkg.path(pkg.manifest.entry);
  const source = await readFile(entry, 'utf8');
  const live = source.replace('window.__GA__.reset();', `window.__GA__.reset();
    function animate(now) {
      paint();
      g.fillStyle = '#ffffff';
      g.fillRect(Math.floor(now / 4) % 270, 40, 45, 30);
      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);`);
  const browser = await openBrowser();
  const server = await serve(root);
  try {
    const ctx = { pkg, browser, base: server.base };
    const frozen = await lifeSuite(ctx);
    assert.equal(frozen.status, 'FAIL', frozen.summary);
    assert.equal(frozen.details.density, 0);
    await writeFile(entry, live);
    const moving = await lifeSuite(ctx);
    assert.equal(moving.status, 'PASS', moving.summary);
    assert.equal(moving.details.cast.status, 'NOT_APPLICABLE');
    assert.ok(moving.details.density >= 0.5);
  } finally {
    await browser.close();
    await server.close();
  }
});
