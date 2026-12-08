import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { serve } from '../lib/runtime.mjs';
import { moods } from '../../skills/ga-audio/packs/moods.mjs';

const packs = new URL('../../skills/ga-audio/packs/', import.meta.url);
const sources = JSON.parse(await readFile(new URL('sources.json', packs), 'utf8'));
const revision = '378269191f4219775f113d52dcf7ce7d5c810b5f';

test('every audio mood ships a single pinned effects family and an original eight-bar arrangement', async () => {
  assert.deepEqual(Object.keys(sources.moods).sort(), Object.keys(moods).sort());
  for (const [id, { family, effects }] of Object.entries(sources.moods)) {
    assert.deepEqual(Object.keys(effects), ['select', 'confirm', 'blocked', 'contact']);
    const { license, licenseFile } = sources.families[family];
    assert.equal(license, 'CC0-1.0');
    assert.match(await readFile(new URL(licenseFile.path, packs), 'utf8'), /Kenney[\s\S]+CC0/i);
    for (const { path, url, sha256 } of [licenseFile, ...Object.values(effects)]) {
      assert.ok(path.startsWith(`assets/${family}/`));
      assert.ok(url.includes(`/${revision}/vendor/kenney/${family}/`));
      assert.equal(createHash('sha256').update(await readFile(new URL(path, packs))).digest('hex'), sha256);
    }
    const score = moods[id];
    assert.equal(score.harmony.length, 8);
    assert.equal(score.melody.length, 8);
    assert.equal(score.calls.length, 3);
    for (const bar of score.melody) {
      assert.ok(bar.every(([time, , duration]) => time >= 0 && time + duration <= score.beatsPerBar));
    }
  }
});

test('a live the synth library audition wires loop, pressure, outcomes and reduced audio without autoplay', async (t) => {
  const { base, close } = await serve(process.cwd());
  t.after(close);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    globalThis.auditionWitness = { starts: [], endings: [] };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at, offset, duration) {
      globalThis.auditionWitness.starts.push({
        at, offset, loop: this.loop, loopStart: this.loopStart, loopEnd: this.loopEnd,
        context: this.context.constructor.name,
      });
      return start.call(this, at, offset, duration);
    };
    globalThis.__GA_AUDIO_PROBE__ = {
      observeStinger(id, _gain, at, end) { globalThis.auditionWitness.endings.push({ id, at, end }); },
    };
  });
  const response = await page.goto(`${base}/harness/skills/ga-audio/packs/audition/cozy.html?lang=zh-CN`);
  assert.equal(response.status(), 200);
  await page.getByRole('button', { name: '播放', exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => auditionWitness.starts), []);
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await page.getByText('播放中', { exact: true }).waitFor();
  await page.getByRole('slider', { name: '紧张度' }).focus();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: '升级', exact: true }).click();
  await page.getByRole('button', { name: '获胜', exact: true }).click();
  await page.getByText('乐句结束后播放尾声', { exact: true }).waitFor();
  await page.getByRole('button', { name: '简化音频' }).click();
  assert.equal(await page.getByRole('button', { name: '简化音频' }).getAttribute('aria-pressed'), 'true');
  const witness = await page.evaluate(() => auditionWitness);
  const starts = witness.starts.filter(row => row.context === 'AudioContext');
  const stems = starts.filter(row => row.loop);
  assert.equal(stems.length, 4);
  assert.ok(stems.every(stem => stem.at === stems[0].at && stem.offset === 0 && stem.loopEnd > stem.loopStart));
  const outro = starts.filter(row => !row.loop && row.offset > 0);
  assert.equal(outro.length, 4);
  assert.ok(outro.every(stem => stem.at === outro[0].at && stem.offset === stems[0].loopEnd));
  assert.equal(witness.endings.length, 2);
  assert.ok(witness.endings.every(cue => cue.end > cue.at));
  await page.reload();
  assert.equal(await page.getByRole('button', { name: '简化音频' }).getAttribute('aria-pressed'), 'true');
  const fallback = await page.evaluate(async () => {
    const { loadEffects, playEffect } = await import('../player.mjs');
    const context = new OfflineAudioContext(1, 24000, 48000);
    const audio = GAAudio.create({ context, persist: false });
    const { buffers, missing } = await loadEffects(audio, { effects: { blocked: { path: 'missing.ogg' } } });
    playEffect(audio, 'cozy', buffers, 'blocked', { at: .05, vary: false });
    const output = (await context.startRendering()).getChannelData(0);
    return { missing, audible: output.some(sample => Math.abs(sample) > .003) };
  });
  assert.deepEqual(fallback, { missing: ['blocked'], audible: true });
  assert.deepEqual(errors, []);
});
