import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { feel, ux } from '../lib/ux.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser?.close(); });

const fixture = (variant) => fileURLToPath(new URL(`./fixtures/ux-${variant}/`, import.meta.url));

async function run(t, variant, suite, gameBrowser = browser, configure) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-ux-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Mutants overlay metadata and the entry page on the shared game. The package server
  // requires the resulting CSS and JS to be regular files inside the package.
  await cp(fixture('good'), dir, { recursive: true });
  if (variant !== 'good') await cp(fixture(variant), dir, { recursive: true });
  await configure?.(dir);
  const pkg = loadPackage(dir);
  const server = await serve(pkg.root);
  try {
    return await suite({ pkg, browser: gameBrowser, base: server.base, thresholds: pkg.thresholds, shotsDir: pkg.path('qa', 'shots') });
  } finally {
    await server.close();
  }
}

function expectChecks(result, expected) {
  for (const [id, status] of Object.entries(expected)) {
    const check = result.details.checks[id];
    assert.equal(check?.status, status, `${id}: ${JSON.stringify(check)}`);
  }
  return result.details.checks;
}

test('good fixture passes all UX checks in the browser', async (t) => {
  const result = await run(t, 'good', ux);
  const checks = expectChecks(result, { U8: 'PASS', U7: 'PASS', U3: 'PASS', U4: 'PASS', U6: 'PASS', U9: 'PASS', U20: 'PASS' });
  assert.equal(result.status, 'PASS');
  assert.ok(checks.U6.details.sampled > 0);
  assert.equal(checks.U9.details.normalSpeedLosses, 10);
});

test('phone overflow and an overlay over a meter fail U8', async (t) => {
  const result = await run(t, 'overflow', ux);
  const { U8 } = expectChecks(result, { U8: 'FAIL', U7: 'PASS' });
  assert.equal(result.status, 'FAIL');
  assert.ok(U8.details.problems.some((problem) => problem.startsWith('390×844') && problem.includes('horizontal overflow')));
  assert.ok(U8.details.problems.some((problem) => problem.includes('resources.confidence') && problem.includes('div#intruder')));
});

test('undersized phone controls fail U7 on both phone orientations', async (t) => {
  const { U7 } = expectChecks(await run(t, 'small-target', ux), { U7: 'FAIL', U8: 'PASS' });
  for (const size of ['390×844', '844×390']) {
    assert.ok(U7.details.problems.some((problem) => problem.startsWith(size) && problem.includes('"wait" is 40.0×40.0')));
  }
});

test('unpriced and misleading actions fail U3 and U4', async (t) => {
  const { U3, U4 } = expectChecks(await run(t, 'unpriced', ux), { U3: 'FAIL', U4: 'FAIL', U6: 'PASS' });
  assert.ok(U3.details.problems.some((problem) => problem.includes('"sell" has no visible consequence')));
  assert.ok(U4.details.problems.some((problem) => problem.includes('"sell": missing delta for "resources.confidence"')));
  assert.ok(U4.details.problems.some((problem) => problem.includes('"build": "resources.confidence" preview says -5, actual 0')));
});

test('losing with an ok meter fails U9 while the named cause passes U20', async (t) => {
  const { U9 } = expectChecks(await run(t, 'no-warning', ux), { U9: 'FAIL', U20: 'PASS' });
  assert.ok(U9.details.problems.some((problem) => problem.includes('"resources.confidence" lacked a visible warning')));
});

test('an undisclosed limit and a generic loss message fail U6 and U20', async (t) => {
  const { U6, U20 } = expectChecks(await run(t, 'limit-and-cause', ux), { U6: 'FAIL', U9: 'PASS', U20: 'FAIL' });
  assert.match(U6.summary, /"sell".*no visible limit disclosure/);
  assert.match(U20.summary, /did not name a crossed meter \(Confidence\)/);
});

test('U6 requires a readable 1/1 disclosure and exactly one turn advance, even on a win', async (t) => {
  const healthy = expectChecks(await run(t, 'one-action-turn', ux), { U6: 'PASS' }).U6;
  const hidden = expectChecks(await run(t, 'one-action-turn-hidden', ux), { U6: 'FAIL' }).U6;
  const wrongClock = expectChecks(await run(t, 'one-action-turn-wrong-clock', ux), { U6: 'FAIL' }).U6;
  assert.ok(healthy.details.sampled > 0);
  for (const check of [hidden, wrongClock]) assert.equal(check.details.sampled, healthy.details.sampled);
  assert.equal(hidden.details.failures, healthy.details.sampled);
  assert.match(hidden.summary, /one-action turn has no visible 1\/1 limit disclosure/);
  assert.ok(wrongClock.details.failures < healthy.details.sampled);
  assert.match(wrongClock.summary, /the move did not advance the turn once/);
  t.diagnostic(`${healthy.summary}; ${hidden.details.failures} hidden limits; ${wrongClock.details.failures} invalid turn advances`);
});

