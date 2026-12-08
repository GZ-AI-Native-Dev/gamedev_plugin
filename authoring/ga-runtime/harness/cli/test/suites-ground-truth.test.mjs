import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { playableIdentity } from '../lib/blind.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';
import { groundTruth } from '../lib/suites.mjs';
import { materializeFixture } from './fixtures/materialize.mjs';

test('full v2 verifies authored rules and requires human learning evidence only for a claim', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'ga-fidelity-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const browser = await openBrowser();
  t.after(() => browser.close());

  async function fixture(name) {
    const dir = path.join(root, name);
    if (name === 'toy') cpSync(new URL('./fixtures/toy/', import.meta.url), dir, { recursive: true });
    else materializeFixture(name, dir);
    const pkg = loadPackage(dir);
    const rule = pkg.knowledge.rules[0];
    delete rule.source;
    Object.assign(rule, {
      sourceId: 'granary-rules', section: 'Winter reserve', boundary: 'exact',
      verification: 'Compare informed and K1 misconception play on the same seeds.',
    });
    const source = {
      id: rule.sourceId, publisher: 'Fixture author', file: 'design/granary.md',
      version: '1', summary: 'Conditions for winter losses', scope: 'public',
    };
    writeFileSync(pkg.path(source.file), '# Winter reserve\nOn day four of each five-day cycle, winter subtracts five or six grain.');
    const write = (file, data) => {
      const destination = pkg.path(file);
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, JSON.stringify(data));
    };
    const contract = { ...pkg.requirements, ruleSources: [source] };
    write('requirements.json', contract);
    write('design/knowledge.json', pkg.knowledge);
    const server = await serve(dir);
    t.after(() => server.close());
    const loaded = loadPackage(dir);
    const ctx = { pkg: loaded, browser, base: server.base, thresholds: loaded.thresholds,
      fullVerification: true };
    return { ctx, write, setContract(next) {
      write('requirements.json', next);
      ctx.pkg = loadPackage(dir);
    } };
  }

  const { ctx, write, setContract } = await fixture('toy');
  const contract = ctx.pkg.requirements;
  const cited = ctx.pkg.knowledge;
  const fidelity = await groundTruth(ctx);
  assert.equal(fidelity.status, 'PASS', fidelity.summary);
  assert.ok(fidelity.details.rules[0].chosen > 0);
  assert.equal(fidelity.details.evidence, undefined);

  setContract({ ...contract, ruleSources: [] });
  const uncited = await groundTruth(ctx);
  assert.equal(uncited.status, 'FAIL');
  assert.match(uncited.summary, /needs a registered sourceId and section/);

  const { sourceId, section, ...rule } = cited.rules[0];
  write('design/knowledge.json', { ...cited, rules: [rule] });
  setContract({ ...contract, ruleSources: undefined });
  const missingSource = await groundTruth(ctx);
  assert.equal(missingSource.status, 'FAIL');
  assert.match(missingSource.summary, /needs a registered sourceId and section/);

  write('design/knowledge.json', { ...cited, rules: [{ ...cited.rules[0], verification: '' }] });
  setContract(contract);
  const missingCase = await groundTruth(ctx);
  assert.equal(missingCase.status, 'FAIL');
  assert.match(missingCase.summary, /needs an accuracy scope and verification case/);

  write('design/knowledge.json', cited);
  setContract({ ...contract, learningClaim: 'Players learn to keep a winter reserve.' });
  const pending = await groundTruth(ctx);
  assert.equal(pending.status, 'NOT_RUN');
  assert.match(pending.summary, /qa\/ground-truth\.json/);
  const diagnostic = await groundTruth({ ...ctx, fullVerification: false });
  assert.equal(diagnostic.status, 'NOT_RUN');
  assert.match(diagnostic.summary, /qa\/ground-truth\.json/);

  const evidence = 'design/test-learning.json';
  write(evidence, { fixture: true });
  write('qa/ground-truth.json', {
    version: 1, buildDigest: playableIdentity(ctx.pkg.root, ctx.pkg.manifest).digest,
    player: 'fixture-player', domainReviewer: 'fixture-reviewer',
    run1: { score: 0, mistakes: 2, evidence }, run5: { score: 1, mistakes: 1, evidence },
    ablation: { normalGap: 1, randomizedGap: 0, evidence },
    transfer: { owner: 'fixture-owner', first: true, evidence },
  });
  const learning = await groundTruth(ctx);
  assert.equal(learning.status, 'PASS', learning.summary);
  assert.equal(learning.details.evidence.status, 'PASS');

  const { ctx: mutant } = await fixture('mut-nowinter');
  const noEffect = await groundTruth(mutant);
  assert.equal(noEffect.status, 'FAIL');
  assert.ok(noEffect.details.rules[0].chosen > 0);
  assert.match(noEffect.summary, /acting out the misconception still wins/);
});
