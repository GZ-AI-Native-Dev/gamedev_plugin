import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { anim } from '../lib/anim.mjs';
import { verificationPlan } from '../lib/registry.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { spriteAt, lookAngle, twoBone } from '../../skills/ga-animation/kit/character.js';
import { keyAt, motionPreference } from '../../skills/ga-animation/kit/motion.js';
import { bursts, Particles } from '../../skills/ga-animation/kit/particles.js';
import { timeline } from '../../skills/ga-animation/kit/timeline.js';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const skills = fileURLToPath(new URL('../../skills/', import.meta.url));

test('elapsed-time keys and sprite atlas support holds, loops, and a reduced pose', () => {
  const rest = [0, 0, 32, 32, 16, 31];
  const reach = [32, 0, 32, 32, 16, 31];
  const clip = { duration: 160, loop: true, frames: [[80, rest], [160, reach]], still: rest };
  assert.equal(spriteAt(clip, 80), reach);
  assert.equal(spriteAt(clip, 160), rest);
  assert.equal(spriteAt({ ...clip, loop: false }, 250), reach);
  assert.equal(spriteAt(clip, 100, true), rest);
  assert.equal(keyAt([[0, 0], [80, 8, 'hold'], [160, 16, 'out']], 79), 0);
  assert.equal(keyAt([[0, 0], [80, 8, 'hold'], [160, 16, 'out']], 120), 15);
});

test('look-at wraps the seam and the IK bend reaches its target and clamps overshoot', () => {
  assert.ok(Math.abs(lookAngle(-1, -.1, Math.PI) - Math.atan(.1)) < 1e-10);
  assert.equal(lookAngle(0, 5, 0, .25), .25);
  for (const bend of [-1, 1]) {
    const { shoulder, elbow } = twoBone(12, 8, 10, 8, bend);
    const x = Math.cos(shoulder) * 10 + Math.cos(shoulder + elbow) * 8;
    const y = Math.sin(shoulder) * 10 + Math.sin(shoulder + elbow) * 8;
    assert.ok(Math.hypot(x - 12, y - 8) < 1e-10);
    assert.equal(Math.sign(elbow), bend);
  }
  assert.equal(twoBone(100, 0, 10, 8).shoulder, 0);
  assert.ok(Number.isFinite(twoBone(0, 0, 10, 10).shoulder));
});

test('particle capacity, reuse, and decay are bounded', () => {
  const p = new Particles(4);
  p.emit(0, 0, { ...bursts.water, rng: () => .5 });
  assert.equal(p.count, 4);
  assert.equal(new Set(p.pool).size, 4);
  p.advance(1);
  assert.equal(p.count, 0);
  p.emit(1, 2, { ...bursts.trail, rng: () => .5 });
  assert.equal(p.count, 1);
  assert.equal(p.pool[0].x, 1);
  p.clear();
  assert.equal(p.count, 0);
});

test('a system preference change combines with the in-game setting and unsubscribes', () => {
  const media = new EventTarget();
  media.matches = false;
  const preference = motionPreference(media);
  let updates = 0;
  const dispose = preference.subscribe(() => updates++);
  assert.equal(preference.reduced(), false);
  assert.equal(preference.reduced(true), true);
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(preference.reduced(), true);
  dispose();
  media.dispatchEvent(new Event('change'));
  assert.equal(updates, 1);
});

test('timeline plays cues once, and skip transfers to the final state without replaying future sound', () => {
  const calls = [];
  const stage = () => timeline({ duration: 200,
    draw: (ms) => calls.push(ms),
    cues: [{ at: 120, run: () => calls.push('contact') }, { at: 0, run: () => calls.push('start') }],
    finish: () => calls.push('restored'),
  });
  const first = stage();
  first.advance(0);
  first.advance(200);
  first.advance(200);
  first.skip();
  assert.deepEqual(calls, ['start', 0, 'contact', 200, 'restored']);
  calls.length = 0;
  const second = stage();
  second.advance(28);
  second.skip();
  second.advance(200);
  assert.deepEqual(calls, ['start', 28, 'restored']);
});

test('machine gate fails on missing and malformed declarations', async () => {
  assert.ok(verificationPlan({}).machineNames.includes('anim'));
  assert.equal((await anim({ pkg: { manifest: {} } })).status, 'FAIL');
  assert.equal((await anim({ pkg: { manifest: { anim: { cases: [] } } } })).status, 'FAIL');
});

