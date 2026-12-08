import { mkdirSync, renameSync, rmdirSync } from 'node:fs';

const WINDOWS_DIRECTORY_CLASH = new Set(['EPERM', 'EEXIST', 'ENOTEMPTY', 'EACCES']);

/**
 * Moves a finished staging directory to a new target path, never replacing someone else's directory.
 *
 * The target is first claimed with mkdir, which fails if it already exists. POSIX rename replaces that
 * empty claim in one step. Windows refuses to rename onto an existing directory, so there the empty claim
 * is released and the rename runs again; if another writer takes the path in between, the rename fails.
 *
 * Args:
 *   staging: Directory holding the complete output.
 *   target: Path that must not exist yet.
 *   options: Test seams: platform, rename.
 */
export function publishDirectory(staging, target, { platform = process.platform, rename = renameSync } = {}) {
  mkdirSync(target);
  try {
    rename(staging, target);
    return;
  } catch (error) {
    rmdirSync(target);
    if (platform !== 'win32' || !WINDOWS_DIRECTORY_CLASH.has(error.code)) throw error;
  }
  rename(staging, target);
}
