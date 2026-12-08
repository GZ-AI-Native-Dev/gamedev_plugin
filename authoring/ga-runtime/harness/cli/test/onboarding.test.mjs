import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { onboarding } from '../lib/suites.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => browser?.close());

async function run(t, edit = (source) => source) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-onboarding-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(new URL('./fixtures/firstlook-clear/', import.meta.url), root, { recursive: true });
  const entry = path.join(root, 'game', 'index.html');
  writeFileSync(entry, edit(readFileSync(entry, 'utf8')));
  const pkg = loadPackage(root);
  const server = await serve(root);
  try {
    const result = await onboarding({ pkg, browser, base: server.base });
    t.diagnostic(`${result.status} ${result.summary}`);
    return result;
  } finally { await server.close(); }
}

test('onboarding measures visible localized goal, anchored prompt, real click and next step', async (t) => {
  const result = await run(t);
  assert.equal(result.status, 'PASS');
  for (const row of result.details.firstMinute) {
    assert.ok(row.goals[0]?.text);
    assert.equal(row.prompts[0]?.nearAction, true);
    assert.equal(row.confirmed?.key, 'raise-gate');
    assert.equal(row.next?.key, 'move-boat');
    assert.ok(row.confirmed.ms <= row.next.ms && row.next.ms <= 60000);
  }
});

test('an English-only goal fails the bilingual onboarding check', async (t) => {
  const result = await run(t, (source) => source.replace('  let beat = 0;',
    "  if (lang === 'zh-CN') query('[data-ga-goal]').style.opacity = '0';\n  let beat = 0;"));
  assert.equal(result.status, 'FAIL');
  assert.match(result.summary, /zh-CN: show an explicit goal line/);
  assert.deepEqual(result.details.problems, [result.summary]);
});

test('a prompt away from its action fails even when the button is clickable', async (t) => {
  const result = await run(t, (source) => source.replace('  [hidden]',
    '  #first p { position: absolute; top: -260px; }\n  [hidden]'));
  assert.equal(result.status, 'FAIL');
  assert.match(result.summary, /one visible prompt/);
});

test('automatic progress is not accepted as a response to the first click', async (t) => {
  const result = await run(t, (source) => source.replace('  render();\n</script>',
    "  render();\n  setTimeout(() => step('raise-gate'), 500);\n</script>"));
  assert.equal(result.status, 'FAIL');
  assert.match(result.summary, /must follow the player action/);
});
