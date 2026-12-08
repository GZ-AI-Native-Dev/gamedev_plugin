import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { clarifyTeamSummary, createTeamPlan, readTeamPlan, saveTeamPlan, STUDIO_ROSTER, studioRoleReview } from '../lib/team.mjs';

const browser = { available: true, webgl2: true };
const notInstalled = { available: false };
const host = { cpu: 8, ramGiB: 16, diskGiB: 40 };
const tools = { node: { available: true }, browser, blender: { available: true, version: '5.2.4' },
  godot: { available: true }, unity: notInstalled, ffmpeg: notInstalled,
  image: { available: true }, video: { available: true }, mesh: { available: true } };
const capabilities = { host, tools, assets: { kenney: true, 'poly-haven': false, opentextures: false } };
const management = { genre: 'management sim', template: 'retail-sim', style: 'low-poly', dimension: '3d', engine: '3d' };
const card = { genre: 'card battler', template: 'card-battler', style: 'pixel-art', dimension: '2d', engine: 'plain' };
const role = (plan, id) => plan.roles.find((entry) => entry.id === id);

test('team feature names in an array enable the same roles as a boolean map', () => {
  const withFeatures = (features) => createTeamPlan({ ...card, features }, capabilities);
  const listed = withFeatures(['narrative', 'music']);
  assert.deepEqual(listed, withFeatures({ narrative: true, music: true }));
  assert.equal(listed.profile.features.economy, true);
  assert.equal(withFeatures({ economy: false }).profile.features.economy, false);
  assert.throws(() => withFeatures(['narrative', ['music']]), /invalid team features/);
  assert.throws(() => withFeatures(['unlisted']), /invalid team features/);
});

