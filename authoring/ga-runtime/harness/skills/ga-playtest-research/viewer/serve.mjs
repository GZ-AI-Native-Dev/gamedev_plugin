import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { serve } from '../../../cli/lib/runtime.mjs';

export async function serveViewer() {
  const staging = await mkdtemp(path.join(tmpdir(), 'ga-playtest-viewer-'));
  const folder = 'harness/skills/ga-playtest-research/viewer';
  let server;
  try {
    await Promise.all([folder, 'harness/cli/lib'].map((part) => mkdir(path.join(staging, part), { recursive: true })));
    await Promise.all([
      ...['index.html', 'viewer.css', 'viewer.mjs'].map((name) =>
        copyFile(new URL(name, import.meta.url), path.join(staging, folder, name))),
      copyFile(new URL('../../../cli/lib/telemetry.mjs', import.meta.url), path.join(staging, 'harness/cli/lib/telemetry.mjs')),
    ]);
    server = await serve(staging);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  return {
    url: server.base + '/' + folder + '/',
    async close() {
      await server.close();
      await rm(staging, { recursive: true, force: true });
    },
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const viewer = await serveViewer();
  console.log(viewer.url);
  await new Promise((resolve) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
  await viewer.close();
}
