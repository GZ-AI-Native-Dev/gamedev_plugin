import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { loadEnv } from '../../../cli/lib/env.mjs';
import { tableProblems } from '../../../cli/lib/i18n.mjs';
import { loadPackage } from '../../../cli/lib/runtime.mjs';
import { compileRules } from '../_shared/build-rules.mjs';
import { forecastFiles } from './materialize.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
const variants = ['default', 'tram-yard', 'print-room'];
const choices = ['fly-sun', 'fly-cloud', 'fly-rain', 'fly-storm', 'fly-fog'];
const clone = (value) => JSON.parse(JSON.stringify(value));

function game(files, config = JSON.parse(files['game/data/rules.json'])) {
  const window = {};
  const rules = compileRules(config, files['game/data/environment.source.txt'], files['game/data/domain.source.txt']);
  runInNewContext(files['game/ga-kernel.js'] + rules, { window });
  const kernel = window.GAKernel(window.GAME_RULES);
  kernel.api.reset(1);
  return kernel;
}

function settle(k, trend = 'temp-warmer', outcome = 'fly-sun') {
  assert(k.api.step(trend));
  assert(k.api.step(outcome));
  return k.S.history.at(-1);
}

test('the launch wire actions are staged and both forecasts settle together', () => {
  const k = game(forecastFiles());
  const G = k.api;
  assert.deepEqual(clone(G.legalActions().map(({ id }) => id)), ['temp-warmer', 'temp-cooler', 'wait']);
  assert(!G.step('fly-sun'));
  assert.equal(k.def.env.verify(k.S), null);
  assert(G.step('temp-warmer'));
  assert.deepEqual(clone(G.legalActions().map(({ id }) => id)), [...choices, 'wait']);
  assert.equal(k.def.env.reward(k.S), 0);
  assert.equal(k.S.history.length, 0);
  assert(G.step('fly-sun'));
  assert.equal(k.S.day, 2);
  assert.equal(k.S.trust, 9);
  assert.equal(k.S.hits, 1);
  assert.equal(k.def.env.reward(k.S), 0.5);
  G.reset(1);
  const idle = settle(k, 'wait', 'wait');
  assert.equal(idle.temp, 'same');
  assert.equal(idle.fc, 'cloud');
  assert.equal(idle.lazy, true);
});

test('the forecast table governs the same seed and actions after a rebuild', () => {
  const files = forecastFiles();
  const original = game(files);
  const config = JSON.parse(files['game/data/rules.json']);
  config.outcomeScore[0][0] = 4;
  const revised = game(files, config);
  assert.deepEqual(clone(original.def.env.observe(original.S)), clone(revised.def.env.observe(revised.S)));
  assert.equal(settle(original).ds, 2);
  assert.equal(settle(revised).ds, 4);
  assert.equal(revised.S.trust - original.S.trust, 2);
});

test('double stakes, cap and wrong-class halving apply in order', () => {
  const k = game(forecastFiles());
  const snap = k.api.snapshot();
  snap.trust = 59;
  snap.briefs[0].bigDay = true;
  k.api.restore(snap);
  const cap = settle(k);
  assert.equal(cap.ds, 4);
  assert.equal(cap.dt, 2);
  assert.equal(cap.trust, 60);
  assert.equal(cap.delta, 1);

  k.api.restore(snap);
  const miss = settle(k, 'temp-cooler', 'fly-storm');
  assert.equal(miss.ds, -4);
  assert.equal(miss.dt, -2);
  assert.equal(miss.trust, 26);
  assert(miss.halved);
  assert.equal(k.def.env.reward(k.S), -1);

  snap.trust = 1;
  k.api.restore(snap);
  settle(k, 'temp-cooler', 'fly-storm');
  assert.equal(k.api.status(), 'lost');
  assert.equal(k.def.env.reward(k.S), -2);
  assert.deepEqual(clone(k.def.env.verify(k.S)), {
    success: false, outcome: 'lost', score: 0, metrics: { hits: 0, days: 1, grandpaHits: 0 },
  });
  assert.equal(k.api.legalActions().length, 0);

  snap.tier = 1;
  snap.trust = 9;
  k.api.restore(snap);
  const practice = settle(k, 'temp-cooler', 'fly-storm');
  assert(practice.blown);
  assert(!practice.halved);
  assert.equal(practice.trust, 3);
});