test('every roster entry resolves to its role skill, and all plan assignments are explained', async () => {
  assert.equal(new Set(STUDIO_ROSTER.map(({ id }) => id)).size, 31);
  await Promise.all(STUDIO_ROSTER.map(async ({ id, stages, tools: paths }) => {
    const skill = await readFile(new URL(`../../skills/ga-roles/roles/${id}.md`, import.meta.url), 'utf8');
    assert.match(skill, /^# .+\n\n\*\*Scope\.\*\* /);
    assert.ok(stages.length > 0);
    assert.ok(paths.every((tool) => skill.includes('`' + tool + '`')));
  }));
  const plan = createTeamPlan(management, capabilities);
  assert.equal(plan.roles.length, STUDIO_ROSTER.length);
  assert.ok(plan.roles.every((entry) => entry.reason && (entry.staffed === !!entry.toolPath)));
});

test('offline 2D card game uses a native pixel grid and keeps RL and animation', () => {
  const plan = createTeamPlan(card, { ...capabilities, tools: { ...tools, blender: notInstalled,
    browser: { available: true, webgl2: false } }, assets: {} });
  assert.equal(role(plan, 'pixel-artist').toolPath, 'pixel-grid');
  assert.equal(role(plan, '2d-artist').status, 'out-of-scope');
  assert.equal(role(plan, '3d-modeler').status, 'out-of-scope');
  assert.equal(role(plan, 'economy-balance').staffed, true);
  assert.equal(role(plan, 'rl-environment-engineer').toolPath, 'batch-simulation');
  assert.equal(role(plan, 'rigger-animator').toolPath, 'code-motion');
  assert.deepEqual(plan.blockers, []);
});

test('hand-authored 3D honors the request, reports when budget requires a fallback', () => {
  const profile = { ...management, wishes: { modeling: 'hand-modelled' } };
  const ideal = createTeamPlan(profile, capabilities);
  assert.equal(role(ideal, '3d-modeler').toolPath, 'blender-scripted');
  assert.equal(role(ideal, '3d-modeler').fallback, 'three-parametric');
  const limited = createTeamPlan(profile, { ...capabilities, host: { ...host, ramGiB: 4 } });
  assert.equal(role(limited, '3d-modeler').toolPath, 'three-parametric');
  assert.equal(role(limited, 'technical-artist').toolPath, 'browser-profile');
  assert.match(limited.blockers.join('\n'), /owner approval/);
  assert.match(clarifyTeamSummary(ideal, 'zh-CN'), /用建模编辑器建模并导出 glTF/);
});

test('only the actual pack family can outrank procedural 3D', () => {
  assert.equal(role(createTeamPlan(management, capabilities), '3d-modeler').toolPath, 'three-parametric');
  for (const [source, expected] of [['local', 'pack-models'], ['kenney', 'pack-models'], ['poly-haven', 'three-parametric']]) {
    const plan = createTeamPlan({ ...management, packFamilies: { models: source } }, capabilities);
    assert.equal(role(plan, '3d-modeler').toolPath, expected);
  }
});

test('3D-editor sprite renders are a separate 2D choice, with an explicit fallback decision', () => {
  const profile = { ...card, wishes: { blender2d: true } };
  const full = createTeamPlan(profile, capabilities);
  assert.equal(role(full, 'pixel-artist').toolPath, 'blender-2d');
  assert.equal(role(full, 'pixel-artist').fallback, 'pixel-grid');
  assert.equal(role(full, '3d-modeler').status, 'out-of-scope');
  const limited = createTeamPlan(profile, { ...capabilities, tools: { ...tools, blender: notInstalled } });
  assert.equal(role(limited, 'pixel-artist').toolPath, 'pixel-grid');
  assert.match(limited.blockers.join('\n'), /requested editor-rendered sprite workflow/);
});

test('no generation opt-in means no generation path or fallback even with verified providers', () => {
  const plan = createTeamPlan({ ...management, features: { illustration: true, store: true }, wishes: { allowGenerated: false } }, capabilities);
  const selected = plan.roles.flatMap(({ toolPath, fallback, secondaryPaths }) => [toolPath, fallback, ...secondaryPaths]).filter(Boolean);
  assert.ok(!selected.some((name) => /generated-|host-video/.test(name)));
  assert.equal(role(plan, 'store-marketing').toolPath, 'still-kit');
  assert.throws(() => createTeamPlan({ ...card, wishes: { modeling: 'hand-modelled' } }, capabilities), /2D game/);
  assert.throws(() => createTeamPlan({ ...management, wishes: { modeling: 'generated' } }, capabilities), /explicit permission/);
});

test('native browser export and generation require proven tools', () => {
  const profile = { ...management, engine: 'unity', wishes: { allowGenerated: true, modeling: 'generated' },
    features: { illustration: true, skeletal: true, voice: true, music: true, store: true, hub: true } };
  const full = createTeamPlan(profile, { ...capabilities, tools: { ...tools, unity: { available: true }, ffmpeg: { available: true } } });
  assert.equal(full.engine.selected, 'unity');
  assert.equal(role(full, '3d-modeler').toolPath, 'generated-mesh');
  assert.equal(role(full, 'rigger-animator').toolPath, 'blender-rig');
  assert.deepEqual(role(full, 'store-marketing').secondaryPaths, ['host-video']);
  const degraded = createTeamPlan(profile, { ...capabilities, tools: { ...tools, mesh: notInstalled, browser: notInstalled } });
  assert.equal(degraded.engine.selected, '3d');
  assert.equal(role(degraded, '3d-modeler').toolPath, 'blender-scripted');
  assert.equal(role(degraded, 'qa-tester').toolPath, 'offline-evidence');
  assert.equal(role(degraded, 'store-marketing').toolPath, 'still-kit');
  assert.deepEqual(role(degraded, 'store-marketing').secondaryPaths, ['host-video']);
  assert.match(degraded.blockers.join('\n'), /Browser play must be verified/);
});

test('clarify plan persists atomically and review ticket requires a staffed role and stage', async () => {
  const root = await mkdtemp(path.join(process.env.GA_TEST_TMP ?? os.tmpdir(), 'ga-team-'));
  try {
    await mkdir(path.join(root, 'production'), { recursive: true });
    const plan = await saveTeamPlan(root, { profile: card, capabilities });
    assert.deepEqual(await readTeamPlan(root), plan);
    assert.match(studioRoleReview(plan, 'art-director', { phase: 'target', revision: 'opening-a' }).prompt, /opening-a/);
    assert.throws(() => studioRoleReview(plan, '3d-modeler', { revision: 'test' }), /not staffed/);
    assert.throws(() => studioRoleReview(plan, 'qa-tester', { phase: 'clarify', revision: 'test' }), /does not sign off/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