describe('real the verification browser animation cases', () => {
  let browser;
  before(async () => { browser = await openBrowser(); });
  after(async () => { await browser?.close(); });

  async function run(t, variant = 'good', { cssMotion = false, cases } = {}) {
    const root = mkdtempSync(path.join(os.tmpdir(), 'ga-anim-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    cpSync(path.join(fixtures, 'anim-good'), root, { recursive: true });
    cpSync(path.join(skills, 'ga-animation', 'kit'), path.join(root, 'game/animation'), { recursive: true });
    cpSync(path.join(skills, 'ga-build', 'kit', 'life'), path.join(root, 'game/life'), { recursive: true });
    const file = path.join(root, 'game/index.html');
    if (variant !== 'good') {
      const fixture = JSON.parse(readFileSync(path.join(fixtures, `anim-${variant}`, 'variant.json'), 'utf8'));
      assert.equal(fixture.variant, variant);
      writeFileSync(file, readFileSync(file, 'utf8').replace('data-variant="good"', `data-variant="${variant}"`));
    }
    let probeBrowser = browser;
    if (cssMotion) {
      writeFileSync(file, readFileSync(file, 'utf8').replace('</style>', `
        main::after {
          content: ''; position: absolute; top: 0; left: 0; width: 60px; height: 60px;
          pointer-events: none; background: black;
          animation: wall-clock 10000s linear infinite;
          animation-delay: var(--wall-clock-offset, 0s);
        }
        .wall-transition {
          position: absolute; top: 0; left: 60px; width: 60px; height: 60px;
          pointer-events: none; background: black; transition: background-color 10000s linear;
        }
        .wall-transition.ready { background: white; }
        @keyframes wall-clock { from { background: black; } to { background: white; } }
      </style>`));
      let visualPages = 0;
      probeBrowser = { async newContext(options) {
        const context = await browser.newContext(options);
        if (options?.deviceScaleFactor === 1) {
          // Give the CSS compositor a deterministic phase difference between the paired pages.
          // The game and virtual JavaScript clocks still get identical inputs before the click.
          const offset = visualPages++ % 2 ? '-5000s' : '0s';
          await context.addInitScript((delay) => {
            document.addEventListener('DOMContentLoaded', () => {
              document.documentElement.style.setProperty('--wall-clock-offset', delay);
              const marker = document.createElement('div');
              marker.className = delay === '0s' ? 'wall-transition ready' : 'wall-transition';
              document.querySelector('main').append(marker);
              // Commit the starting color before changing it.
              void getComputedStyle(marker).backgroundColor;
              marker.classList.add('ready');
            });
          }, offset);
        }
        return context;
      } };
    }
    const pkg = loadPackage(root);
    if (variant !== 'good') pkg.manifest.anim.cases.pop();
    if (cases) pkg.manifest.anim.cases = cases;
    const server = await serve(root);
    try {
      const evidence = await anim({ pkg, browser: probeBrowser, base: server.base });
      t.diagnostic(`${evidence.status} ${evidence.summary}`);
      for (const row of evidence.details.evidence) {
        t.diagnostic(JSON.stringify({ id: row.id, normal: row.normal?.slice(0, 3),
          reduced: row.reduced?.slice(0, 4), motionDensity: row.motionDensity, reducedPeak: row.reducedPeak,
          baseline: row.baseline, timingTrials: row.timingTrials }));
      }
      return evidence;
    } finally {
      await server.close();
    }
  }

  test('a real two-action staged scene passes in both motion settings', async (t) => {
    const evidence = await run(t, 'good', { cssMotion: true });
    assert.equal(evidence.status, 'PASS', evidence.summary);
    assert.deepEqual(evidence.details.evidence.map((row) => row.actionKey), [['lower', 'lower'], ['raise', 'raise']]);
    for (const row of evidence.details.evidence) {
      assert.ok(row.motionDensity.idle >= .5);
      assert.ok(row.motionDensity.action >= .5);
      assert.deepEqual(row.baseline, [0, 0]);
    }
  });

  test('a snap plus animated ambient water cannot satisfy action motion', async (t) => {
    const evidence = await run(t, 'static');
    assert.equal(evidence.status, 'FAIL');
    const row = evidence.details.evidence[0];
    assert.ok(row.problems.includes('no evolving action-driven world motion by 96 ms'));
    assert.ok(row.motionDensity.idle >= .5);
    assert.equal(row.motionDensity.action, 1 / 8);
  });

  test('an evolving action in a frozen world fails idle motion density', async (t) => {
    const evidence = await run(t, 'no-idle', { cssMotion: true });
    assert.equal(evidence.status, 'FAIL');
    const row = evidence.details.evidence[0];
    assert.ok(row.problems.includes('idle world motion is visible in less than half the samples'));
    assert.ok(!row.problems.includes('unmatched baseline pixels'));
    assert.equal(row.motionDensity.idle, 0);
    assert.ok(row.motionDensity.action >= .5);
  });

  test('a case naming the current idle action explains why it is rejected', async (t) => {
    const evidence = await run(t, 'good', { cases: [
      { id: 'idle', seed: 7, prefix: ['lower'], action: 'wait' },
      { id: 'unavailable', seed: 7, prefix: ['lower'], action: 'lower' },
    ] });
    assert.equal(evidence.status, 'FAIL');
    assert.match(evidence.details.evidence[0].problems[0],
      /action "wait": it is the idle action in this phase; anim cases need a non-idle action/);
    assert.match(evidence.details.evidence[1].problems[0], /action "lower" is unavailable/);
  });

  test('a game that ignores the system setting fails', async (t) => {
    const evidence = await run(t, 'ignore-reduced');
    assert.equal(evidence.status, 'FAIL');
    const row = evidence.details.evidence[0];
    const controlPeak = Math.max(...row.reduced.slice(1).map(({ idleMotion }) => idleMotion));
    assert.ok(controlPeak >= row.minimum);
    const message = `reduced-motion region keeps moving after 32 ms (control page changed: ${controlPeak} px)`;
    assert.ok(row.problems.includes(message), evidence.summary);
  });

  test('turning the feedback off with the motion fails', async (t) => {
    const evidence = await run(t, 'no-reduced-cue');
    assert.equal(evidence.status, 'FAIL');
    assert.ok(evidence.details.evidence[0].problems.includes('reduced-motion cue missing at 32 or 160 ms'));
  });

  test('live scheduling sees a real main-thread hitch', async (t) => {
    const evidence = await run(t, 'slow');
    assert.equal(evidence.status, 'FAIL');
    const row = evidence.details.evidence[0];
    assert.ok(row.perf.maxGapMs > evidence.details.budget.maxGapMs);
    assert.deepEqual(row.problems, ['live frame-time budget exceeded']);
  });

  test('an exposed action cannot be silently omitted', async (t) => {
    const evidence = await run(t, 'uncovered');
    // The test fixture exposes the second action at the initial case's post-action state.
    assert.equal(evidence.status, 'FAIL');
    assert.deepEqual(evidence.details.uncovered, [['raise', 'raise']]);
  });
});
