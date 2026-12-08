import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatSoakReport, soakSuite } from '../lib/soak.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixture = fileURLToPath(new URL('./fixtures/soak-harbor/', import.meta.url));
const sail = ['sail', 'sail', 'sail', 'sail'];

test('a normal soak cannot silently use a short duration', async () => {
  await assert.rejects(soakSuite({}, { durationMs: 7200 }), /30–60 minutes per profile/);
});

test('real browser soak distinguishes clean play, retained resources, and broken resume', { timeout: 180000 }, async (t) => {
  const pkg = loadPackage(fixture);
  const browser = await openBrowser();
  const server = await serve(fixture);
  t.after(async () => {
    await browser.close();
    await server.close();
  });
  const run = (seed) => soakSuite({ pkg, browser, base: server.base }, { smoke: true, seed, actions: sail });

  await t.test('healthy play reaches results, resumes a JSON save and switches both languages', async () => {
    const result = await run(17);
    assert.equal(result.status, 'PASS', formatSoakReport(result));
    assert.equal(result.details.mode, 'smoke');
    for (const [name, profile] of Object.entries(result.details.profiles)) {
      assert.equal(profile.profile.cpuRate, name === 'phone' ? 4 : 1);
      assert.ok(profile.observedMs >= 7200);
      assert.ok(profile.endings.won >= 2);
      assert.equal(profile.events.filter((event) => event.kind === 'locale' && event.status === 'PASS').length, 2);
      assert.ok(profile.events.some((event) => event.kind === 'save-restore' && event.preserved && event.continued));
      assert.ok(profile.content.plateauObserved);
      assert.deepEqual(profile.content.firstSeen.map(({ id }) => id), ['harbor:0', 'harbor:1', 'harbor:2', 'harbor:3', 'harbor:4']);
      assert.ok(profile.samples.at(-1).resources.audioDestroyed > 0);
      assert.ok(profile.samples.slice(1).every(({ frame }) => frame.frames >= 8));
    }
  });

  await t.test('a leaking game fails on both profiles after normal play continues', async () => {
    const result = await run(23);
    assert.equal(result.status, 'FAIL', formatSoakReport(result));
    for (const profile of Object.values(result.details.profiles)) {
      assert.equal(profile.status, 'FAIL', formatSoakReport(result));
      assert.ok(profile.completed);
      assert.ok(profile.endings.won >= 2);
      const failed = profile.issues.filter(({ status }) => status === 'FAIL').map(({ key }) => key);
      for (const key of ['backingBytes', 'listeners', 'audioNodes', 'objects:cargoModels']) {
        assert.ok(failed.includes(key), `Missing ${key}.\n${formatSoakReport(result)}`);
      }
    }
  });

  await t.test('a corrupt restore fails even when input still works', async () => {
    const result = await run(29);
    assert.equal(result.status, 'FAIL', formatSoakReport(result));
    for (const profile of Object.values(result.details.profiles)) {
      assert.ok(profile.events.some((event) => event.kind === 'save-restore' && !event.preserved),
        formatSoakReport(result));
    }
  });

  await t.test('a language toggle that resets the position fails', async () => {
    const result = await run(31);
    assert.equal(result.status, 'FAIL', formatSoakReport(result));
    for (const profile of Object.values(result.details.profiles)) {
      assert.ok(profile.issues.some(({ key, status }) => key === 'locale' && status === 'FAIL'));
    }
  });

  await t.test('a real navigation can preserve the episode but cannot prove same-page retention', async () => {
    const result = await run(37);
    assert.equal(result.status, 'NOT_RUN', formatSoakReport(result));
    for (const profile of Object.values(result.details.profiles)) {
      assert.equal(profile.events.filter(({ kind, preserved, navigated }) => kind === 'locale' && preserved && navigated).length, 2);
      assert.ok(profile.issues.some(({ key, status }) => key === 'continuousDocument' && status === 'NOT_RUN'));
    }
  });
});
