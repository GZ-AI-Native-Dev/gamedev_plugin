import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { ownedResources } from './owned-resources.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
export const reference = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"><rect width="24" height="12" fill="orchid"/></svg>';

export async function starter(t, engine) {
  const own = ownedResources(t);
  const temp = await own(() => mkdtemp(path.join(os.tmpdir(), `ga-record-${engine}-`)),
    (temp) => rm(temp, { recursive: true, force: true }));
  const dir = path.join(temp, 'game');
  const init = execFileSync(process.execPath, [cli, 'init', dir, '--engine', engine,
    '--id', `record-${engine}`, '--title', `Record ${engine}`], { encoding: 'utf8' });
  assert.match(init, /created /);
  const server = await own(() => serve(dir), (server) => server.close());
  const browser = await own(openBrowser, (browser) => browser.close());
  const started = performance.now();
  const progress = (message) => t.diagnostic(`${Math.round(performance.now() - started)} ms · ${message}`);
  return { temp, pkg: loadPackage(dir), browser, base: server.base, progress };
}

export async function checkArtifacts(t, ctx, result, event, boardCount, mp4) {
  assert.deepEqual(JSON.parse(await readFile(ctx.pkg.path(result.manifest), 'utf8')), result);
  assert.equal(result.audio, false);
  const out = ctx.pkg.path(result.dir);
  const contact = await readFile(path.join(out, result.contactSheet));
  assert.deepEqual([...contact.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  for (const clip of result.clips) {
    assert.ok((await stat(path.join(out, clip.file))).size > 10000);
    assert.ok(clip.duration >= 30 && clip.duration <= 60, clip.duration);
    assert.deepEqual(clip.viewport, clip.device === 'phone' ? { width: 390, height: 844 } : ctx.pkg.viewport);
    assert.equal(Boolean(clip.mp4), mp4, result.warnings.join('\n'));
    if (clip.mp4) {
      const bytes = await readFile(path.join(out, clip.mp4));
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
    }
    const opening = clip.samples.find((sample) => sample.label === 'Opening');
    const ending = clip.samples.find((sample) => sample.label === 'Ending');
    assert.ok(opening.at < ending.at && ending.at < clip.duration);
    assert.notDeepEqual(await readFile(path.join(out, opening.file)), await readFile(path.join(out, ending.file)));
    if (clip.outcome === 'won') {
      assert.ok(clip.cuts.length > 1, JSON.stringify(clip.cuts));
      const candidate = clip.samples.find((sample) => sample.label === 'Ceremony candidate');
      assert.ok(candidate.events.includes(event), JSON.stringify(candidate));
    }
    t.diagnostic(`${clip.file}: ${clip.agent} ${clip.outcome} in ${clip.steps} steps, ${clip.sourceDuration}s → ${clip.duration}s, ${clip.cuts.length} ranges`);
  }
  const page = await ctx.browser.newPage();
  try {
    await page.goto(pathToFileURL(path.join(out, result.board)).href);
    const references = page.locator('section').first().locator('img');
    assert.equal(await references.count(), boardCount);
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  } finally { await page.close(); }
}
