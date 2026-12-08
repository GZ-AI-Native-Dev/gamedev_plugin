import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hostCheckStatus } from './verify.mjs';
import { ADAPTERS } from './adapters/index.mjs';

export const KIT = fileURLToPath(new URL('../../../kits/mods/', import.meta.url));
export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const PUBLIC_TEMPLATE_KEYS = ['id', 'gameId', 'edition', 'stage', 'objectiveTags', 'aliases', 'actions', 'card'];

export const readHosts = () => readJson(path.join(KIT, 'hosts.json')).hosts;

/** Template directories under templates/<gameId>/<edition>/<id>. */
export function templateDirs() {
  const root = path.join(KIT, 'templates');
  const dirs = [];
  for (const game of readdirSync(root)) {
    for (const edition of readdirSync(path.join(root, game))) {
      for (const id of readdirSync(path.join(root, game, edition))) {
        const dir = path.join(root, game, edition, id);
        if (existsSync(path.join(dir, 'template.json'))) dirs.push(dir);
      }
    }
  }
  return dirs.sort();
}

export async function loadTemplate(id) {
  const dir = templateDirs().find((candidate) => path.basename(candidate) === id);
  if (!dir) return null;
  const template = readJson(path.join(dir, 'template.json'));
  const module = await import(pathToFileURL(path.join(dir, 'content.mjs')).href);
  return { dir, template, module, knowledge: readJson(path.join(dir, 'knowledge.json')) };
}

/** Verified releases from mod-releases/index.json; a release whose bytes or evidence do not line up is left out. */
export function readReleases(root = path.join(REPO, 'mod-releases')) {
  const index = path.join(root, 'index.json');
  if (!existsSync(index)) return { releases: [], problems: [] };
  const problems = [];
  const releases = [];
  for (const id of readJson(index).releases ?? []) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) { problems.push(`${id}: release ID must be a slug`); continue; }
    const dir = path.join(root, id);
    try {
      const release = readJson(path.join(dir, 'release.json'));
      const zip = readFileSync(path.join(dir, 'player.zip'));
      const sha256 = createHash('sha256').update(zip).digest('hex');
      if (release.id !== id) throw new Error('release.json id does not match its folder');
      if (release.sha256 !== sha256 || release.bytes !== zip.length) throw new Error('player.zip does not match release.json');
      const check = hostCheckStatus(readJson(path.join(dir, 'host-check.json')), sha256);
      if (check.status !== 'pass') throw new Error(`host check is ${check.status}: ${check.problems.join('; ')}`);
      if (!existsSync(path.join(dir, 'INSTALL.md'))) throw new Error('INSTALL.md is missing');
      releases.push({ ...release, dir });
    } catch (error) {
      problems.push(`${id}: ${error.message}`);
    }
  }
  return { releases, problems };
}

/** The public catalogue served to GameHub and used by `ga mod match`. */
export function buildCatalog({ releasesRoot } = {}) {
  const hosts = readHosts().map(({ adapter, ...host }) => ({ ...host, adapter: Boolean(ADAPTERS[adapter]) }));
  const templates = [
    ...templateDirs().map((dir) => readJson(path.join(dir, 'template.json'))),
    ...readJson(path.join(KIT, 'roadmap.json')).templates,
  ].map((template) => Object.fromEntries(PUBLIC_TEMPLATE_KEYS.map((key) => [key, template[key]])));
  const { releases, problems } = readReleases(releasesRoot);
  return {
    catalog: {
      schemaVersion: 1, hosts, templates,
      releases: releases.map(({ id, templateId, gameId, edition, target, locales, title, firstAction, installRole, bytes, sha256 }) => ({
        id, templateId, gameId, edition, target, locales, title, firstAction, installRole, bytes, sha256,
        downloadUrl: `mod-downloads/${id}/player.zip`,
      })),
    },
    releaseDirs: releases.map(({ id, dir }) => ({ id, dir })),
    problems,
  };
}
