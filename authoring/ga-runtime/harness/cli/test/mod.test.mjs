import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildCatalog, loadTemplate, readReleases } from '../lib/mod/catalog.mjs';
import { match, requestProblems } from '../lib/mod/match.mjs';
import { hostCheckStatus, HOST_STEPS } from '../lib/mod/verify.mjs';
import { decodeNbt, encodeNbt, lintFunctions, nbt, readLevelDat, TARGET } from '../lib/mod/adapters/minecraft-java.mjs';
import { paramProblems } from '../lib/mod/commands.mjs';
import { ADAPTERS } from '../lib/mod/adapters/index.mjs';
import { readHosts } from '../lib/mod/catalog.mjs';

const ga = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const run = (args, cwd) => spawnSync(process.execPath, [ga, ...args], { cwd, encoding: 'utf8' });
const { catalog } = buildCatalog({ releasesRoot: path.join(tmpdir(), 'ga-mod-no-releases') });
const req = (extra) => ({ schemaVersion: 1, locale: 'zh-CN', ...extra });

function workspace(request) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ga-mod-test-'));
  writeFileSync(path.join(dir, 'request.json'), JSON.stringify(request));
  return dir;
}

test('the catalogue lists exactly the seven agreed hosts', () => {
  assert.deepEqual(catalog.hosts.map((host) => host.gameId),
    ['minecraft', 'civilization', 'cities-skylines', 'gta-v', 'stardew-valley', 'terraria', 'skyrim']);
  // Skyrim needs the Creation Kit (Windows) to compile scripts and save the plugin; the other six build here.
  assert.deepEqual(catalog.hosts.filter((host) => !host.adapter).map((host) => host.gameId), ['skyrim']);
  for (const host of catalog.hosts.filter((row) => row.adapter)) assert.ok(catalog.templates.some((t) => t.gameId === host.gameId), `${host.gameId} has a template`);
  for (const template of catalog.templates) {
    for (const locale of ['en', 'zh-CN']) assert.ok(template.card[locale].title && template.card[locale].firstAction, `${template.id} ${locale}`);
  }
});

test('topic entry ranks by every matching term: the named confusion picks the mine', () => {
  const result = match(req({ entry: 'topic', topic: '我想学供应链', notes: '分不清加车还是扩站' }), catalog);
  // Several challenges share "supply chain"; "add vans or expand the station" is the mine's own question.
  assert.equal(result.candidates[0].templateId, 'mine-dispatch');
  assert.ok(result.candidates[0].score > result.candidates[1].score);
  assert.equal(result.nextAction, 'generate');
  assert.ok(result.candidates.length <= 3);
  assert.equal(new Set(result.candidates.map((row) => row.templateId)).size, result.candidates.length);
  assert.equal(match(req({ entry: 'topic', locale: 'en', topic: 'supply chain throughput' }), catalog).candidates[0].templateId, 'mine-dispatch');
});

test('game entry keeps the chosen game and puts the matching challenge first', () => {
  const result = match(req({ entry: 'game', gameId: 'minecraft', edition: 'java', topic: '数字电路' }), catalog);
  assert.ok(result.candidates.every((row) => row.gameId === 'minecraft'));
  assert.equal(result.candidates[0].templateId, 'redstone-gate');
  const bare = match(req({ entry: 'game', gameId: 'minecraft' }), catalog);
  assert.equal(bare.reason, null);
  assert.equal(bare.candidates.length, 2);
});

test('no match, roadmap hosts, wrong edition, not owned and untested versions each say so', () => {
  assert.deepEqual(match(req({ entry: 'topic', topic: '量子场论重整化' }), catalog), { candidates: [], reason: 'no-match', nextAction: 'ask-agent' });
  const skyrim = match(req({ entry: 'game', gameId: 'skyrim' }), catalog);
  assert.equal(skyrim.nextAction, 'save-request');
  assert.ok(skyrim.candidates.every((row) => !row.canGenerate));
  assert.equal(match(req({ entry: 'game', gameId: 'minecraft', edition: 'bedrock' }), catalog).reason, 'edition-unsupported');
  assert.equal(match(req({ entry: 'game', gameId: 'minecraft', ownedGames: ['terraria'] }), catalog).reason, 'game-not-owned');
  assert.equal(match(req({ entry: 'game', gameId: 'minecraft', topic: '烹饪' }), catalog).reason, 'topic-not-covered');
  assert.ok(match(req({ entry: 'game', gameId: 'minecraft', gameVersion: '1.20.4' }), catalog).candidates[0].untestedVersion);
});

