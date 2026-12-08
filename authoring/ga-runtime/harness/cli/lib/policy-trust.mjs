import { constants } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { openPolicy } from './arena.mjs';
import { sha256 } from './encoding.mjs';
import { openPackageFile, UsageError } from './runtime.mjs';

const builtinPolicies = new Set(['random', 'idle', 'trained']);
const policyExtension = /\.(?:js|mjs|cjs|py)$/;
const generated = /(?:^|\/)(?:\.git|__pycache__)(?:\/|$)|^qa\/(?:verification\.json$|(?:shots|video|subsets|sessions)\/)/;
const quote = (word) => `'${word.replaceAll("'", "'\\''")}'`;

function within(root, file) {
  const normalize = (name) => process.platform === 'darwin' ? name.normalize('NFC').toLowerCase() : name;
  const relative = path.relative(normalize(root), normalize(file));
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function resolvedLocation(file) {
  try { return await realpath(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const existing = await lstat(file).catch((failure) => {
      if (failure.code !== 'ENOENT') throw failure;
    });
    if (existing) throw error;
    return path.join(await resolvedLocation(path.dirname(file)), path.basename(file));
  }
}

async function storePath(pkg, root) {
  const file = path.resolve(process.env.GA_TRUST_STORE || path.join(homedir(), '.config/game-anything/trusted-policies.json'));
  const absolute = await resolvedLocation(file);
  if (within(pkg.root, file) || within(root, absolute)) {
    throw new UsageError('The trust store must be outside the game package');
  }
  return absolute;
}

async function readStore(file) {
  const empty = { version: 1, packages: {} };
  let handle;
  try {
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === 'ENOENT') return empty;
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o022))) {
      throw new UsageError('The trust store must be a regular file controlled by the current user');
    }
    const store = JSON.parse(await handle.readFile('utf8'));
    if (store?.version !== 1 || !store.packages || Object.getPrototypeOf(store.packages) !== Object.prototype) {
      throw new UsageError('Invalid policy trust store');
    }
    return store;
  } finally { await handle.close(); }
}

