import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openPackageFile, UsageError } from './runtime.mjs';

const MARKER = '.ga-blind.json';
export const BLIND_REPORT = 'qa/playtest-v2.json';
const text = (value) => typeof value === 'string' && !!value.trim();
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const validPath = (value) => text(value) && value.split('/').every((part) =>
  part && part !== '.' && part !== '..' && !/[\\:\0]/.test(part));

function filesBelow(root, relative, files = []) {
  const file = path.join(root, relative);
  const info = lstatSync(file);
  if (info.isDirectory()) {
    for (const name of readdirSync(file).sort()) filesBelow(root, relative + '/' + name, files);
  } else if (info.isFile()) {
    files.push({ relative, file });
  } else throw new UsageError(`expected a regular playable file: ${relative}`);
  return files;
}

export function playableIdentity(root, manifest, fingerprints) {
  const { id, version, entry } = manifest;
  if (!validPath(entry) || !entry.includes('/')) throw new UsageError('entry must be inside a playable directory');
  const scope = entry.split('/')[0];
  const files = filesBelow(root, scope);
  const hash = createHash('sha256').update(JSON.stringify({ id, version, entry }));
  for (const { relative, file } of files) {
    const bytes = readFileSync(file);
    hash.update(JSON.stringify([relative, bytes.length])).update(bytes);
    fingerprints?.set(relative, createHash('sha256').update(bytes).digest('hex'));
  }
  if (!files.some((file) => file.relative === entry)) throw new UsageError(`missing playable entry ${entry}`);
  return { game: id, version, entry, digest: 'sha256:' + hash.digest('hex') };
}

