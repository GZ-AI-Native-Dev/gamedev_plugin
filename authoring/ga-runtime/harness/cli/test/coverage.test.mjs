import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { coverage } from '../lib/coverage.mjs';
import { makeProbePackage } from './fixtures/mastery-improves/package.mjs';

test('coverage counts executed skill and fact tags across scenarios, tiers and simultaneous seats', async (t) => {
  const pkg = await makeProbePackage(t, { map: 'coverage-all' });
  const result = await coverage({ pkg, trustedPackage: true });
  assert.equal(result.status, 'PASS', result.summary);
  const { fraction, rules, episodes, sampled } = result.details;
  assert.equal(fraction, 1);
  assert.equal(episodes, 48);
  assert.equal(sampled.length, 12);
  assert.ok(sampled.every(({ seeds }) => new Set(seeds).size === 4
    && seeds.every((seed) => seed >= 2000 && seed <= 2099)));
  assert.ok(sampled.filter(({ scenario }) => scenario === 'solo').every(({ exercised }) => !exercised.includes('K2')));
  assert.ok(sampled.filter(({ difficulty }) => difficulty < 3).every(({ exercised }) => !exercised.includes('K3')));
  assert.equal(rules[0].follow + rules[0].violate, 216);
  assert.equal(rules[0].episodes, episodes);
  assert.equal(rules[1].episodes, episodes / 2);
  t.diagnostic(result.summary);
});

test('coverage reports the exact fractional gap for a declared but unexercised rule', async (t) => {
  const pkg = await makeProbePackage(t, { map: 'coverage-gap' });
  const result = await coverage({ pkg, trustedPackage: true });
  assert.equal(result.status, 'FAIL', result.summary);
  assert.deepEqual(result.details.missing, ['K4']);
  assert.equal(result.details.fraction, 0.75);
  assert.deepEqual(result.details.rules.at(-1), { id: 'K4', follow: 0, violate: 0, episodes: 0 });
  t.diagnostic(result.summary);
});

test('coverage rejects an incomplete sample', async (t) => {
  const pkg = await makeProbePackage(t, { map: 'coverage-all', manifest: { playtest: { maxSteps: 1 } } });
  const result = await coverage({ pkg, trustedPackage: true });
  assert.equal(result.status, 'FAIL');
  assert.match(result.summary, /Episode truncated/);
});

test('coverage verifies declared content without a knowledge map and identifies an unreachable scene', async (t) => {
  const pkg = await makeProbePackage(t, { manifest: { claims: { knowledge: false }, coverage: { content: ['upper-room'] } } });
  const rules = pkg.path('game/rules.js');
  const original = await readFile(rules, 'utf8');
  const marked = original.replace('return [`K1:', "return ['content:upper-room', `K1:");
  assert.notEqual(original, marked);
  await writeFile(rules, marked);
  const reachable = await coverage({ pkg });
  assert.equal(reachable.status, 'PASS', reachable.summary);
  assert.equal(reachable.details.total, 0);
  assert.ok(reachable.details.content[0].episodes > 0);

  await writeFile(rules, original);
  const missing = await coverage({ pkg, trustedPackage: true });
  assert.equal(missing.status, 'FAIL', missing.summary);
  assert.deepEqual(missing.details.missingContent, ['upper-room']);
});
