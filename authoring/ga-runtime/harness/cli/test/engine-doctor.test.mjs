import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { engineInventory, reportEngines } from '../lib/doctor-engines.mjs';

function pathFixture(t) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'ga-engine-doctor-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = (name, contents = '') => {
    const filename = path.join(cwd, name);
    mkdirSync(path.dirname(filename), { recursive: true });
    writeFileSync(filename, contents, { mode: 0o755 });
    return filename;
  };
  const env = { PATH: path.join(cwd, 'bin'), GA_UNITY_EDITOR_ROOT: 'editors' };
  const options = { cwd, home: cwd, platform: 'darwin', env };
  return { cwd, file, env, options };
}

test('engine doctor selects the supported component editor with WebGL and detects the exact scene-editor template', (t) => {
  const { cwd, file, options } = pathFixture(t);
  const hub = file('Applications/Unity Hub.app/Contents/MacOS/Unity Hub');
  const unity = file('bin/unity', '#!/bin/sh\nexit 9\n');
  const editor = file('editors/6000.0.23f1/Unity.app/Contents/MacOS/Unity');
  file('editors/6000.0.25f1/Unity.app/Contents/MacOS/Unity');
  file('editors/6000.0.23f1/Unity.app/Contents/PlaybackEngines/WebGLSupport/module');
  file('Library/Unity/licenses/UnityEntitlementLicense.xml', 'fake fixture credential');
  const godot = file('bin/godot', '#!/bin/sh\n[ "$1" = --version ] || exit 9\nprintf "4.5.1.stable.official.f62fdbde1\\n"\n');
  const template = 'Library/Application Support/Godot/export_templates/4.5.1.stable';
  file(template + '/web_nothreads_release.zip');
  const result = engineInventory(options);
  assert.deepEqual(result.unity, {
    hub, cli: unity, editor: { bin: editor, version: '6000.0.23f1', supported: true, webgl: true },
    license: 'cached named user license',
  });
  assert.deepEqual(result.godot, {
    bin: godot, version: '4.5.1.stable.official.f62fdbde1', supported: true, templates: true,
    templateDir: path.join(cwd, template),
  });
  const lines = [];
  reportEngines(result, (line) => lines.push(line));
  assert.match(lines.join('\n'), /active entitlement unverified/);
  assert.doesNotMatch(lines.join('\n'), /fake fixture credential/);
});

test('engine doctor probes configured executables and reports an incompatible or missing setup', (t) => {
  const { file, env, options } = pathFixture(t);
  env.GA_UNITY_EDITOR = file('custom/Unity.app/Contents/MacOS/Unity',
    '#!/bin/sh\n[ "$1" = -version ] || exit 9\nprintf "2022.3.4f1\\n"\n');
  env.GA_GODOT = file('custom/Godot',
    '#!/bin/sh\n[ "$1" = --version ] || exit 9\nprintf "4.3.stable.official.77dcf97d8\\n"\n');
  file('Library/Application Support/Godot/export_templates/4.4.stable/web_nothreads_release.zip');
  const inventory = engineInventory(options);
  assert.equal(inventory.unity.editor.version, '2022.3.4f1');
  assert.equal(inventory.unity.editor.supported, false);
  assert.equal(inventory.unity.editor.webgl, false);
  assert.equal(inventory.godot.supported, true);
  assert.equal(inventory.godot.templates, false);
  env.GA_GODOT = 'bad-path';
  assert.equal(engineInventory(options).godot, null);
  const lines = [];
  reportEngines(inventory, (line) => lines.push(line));
  assert.match(lines.join('\n'), /install editor version 6 LTS with the WebGL Build Support module/);
  assert.match(lines.join('\n'), /Manage Export Templates/);
});