export function makeBlindPack(pkg, repo, out) {
  const build = playableIdentity(pkg.root, pkg.manifest);
  const scope = build.entry.split('/')[0];
  if (['design', 'production', 'qa'].includes(scope)) throw new UsageError('the blind entry needs a separate playable directory');
  const root = out ? path.resolve(out) : mkdtempSync(path.join(os.tmpdir(), 'ga-blind-'));
  if (out) {
    try { mkdirSync(root); } catch (error) {
      if (error.code !== 'EEXIST' || !lstatSync(root).isDirectory() || readdirSync(root).length) {
        throw new UsageError('blind pack output must be a new or empty real directory');
      }
    }
  }
  if (path.relative(pkg.root, root).split(path.sep)[0] === scope) {
    throw new UsageError('blind pack output cannot be inside the playable directory');
  }
  for (const { relative, file } of filesBelow(pkg.root, scope)) {
    const target = path.join(root, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(file, target);
  }
  const manifest = { id: build.game, version: build.version, entry: build.entry };
  if (playableIdentity(root, manifest).digest !== build.digest) throw new UsageError('playable build changed during export');
  writeFileSync(path.join(root, 'ga.json'), json(manifest), { flag: 'wx' });
  writeFileSync(path.join(root, MARKER), json({ ...build, packId: randomUUID(), pipelineVersion: 2 }), { flag: 'wx' });
  writeFileSync(path.join(root, 'RUN.md'),
    '# Run the blind playtest\n\nOpen the entry URL and follow PLAYTEST.md.\n',
    { flag: 'wx' });
  copyFileSync(path.join(repo, 'harness/skills', 'ga-blind-playtest', 'PLAYTEST-V2.md'), path.join(root, 'PLAYTEST.md'));
  return root;
}

export async function packageBytes(root, relative) {
  if (!validPath(relative)) throw new UsageError(`invalid package path: ${relative}`);
  const { handle } = await openPackageFile(realpathSync(root), relative.split('/'));
  try { return await handle.readFile(); } finally { await handle.close(); }
}

export async function packageJSON(root, relative) {
  return JSON.parse(await packageBytes(root, relative));
}

function sameBuild(expected, actual) {
  return expected.game === actual?.game && expected.version === actual.version &&
    expected.entry === actual.entry && expected.digest === actual.digest;
}

function evidenceFields(report) {
  const references = [];
  function visit(record) {
    if (!record || typeof record !== 'object') return;
    for (const [key, value] of Object.entries(record)) {
      if (value != null && (/^(?:shot|screenshot)$|(?:Shot|Screenshot)$/.test(key) ||
        (typeof value === 'string' && /^(?:shots|qa\/blind)\/.+\.(?:png|jpe?g|webp)$/i.test(value)))) {
        references.push([record, key]);
      } else visit(value);
    }
  }
  visit(report);
  return references;
}

function validateReport(report) {
  if (!text(report?.player) || typeof report.reachedEnding !== 'boolean' || !Array.isArray(report.issues) ||
    report.issues.some((issue) => !['P0', 'P1', 'P2', 'P3'].includes(issue?.severity))) {
    throw new UsageError('blind report must name the player, report ending status and list issue severities');
  }
}

async function screenshot(root, relative, prefix) {
  const extension = text(relative) ? path.extname(relative).toLowerCase() : '';
  if (!text(relative) || !relative.startsWith(prefix) || !['.png', '.jpg', '.jpeg', '.webp'].includes(extension)) {
    throw new UsageError(`expected screenshot below ${prefix}: ${relative}`);
  }
  const bytes = await packageBytes(root, relative);
  const valid = extension === '.png' ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : extension === '.webp' ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
      : bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
  if (!valid) throw new UsageError(`invalid screenshot file: ${relative}`);
  return bytes;
}

export async function importBlindPack(pkg, pack, { reportPath = 'playtest.json', session } = {}) {
  const marker = await packageJSON(pack, MARKER);
  const build = playableIdentity(pkg.root, pkg.manifest);
  if (!text(marker?.packId) || !sameBuild(build, marker) ||
    !sameBuild(build, playableIdentity(pack, await packageJSON(pack, 'ga.json')))) {
    throw new UsageError('blind pack does not match the current playable build');
  }
  const report = await packageJSON(pack, reportPath);
  validateReport(report);
  if (report.packId !== marker.packId) throw new UsageError('blind report does not identify this pack');
  if (session && report.session?.id !== session.id) throw new UsageError('blind report does not identify this session');

  const fields = evidenceFields(report);
  const files = new Map();
  for (const [row, key] of fields) {
    const relative = row[key];
    if (!files.has(relative)) files.set(relative, await screenshot(pack, relative, 'shots/'));
  }
  for (const parts of [['qa'], ['qa', 'blind']]) {
    const dir = pkg.path(...parts);
    try { mkdirSync(dir); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!lstatSync(dir).isDirectory()) throw new UsageError(`expected a real evidence directory: ${dir}`);
  }
  const location = mkdtempSync(pkg.path('qa', 'blind', 'play-'));
  const paths = new Map();
  for (const [index, [relative, bytes]] of [...files].entries()) {
    const name = `${index + 1}${path.extname(relative)}`;
    writeFileSync(path.join(location, name), bytes, { flag: 'wx' });
    paths.set(relative, path.relative(pkg.root, path.join(location, name)).split(path.sep).join('/'));
  }
  for (const [row, key] of fields) row[key] = paths.get(row[key]);
  const stored = { ...report, isolated: true, pack: marker, shotPathsRelativeTo: 'game package root' };
  const checked = await judgeBlind(pkg, stored);
  // Keep blocked attempts and their observations without replacing an existing completed verdict.
  const staged = path.join(location, 'playtest.json');
  writeFileSync(staged, json(stored), { flag: 'wx' });
  const destination = pkg.path(BLIND_REPORT);
  if (checked.status !== 'NOT_RUN') renameSync(staged, destination);
  return { ...checked, report: checked.status === 'NOT_RUN' ? staged : destination };
}

async function judgeBlind(pkg, report) {
  const details = { issues: report?.issues, player: report?.player };
  try {
    validateReport(report);
    if (report.isolated !== true || !text(report.pack?.packId) || report.packId !== report.pack.packId ||
      !sameBuild(playableIdentity(pkg.root, pkg.manifest), report.pack)) {
      throw new UsageError('no isolated report bound to this playable build');
    }
    for (const [row, key] of evidenceFields(report)) await screenshot(pkg.evidenceRoot ?? pkg.root, row[key], 'qa/blind/');
  } catch (error) {
    return { status: 'NOT_RUN', summary: `blind evidence incomplete: ${error.message}`, details };
  }
  const firstPlay = report.firstPlay;
  const normalPlay = [firstPlay?.goal, firstPlay?.firstAction, firstPlay?.result, firstPlay?.startShot, firstPlay?.resultShot]
    .every(text) && firstPlay.startShot !== firstPlay.resultShot;
  const incomplete = [];
  if (report.blocker) incomplete.push(`review blocked: ${report.blocker}`);
  if (report.pack.pipelineVersion !== 2 || !normalPlay) incomplete.push('missing normal first play observations or screenshots');
  if (incomplete.length) return { status: 'NOT_RUN', summary: incomplete.join('; '), details };
  const severe = report.issues.filter((issue) => ['P0', 'P1'].includes(issue.severity));
  const problems = severe.map(({ severity }) => severity);
  if (!report.reachedEnding) problems.push('the blind player never reached an ending');
  return { status: problems.length ? 'FAIL' : 'PASS',
    summary: problems.length ? `blind play: ${problems.join(', ')}`
      : 'normal first play through a result recorded',
    details: { ...details, firstPlay } };
}

export async function blindSuite({ pkg }) {
  let report;
  try { report = await packageJSON(pkg.evidenceRoot ?? pkg.root, BLIND_REPORT); }
  catch (error) {
    return { status: 'NOT_RUN', summary: error.code === 'ENOENT'
      ? `Missing ${BLIND_REPORT}. Prepare a newcomer ticket with npx ga session blind <dir> --host manual.` : error.message, details: {} };
  }
  return judgeBlind(pkg, report);
}
