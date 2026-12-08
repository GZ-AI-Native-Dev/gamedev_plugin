import { spawnSync } from 'node:child_process';
import { accessSync, constants, readdirSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function entries(dir) {
  try { return readdirSync(dir); } catch { return []; }
}
function isDir(dir) {
  try { return statSync(dir).isDirectory(); } catch { return false; }
}
function isFile(file) {
  try { return statSync(file).isFile(); } catch { return false; }
}
function executable(file) {
  if (!file) return false;
  try {
    accessSync(file, constants.X_OK);
    return isFile(file);
  } catch {
    return false;
  }
}
function version(bin, args, cwd, env, pattern) {
  const result = spawnSync(bin, args, { cwd, env, encoding: 'utf8', timeout: 4000, windowsHide: true });
  return result.status === 0 ? `${result.stdout}\n${result.stderr}`.match(pattern)?.[0] ?? null : null;
}

/** Inspect installed engine executables and local artifacts without activating a license. */
export function engineInventory({ cwd = process.cwd(), env = process.env, home = os.homedir(),
  platform = process.platform } = {}) {
  const mac = platform === 'darwin';
  const win = platform === 'win32';
  const apps = mac ? [path.join(home, 'Applications'), '/Applications'] : [];
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const programs = env.ProgramFiles || 'C:/Program Files';
  const onPath = (name) => (env.PATH || '').split(path.delimiter).filter(Boolean)
    .map((dir) => path.resolve(cwd, dir, win ? `${name}.exe` : name)).find(executable) ?? null;
  const configured = (key) => env[key]?.trim() ? path.resolve(cwd, env[key].trim()) : null;

  const hub = [
    ...apps.map((dir) => path.join(dir, 'Unity Hub.app', 'Contents', 'MacOS', 'Unity Hub')),
    ...(win ? [path.join(programs, 'Unity Hub', 'Unity Hub.exe')] : []),
    onPath('unityhub'),
  ].find(executable) ?? null;
  const unityCli = onPath('unity');
  const editorPath = mac ? 'Unity.app/Contents/MacOS/Unity' : win ? 'Editor/Unity.exe' : 'Editor/Unity';
  const editorRoots = [
    configured('GA_UNITY_EDITOR_ROOT'),
    ...apps.map((dir) => path.join(dir, 'Unity', 'Hub', 'Editor')),
    ...(win ? [path.join(programs, 'Unity', 'Hub', 'Editor')] : []),
    ...(!mac && !win ? [path.join(home, 'Unity', 'Hub', 'Editor')] : []),
  ].filter(Boolean);
  const editorOverride = configured('GA_UNITY_EDITOR');
  const standardEditors = editorRoots.flatMap((dir) => entries(dir)
    .filter((name) => /^\d+\.\d+\.\d+[abfp]\d+$/.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((name) => ({ bin: path.join(dir, name, editorPath), version: name })));
  const candidates = editorOverride ? [{ bin: editorOverride }] : [
    ...standardEditors,
    ...apps.map((dir) => ({ bin: path.join(dir, editorPath) })),
    { bin: onPath('unity-editor') },
    ...(!mac && !win ? [{ bin: '/opt/unity/Editor/Unity' }] : []),
  ];
  const editors = candidates.filter(({ bin }) => executable(bin)).map((editor) => {
    const data = path.resolve(path.dirname(realpathSync(editor.bin)), mac ? '../PlaybackEngines' : 'Data/PlaybackEngines');
    const installedVersion = editor.version ?? version(editor.bin, ['-version'], cwd, env, /\b\d+\.\d+\.\d+[abfp]\d+\b/);
    return { bin: editor.bin, version: installedVersion,
      supported: /^6000\./.test(installedVersion ?? ''), webgl: isDir(path.join(data, 'WebGLSupport')) };
  });
  const editor = editors.find((item) => item.supported && item.webgl)
    ?? editors.find((item) => item.supported) ?? editors[0] ?? null;

  const serial = mac ? '/Library/Application Support/Unity/Unity_lic.ulf'
    : win ? path.join(env.PROGRAMDATA || 'C:/ProgramData', 'Unity', 'Unity_lic.ulf')
      : path.join(home, '.local', 'share', 'unity3d', 'Unity', 'Unity_lic.ulf');
  const entitlement = mac ? path.join(home, 'Library', 'Unity', 'licenses')
    : win ? path.join(local, 'Unity', 'licenses') : path.join(home, '.config', 'unity3d', 'Unity', 'licenses');
  const named = isFile(path.join(entitlement, 'UnityEntitlementLicense.xml'));
  const license = named ? 'cached named user license' : isFile(serial) ? 'cached serial license' : 'no named or serial license cache found';

  const godotOverride = configured('GA_GODOT');
  const godotCandidates = godotOverride ? [godotOverride] : [onPath('godot4'), onPath('godot'),
    ...apps.map((dir) => path.join(dir, 'Godot.app', 'Contents', 'MacOS', 'Godot'))];
  const godots = godotCandidates.filter((bin) => executable(bin)).map((bin) => {
    const installedVersion = version(bin, ['--version'], cwd, env, /\b\d+\.\d+(?:\.\d+)?\.[a-z]+\d*(?:\.[a-z]+\d*)*\.[0-9a-f]{7,}\b/);
    const [major, minor] = (installedVersion || '').split('.').map(Number);
    const key = installedVersion?.match(/^\d+\.\d+(?:\.\d+)?\.[a-z]+\d*/)?.[0];
    const root = configured('GA_GODOT_TEMPLATES') ?? (mac
      ? path.join(home, 'Library', 'Application Support', 'Godot', 'export_templates')
      : win ? path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Godot', 'export_templates')
        : path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'godot', 'export_templates'));
    const templateDir = key ? path.join(root, key) : null;
    const templates = !!templateDir && isFile(path.join(templateDir, 'web_nothreads_release.zip'));
    return { bin, version: installedVersion, supported: major === 4 && minor >= 3 && !installedVersion.includes('.mono.'), templates, templateDir };
  });
  const godot = godots.find((item) => item.supported && item.templates)
    ?? godots.find((item) => item.supported) ?? godots[0] ?? null;
  return { unity: { hub, cli: unityCli, editor, license }, godot };
}

export function reportEngines({ unity, godot }, log) {
  log(`Editor manager: ${unity.hub ?? 'not found'}`);
  if (!unity.hub) log('  Fix: install `Unity Hub` from https://unity.com/download.');
  log(`Component-editor CLI (MCP): ${unity.cli ?? 'not found'}`);
  log(`Component editor: ${unity.editor ? `${unity.editor.version ?? 'version unknown'} (${unity.editor.bin}), WebGL Build Support ${unity.editor.webgl ? 'found' : 'not found'}` : 'not found'}`);
  if (!unity.editor?.supported || !unity.editor.webgl) log('  Fix: in `Unity Hub` install editor version 6 LTS with the WebGL Build Support module. Set GA_UNITY_EDITOR to the editor executable for a custom install.');
  log(`Component-editor licence: ${unity.license}; active entitlement unverified`);
  log('  Check Personal activation in `Unity Hub` under Settings > Licenses. The owner signs in and activates it there.');
  log(`Scene editor: ${godot ? `${godot.version ?? 'version unknown'} (${godot.bin})` : 'not found'}`);
  if (!godot?.supported) log('  Fix: install the standard scene editor, version 4.3 or later from https://godotengine.org/download/ and set GA_GODOT if it is outside PATH or Applications.');
  log(`Scene-editor Web release template (single-thread): ${godot?.templates ? godot.templateDir : 'not found'}; no activation required`);
  if (!godot?.templates) log('  Fix: in the scene editor use Editor > Manage Export Templates to install templates matching the editor version.');
}
