import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

test('the sparse checkout, CI context and image file lists assemble a CLI that runs ga help', async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ga-community-ci-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const workflow = await readFile(path.join(repo, '.github/workflows/verify-games.yml'), 'utf8');
  const sparse = workflow.match(/sparse-checkout: \|\n((?: {12}[^\n]+\n)+)/)[1].trim().split(/\s+/);
  const verifier = path.join(tmp, 'verifier');
  await mkdir(verifier);
  for (const item of [...sparse, 'package.json', 'npm-shrinkwrap.json']) {
    await cp(path.join(repo, item), path.join(verifier, item), { recursive: true });
  }
  const commands = workflow.match(/run: \|\n((?: {10}[^\n]*\n)+?) {10}docker build/)[1];
  execFileSync('bash', ['-e', '-c', commands], { cwd: verifier, env: { ...process.env, RUNNER_TEMP: tmp } });

  const image = path.join(tmp, 'image');
  await mkdir(image);
  const dockerfile = await readFile(path.join(verifier, '.github/game-verifier.Dockerfile'), 'utf8');
  for (const [, instruction] of dockerfile.matchAll(/^COPY (.+)$/gm)) {
    const fields = instruction.split(/\s+/);
    const destination = fields.pop();
    for (const source of fields) {
      const relative = destination === './' ? path.basename(source) : destination;
      const target = path.join(image, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await cp(path.join(tmp, 'ga-build', source), target, { recursive: true });
    }
  }
  await symlink(path.join(repo, 'node_modules'), path.join(image, 'node_modules'), 'dir');
  assert.match(execFileSync(process.execPath, ['harness/cli/ga.mjs', 'help'], { cwd: image, encoding: 'utf8' }), /ga <command>/);
});
