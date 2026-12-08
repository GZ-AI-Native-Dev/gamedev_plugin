import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openCheckpoint } from '../lib/checkpoint.mjs';
import { loadPackage } from '../lib/runtime.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const ga = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const contract = { version: 1, frozen: true, userWords: 'Make a bakery game.', requirements: [
  { id: 'R1', source: 'user', quote: 'bakery', check: { kind: 'play' } },
] };

async function workspace(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-handoff-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('ga spec-check --lint reads a contract before init and reports bad input', async (t) => {
  const root = await workspace(t);
  const file = path.join(root, 'requirements.json');
  await writeFile(file, JSON.stringify(contract));
  const valid = ga('spec-check', root, '--lint', '--json');
  assert.equal(valid.status, 0, valid.stderr);
  assert.deepEqual(JSON.parse(valid.stdout), { ok: true, lint: [] });
  assert.match(ga('spec-check', root).stderr, /no ga\.json/);

  await writeFile(file, JSON.stringify({ ...contract, requirements: [null] }));
  const invalid = ga('spec-check', root, '--lint', '--json');
  assert.equal(invalid.status, 1, invalid.stderr);
  assert.match(invalid.stdout, /each requirement must be an object/);

  const template = { id: 'R2', source: 'template', check: { kind: 'play' } };
  const changedQuote = { ...contract.requirements[0], quote: 'a different game' };
  await writeFile(file, JSON.stringify({ ...contract, requirements: [template, changedQuote] }));
  const mixed = ga('spec-check', root, '--lint', '--json');
  assert.equal(mixed.status, 1, mixed.stderr);
  assert.deepEqual(JSON.parse(mixed.stdout).lint, ['R1: user requirement must quote the request verbatim']);

  await writeFile(file, JSON.stringify({ ...contract, userWords: undefined, requirements: [template, contract.requirements[0]] }));
  const missing = ga('spec-check', root, '--lint', '--json');
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stdout, /userWords \(the original request\) is empty/);

  await writeFile(file, '{');
  const malformed = ga('spec-check', root, '--lint');
  assert.equal(malformed.status, 2);
  assert.match(malformed.stderr, /cannot read requirements\.json/);
});

test('ga init --adopt preserves the target and verdict, then opens the selected preview style as a greybox', async (t) => {
  const root = await workspace(t);
  await mkdir(path.join(root, 'production/evidence'), { recursive: true });
  await mkdir(path.join(root, 'design'));
  const manifest = { id: 'baker', title: 'Baker', version: '0.0.7', pipeline: 2, domain: 'Bakery' };
  await writeFile(path.join(root, 'ga.json'), JSON.stringify(manifest));
  const kept = {
    'requirements.json': JSON.stringify(contract),
    'production/team.json': '{"roles":[]}',
    'brief.md': 'Original brief',
    'design/concept.md': 'Original concept',
  };
  for (const [relative, content] of Object.entries(kept)) await writeFile(path.join(root, relative), content);
  const still = 'production/evidence/target.png';
  await sharp({ create: { width: 4, height: 3, channels: 3, background: 'navy' } }).png().toFile(path.join(root, still));
  const target = await openCheckpoint(root, 'target');
  t.after(target.close);
  const approve = ga('checkpoint', root, 'target', '--revision', target.revision, '--verdict', 'approve', '--note', 'Keep the opening.');
  assert.equal(approve.status, 0, approve.stderr);
  const original = await Promise.all([...Object.keys(kept), still, 'production/checkpoints.json']
    .map(async (file) => [file, await readFile(path.join(root, file))]));

  const init = ['init', root, '--id', manifest.id, '--title', manifest.title, '--template', 'room-management', '--style', 'cozy-pixel'];
  assert.match(ga(...init).stderr, /already exists/);
  await mkdir(path.join(root, 'game'));
  const blocked = ga(...init, '--adopt');
  assert.equal(blocked.status, 2, blocked.stderr);
  assert.match(blocked.stderr, /cannot adopt over existing game/);
  await assert.rejects(access(path.join(root, 'agents')), { code: 'ENOENT' });
  assert.deepEqual(JSON.parse(await readFile(path.join(root, 'ga.json'), 'utf8')), manifest);
  await rm(path.join(root, 'game'), { recursive: true });

  const adopted = ga(...init, '--adopt');
  assert.equal(adopted.status, 0, adopted.stderr);
  for (const [file, bytes] of original) assert.deepEqual(await readFile(path.join(root, file)), bytes, file);
  const { manifest: generated } = loadPackage(root);
  for (const [field, value] of Object.entries(manifest)) assert.equal(generated[field], value, field);
  assert.equal(generated.style.pack, 'cozy-pixel');
  const same = await openCheckpoint(root, 'target');
  t.after(same.close);
  assert.equal(same.revision, target.revision);
  const greybox = await openCheckpoint(root, 'greybox');
  t.after(greybox.close);
  assert.match(await fetch(greybox.url).then((response) => response.text()), /Play in English/);
  assert.match(ga(...init, '--adopt').stderr, /no playable entry/);
});

test('the documented target scaffold reaches checkpoint and bare adoption with opted-out claims', async (t) => {
  const root = await workspace(t);
  const scaffold = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
  const block = scaffold.split('### Style review scaffold')[1].match(/```sh\n([\s\S]+?)\n```/)[1];
  const build = spawnSync('bash', ['-e', '-c', block], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr);
  const dir = path.join(root, 'turning-tiles');
  assert.equal(ga('spec-check', dir, '--lint').status, 1);
  await writeFile(path.join(dir, 'requirements.json'), JSON.stringify(contract));
  assert.equal(ga('spec-check', dir, '--lint').status, 0);
  const image = path.join(dir, 'production/evidence/style-en.png');
  await sharp({ create: { width: 1279, height: 800, channels: 3, background: 'navy' } }).png().toFile(image);
  await assert.rejects(openCheckpoint(dir, 'target'), /must be 1280×800/);
  await sharp({ create: { width: 1280, height: 800, channels: 3, background: 'navy' } }).png().toFile(image);
  const target = await openCheckpoint(dir, 'target');
  try {
    assert.match(await fetch(target.url).then((response) => response.text()), /1280×800/);
    const adopt = ga('init', dir, '--adopt', '--id', 'turning-tiles', '--title', 'Turning Tiles', '--style', 'none');
    assert.equal(adopt.status, 0, adopt.stderr);
    const { manifest } = loadPackage(dir);
    assert.deepEqual(manifest.claims, { knowledge: false, agents: false });
    assert.equal(manifest.entry, 'game/index.html');
    assert.equal(manifest.style, undefined);
    assert.equal(manifest.knowledgeGoal, undefined);
  } finally { await target.close(); }
});
