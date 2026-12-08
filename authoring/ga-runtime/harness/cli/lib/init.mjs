import { constants, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { UsageError } from './runtime.mjs';
import { materializeTemplate } from '../../kits/genre-templates/build.mjs';
import { isPackageBodyPath } from './package-layout.mjs';

const exportEngines = ['unity', 'godot'];
const engineSource = (root) => path.join(path.dirname(root), '.ga-tmp', 'engine-source', path.basename(root));

function copyStarter(source, target, manifest, relative = '') {
  for (const item of readdirSync(path.join(source, relative), { withFileTypes: true })) {
    const name = relative + item.name;
    if (item.isDirectory() && (relative || ['game', 'design', 'agents', 'store'].includes(name))) {
      copyStarter(source, target, manifest, name + '/');
    }
    else if (item.isFile() && isPackageBodyPath(name, manifest)) {
      const destination = path.join(target, name);
      mkdirSync(path.dirname(destination), { recursive: true });
      copyFileSync(path.join(source, name), destination, constants.COPYFILE_EXCL);
    }
  }
}

export async function adoptTarget(dir, args, init, log = console.log) {
  if (!dir || !args.id || !args.title) throw new UsageError('ga init <dir> --adopt --id <id> --title <title>');
  const root = path.resolve(dir);
  const stat = (file) => lstatSync(file, { throwIfNoEntry: false });
  if (!stat(root)?.isDirectory()) throw new UsageError('--adopt needs an existing target directory');
  const manifestFile = path.join(root, 'ga.json');
  const lock = path.join(root, '.ga-adopt.lock');
  try { mkdirSync(lock); } catch (error) {
    if (error.code === 'EEXIST') throw new UsageError('another adoption holds .ga-adopt.lock');
    throw error;
  }
  const created = [];
  let stage;
  try {
    if (!stat(manifestFile)?.isFile()) throw new UsageError('--adopt needs a regular target ga.json');
    const original = readFileSync(manifestFile, 'utf8');
    const target = JSON.parse(original);
    if (target?.id !== args.id || target.title !== args.title ||
        typeof target.version !== 'string' || !target.version.trim() || target.entry) {
      throw new UsageError('--adopt needs a target ga.json with matching id and title, a version and no playable entry');
    }

    stage = mkdtempSync(path.join(path.dirname(root), '.ga-adopt-'));
    const draft = path.join(stage, 'game-package');
    const messages = [];
    await init(draft, args, (line) => messages.push(line));
    const stagedManifest = path.join(draft, 'ga.json');
    const generated = JSON.parse(readFileSync(stagedManifest, 'utf8'));
    const manifest = { ...target, ...generated, version: target.version };
    for (const key of ['domain', 'knowledgeGoal', 'look', 'claims', 'platforms', 'orientation', 'presentation', 'i18n']) {
      if (Object.hasOwn(target, key)) manifest[key] = target[key];
    }
    if (target.claims?.knowledge === false && !Object.hasOwn(target, 'knowledgeGoal')) delete manifest.knowledgeGoal;
    writeFileSync(stagedManifest, JSON.stringify(manifest, null, 2) + '\n');

    const plan = [];
    function collect(relative = '') {
      for (const item of readdirSync(path.join(draft, relative), { withFileTypes: true })) {
        const name = path.join(relative, item.name);
        if (name === 'ga.json') continue;
        const destination = path.join(root, name);
        const existing = stat(destination);
        const preserve = ['design', 'production', 'brief.md', 'requirements.json'].includes(name.split(path.sep)[0]);
        if (existing && (!preserve || (item.isDirectory() ? !existing.isDirectory() : !existing.isFile()))) {
          throw new UsageError(`cannot adopt over existing ${name}`);
        }
        if (!existing) plan.push({ name, destination, directory: item.isDirectory() });
        if (item.isDirectory()) collect(name);
        else if (!item.isFile()) throw new UsageError(`unsupported template file ${name}`);
      }
    }
    collect();
    for (const { name, destination, directory } of plan) {
      if (directory) mkdirSync(destination);
      else copyFileSync(path.join(draft, name), destination, constants.COPYFILE_EXCL);
      created.push({ destination, directory });
    }
    if (!stat(manifestFile)?.isFile() || readFileSync(manifestFile, 'utf8') !== original) {
      throw new UsageError('target ga.json changed during adoption');
    }
    const engineDraft = engineSource(draft);
    const engineTarget = engineSource(root);
    const hasEngineSource = existsSync(engineDraft);
    if (hasEngineSource) {
      if (stat(engineTarget)) throw new UsageError(`cannot adopt over existing ${engineTarget}`);
      mkdirSync(path.dirname(engineTarget), { recursive: true });
      renameSync(engineDraft, engineTarget);
    }
    try { renameSync(stagedManifest, manifestFile); }
    catch (error) {
      if (hasEngineSource) renameSync(engineTarget, engineDraft);
      throw error;
    }
    created.length = 0;
    messages.forEach((line) => log(line.replace(draft, root).replace(engineDraft, engineTarget)));
  } finally {
    try {
      for (const { destination, directory } of created.reverse()) {
        if (directory) rmdirSync(destination);
        else unlinkSync(destination);
      }
    } finally {
      if (stage) rmSync(stage, { recursive: true, force: true });
      rmdirSync(lock);
    }
  }
}

export function initGame(repo, dir, { id, title, engine = 'plain', template, theme, style, 'title-zh': titleZh }, log = console.log) {
  if (!dir || !id || !title) throw new UsageError('ga init <dir> --id <id> --title <title> [--engine <name>]');
  const target = path.resolve(dir);
  if (existsSync(target)) throw new UsageError(`${target} already exists`);
  if (template) {
    if (engine !== 'plain') throw new UsageError('--template uses the built-in Canvas engine');
    try {
      materializeTemplate(template, target, { id, title, titleZh, theme, style: style === 'none' ? '' : style });
    } catch (error) {
      throw new UsageError(error.message);
    }
    log(`created ${target}`);
    printChecklist(log);
    return;
  }
  const starters = new Map([
    ['plain', 'browser'], ['realtime', 'realtime'], ['scene', 'scene'], ['3d', '3d'],
    ...exportEngines.map((name) => [name, `starter-${name}`]),
  ]);
  if (!starters.has(engine)) throw new UsageError(`no template for engine "${engine}" (have: ${[...starters.keys()].join(', ')})`);
  const templatePath = `harness/kits/engine-templates/${starters.get(engine)}`;
  const source = path.join(repo, templatePath);
  if (!existsSync(source)) throw new UsageError(`template "${engine}" is missing from this installation; use a Game-Anything checkout with ${templatePath}`);

  const file = path.join(target, 'ga.json');
  const manifest = JSON.parse(readFileSync(path.join(source, 'ga.json'), 'utf8'));
  if (exportEngines.includes(engine) && existsSync(engineSource(target))) {
    throw new UsageError(`${engineSource(target)} already exists`);
  }
  mkdirSync(path.dirname(target), { recursive: true });
  mkdirSync(target);
  copyStarter(source, target, manifest);
  if (exportEngines.includes(engine)) {
    const authoring = engineSource(target);
    mkdirSync(path.dirname(authoring), { recursive: true });
    mkdirSync(authoring);
    for (const name of ['engine', 'tools']) {
      if (existsSync(path.join(source, name))) cpSync(path.join(source, name), path.join(authoring, name), { recursive: true });
    }
    if (typeof manifest.baselines?.informed === 'string' && manifest.baselines.informed.startsWith('policies/')) {
      const policy = manifest.baselines.informed;
      manifest.baselines.informed = 'agents/' + path.basename(policy);
      mkdirSync(path.join(target, 'agents'), { recursive: true });
      copyFileSync(path.join(source, policy), path.join(target, manifest.baselines.informed));
    }
    log(`engine source: ${authoring}`);
  }
  if (manifest.subject !== undefined) {
    manifest.domain ??= manifest.subject;
    delete manifest.subject;
  }
  Object.assign(manifest, { id, title });
  if (engine === 'plain') {
    for (const locale of manifest.i18n.locales) {
      const table = path.join(target, manifest.i18n.dir, `${locale}.json`);
      const copy = JSON.parse(readFileSync(table, 'utf8'));
      copy.title = locale === 'zh-CN' ? titleZh ?? title : title;
      writeFileSync(table, JSON.stringify(copy, null, 2) + '\n');
    }
    const instructions = path.join(target, 'RUN.md');
    writeFileSync(instructions, readFileSync(instructions, 'utf8')
      .replace(/^# Game template$/m, () => `# ${title}`)
      .replace(/^# 游戏模板$/m, () => `# ${titleZh ?? title}`));
  }
  writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
  log(`created ${target}`);
  printChecklist(log);
  if (engine === 'scene') {
    log('The scene template is a playable reference level. For your game, replace the ga.json goal, genre, workflow and environment declaration, the locale tables in game/i18n (including title), and the reference world, input and rules in game/.');
  }
  if (exportEngines.includes(engine)) log(`Run ga doctor, then follow ${path.join(target, 'RUN.md')} to build the browser entry.`);
}

function printChecklist(log) {
  log('Next steps: update ga.json and requirements.json, translate the locale tables, replace sample rules and art, and account for shipped assets in game/assets/manifest.json.');
  log('Play to an ending and retry with ga serve <dir>, then run ga verify <dir>.');
}
