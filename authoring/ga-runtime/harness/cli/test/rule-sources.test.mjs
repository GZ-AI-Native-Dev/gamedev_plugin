import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkRuleSources, ruleSourceProblems } from '../../skills/ga-domain/rule-sources.mjs';

const privateTable = {
  id: 'shift-limits', publisher: 'Fixture owner', file: 'design/limits.csv', version: '8',
  summary: 'Number of slots by shift', scope: 'private',
};
const publicManual = {
  id: 'manual', publisher: 'Fixture author', url: 'https://example.org/manual', date: '2026-02-09',
  summary: 'Asset card cutoffs', scope: 'public',
};
const knowledge = { rules: [{ sourceId: 'shift-limits', section: 'Column slots' }, { sourceId: 'manual', section: '§4' }] };

test('versioned citations resolve to a readable private table without disclosing it to release checks', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'ga-rule-sources-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'design'));
  await writeFile(path.join(root, privateTable.file), 'shift,slots\nmorning,32\n');
  const contract = { ruleSources: [privateTable, publicManual] };
  assert.deepEqual(await checkRuleSources(root, contract, { knowledge }), []);
  assert.deepEqual(await checkRuleSources(root, contract, { knowledge, publicRelease: true }),
    ['ruleSources[0] is private and cannot be distributed']);
  await symlink('limits.csv', path.join(root, 'design/alias.csv'));
  const linked = { ruleSources: [{ ...privateTable, file: 'design/alias.csv' }, publicManual] };
  assert.match((await checkRuleSources(root, linked, { knowledge })).join(), /readable, nonempty package file/);
});

test('rejects broken citation IDs, duplicate sources and unsafe or ambiguous locations', () => {
  const problems = ruleSourceProblems({ ruleSources: [publicManual,
    { ...publicManual, date: '2026-02-30', file: '../limits.csv' },
    { ...privateTable, file: 'game/limits.csv' },
  ] }, { knowledge: { rules: [{ sourceId: 'unknown', section: '' }] } });
  for (const expected of [/unique slug ID/, /valid date/, /one HTTP/, /is private/, /registered sourceId/]) {
    assert.match(problems.join('\n'), expected);
  }
});