test('an unannotated game reports missing UX evidence as NOT_RUN', async (t) => {
  const result = await run(t, 'legacy', ux);
  const checks = expectChecks(result, { U8: 'NOT_RUN', U7: 'PASS', U3: 'NOT_RUN', U4: 'NOT_RUN',
    U6: 'NOT_RUN', U9: 'NOT_RUN', U20: 'NOT_RUN' });
  assert.equal(result.status, 'NOT_RUN');
  for (const [id, attribute] of Object.entries({ U8: 'data-ga-meter', U3: 'data-ga-preview', U4: 'data-ga-min',
    U6: 'data-ga-turn', U9: 'data-ga-threshold', U20: 'data-ga-threshold' })) {
    assert.ok(checks[id].summary.includes(attribute), checks[id].summary);
  }
});

test('U18 passes responsive clicks at normal speed and fails delayed visible acknowledgement', async (t) => {
  let delayedDispatch = false;
  const queuedBrowser = {
    async newContext(options) {
      const context = await browser.newContext(options);
      const newPage = context.newPage.bind(context);
      t.mock.method(context, 'newPage', async () => {
        const page = await newPage();
        const click = page.mouse.click.bind(page.mouse);
        t.mock.method(page.mouse, 'click', async (...args) => {
          if (!delayedDispatch) {
            delayedDispatch = true;
            await wait(450);
          }
          return click(...args);
        });
        return page;
      });
      return context;
    },
  };
  const fast = expectChecks(await run(t, 'good', feel, queuedBrowser), { U18: 'PASS' }).U18;
  const slow = expectChecks(await run(t, 'slow', feel), { U18: 'FAIL' }).U18;
  assert.ok(delayedDispatch);
  assert.deepEqual([...fast.details.kinds].sort(), ['build', 'sell', 'wait']);
  assert.equal(fast.details.sampled, 27);
  assert.ok(fast.details.p95Ms <= 100);
  assert.equal(slow.details.sampled, 27);
  assert.ok(slow.details.p95Ms > 100);
  t.diagnostic(fast.summary);
  t.diagnostic(slow.summary);
});

test('U18 measures visible changes on a canvas replaced by the render', async (t) => {
  const { U18 } = expectChecks(await run(t, 'canvas', feel), { U18: 'PASS' });
  assert.equal(U18.details.sampled, 27);
  assert.ok(U18.details.rounds.flat().filter(({ id }) => id === 'build').every(({ ms }) => Number.isFinite(ms)));
  t.diagnostic(U18.summary);
});

test('U18 tests real phone touch and fails when a tagged action swallows input', async (t) => {
  const phone = async (dir, dead) => {
    const file = path.join(dir, 'ga.json');
    const manifest = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...manifest, platforms: ['phone'], orientation: 'landscape' }));
    if (dead) {
      const script = path.join(dir, 'game/desk.js');
      const source = await readFile(script, 'utf8');
      assert.ok(source.includes('if (!target) return;'));
      await writeFile(script, source.replace('if (!target) return;', "if (!target || target.dataset.gaAction === 'build') return;"));
    }
  };
  const healthy = expectChecks(await run(t, 'good', feel, browser, (dir) => phone(dir, false)), { U18: 'PASS' }).U18;
  const broken = expectChecks(await run(t, 'good', feel, browser, (dir) => phone(dir, true)), { U18: 'FAIL' }).U18;
  assert.deepEqual(healthy.details.profiles.map(({ platform }) => platform), ['phone']);
  assert.equal(healthy.details.profiles[0].viewport.width, 844);
  assert.match(healthy.summary, /tap acknowledgement/);
  assert.ok(broken.details.rounds.flat().filter(({ id }) => id === 'build').every(({ ms }) => ms === null));
});

test('U18 can measure a keyboard witness and rejects a state-only transition', async (t) => {
  const keyboard = async (dir, painted) => {
    const file = path.join(dir, 'ga.json');
    const manifest = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...manifest, platforms: ['desktop'], inputWitness: { version: 2, cases: [{
      id: 'send', events: [{ kind: 'key', key: 'Space', target: '#field' }],
      expect: { source: 'state', path: ['turn'], atLeast: 1 },
    }] } }));
    await writeFile(path.join(dir, manifest.entry), `<!doctype html><html lang="en">
      <title>Signal Keys</title><main id="field" tabindex="0"><output>Ready</output></main>
      <script>
      let turn = 0;
      const api = window.__GA__ = {
        version: 1, reset() { turn = 0; }, state: () => ({ turn }), snapshot: () => ({ turn }),
        restore(value) { turn = value.turn; }, status: () => turn ? 'won' : 'playing', progress: () => turn,
        legalActions: () => turn ? [] : [{ id: 'send' }, { id: 'wait', idle: true }],
        actionTags: () => [], step() { turn++; }
      };
      document.querySelector('#field').addEventListener('keydown', (event) => {
        if (event.code !== 'Space') return;
        api.step();
        if (${painted}) document.querySelector('output').textContent = 'Sent';
      });
      </script></html>`);
  };
  const healthy = expectChecks(await run(t, 'good', feel, browser, (dir) => keyboard(dir, true)), { U18: 'PASS' }).U18;
  const broken = expectChecks(await run(t, 'good', feel, browser, (dir) => keyboard(dir, false)), { U18: 'FAIL' }).U18;
  assert.deepEqual(healthy.details.kinds, ['send']);
  assert.match(healthy.summary, /live input acknowledgement/);
  assert.equal(broken.details.p95TimedOut, true);
});