async function updateStore(file, update) {
  const parent = path.dirname(file);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  if (await realpath(parent) !== parent) throw new UsageError('The trust store directory changed during setup');
  const lock = file + '.lock';
  try { await mkdir(lock, { mode: 0o700 }); }
  catch (error) {
    if (error.code === 'EEXIST') throw new UsageError('The trust store is locked by another update');
    throw error;
  }
  try {
    const store = await readStore(file);
    update(store);
    const next = path.join(lock, 'store.json');
    await writeFile(next, JSON.stringify(store, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    await rename(next, file);
  } finally { await rm(lock, { recursive: true, force: true }); }
}

function declaredPolicies(manifest) {
  const names = new Set(manifest.baselines?.informed ? ['informed'] : []);
  for (const [values, builtins] of [[manifest.mastery?.checkpoints, builtinPolicies],
    [manifest.coverage?.policies, new Set(['random', 'idle'])]]) {
    if (values === undefined) continue;
    if (!Array.isArray(values) || !values.every((name) => typeof name === 'string' && name.length)) {
      throw new UsageError('Expected a list of declared policy names');
    }
    for (const name of values) if (!builtins.has(name)) names.add(name);
  }
  return [...names];
}

function policyFile(manifest, name) {
  const relative = name === 'informed' ? manifest.baselines?.informed : name;
  if (typeof relative !== 'string' || !policyExtension.test(relative)) {
    throw new Error(`Expected a local policy file for ${name}`);
  }
  return relative;
}

async function packageBytes(root, relative) {
  const { handle } = await openPackageFile(root, relative.split('/'));
  try { return await handle.readFile(); }
  finally { await handle.close(); }
}

// Copy captured bytes when running an approval, so a later edit cannot replace a reviewed import.
// Use the package tree for loaders whose inputs cannot be enumerated from ESM import syntax.
async function captureInputs(root, entry, keepBytes) {
  const hashes = new Map();
  const files = keepBytes ? new Map() : null;
  let wholeTree = false;
  async function capture(relative, optional = false) {
    if (hashes.has(relative)) return;
    let bytes;
    try { bytes = await packageBytes(root, relative); }
    catch (error) {
      if (optional && error.code === 'ENOENT') return;
      throw error;
    }
    hashes.set(relative, sha256(bytes));
    files?.set(relative, bytes);
    return bytes;
  }
  async function visitModule(relative) {
    if (hashes.has(relative)) return;
    const bytes = await capture(relative);
    if (relative.endsWith('.json')) return;
    if (!/\.(?:mjs|js)$/.test(relative)) { wholeTree = true; return; }
    const { init, parse } = await import('es-module-lexer');
    await init;
    const [imports, , , moduleSyntax] = parse(bytes.toString('utf8'), relative);
    if (relative.endsWith('.js') && !moduleSyntax) wholeTree = true;
    for (let dir = path.posix.dirname(relative); ; dir = path.posix.dirname(dir)) {
      await capture(path.posix.join(dir, 'package.json'), true);
      if (dir === '.') break;
    }
    for (const { type, specifier } of imports) {
      if (type === 'import-meta') continue;
      if (specifier?.startsWith('./') || specifier?.startsWith('../')) {
        const target = fileURLToPath(new URL(specifier, pathToFileURL(path.join(root, relative))));
        if (!within(root, target)) throw new Error(`Policy import leaves the package: ${relative} → ${specifier}`);
        await visitModule(path.relative(root, target).split(path.sep).join('/'));
      } else if (specifier && (specifier.startsWith('file:') || path.isAbsolute(specifier))) {
        throw new Error(`Use a package-relative policy import: ${relative} → ${specifier}`);
      } else if (!specifier || !isBuiltin(specifier) || /^(?:node:)?(?:fs(?:\/promises)?|module|vm)$/.test(specifier)) {
        wholeTree = true;
      }
    }
  }
  async function visitTree(directory = '') {
    for (const item of await readdir(path.join(root, directory), { withFileTypes: true })) {
      const relative = path.posix.join(directory, item.name);
      if (generated.test(relative + (item.isDirectory() ? '/' : ''))) continue;
      if (item.isDirectory()) await visitTree(relative);
      else await capture(relative);
    }
  }
  await visitModule(entry);
  if (wholeTree) await visitTree();
  return { hashes: Object.fromEntries([...hashes].sort(([a], [b]) => a.localeCompare(b))), files };
}

async function inspectPolicy(root, manifest, name, { override = false, keepBytes = false } = {}) {
  const file = policyFile(manifest, name);
  try {
    const { hashes, files } = await captureInputs(root, file, keepBytes);
    return { identity: { file, hashes }, files };
  } catch (error) {
    if (!override) return { identity: { file }, problem: error.message };
    const bytes = await packageBytes(root, file);
    return { identity: { file, hashes: { [file]: sha256(bytes) }, hashesIncomplete: true } };
  }
}

export async function policyTrustCommand(pkg, args) {
  if (args.list && args.revoke) throw new UsageError('Choose --list or --revoke');
  const root = await realpath(pkg.root);
  const store = await storePath(pkg, root);
  const names = args.revoke ? [] : declaredPolicies(pkg.manifest);
  if (args.policy && !args.revoke && !names.includes(args.policy)) throw new UsageError(`No declared local policy named ${args.policy}`);
  const selected = args.policy ? [args.policy] : names;
  if (args.revoke) {
    await updateStore(store, ({ packages }) => {
      if (args.policy && Object.hasOwn(packages, root)) {
        delete packages[root][args.policy];
        if (Object.keys(packages[root]).length) return;
      }
      delete packages[root];
    });
    return { package: root, store, revoked: args.policy ?? 'all' };
  }
  const policies = [];
  for (const policy of selected) policies.push({ policy, ...await inspectPolicy(root, pkg.manifest, policy) });
  if (args.list) {
    const saved = (await readStore(store)).packages[root];
    return { package: root, store, policies: policies.map(({ policy, identity, problem }) => ({
      policy, ...identity, trusted: !problem && isDeepStrictEqual(identity, saved?.[policy]), ...(problem && { problem }),
    })), obsolete: Object.keys(saved ?? {}).filter((name) => !names.includes(name)) };
  }
  if (!policies.length) throw new UsageError('No declared local policies to trust');
  for (const { policy, problem } of policies) if (problem) throw new UsageError(`${policy}: ${problem}`);
  await updateStore(store, ({ packages }) => {
    packages[root] = Object.fromEntries([...Object.entries(packages[root] ?? {}),
      ...policies.map(({ policy, identity }) => [policy, identity])]);
  });
  return { package: root, store, trusted: policies.map(({ policy, identity }) => ({ policy, ...identity })) };
}

export async function resolvePolicyTrust(pkg, manifest, names, override) {
  if (!names.length) return { allowed: new Map(), deferred: new Map(), guidance: '' };
  const root = await realpath(pkg.root);
  let saved;
  if (!override && process.env.GA_DISABLE_POLICY_TRUST !== '1') {
    try { saved = (await readStore(await storePath(pkg, root))).packages[root]; }
    catch { /* An unusable store grants no approvals. */ }
  }
  const allowed = new Map();
  const deferred = new Map();
  for (const policy of new Set(names)) {
    const record = saved?.[policy];
    const { identity, files, problem } = await inspectPolicy(root, manifest, policy, { override, keepBytes: Boolean(record) });
    if (override || (!problem && isDeepStrictEqual(identity, record))) {
      allowed.set(policy, { source: path.join(root, identity.file), files: override ? null : files,
        receipt: { policy, ...identity, via: override ? '--trusted-package' : 'ga trust' } });
    } else deferred.set(policy, { policy, ...identity, ...(problem && { problem }) });
  }
  const files = [...new Set([...deferred.values()].flatMap(({ file, hashes }) => Object.keys(hashes ?? { [file]: null })))];
  return { allowed, deferred, guidance: files.length ? `run ga trust ${quote(pkg.root)} after reviewing ${files.map(quote).join(', ')}` : '' };
}

export async function withVerifiedPolicies(pkg, env, names, { allowed, ran }, run) {
  const policies = [];
  const sources = new Map();
  const temporary = [];
  try {
    for (const name of names) {
      const approval = allowed.get(name);
      if (name !== 'random' && name !== 'idle' && !approval) throw new Error(`Local policy is untrusted: ${name}`);
      if (approval?.files && !sources.has(name)) {
        const temp = await realpath(tmpdir());
        if (within(await realpath(pkg.root), temp)) throw new Error('The policy staging directory must be outside the game package');
        const cwd = await mkdtemp(path.join(temp, 'ga-policy-'));
        temporary.push(cwd);
        for (const [relative, bytes] of approval.files) {
          const dest = path.join(cwd, relative);
          await mkdir(path.dirname(dest), { recursive: true });
          await writeFile(dest, bytes, { flag: 'wx' });
        }
        sources.set(name, { file: path.join(cwd, approval.receipt.file), cwd });
      }
      const { file = approval?.source ?? name, cwd } = sources.get(name) ?? {};
      policies.push(await openPolicy(file, { dir: pkg.root, env, cwd }));
      if (approval) ran.set(name, approval.receipt);
    }
    return await run(policies);
  } finally {
    await Promise.allSettled(policies.map((policy) => policy.close?.()));
    await Promise.all(temporary.map((dir) => rm(dir, { recursive: true, force: true })));
  }
}
