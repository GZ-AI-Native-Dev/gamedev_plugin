import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HOSTS } from '../lib/hosts.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const entry = 'harness/skills/ga-start/SKILL.md';
const notes = 'integrations/HOSTS.md';

const read = (dir, file) => readFile(path.join(dir, file), 'utf8');
const readJSON = async (dir, file) => JSON.parse(await read(dir, file));

async function temp(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ga install '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('source installation guides agree with the verified Node.js minimum', async () => {
  const { engines } = await readJSON(root, 'package.json');
  assert.equal(engines.node, '>=20.10.0');
  for (const file of ['README.md', 'README_zh.md', 'CONTRIBUTING.md', notes]) {
    const doc = await read(root, file);
    assert.match(doc, /Node\.js 20\.10\b/, file);
    assert.doesNotMatch(doc, /Node\.js 20\.9\b/, file);
  }
});

function install(workspace, ...args) {
  return execFileSync('bash', ['scripts/install.sh', workspace, ...args], {
    cwd: root, encoding: 'utf8', timeout: 120_000,
  });
}

// Some hosts (nanobot) resolve each SKILL.md and drop it when the real path leaves the skill folder.
async function insideFolder(folder, file) {
  const inside = path.relative(await realpath(folder), await realpath(file));
  return !inside.startsWith('..') && !path.isAbsolute(inside);
}

test('one install serves every host from the packed package', async (t) => {
  const workspace = await temp(t);
  assert.match(install(workspace), /entry: ga-start/);
  const pkg = path.join(workspace, 'node_modules/game-anything');
  assert.equal((await lstat(pkg)).isSymbolicLink(), false);
  const skills = (await readdir(path.join(pkg, 'harness/skills'), { withFileTypes: true })).filter((dir) => dir.isDirectory());
  for (const host of HOSTS) {
    const folder = path.join(workspace, host.skills);
    for (const { name } of skills) {
      assert.equal((await lstat(path.join(folder, name))).isSymbolicLink(), false, `${host.id} ${name}`);
      const file = path.join(folder, name, 'SKILL.md');
      if (await lstat(file).catch(() => null)) {
        assert.ok(await insideFolder(folder, file), `${host.id} ${name}`);
        assert.match(await read(folder, `${name}/SKILL.md`), new RegExp(`^---\\nname: ${name}\\n`), name);
      }
    }
    const instructions = await read(workspace, host.instructions);
    if (host.importLine) assert.equal(instructions, `${host.importLine}\n`, host.id);
    else assert.equal(instructions, await read(pkg, 'integrations/instructions.md'), host.id);
  }
  const prompt = await read(workspace, 'AGENTS.md');
  assert.ok(prompt.includes(entry));
  assert.ok(prompt.includes(notes));

  const start = await read(workspace, '.agents/skills/ga-start/SKILL.md');
  assert.match(start, /\]\(\.\.\/game-anything\/SKILL\.md\)/, 'links between skills stay relative');
  const moved = [...start.matchAll(/\]\(([^)#\s]+)/g)].map((m) => m[1]).filter((href) => href.includes('node_modules/game-anything/'));
  assert.ok(moved.length, 'package links are rewritten');
  for (const href of moved) await lstat(path.join(workspace, '.agents/skills/ga-start', href));

  const workflow = await read(pkg, 'harness/skills/game-anything/SKILL.md');
  assert.match(workflow, /ga checkpoint <dir> style/);
  assert.match(workflow, /ga checkpoint <dir> greybox/);
  assert.match(await read(pkg, notes), /--host manual/);
  const where = execFileSync('npx', ['--no', 'ga', 'where'], { cwd: workspace, encoding: 'utf8' });
  assert.equal(await realpath(where.trim()), await realpath(pkg));

  const fixture = path.join(workspace, 'review game');
  await cp(path.join(root, 'harness/cli/test/fixtures/env-market'), fixture, { recursive: true });
  const out = execFileSync('npx', ['--no', 'ga', 'session', 'review', fixture,
    '--host', 'manual', '--builder', 'install-smoke-builder'], { cwd: workspace, encoding: 'utf8' });
  const ticket = out.match(/^ticket:\s+(.+)$/m)?.[1];
  assert.ok(ticket, out);
  assert.equal((await readJSON(path.dirname(ticket), path.basename(ticket))).builder, 'install-smoke-builder');

  const copy = '.claude/skills/ga-start/SKILL.md';
  const fresh = await read(workspace, copy);
  await writeFile(path.join(workspace, copy), 'stale copy\n');
  install(workspace);
  assert.equal(await read(workspace, copy), fresh, 'reinstall refreshes its own copies');
});

test('the installer replaces its own earlier links with copies', async (t) => {
  const workspace = await temp(t);
  const folder = path.join(workspace, '.agents/skills');
  install(workspace);
  const pkgSkill = path.join(workspace, 'node_modules/game-anything/harness/skills/ga-start');
  await rm(path.join(folder, 'ga-start'), { recursive: true });
  await symlink(path.relative(folder, pkgSkill), path.join(folder, 'ga-start'), 'dir');
  install(workspace);
  assert.equal((await lstat(path.join(folder, 'ga-start'))).isSymbolicLink(), false);
});

test('the installer takes no host flag', () => {
  const run = spawnSync('bash', ['scripts/install.sh', path.join(os.tmpdir(), 'ga-unused'), '--codex'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /installs for every supported coding agent/);
});

test('preserves instructions and skill paths owned by the workspace', async (t) => {
  const workspace = await temp(t);
  const instructions = 'Existing workspace instructions\n';
  const localSkill = path.join(workspace, '.claude/skills/ga-start');
  await mkdir(localSkill, { recursive: true });
  await writeFile(path.join(localSkill, 'SKILL.md'), instructions);
  await writeFile(path.join(workspace, 'AGENTS.md'), instructions);
  await writeFile(path.join(workspace, 'CLAUDE.md'), instructions);
  const external = await temp(t);
  await mkdir(path.join(workspace, '.codebuddy'));
  await symlink(external, path.join(workspace, '.codebuddy/skills'));

  const result = install(workspace);
  assert.match(result, /kept existing skill: .*ga-start/);
  assert.match(result, /kept existing skill directory: .*\.codebuddy/);
  assert.equal(await read(workspace, 'AGENTS.md'), instructions);
  assert.equal(await read(workspace, 'CLAUDE.md'), instructions);
  assert.equal(await read(localSkill, 'SKILL.md'), instructions);
  assert.deepEqual(await readdir(external), []);
});
