import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { input } from '../lib/suites.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const starter = fileURLToPath(new URL('../../kits/engine-templates/3d/', import.meta.url));
const state = (key, equals) => ({ source: 'state', path: [key], equals });

test('Bell Relay input passes with a live clock and fails when the strike button ignores clicks', async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ga-bell-input-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'bell-relay');
  const standalone = fileURLToPath(new URL('../../kits/engine-templates/realtime/feel-gallery/standalone.mjs', import.meta.url));
  execFileSync(process.execPath, [standalone, root]);
  const browser = await openBrowser();
  t.after(() => browser.close());
  const server = await serve(root);
  t.after(server.close);
  const pkg = loadPackage(root);
  const ctx = { pkg, browser, base: server.base };
  const working = await input(ctx);
  assert.equal(working.status, 'PASS', JSON.stringify(working.details));
  const [hit] = working.details.witness.records;
  assert.equal(hit.before, 0);
  assert.equal(hit.after, 1);

  const file = pkg.path('game', 'workshop.js');
  const source = await readFile(file, 'utf8');
  // Keep Play, the clock and the clickable Strike control intact.
  const ignored = source.replace('press(button.dataset.gaAction, event.timeStamp)', 'undefined');
  assert.notEqual(ignored, source);
  await writeFile(file, ignored);
  const broken = await input(ctx);
  assert.equal(broken.status, 'FAIL');
  const [miss] = broken.details.witness.records;
  assert.equal(miss.events.length, 2, 'the clock advanced and both clicks were sent');
  assert.equal(miss.before, 0);
  assert.equal(miss.after, 0);
});

test('live input witnesses drive a timed key, trusted text submission and the 3D starter pointer lock', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga-witness-'));
  const stage = await serve(starter);
  const browser = await openBrowser();
  let local;
  try {
    await t.test('starter pointer capture and steering are observable', async () => {
      const evidence = await input({ pkg: loadPackage(starter), browser, base: stage.base });
      assert.equal(evidence.status, 'PASS', JSON.stringify(evidence.details));
      const [capture, steer] = evidence.details.witness.records;
      assert.equal(capture.before, false);
      assert.equal(capture.after, true);
      assert.notEqual(steer.before, steer.after);
      const defective = loadPackage(starter);
      defective.manifest.inputWitness.cases = [
        { ...defective.manifest.inputWitness.cases[0], events: [{ kind: 'key', key: 'Escape' }] },
      ];
      assert.equal((await input({ pkg: defective, browser, base: stage.base })).status, 'FAIL');
    });

    await writeFile(path.join(dir, 'ga.json'), JSON.stringify({
      id: 'live-input-test', title: 'Live input', genre: 'fixture', knowledgeGoal: 'Witness actual input.',
      entry: 'index.html', version: '1',
    }));
    await writeFile(path.join(dir, 'index.html'), `<!doctype html><meta charset="utf-8">
      <form><input id="field"><button type="submit">Send</button></form>
      <script>
        const state = { rhythm: false, content: '' };
        window.__GA__ = { version: 1, state: () => ({ ...state }) };
        let start, typed = false;
        window.addEventListener('keydown', (e) => { if (e.code === 'KeyK' && e.isTrusted) start = e.timeStamp; });
        window.addEventListener('keyup', (e) => {
          if (e.code === 'KeyK' && e.isTrusted) state.rhythm = e.timeStamp - start >= 75;
        });
        const field = document.querySelector('#field');
        field.addEventListener('input', (e) => { if (e.isTrusted && e.inputType === 'insertText') typed = true; });
        field.form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (e.isTrusted && typed) state.content = field.value;
        });
      </script>`);
    const pkg = loadPackage(dir);
    local = await serve(dir);
    const timed = { id: 'hold', events: [{ kind: 'key', phase: 'down', key: 'KeyK' },
      { kind: 'key', phase: 'up', key: 'KeyK', atMs: 180 }], expect: state('rhythm', true) };
    const text = { id: 'submit', events: [{ kind: 'submit', target: '#field', text: 'relay 09' }],
      expect: state('content', 'relay 09') };
    const ctx = { pkg, browser, base: local.base };
    await t.test('a held key and submitted text reach normal event handlers', async () => {
      pkg.manifest.inputWitness = { version: 2, cases: [timed, text] };
      const evidence = await input(ctx);
      assert.equal(evidence.status, 'PASS', JSON.stringify(evidence.details));
      assert.ok(evidence.details.witness.records[0].events[1].observedAtMs >= 175);
      assert.equal(evidence.details.witness.records[1].after, 'relay 09');
    });
    await t.test('typing without submitting and omitting key release are caught', async () => {
      pkg.manifest.inputWitness = { version: 2, cases: [
        { ...timed, events: [timed.events[0]] },
        { ...text, events: [{ kind: 'click', target: '#field' }, { kind: 'key', key: 'r' }] },
      ] };
      const evidence = await input(ctx);
      assert.equal(evidence.status, 'FAIL');
      assert.deepEqual(evidence.details.witness.records.map(({ status }) => status), ['FAIL', 'FAIL']);
    });
  } finally {
    await browser.close();
    await local?.close();
    await stage.close();
    await rm(dir, { recursive: true, force: true });
  }
});