test('explicit reaction-play declarations keep layout and event loss explanations checked', async (t) => {
  const result = await run(t, 'legacy', ux, browser, async (dir) => {
    const file = path.join(dir, 'ga.json');
    const manifest = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...manifest, platforms: ['desktop'], orientation: 'portrait',
      ux: { consequences: 'reaction', numericMeters: false, turnLimits: false, loss: 'event' } }));
    const script = path.join(dir, 'game/desk.js');
    const source = await readFile(script, 'utf8');
    await writeFile(script, source.replace("attr !== 'data-ga-world'", "attr !== 'data-ga-world' && attr !== 'data-ga-cause'"));
  });
  expectChecks(result, { U8: 'PASS', U7: 'NOT_APPLICABLE', U3: 'NOT_APPLICABLE', U4: 'NOT_APPLICABLE',
    U6: 'NOT_APPLICABLE', U9: 'NOT_APPLICABLE', U20: 'PASS' });
});

test('UX reads visible deltas and turn disclosures in the declared locale numbering system', async (t) => {
  const result = await run(t, 'one-action-turn', ux, browser, async (dir) => {
    const file = path.join(dir, 'ga.json');
    const manifest = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...manifest, platforms: ['desktop'] }));
    const entry = path.join(dir, manifest.entry);
    const html = await readFile(entry, 'utf8');
    await writeFile(entry, html.replace('lang="en"', 'lang="ar-u-nu-arab"'));
    const script = path.join(dir, 'game/desk.js');
    const source = await readFile(script, 'utf8');
    const marker = "  if (variant === 'canvas') {";
    await writeFile(script, source.replace(marker, () => String.raw`
      const writer = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      while (writer.nextNode()) {
        writer.currentNode.data = writer.currentNode.data.replace(/\d/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[digit]);
      }
    ${marker}`));
  });
  expectChecks(result, { U3: 'PASS', U4: 'PASS', U6: 'PASS', U9: 'PASS', U20: 'PASS' });
});

test('a linked last-turn clock verifies the deadline and a delayed explanation is read after the reveal', async (t) => {
  const deadline = async (dir, brokenClock) => {
    const file = path.join(dir, 'ga.json');
    const manifest = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...manifest, platforms: ['desktop'] }));
    const script = path.join(dir, 'game/desk.js');
    const source = await readFile(script, 'utf8');
    await writeFile(script, source
      .replace("if (state.resources.confidence <= 0) state.status = 'lost';\n  else if", 'if')
      .replace("state.usedSale = false;\n  }\n  dirty", "state.usedSale = false;\n  }\n  if (state.day === 4 && state.resources.confidence < 30) state.status = 'lost';\n  dirty")
      .replace("const danger = resources.confidence <= 10", "const danger = state.day === 3 && resources.confidence < 30")
      .replace('data-ga-threshold="0" data-ga-fail="below"', 'data-ga-deadline="day" data-ga-due="4" data-ga-target="30" data-ga-deadline-display="last-turn" aria-describedby="close"')
      .replace('Resource Desk</h1>', `Resource Desk <span id="close">Closes on day ${brokenClock ? 2 : 3}</span></h1>`)
      .replace('Confidence ran out.', 'Confidence ended below its target.')
      .replace('<p data-ga-cause>', '<p data-ga-cause="resources.confidence" hidden>')
      .replace("  if (variant === 'legacy'", "  const renderedCause = main.querySelector('[data-ga-cause]');\n  if (renderedCause) setTimeout(() => { renderedCause.hidden = false; }, 180);\n  if (variant === 'legacy'"));
  };
  const healthy = await run(t, 'good', ux, browser, (dir) => deadline(dir, false));
  expectChecks(healthy, { U9: 'PASS', U20: 'PASS' });
  const broken = await run(t, 'good', ux, browser, (dir) => deadline(dir, true));
  const { U9 } = expectChecks(broken, { U9: 'FAIL', U20: 'PASS' });
  assert.match(U9.summary, /did not show its deadline, actual and target values/);
});