test('request checks reject bad shapes and path-like template IDs', () => {
  assert.deepEqual(requestProblems(req({ entry: 'topic', topic: 'x' }), catalog), []);
  assert.ok(requestProblems(req({ entry: 'game', gameId: 'pong' }), catalog).length);
  assert.ok(requestProblems(req({ entry: 'topic', topic: 'x', templateId: '../evil' }), catalog).some((p) => p.includes('path')));
  assert.ok(requestProblems({ entry: 'topic', topic: 'x', locale: 'fr' }, catalog).length >= 2);
});

test('mine dispatch on Create: real queues, every reachable motor speed, rounds that move the limit', async () => {
  const { module, template } = await loadTemplate('mine-dispatch');
  assert.deepEqual(module.checkParams(template.defaults), []);
  const f = module.content(template.defaults, 'zh-CN');
  // The dock is a one-slot barrel: 26 sealed slots, one unloaded per bay each second.
  assert.equal(f.lock_dock.length, 26);
  const step = f.step.flat().join('\n');
  assert.match(step, /operation #take ga < #stock ga/);
  assert.match(step, /if block -12 -60 \d+ minecraft:air run setblock -12 -60 \d+ minecraft:iron_ore/);
  // Every speed the budget can reach places a motor at that speed.
  for (const round of template.defaults.rounds) {
    for (let k = 0; k <= round.budget; k++) assert.ok(f.place_motor.some((line) => line.includes(`ScrollValue:${round.rpm * 2 ** k}}`)), `rpm ${round.rpm * 2 ** k}`);
  }
  assert.ok(f.kit.some((line) => line.includes('create:belt_connector')));
  const [r1] = template.defaults.rounds;
  assert.ok(module.checkParams({ rounds: [r1, { ...r1, budget: 1 }], shiftSteps: 60 }).some((p) => p.includes('must change')));
  assert.ok(module.checkParams({ rounds: [{ ...r1, rpm: 128, budget: 2 }], shiftSteps: 60 }).some((p) => p.includes('256')));
});

test('redstone briefs fix the truth table and reject trivial rules', async () => {
  const { module, template } = await loadTemplate('redstone-gate');
  assert.deepEqual(module.checkParams(template.defaults), []);
  assert.ok(module.checkParams({ rounds: [{ brief: 'door-and', truth: '0111' }] }).length);
  assert.ok(module.checkParams({ rounds: [{ brief: 'custom', inputs: 2, truth: '1111', output: 'lamp' }] }).length);
  const functions = module.content(template.defaults, 'en');
  // The tester flips all four combinations of the first lab and checks the real block state.
  assert.equal(Object.keys(functions).filter((name) => /^r1_check_\d$/.test(name)).length, 4);
  assert.ok(functions.r1_check_3.some((line) => line.includes('iron_door[half=lower,open=true]')));
  assert.ok(functions.r2_check_0.some((line) => line.includes('redstone_lamp[lit=true]')));
});

test('parameter specs reject unknown keys and out-of-range values', async () => {
  const { template } = await loadTemplate('mine-dispatch');
  assert.deepEqual(paramProblems(template.parameters, template.defaults), []);
  const bad = { ...template.defaults, shiftSteps: 500, extra: 1, rounds: [{ ...template.defaults.rounds[0], rpm: 20 }] };
  const problems = paramProblems(template.parameters, bad);
  assert.ok(problems.some((p) => p.includes('shiftSteps')) && problems.some((p) => p.includes('extra')) && problems.some((p) => p.includes('rpm')));
});

test('NBT round-trips, including empty and compound lists', () => {
  const value = nbt.compound({ a: nbt.list('string', []), b: nbt.list('compound', [nbt.compound({ h: nbt.int(3) })]), c: nbt.long(5), s: nbt.string('矿场') });
  assert.deepEqual(decodeNbt(encodeNbt(value)), { a: [], b: [{ h: 3 }], c: 5n, s: '矿场' });
});

test('the function linter catches unknown commands, missing functions and broken text', () => {
  const files = new Map([['p/data/ga/function/a.mcfunction', 'say hi\nfunction ga:nope\ntellraw @a {broken']]);
  const problems = lintFunctions(files);
  assert.equal(problems.length, 3);
});

test('both MC templates go from request to a reproducible, content-checked package', () => {
  for (const [request, template, folder] of [
    [req({ entry: 'game', gameId: 'minecraft', topic: '供应链' }), 'mine-dispatch', 'GameAnything-MineDispatch'],
    [req({ entry: 'game', gameId: 'minecraft', edition: 'java', topic: '数字电路', locale: 'en' }), 'redstone-gate', 'GameAnything-RedstoneGate'],
  ]) {
    const dir = workspace(request);
    try {
      const init = run(['mod', 'init', 'request.json', 'ws'], dir);
      assert.equal(init.status, 0, init.stderr);
      assert.match(init.stdout, new RegExp(template));
      assert.equal(run(['mod', 'plan', 'ws'], dir).status, 0);
      const first = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
      const again = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
      assert.equal(first.sha256, again.sha256, 'same plan, same bytes');
      const verify = run(['mod', 'verify', 'ws', '--json'], dir);
      const report = JSON.parse(verify.stdout);
      assert.equal(verify.status, 1);
      assert.equal(report.status, 'not_run');
      assert.deepEqual(report.checks.map((row) => row.status), ['pass', 'pass', 'not_run']);
      const out = path.join(dir, 'x');
      execFileSync('unzip', ['-q', first.zip, '-d', out]);
      const level = readLevelDat(readFileSync(path.join(out, folder, 'level.dat'))).Data;
      assert.equal(level.DataVersion, TARGET.dataVersion);
      assert.ok(level.DataPacks.Enabled.includes(`file/ga-${template}`));
      assert.match(readFileSync(path.join(out, 'INSTALL.md'), 'utf8'), /1\.21\.1/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('plan rejects unknown rules, bad parameters and a changed target; verify catches a swapped ZIP', () => {
  const dir = workspace(req({ entry: 'topic', topic: '供应链' }));
  try {
    assert.equal(run(['mod', 'init', 'request.json', 'ws', '--template', 'mine-dispatch'], dir).status, 0);
    const ws = path.join(dir, 'ws');
    const plan = JSON.parse(readFileSync(path.join(ws, 'plan.json'), 'utf8'));
    writeFileSync(path.join(ws, 'plan.json'), JSON.stringify({ ...plan, bindings: [{ ...plan.bindings[0], ruleId: 'K9' }], target: { ...plan.target, gameVersion: '1.20.4' } }));
    writeFileSync(path.join(ws, 'parameters.json'), JSON.stringify({ rounds: [], shiftSteps: 60 }));
    const result = JSON.parse(run(['mod', 'plan', 'ws', '--json'], dir).stdout);
    assert.ok(result.problems.some((p) => p.includes('K9')));
    assert.ok(result.problems.some((p) => p.includes('target')));
    assert.ok(result.problems.some((p) => p.includes('rounds')));
    writeFileSync(path.join(ws, 'plan.json'), JSON.stringify(plan));
    writeFileSync(path.join(ws, 'parameters.json'), JSON.stringify((JSON.parse(readFileSync(path.join(fileURLToPath(new URL('../../kits/mods/templates/minecraft/java/mine-dispatch/template.json', import.meta.url))), 'utf8'))).defaults));
    const built = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
    writeFileSync(built.zip, 'not a zip');
    const report = JSON.parse(run(['mod', 'verify', 'ws', '--json'], dir).stdout);
    assert.equal(report.status, 'fail');
    assert.ok(report.checks.find((row) => row.id === 'package').problems.some((p) => p.includes('digest')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the in-game record must cover every step for the exact ZIP', () => {
  const sha = 'a'.repeat(64);
  const steps = HOST_STEPS.map((id) => ({ id, status: 'pass', observed: 'seen', evidence: `qa/${id}.png` }));
  const record = { schemaVersion: 1, sha256: sha, runs: [{ target: { gameVersion: '1.21.1' }, testedAt: '2026-12-07', steps }] };
  assert.equal(hostCheckStatus(record, sha).status, 'pass');
  assert.equal(hostCheckStatus(record, 'b'.repeat(64)).status, 'not_run');
  assert.equal(hostCheckStatus(null, sha).status, 'not_run');
  const partial = structuredClone(record);
  partial.runs[0].steps.pop();
  assert.equal(hostCheckStatus(partial, sha).status, 'not_run');
  const failed = structuredClone(record);
  failed.runs[0].steps[2].status = 'fail';
  assert.equal(hostCheckStatus(failed, sha).status, 'fail');
  const noEvidence = structuredClone(record);
  noEvidence.runs[0].steps[0].evidence = null;
  assert.equal(hostCheckStatus(noEvidence, sha).status, 'fail');
});

test('only releases whose bytes and in-game record line up reach the public catalogue', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ga-mod-releases-'));
  try {
    const dir = workspace(req({ entry: 'topic', topic: '供应链' }));
    run(['mod', 'init', 'request.json', 'ws'], dir);
    const built = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
    const release = JSON.parse(readFileSync(path.join(path.dirname(built.zip), 'release.json'), 'utf8'));
    const target = path.join(root, release.id);
    mkdirSync(target, { recursive: true });
    cpSync(built.zip, path.join(target, 'player.zip'));
    writeFileSync(path.join(target, 'release.json'), JSON.stringify(release));
    writeFileSync(path.join(target, 'INSTALL.md'), '# install');
    writeFileSync(path.join(root, 'index.json'), JSON.stringify({ releases: [release.id] }));
    writeFileSync(path.join(target, 'host-check.json'), readFileSync(built.hostCheck));
    assert.equal(readReleases(root).releases.length, 0, 'an unplayed build is not listed');
    const steps = HOST_STEPS.map((id) => ({ id, status: 'pass', observed: 'seen', evidence: `evidence/${id}.png` }));
    writeFileSync(path.join(target, 'host-check.json'), JSON.stringify({ schemaVersion: 1, sha256: built.sha256,
      runs: [{ target: release.target, testedAt: '2026-12-07', steps }] }));
    const listed = buildCatalog({ releasesRoot: root }).catalog;
    assert.equal(listed.releases.length, 1);
    const result = match(req({ entry: 'topic', topic: '供应链' }), listed);
    assert.equal(result.nextAction, 'download');
    assert.equal(result.candidates[0].releaseId, release.id);
    rmSync(dir, { recursive: true, force: true });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// One request per non-Minecraft host; Minecraft is covered above.
const OTHER = [
  ['stardew-valley', 'market-day'], ['gta-v', 'depot-dispatch'], ['civilization', 'granary-or-trade-route'],
  ['cities-skylines', 'port-congestion'], ['terraria', 'material-survey'],
];

test('every other host goes from request to a reproducible, content-checked package', () => {
  for (const [gameId, template] of OTHER) {
    const dir = workspace(req({ entry: 'game', gameId, locale: 'en' }));
    try {
      const init = run(['mod', 'init', 'request.json', 'ws', '--template', template], dir);
      assert.equal(init.status, 0, init.stderr);
      assert.equal(run(['mod', 'plan', 'ws'], dir).status, 0, gameId);
      const first = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
      assert.equal(first.status, 'pass', `${gameId}: ${first.problems}`);
      const again = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
      assert.equal(first.sha256, again.sha256, `${gameId}: same plan, same bytes`);
      const report = JSON.parse(run(['mod', 'verify', 'ws', '--json'], dir).stdout);
      assert.deepEqual(report.checks.map((row) => row.status), ['pass', 'pass', 'not_run'], gameId);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

async function generated(templateId) {
  const loaded = await loadTemplate(templateId);
  const host = readHosts().find((row) => row.gameId === loaded.template.gameId && row.edition === loaded.template.edition);
  const plan = { id: templateId, templateId, gameId: host.gameId, edition: host.edition, locale: 'en', title: 'T', target: host.target };
  const adapter = ADAPTERS[host.adapter];
  const out = adapter.files({ plan, params: loaded.template.defaults, content: loaded.module.content(loaded.template.defaults, 'en'), title: 'T' });
  return { ...out, plan, adapter, loaded };
}

test('each adapter check fails on a broken package (mutation tests)', async () => {
  const breakIt = async (templateId, mutate, expected) => {
    const { files, root, plan, adapter } = await generated(templateId);
    assert.deepEqual(adapter.check(files, plan, root), [], `${templateId} is clean before the mutation`);
    mutate(files, root);
    const problems = adapter.check(files, plan, root);
    assert.ok(problems.some((p) => expected.test(p)), `${templateId}: ${problems.join(' | ') || 'no problem found'}`);
  };
  const edit = (files, name, fn) => { const key = [...files.keys()].find((k) => k.endsWith(name)); files.set(key, fn(String(files.get(key)))); };
  await breakIt('depot-dispatch', (f) => edit(f, 'server.lua', (s) => s.replace(/\bend\b(?![\s\S]*\bend\b)/, '')), /block/i);
  await breakIt('depot-dispatch', (f) => edit(f, 'fxmanifest.lua', (s) => s + "server_script 'missing.lua'\n"), /missing\.lua/);
  await breakIt('granary-or-trade-route', (f) => edit(f, '.modinfo', (s) => s.replace('</Files>', '<File>Nope.lua</File></Files>')), /Nope\.lua/);
  await breakIt('port-congestion', (f) => edit(f, '.cs', (s) => s.replace(/}\s*$/, '')), /brace|\}/i);
  await breakIt('port-congestion', (f) => edit(f, '.cs', (s) => s.replace(/class \w+ : IUserMod/, 'class Plain')), /IUserMod/);
  await breakIt('material-survey', (f) => edit(f, 'en-US.hjson', (s) => s.replace('AssayKit: {', 'Other: {')), /AssayKit/);
  const lastQuestPointsNowhere = (s) => {
    const pack = JSON.parse(s);
    const quests = pack.Changes.find((c) => c.Target === 'Data/Quests').Entries;
    const last = Object.keys(quests).at(-1);
    quests[last] = quests[last].split('/').map((field, i) => (i === 5 ? 'GameAnything.Nope' : field)).join('/');
    return JSON.stringify(pack);
  };
  await breakIt('market-day', (f) => edit(f, 'content.json', lastQuestPointsNowhere), /missing quest GameAnything\.Nope/);
});

// unzip treats [ ] as wildcards; Content Patcher folders start with [CP].
const unzipText = (zip, name) => execFileSync('unzip', ['-p', zip, name.replace(/[[\]*?]/g, '\\$&')], { encoding: 'utf8' });

function fixture(root, files) {
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), body);
  }
  return root;
}

const BASES = {
  minecraft: ['MyPack', { 'pack.mcmeta': '{"pack":{"pack_format":48,"description":"mine"}}', 'data/mypack/function/hi.mcfunction': 'say hi\n' }],
  'stardew-valley': ['[CP] New Shops', {
    'manifest.json': '{ "Name": "New Shops", "Author": "a", "Version": "1.0.0", "UniqueID": "a.NewShops", // note\n "ContentPackFor": { "UniqueID": "Pathoschild.ContentPatcher" }, }',
    'content.json': '{ "Format": "2.0.0", "Changes": [ { "Action": "Load", "Target": "Portraits/Pierre", "FromFile": "assets/p.png" } ] }', 'assets/p.png': 'PNG' }],
  'gta-v': ['my-jobs', { 'fxmanifest.lua': "fx_version 'cerulean'\ngame 'gta5'\nserver_script 'server.lua'\n", 'server.lua': "print('jobs')\n" }],
  civilization: ['BetterMaps', { 'BetterMaps.modinfo': '<?xml version="1.0" encoding="utf-8"?>\n<Mod id="11111111-2222-3333-4444-555555555555" version="1">\n  <Properties>\n    <Name>Better Maps</Name>\n  </Properties>\n  <InGameActions>\n    <UpdateText id="T"><File>Text.xml</File></UpdateText>\n  </InGameActions>\n  <Files>\n    <File>Text.xml</File>\n  </Files>\n</Mod>\n', 'Text.xml': '<GameData/>\n' }],
  'cities-skylines': ['TrafficTweaks', { 'Source/Mod.cs': 'using ICities;\nnamespace TrafficTweaks {\n    public class TrafficTweaksMod : IUserMod {\n        public string Name { get { return "Traffic Tweaks"; } }\n        public string Description { get { return "t"; } }\n    }\n}\n' }],
  terraria: ['OreBits', { 'build.txt': 'displayName = Ore Bits\nversion = 0.1\n', 'OreBits.csproj': '<Project Sdk="Microsoft.NET.Sdk"><Import Project="..\\tModLoader.targets" /></Project>\n', 'OreBits.cs': 'using Terraria.ModLoader;\nnamespace OreBits { public class OreBits : Mod { } }\n' }],
};

test('remix: each of the six hosts adds the challenge to a mod the player already has', () => {
  for (const [gameId, [folder, files]] of Object.entries(BASES)) {
    const dir = workspace(req({ entry: 'game', gameId, locale: 'en' }));
    try {
      // A ZIP of the mod folder works the same as the folder.
      fixture(path.join(dir, 'mods', folder), files);
      execFileSync('zip', ['-qr', 'mod.zip', folder], { cwd: path.join(dir, 'mods') });
      const remix = run(['mod', 'remix', 'request.json', 'mods/mod.zip', 'ws', '--json'], dir);
      assert.equal(remix.status, 0, `${gameId}: ${remix.stderr}`);
      assert.equal(JSON.parse(remix.stdout).base.files, Object.keys(files).length);
      const build = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
      assert.equal(build.status, 'pass', `${gameId}: ${build.problems}`);
      const report = JSON.parse(run(['mod', 'verify', 'ws', '--json'], dir).stdout);
      assert.deepEqual(report.checks.map((row) => row.status), ['pass', 'pass', 'not_run'], gameId);
      const names = execFileSync('unzip', ['-Z1', build.zip], { encoding: 'utf8' }).trim().split('\n');
      for (const [name, body] of Object.entries(files)) {
        if (gameId === 'stardew-valley' && ['manifest.json', 'content.json'].includes(name)) continue;
        // These are the files the remix has to edit: Civ gets a new mod ID, FiveM lists the extra scripts.
        if (gameId === 'civilization' && name.endsWith('.modinfo')) continue;
        if (gameId === 'gta-v' && name === 'fxmanifest.lua') continue;
        const inside = names.find((entry) => entry.endsWith(`/${name}`));
        assert.ok(inside, `${gameId}: ${name} is carried over`);
        assert.equal(unzipText(build.zip, inside), body, `${gameId}: ${name} is unchanged`);
      }
      assert.match(unzipText(build.zip, 'INSTALL.md'), /remix/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('remix refuses the wrong game, unknown mods and a base changed after the fact', () => {
  const dir = workspace(req({ entry: 'game', gameId: 'cities-skylines', locale: 'en' }));
  try {
    fixture(path.join(dir, 'tml', 'OreBits'), BASES.terraria[1]);
    const wrong = run(['mod', 'remix', 'request.json', 'tml/OreBits', 'ws'], dir);
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /mod is for terraria/);
    fixture(path.join(dir, 'junk'), { 'a/readme.txt': 'hi' });
    assert.match(run(['mod', 'remix', 'request.json', 'junk', 'ws2'], dir).stderr, /could not tell which game/);
    fixture(path.join(dir, 'cs', 'TrafficTweaks'), BASES['cities-skylines'][1]);
    assert.equal(run(['mod', 'remix', 'request.json', 'cs/TrafficTweaks', 'ws3'], dir).status, 0);
    writeFileSync(path.join(dir, 'ws3', 'base', 'Source', 'Mod.cs'), '// edited\n', { flag: 'a' });
    const plan = run(['mod', 'plan', 'ws3'], dir);
    assert.equal(plan.status, 1);
    assert.match(plan.stdout, /base\/ changed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('remix of an older Content Patcher pack leaves it untouched and ships a companion that depends on it', () => {
  const dir = workspace(req({ entry: 'game', gameId: 'stardew-valley', locale: 'en' }));
  try {
    const [folder, files] = BASES['stardew-valley'];
    fixture(path.join(dir, 'old', folder), { ...files, 'content.json': files['content.json'].replace('2.0.0', '1.29.0') });
    assert.equal(run(['mod', 'remix', 'request.json', `old/${folder}`, 'ws'], dir).status, 0);
    const build = JSON.parse(run(['mod', 'build', 'ws', '--json'], dir).stdout);
    assert.equal(build.status, 'pass', String(build.problems));
    const names = execFileSync('unzip', ['-Z1', build.zip], { encoding: 'utf8' }).trim().split('\n');
    const original = names.find((name) => name.endsWith(`${folder}/content.json`));
    assert.match(unzipText(build.zip, original), /1\.29\.0/);
    const companion = names.find((name) => /GameAnything MarketDay\/manifest\.json$/.test(name));
    assert.ok(companion, names.join(', '));
    const manifest = JSON.parse(unzipText(build.zip, companion));
    assert.deepEqual(manifest.Dependencies.at(-1), { UniqueID: 'a.NewShops', IsRequired: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
