import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../lib/env.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const taskFields = {
  plain: ['days', 'target'],
  realtime: ['spacing', 'target'],
  scene: ['maxTurns', 'tripLimits'],
  '3d': ['endAt', 'maxArmor'],
};

const policies = {
  plain({ observation: o }) {
    if (!o.waterLeft) return 'wait';
    return `tend-plot-${o.growth.indexOf(Math.max(...o.growth))}`;
  },
  realtime({ observation: o }) {
    const target = o.waves[0]?.spark ?? o.lane;
    return o.lane < target ? 'right' : o.lane > target ? 'left' : 'wait';
  },
  scene({ observation: o }) {
    return o.upper.every(({ x, y }, i) => x === o.sockets[i].x && y === o.sockets[i].y)
      ? 'upper' : 'lower';
  },
  '3d'({ observation: o, legal }) {
    if (o.scoutActive) return 'fire';
    if (o.z > -2) return 'forward';
    if (o.shieldOpen && legal.some(({ id }) => id === 'pulse')) return 'pulse';
    return 'wait';
  },
};

function play(env, view, choose) {
  for (let i = 0; i < 150 && view.status === 'playing'; i++) {
    assert.equal(env.verify(), null);
    const action = choose(view);
    assert.ok(view.legal.some(({ id }) => id === action), action);
    view = env.step({ action });
  }
  assert.notEqual(view.status, 'playing');
  assert.deepEqual(view.outcomes.player, env.verify());
  assert.equal(view.outcomes.player.outcome, view.status);
  assert.deepEqual(view.active, []);
  assert.deepEqual(view.legal, []);
  return view;
}

for (const [engine, policy] of Object.entries(policies)) {
  test(`ga init --engine ${engine} ships a private, playable headless task on every difficulty`, async (t) => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'ga-starter-env-'));
    t.after(() => rmSync(tmp, { recursive: true, force: true }));
    const dir = path.join(tmp, engine);
    execFileSync(process.execPath, [cli, 'init', dir, '--engine', engine, '--id', 'starter-env', '--title', 'Starter test']);
    const env = await loadEnv(dir);
    const { difficulties, splits } = env.manifest.env.tasks;
    assert.ok(difficulties.length >= 3);
    assert.throws(() => env.reset({ split: 'heldout', seed: splits.train.from, difficulty: difficulties[0] }),
      /Seed is outside split/);

    for (const split of ['train', 'heldout']) {
      const seed = splits[split].from;
      const specs = [];
      for (const difficulty of difficulties) {
        const task = { split, seed, difficulty };
        const start = env.reset(task);
        const snapshot = env.snapshot();
        assert.deepEqual(Object.keys(snapshot.task.spec).sort(), taskFields[engine]);
        specs.push(JSON.stringify(snapshot.task.spec));
        const leak = env.leakCheck();
        assert.deepEqual(leak, { pass: true, variants: 3, leaks: [] });
        assert.deepEqual(env.reset(task), start);
        assert.deepEqual(env.snapshot(), snapshot);

        const win = play(env, start, policy);
        assert.equal(win.outcomes.player.success, true, `${split} difficulty ${difficulty}`);
        assert.equal(win.rewards.player, 1);
        const loss = play(env, env.restore(snapshot), () => 'wait');
        assert.equal(loss.outcomes.player.success, false);
        assert.equal(loss.rewards.player, -1);
        assert.ok(win.outcomes.player.score > loss.outcomes.player.score);
      }
      assert.equal(new Set(specs).size, difficulties.length);
    }
  });
}
