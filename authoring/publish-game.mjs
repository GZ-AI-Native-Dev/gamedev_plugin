import { mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Script } from 'node:vm';
import { assetTypes } from './asset-types.mjs';
import { verifyPublishedGame, workbenchBase } from './verify-published-game.mjs';

const root = fileURLToPath(new URL('../neon-runner/created/', import.meta.url));
const catalog = join(root, 'games.json');
const files = ['index.html', 'game.js', 'style.css'];

function within(parent, child) {
  const path = relative(parent, child);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

async function addAssets(source, contents) {
  const assetFolder = join(source, 'assets');
  const assetRoot = await realpath(assetFolder).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!assetRoot) return;
  if (!within(source, assetRoot) || !relative(source, assetRoot)) throw Error('Assets must be inside the game directory.');
  const limit = 24 * 1024 * 1024;
  let total = 0;

  async function visit(folder, prefix) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const path = await realpath(join(folder, entry.name));
      const name = join(prefix, entry.name);
      if (entry.isSymbolicLink() || !within(assetRoot, path)) throw Error('Assets must be regular project files: ' + name);
      if (entry.isDirectory()) {
        await visit(path, name);
      } else if (entry.isFile() && Object.hasOwn(assetTypes, extname(name).toLowerCase())) {
        const info = await stat(path);
        if (info.size + total > limit) throw Error('Published assets exceed 24 MiB.');
        const bytes = await readFile(path);
        total += bytes.length;
        if (total > limit) throw Error('Published assets exceed 24 MiB.');
        contents.set(name, bytes);
      }
    }
  }

  await visit(assetRoot, 'assets');
}

export async function publishGame({ id, title, sourceDir, workspace, signal, replace = false, requireWebGL = false }) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(id) ||
      typeof title !== 'string' || !title.trim() || title.length > 72 || !sourceDir) {
    throw Error('Usage: node publish-game.mjs <lowercase-id> <title> <source-directory>');
  }
  if (workspace !== undefined && (typeof workspace !== 'string' || !isAbsolute(workspace))) {
    throw Error('The DSH workspace directory must be absolute.');
  }
  const source = await realpath(resolve(workspace || process.cwd(), sourceDir));
  if (workspace && !within(await realpath(workspace), source)) throw Error('Choose a game directory within this workspace.');
  const contents = new Map();
  for (const filename of files) {
    const path = await realpath(join(source, filename));
    if (workspace && !within(source, path)) throw Error('Game files must be inside the game directory: ' + filename);
    const info = await stat(path);
    if (!info.isFile() || info.size === 0 || info.size > 512 * 1024) throw Error('Invalid game file: ' + filename);
    const data = await readFile(path);
    if (data.length === 0 || data.length > 512 * 1024) throw Error('Invalid game file: ' + filename);
    contents.set(filename, data);
  }
  new Script(contents.get('game.js').toString('utf8'), { filename: 'game.js' });
  await addAssets(source, contents);

  const lockPath = join(root, '.publish-lock');
  const lock = await open(lockPath, 'wx');
  let staging;
  let tempCatalog;
  let destination;
  let previous;
  try {
    const entries = JSON.parse(await readFile(catalog, 'utf8'));
    const existing = entries.some(entry => entry.id === id);
    if (existing && !replace) throw Error('Game ID already exists: ' + id);
    if (replace && !existing) throw Error('Cannot replace a game missing from the catalog: ' + id);
    staging = await mkdtemp(join(root, '.staging-'));
    const candidate = join(staging, 'next');
    await mkdir(candidate);
    for (const [file, bytes] of contents) {
      const path = join(candidate, file);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    }
    tempCatalog = join(root, '.games-' + process.pid + '.json');
    const entry = { id, title: title.trim() };
    const updated = replace ? entries.map(item => item.id === id ? { ...item, ...entry } : item) : [...entries, entry];
    await writeFile(tempCatalog, JSON.stringify(updated, null, 2) + '\n', { flag: 'wx' });
    const target = join(root, id);
    if (replace) {
      const backup = join(staging, 'previous');
      await rename(target, backup);
      previous = { backup, target };
    }
    await mkdir(target);
    destination = target;
    for (const file of await readdir(candidate)) await rename(join(candidate, file), join(target, file));
    const url = new URL(id + '/index.html', workbenchBase).href;
    const verification = await verifyPublishedGame(url, signal, requireWebGL);
    signal?.throwIfAborted();
    await rename(tempCatalog, catalog);
    destination = undefined;
    previous = undefined;
    return { id, title: title.trim(), workbench: '游戏工具箱 → 我的作品', assets: contents.size - files.length, url, verification };
  } finally {
    try {
      if (destination && within(root, destination)) await rm(destination, { recursive: true, force: true });
      if (previous) await rename(previous.backup, previous.target);
      if (staging && within(root, staging)) await rm(staging, { recursive: true, force: true });
      if (tempCatalog) await rm(tempCatalog, { force: true });
    } finally {
      await lock.close();
      await rm(lockPath, { force: true });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [id, title, sourceDir, flag] = process.argv.slice(2);
  if (flag && flag !== '--replace') throw Error('Expected --replace or no flag.');
  console.log(JSON.stringify(await publishGame({ id, title, sourceDir, replace: flag === '--replace' })));
}
