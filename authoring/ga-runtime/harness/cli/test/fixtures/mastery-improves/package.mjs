import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadPackage } from '../../../lib/runtime.mjs';

const scratch = path.resolve(import.meta.dirname, '../../../../../.ga-tmp');

export async function makeProbePackage(t, { manifest: overrides, map } = {}) {
  await mkdir(scratch, { recursive: true });
  const dir = await mkdtemp(path.join(scratch, 'probe-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const manifest = JSON.parse(await readFile(path.join(import.meta.dirname, 'ga.json'), 'utf8'));
  await writeFile(path.join(dir, 'ga.json'), JSON.stringify({ ...manifest, ...overrides }));
  await cp(path.join(import.meta.dirname, 'game'), path.join(dir, 'game'), { recursive: true });
  await cp(path.join(import.meta.dirname, 'agents'), path.join(dir, 'agents'), { recursive: true });
  await copyFile(path.join(import.meta.dirname, '../env-market/game/ga-kernel.js'), path.join(dir, 'game/ga-kernel.js'));
  if (map) {
    await mkdir(path.join(dir, 'design'));
    await copyFile(path.join(import.meta.dirname, '..', map, 'knowledge.json'), path.join(dir, 'design/knowledge.json'));
  }
  return loadPackage(dir);
}
