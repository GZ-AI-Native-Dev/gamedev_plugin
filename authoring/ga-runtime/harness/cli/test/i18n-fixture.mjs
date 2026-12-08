import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GA = path.join(HERE, '..', 'ga.mjs');
export function i18n(t, fixture, edit) {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ga-i18n-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  cpSync(path.join(HERE, 'fixtures', fixture), scratch, { recursive: true });
  edit?.(scratch);
  let out;
  try { out = execFileSync('node', [GA, 'verify', scratch, '--only', 'i18n', '--json'], { encoding: 'utf8' }); }
  catch (e) { out = e.stdout; }
  return JSON.parse(out).suites.i18n;
}
