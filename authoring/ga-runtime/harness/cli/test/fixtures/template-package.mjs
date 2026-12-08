import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { materializeTemplate } from '../../../kits/genre-templates/build.mjs';

export function templatePackage(family, after) {
  const work = mkdtempSync(path.join(os.tmpdir(), 'ga-template-fixture-'));
  after(() => rmSync(work, { recursive: true, force: true }));
  return materializeTemplate(family, path.join(work, family));
}
