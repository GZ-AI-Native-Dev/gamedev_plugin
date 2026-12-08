import { styleLanguage } from '../lib/styles.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolveStyleChoice, styleInterview } from '../lib/interview.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

test('kickoff offers a default, the gallery, a deal and an image option', () => {
  const result = styleInterview(repo,{ engine:'3d', lang:'zh-CN', gallery:'http://127.0.0.1:8001/' });
  assert.match(result.question,/画风/);
  assert.equal(result.gallery,'http://127.0.0.1:8001/');
  assert.equal(result.options.filter(({text})=>text.includes('（默认）')).length,1);
  assert.deepEqual(result.options.slice(-2).map(({value})=>value),['surprise-me','reference']);
  assert.deepEqual(result.packs.map(({value})=>value),['low-poly-diorama','clay-stopmotion','toon-3d','voxel-workshop']);
});

test('explicit choice and observed reference cues resolve without writing to the deal history', () => {
  assert.deepEqual(resolveStyleChoice(repo,{engine:'plain',pack:'cozy-pixel'}),{pack:'cozy-pixel'});
  assert.throws(()=>resolveStyleChoice(repo,{engine:'plain',pack:'toon-3d'}),/compatible/);
  const reference = { dimension:'3d', style:'cel-shaded', colors:{accent:'#cc1166'} };
  const match = resolveStyleChoice(repo,{engine:'3d',pack:'reference',reference});
  assert.equal(match.pack,'toon-3d');
  assert.deepEqual(match.overrides,{accent:'#cc1166'});
  assert.throws(()=>resolveStyleChoice(repo,{engine:'3d',reference:{colors:{invalid:'#121212'}}}),/palette roles/);
});

test('a surprise deal uses history and avoids a consecutive repeat', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(),'ga-styles-history-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const history = path.join(dir,'deck.json');
  const choices = Array.from({length:6},()=>resolveStyleChoice(repo,{engine:'3d',pack:'surprise-me',history}).pack);
  // Least recently dealt first: every pack once, then the oldest comes back.
  const cycle = choices.indexOf(choices[0], 1);
  assert.ok(cycle > 1);
  assert.equal(new Set(choices.slice(0, cycle)).size, cycle);
  assert.deepEqual(choices.slice(cycle), choices.slice(0, choices.length - cycle));
  assert.deepEqual(JSON.parse(readFileSync(history,'utf8')),choices);
});

test('reference choice can carry the project art files without selecting a built-in pack', () => {
  const reference = { source: 'project', artBible: 'design/art.md', palette: 'design/palette.json', fonts: [] };
  assert.deepEqual(resolveStyleChoice(repo, { reference }), reference);
  assert.throws(() => resolveStyleChoice(repo, { reference, pack: 'flat-vector' }), /supplies its own files/);
});

test('built-in gallery falls back to its English copy for a valid French request', () => {
  assert.equal(styleLanguage('fr'), 'en');
  assert.equal(styleLanguage('zh-CN'), 'zh-CN');
  assert.throws(() => styleLanguage('invalid_locale'), /requires a locale identifier/);
});