test('trend thresholds include both endpoints and leave the inner band steady', () => {
  const k = game(forecastFiles());
  const snap = k.api.snapshot();
  const { threshold } = k.def.config.trend;
  for (const [change, expected] of [[threshold, 'warmer'], [threshold - 1, 'same'],
    [1 - threshold, 'same'], [-threshold, 'cooler']]) {
    snap.timeline[1].load = snap.timeline[0].load + change;
    k.api.restore(snap);
    assert.equal(settle(k).tact, expected, 'change ' + change);
  }
});

test('all three materializations share the runtime and ship distinct data and locales', () => {
  const packages = variants.map((name) => forecastFiles(name));
  for (const file of ['game/index.html', 'game/shell.js', 'game/scene.js', 'game/ga-kernel.js',
    'game/tutorial.mjs', 'game/data/domain.source.txt', 'agents/informed.mjs']) {
    assert(packages.every((files) => files[file] === packages[0][file]), file);
  }
  const manifests = packages.map((files) => JSON.parse(files['ga.json']));
  assert.equal(new Set(manifests.map(({ domain }) => domain)).size, 3);
  assert.equal(new Set(manifests.map(({ style }) => style.pack)).size, 3);
  assert(manifests.every(({ env }) => JSON.stringify(env) === JSON.stringify(manifests[0].env)));
  const openingCodes = packages.map((files) => {
    const k = game(files);
    return k.def.env.observe(k.S).signals.join(',');
  });
  assert.equal(new Set(openingCodes).size, 3);
  for (const files of packages) {
    const en = JSON.parse(files['game/i18n/en.json']);
    const zh = JSON.parse(files['game/i18n/zh-CN.json']);
    assert.deepEqual(Object.keys(en), Object.keys(zh));
    assert.match(zh.title, /\p{Script=Han}/u);
    assert.equal(en.outcomes.length, 5);
  }
  const customized = forecastFiles('tram-yard', { id: 'test-junction', title: 'Test Junction', titleZh: '车场试玩' });
  assert.equal(JSON.parse(customized['ga.json']).title, 'Test Junction');
  assert.equal(JSON.parse(customized['theme.json']).id, 'test-junction');
  assert.equal(JSON.parse(customized['game/i18n/zh-CN.json']).title, '车场试玩');
});

test('real headless env replays and restores a full run in every theme and tier', async (t) => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'ga-forecast-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  for (const name of variants) {
    const dir = path.join(scratch, name);
    execFileSync(process.execPath, [path.join(source, 'materialize.mjs'), name, dir]);
    assert.deepEqual(tableProblems(loadPackage(dir)), []);
    const pkg = forecastFiles(name);
    const browser = game(pkg);
    const policy = await import(pathToFileURL(path.join(dir, 'agents/informed.mjs')));
    const env = await loadEnv(dir);
    try {
      assert.throws(() => env.reset({ seed: 100044, split: 'heldout', difficulty: 3 }), /outside split/);
      for (const difficulty of [1, 2, 3, 4]) {
        const params = { seed: 400044, split: 'heldout', difficulty };
        const start = env.reset(params);
        assert.equal(start.observation.tier, difficulty);
        assert.equal(start.observation.days, [6, 8, 16, 16][difficulty - 1]);
        assert.equal(env.verify(), null);
        assert(env.leakCheck().pass);
        const step = (view) => env.step({ action: policy.act(view) });
        const before = env.snapshot();
        const next = step(start);
        assert.equal(next.rewards.player, 0);
        const after = env.snapshot();
        const settled = step(next);
        assert(env.leakCheck().pass);
        env.restore(after);
        assert.deepEqual(step(next), settled);
        env.restore(before);
        assert.deepEqual(step(start), next);
        const trace = [];
        let view = next;
        while (view.status === 'playing') {
          const action = policy.act(view);
          trace.push(action);
          view = env.step({ action });
        }
        const terminal = env.verify();
        assert.equal(terminal.success, view.status === 'won');
        assert.equal(terminal.score, view.observation.trust);
        assert(terminal.metrics.days <= start.observation.days);
        assert.deepEqual(env.reset(params), start);
        assert.deepEqual(step(start), next);
        for (const action of trace) view = env.step({ action });
        assert.deepEqual(env.verify(), terminal);
        if (difficulty === 3) {
          browser.api.reset(params.seed);
          assert.deepEqual(clone(browser.def.env.observe(browser.S)), start.observation);
          browser.api.step(policy.act(start));
          for (const action of trace) assert(browser.api.step(action));
          assert.deepEqual(clone(browser.def.env.verify(browser.S)), terminal);
        }
      }
    } finally { env.close(); }
  }
});
