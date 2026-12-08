import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectCapabilities } from './capabilities.mjs';
import { UsageError } from './runtime.mjs';

const rosterDir = new URL('../../skills/ga-roles/', import.meta.url);
export const STUDIO_ROSTER = JSON.parse(await readFile(new URL('roster.json', rosterDir), 'utf8'));
const teamFile = 'production/team.json';
const engines = ['plain', 'scene', 'realtime', '3d', 'godot', 'unity'];
const dimensions = ['2d', '2.5d', '3d'];
const phases = ['clarify', 'target', 'first-assets', 'greybox', 'slice', 'release'];
const featureNames = ['levels', 'narrative', 'economy', 'concept', 'illustration', 'materials',
  'geometry', 'techArt', 'vfx', 'audio', 'music', 'voice', 'skeletal', 'engineTools', 'store', 'hub'];
const familyNames = ['sprites', 'models', 'audio'];
const sourceNames = ['local', 'kenney', 'poly-haven', 'opentextures'];
const modelPreferences = ['auto', 'hand-modelled', 'parametric', 'generated'];
const genreDefaults = [
  [/card|deck/i, { economy: true }],
  [/management|simulat|city|tycoon|4x|tactic|strategy/i, { levels: true, economy: true }],
  [/rpg|adventure|story/i, { levels: true, narrative: true, economy: true, vfx: true }],
  [/platform|fps|shooter|moba|survival|rogue|puzzle|defen[cs]e/i, { levels: true, vfx: true }],
];
const dimensionsForEngine = { plain: '2d', scene: '2.5d', realtime: '2d', '3d': '3d' };
const defaults = { concept: true, motion: true, audio: true };
const omitted = {
  levels: 'There are no authored maps, scenarios or encounter sequences in scope.',
  narrative: 'Story and dialogue are outside the agreed scope.',
  economy: 'The core loop has no dedicated economy, progression or deck tuning.',
  concept: 'The team is using the selected pack to guide the style mock-up.',
  illustration: 'The presentation does not need non-pixel 2D illustration.',
  pixel: 'The selected style does not use a pixel grid.',
  geometry: 'This presentation has no playable 3D geometry.',
  materials: 'The agreed art scope uses existing surface definitions.',
  techArt: 'The build uses the template’s graphics pipeline within its current scope.',
  vfx: 'Ordinary action and animation feedback cover the current scope.',
  audio: 'The owner selected a silent build.',
  music: 'A separate score is outside the agreed scope.',
  voice: 'Spoken performance is outside the agreed scope.',
  engineTools: 'The template toolchain covers the agreed content and runtime.',
  store: 'The owner has not requested a store page or launch media.',
  hub: 'The owner has not requested a hub listing or ongoing community support.',
};

function validMap(value, name, keys, test) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.entries(value).some(([key, entry]) => !keys.includes(key) || !test(entry))) {
    throw new UsageError(`invalid team ${name}: use ${keys.join(', ')}`);
  }
  return value;
}

function normalizeProfile(raw) {
  if (!raw || !engines.includes(raw.engine)) throw new UsageError('team profile needs a supported browser engine');
  const genre = typeof raw.genre === 'string' ? raw.genre.trim() : '';
  const template = typeof raw.template === 'string' ? raw.template.trim() : '';
  const style = typeof raw.style === 'string' ? raw.style.trim() : '';
  const stylePack = typeof raw.stylePack === 'string' ? raw.stylePack.trim() : null;
  const dimension = raw.dimension ?? dimensionsForEngine[raw.engine];
  if (!genre || !template || !style || !dimensions.includes(dimension)) {
    throw new UsageError('team profile needs genre, template, style and a supported dimension');
  }
  if (raw.engine === '3d' && dimension === '2d') throw new UsageError('the 3D template requires a 3D or 2.5D presentation');
  if (['plain', 'scene', 'realtime'].includes(raw.engine) && dimension === '3d') {
    throw new UsageError('choose a 3D browser template for playable 3D geometry');
  }
  const wishes = validMap(raw.wishes ?? {}, 'wishes', ['allowGenerated', 'fast', 'modeling', 'blender2d'],
    () => true);
  for (const key of ['allowGenerated', 'fast', 'blender2d']) {
    if (key in wishes && typeof wishes[key] !== 'boolean') throw new UsageError(`team wish ${key} must be true or false`);
  }
  if ('modeling' in wishes && !modelPreferences.includes(wishes.modeling)) {
    throw new UsageError(`team modeling wish must be ${modelPreferences.join(', ')}`);
  }
  if (wishes.modeling === 'generated' && wishes.allowGenerated !== true) {
    throw new UsageError('the generated mesh preference needs explicit permission for generated art');
  }
  if (dimension === '2d' && wishes.modeling && wishes.modeling !== 'auto') {
    throw new UsageError('a 2D game cannot specify a 3D modeling workflow');
  }
  const requested = raw.features ?? {};
  // Validate array entries before using them as object keys, so booleans and nested arrays cannot be coerced.
  if (Array.isArray(requested) && !requested.every((name) => featureNames.includes(name))) {
    throw new UsageError(`invalid team features: use ${featureNames.join(', ')}`);
  }
  const extra = Array.isArray(requested) ? Object.fromEntries(requested.map((name) => [name, true]))
    : validMap(requested, 'features', featureNames, (value) => typeof value === 'boolean');
  const geometry = dimension === '3d' || (dimension === '2.5d' && (extra.geometry ?? raw.engine === '3d'));
  if (extra.geometry !== undefined && extra.geometry !== geometry) {
    throw new UsageError('the requested geometry does not match the presentation dimension');
  }
  if (geometry && ['plain', 'scene', 'realtime'].includes(raw.engine)) {
    throw new UsageError('playable 3D geometry needs a template with a 3D runtime');
  }
  if (wishes.modeling && wishes.modeling !== 'auto' && !geometry) {
    throw new UsageError('the requested modeling workflow needs playable 3D geometry');
  }
  const packFamilies = validMap(raw.packFamilies ?? {}, 'pack families', familyNames, (value) => sourceNames.includes(value));
  const pixel = /(^|[- ])pixel([- ]|$)/i.test(style);
  const authored = genreDefaults.filter(([match]) => match.test(`${genre} ${template}`)).map(([, flags]) => flags);
  const features = Object.assign({}, defaults, ...authored, {
    geometry, pixel,
    illustration: dimension !== '3d' && !pixel,
    materials: geometry, techArt: geometry,
    engineTools: ['3d', 'godot', 'unity'].includes(raw.engine),
  }, extra);
  if (features.voice || features.music) features.audio = true;
  return { genre, template, dimension, style, stylePack, engine: raw.engine, features, packFamilies,
    wishes: { allowGenerated: false, fast: false, modeling: 'auto', blender2d: false, ...wishes } };
}

const toolPaths = {
  'production-notes': 'Local files',
  'simulation-notes': 'Local rules and trace files',
  'game-editor': 'Selected engine’s browser export tools',
  'browser-data': 'Browser and Node data tools',
  'offline-data': 'Local authored data files',
  'writing-tables': 'Local flow and string tables',
  'batch-simulation': 'Node headless simulation',
  'browser-review': 'Headless browser and evidence capture',
  'offline-evidence': 'Current captures and notes for a provisional review',
  'domain-research': 'Reachable or cached primary material',
  'code-art': 'Pack-styled code-drawn art',
  'generated-image': 'Verified image generation adapter',
  'pack-sprites': 'Approved sprites from the selected pack family',
  'blender-2d': 'Sprites rendered in the modelling editor',
  'pixel-grid': 'Code-drawn sprites on the native pixel grid',
  'pack-models': 'Approved models from the selected pack family',
  'three-parametric': 'Parametric 3D scene geometry',
  'blender-scripted': 'Scripted 3D modeling and glTF export',
  'generated-mesh': 'Verified mesh generation adapter',
  'shader-materials': 'WebGL materials in the chosen pack',
  'flat-materials': 'Local palette and surface definitions',
  'blender-rig': 'Model rig and glTF animation',
  'engine-motion': 'Motion in the selected engine',
  'code-motion': 'Code-authored motion',
  'webgl-profile': 'Live WebGL profiling',
  'browser-profile': 'Browser timing and inspection',
  'browser-effects': 'Pack effects in the browser',
  'pack-audio': 'Approved cue family from the selected pack',
  'ffmpeg-audio': 'Audio editing and measurement',
  'web-audio': 'Web Audio synthesis or playback',
  'voice-stems': 'Owner-arranged voice recordings with local audio processing',
  'voice-handoff': 'Local voice briefs and owner-arranged takes',
  'browser-runtime': 'CLI runtime and the tested browser',
  'node-runtime': 'Headless rules and a local handoff for browser testing',
  'browser-locales': 'In-browser locale replay',
  'locale-tables': 'Local locale tables with in-browser fit pending',
  'browser-trailer': 'Gameplay recording and browser MP4 editing',
  'ffmpeg-trailer': 'Gameplay recording and local video editing',
  'host-video': 'Verified video adapter for auxiliary media',
  'still-kit': 'Approved capsule and gameplay stills with trailer pending',
  'hub-preview': 'Local Game Hub preview',
};
const artAndEnginePathsZh = {
  'pack-sprites': '风格包内已核验的精灵图',
  'pack-models': '风格包内已核验的模型',
  'code-art': '按风格包用代码绘制',
  'pixel-grid': '按原生网格用代码绘制',
  'generated-image': '已验证的图像生成工具',
  'generated-mesh': '已验证的网格生成工具',
  'blender-2d': '用建模编辑器渲染二维素材',
  'blender-scripted': '用建模编辑器建模并导出 glTF',
  'three-parametric': '参数化三维建模',
  'game-editor': '用所选引擎导出浏览器版本',
  'browser-runtime': '用命令行与浏览器验证',
  'browser-trailer': '录制实机画面并用浏览器剪辑 MP4',
  'node-runtime': '准备无界面规则并移交浏览器验证',
};

function checksFor(profile, capabilities, engine) {
  const { host, tools, assets } = capabilities;
  const available = (id) => tools[id]?.available === true;
  const node = available('node');
  const browser = available('browser');
  const gl = browser && tools.browser.webgl2 === true;
  const disk = (minimum) => (host.diskGiB ?? 0) >= minimum;
  const blender = available('blender') && Number(tools.blender.version?.split('.')[0]) >= 4 &&
    host.cpu >= 4 && host.ramGiB >= 8 && disk(2);
  const generated = (kind) => profile.wishes.allowGenerated && available(kind);
  const family = (kind) => profile.packFamilies[kind] === 'local' || assets[profile.packFamilies[kind]] === true;
  const editor = ['godot', 'unity'].includes(engine) && available(engine) && browser && gl && disk(2) && host.ramGiB >= 8;
  const check = (ok, detail) => ok ? null : detail;
  return {
    'game-editor': check(editor, 'no verified native browser exporter with WebGL2 and enough memory and disk'),
    'browser-data': check(browser && node, 'headless browser and Node 20+ are required'),
    'batch-simulation': check(node, 'Node 20+ is required'),
    'browser-review': check(browser, 'a working headless browser is required'),
    'code-art': check(node, 'Node 20+ is required for the pack art workflow'),
    'pixel-grid': check(node, 'Node 20+ is required'),
    'generated-image': check(generated('image'), 'explicit permission and a verified image provider are required'),
    'pack-sprites': check(family('sprites'), 'no compatible local or reachable approved pack sprite family'),
    'blender-2d': check(profile.wishes.blender2d && blender, 'Sprite renders require the owner’s preference and a compatible 3D editor'),
    'pack-models': check(family('models') && gl, 'a compatible approved mesh family and headless WebGL2 are required'),
    'three-parametric': check(node && gl && disk(1), 'Node 20+, headless WebGL2 and 1 GiB free disk are required'),
    'blender-scripted': check(blender, 'A compatible 3D editor, version 4+, 4 CPU threads, 8 GiB RAM and 2 GiB free disk are required'),
    'generated-mesh': check(generated('mesh') && gl && disk(2), 'permission, a verified mesh provider, WebGL2 and 2 GiB free disk are required'),
    'shader-materials': check(gl, 'headless WebGL2 is required'),
    'blender-rig': check(profile.features.geometry && profile.features.skeletal && blender, 'a 3D skeletal workflow and a supported 3D editor are required'),
    'engine-motion': check(editor, 'a verified native browser exporter is required'),
    'code-motion': check(node, 'Node 20+ is required'),
    'webgl-profile': check(gl && host.gpuClass === 'hardware', 'a hardware-backed WebGL2 browser is required for GPU profiling'),
    'browser-profile': check(browser, 'a working headless browser is required'),
    'browser-effects': check(browser, 'a working headless browser is required'),
    'pack-audio': check(family('audio'), 'no compatible local or reachable approved pack sound family'),
    'ffmpeg-audio': check(available('ffmpeg'), 'ffmpeg is unavailable'),
    'web-audio': check(node, 'Node 20+ is required'),
    'voice-stems': check(profile.features.voice && available('ffmpeg'), 'voice must be in scope and `ffmpeg` must be installed'),
    'voice-handoff': check(profile.features.voice, 'voice must be in scope'),
    'browser-runtime': check(node && browser && (!profile.features.geometry || gl), 'Node 20+ and a suitable working browser are required'),
    'node-runtime': check(node, 'Node 20+ is required'),
    'browser-locales': check(browser, 'a working headless browser is required'),
    'browser-trailer': check(browser && tools.browser.h264Mp4 && disk(2), 'headless browser with H.264 MP4 recording and 2 GiB free disk are required'),
    'ffmpeg-trailer': check(available('ffmpeg') && browser && disk(2), '`ffmpeg`, a headless browser and 2 GiB free disk are required'),
    'host-video': check(generated('video') && disk(2), 'permission, a verified video provider and 2 GiB free disk are required'),
    'hub-preview': check(node && browser, 'Node 20+ and headless browser are required'),
  };
}

function priorities(role, profile) {
  const { wishes, features } = profile;
  if (role.id === '3d-modeler') {
    if (wishes.modeling === 'hand-modelled') {
      return { paths: ['blender-scripted', 'three-parametric'], preference: 'You requested hand-authored models.' };
    }
    if (wishes.modeling === 'parametric') {
      return { paths: ['three-parametric', 'blender-scripted'], preference: 'You requested parametric geometry.' };
    }
    if (wishes.modeling === 'generated') {
      return { paths: ['generated-mesh', 'three-parametric', 'blender-scripted', 'pack-models'], preference: 'You requested generated meshes.' };
    }
  }
  if (['2d-artist', 'pixel-artist'].includes(role.id) && wishes.blender2d) {
    return { paths: ['blender-2d', ...role.tools.filter((tool) => tool !== 'blender-2d')],
      preference: 'You requested sprites rendered in a 3D editor.' };
  }
  if (role.id === 'concept-artist' && wishes.fast) return { paths: ['code-art'], preference: 'You requested a fast workflow.' };
  if (role.id === 'store-marketing') return { paths: ['browser-trailer', 'ffmpeg-trailer', 'still-kit'] };
  if (role.id === 'rigger-animator' && (wishes.fast || !features.geometry || !features.skeletal)) {
    return { paths: ['code-motion', 'engine-motion', 'blender-rig'],
      preference: wishes.fast ? 'You requested a fast workflow.' : 'Transform or sprite motion fits the scoped animation.' };
  }
  return { paths: role.tools };
}

function enginePlan(profile, capabilities) {
  const requested = profile.engine;
  if (!['godot', 'unity'].includes(requested)) return { selected: requested, reason: 'The requested browser template is the build target.' };
  if (!checksFor(profile, capabilities, requested)['game-editor']) {
    return { selected: requested, reason: 'The requested engine has a verified browser export path on this host.' };
  }
  const selected = profile.features.geometry ? '3d' : { '2d': 'plain', '2.5d': 'scene' }[profile.dimension];
  return { selected, reason: `The requested ${requested} browser exporter could not be verified on this host. ${selected} is the proposed browser template and changes the template choice for owner confirmation.` };
}

function makeRole(role, profile, checks) {
  const { id, condition, reason, stages } = role;
  if (condition !== 'always' && !profile.features[condition]) {
    return { id, staffed: false, status: 'out-of-scope', toolPath: null, fallback: null, secondaryPaths: [], reason: omitted[condition], stages };
  }
  const { paths, preference } = priorities(role, profile);
  const selected = paths.find((tool) => !checks[tool]);
  const fallback = paths.slice(paths.indexOf(selected) + 1).find((tool) => !checks[tool]);
  const failures = paths.slice(0, selected ? paths.indexOf(selected) : undefined)
    .map((tool) => `${toolPaths[tool]}: ${checks[tool]}.`);
  const secondaryPaths = role.id === 'store-marketing' && selected && !checks['host-video']
    ? ['host-video'] : [];
  const why = selected
    ? `Use ${toolPaths[selected]}.${fallback ? ` If needed, use ${toolPaths[fallback]}.` : ''}${secondaryPaths.length
      ? ' Verified video generation can supply auxiliary media.' : ''}`
    : 'This work needs a verified tool or a revised plan before it can start.';
  return { id, staffed: !!selected, status: selected ? 'staffed' : 'blocked', toolPath: selected ?? null,
    fallback: selected ? fallback ?? null : null, secondaryPaths, reason: [reason, preference, ...failures, why].filter(Boolean).join(' '), stages };
}

function planForProfile(profile, capabilities) {
  const engine = enginePlan(profile, capabilities);
  const checks = checksFor(profile, capabilities, engine.selected);
  const roles = STUDIO_ROSTER.map((role) => makeRole(role, profile, checks));
  const blockers = [];
  if (checks['browser-runtime']) blockers.push(`Browser play must be verified: ${checks['browser-runtime']}.`);
  if (engine.selected !== profile.engine) blockers.push(engine.reason);
  if (profile.wishes.modeling !== 'auto' && profile.features.geometry) {
    const expected = { 'hand-modelled': 'blender-scripted', parametric: 'three-parametric', generated: 'generated-mesh' }[profile.wishes.modeling];
    if (roles.find(({ id }) => id === '3d-modeler').toolPath !== expected) {
      blockers.push('The requested modeling workflow needs another host or owner approval for the listed fallback.');
    }
  }
  if (profile.wishes.blender2d && !roles.some(({ toolPath }) => toolPath === 'blender-2d')) {
    blockers.push('The requested editor-rendered sprite workflow needs a compatible art role and host, or owner approval for the listed fallback.');
  }
  for (const role of roles.filter(({ status }) => status === 'blocked')) blockers.push(role.reason);
  return { version: 1, profile, engine, capabilities, blockers, roles };
}

export const createTeamPlan = (rawProfile, capabilities) => planForProfile(normalizeProfile(rawProfile), capabilities);

async function loadJSON(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError || error.code === 'ENOENT') {
      throw new UsageError(`cannot read ${file}: ${error.code === 'ENOENT' ? 'file not found' : 'invalid JSON'}`);
    }
    throw error;
  }
}

export const readTeamPlan = (dir) => loadJSON(path.resolve(dir, teamFile));

/** Writes an atomic clarify-time plan from confirmed decisions, with no writes to the source files. */
export async function saveTeamPlan(dir, { profile: input, profilePath, capabilities, verified } = {}) {
  const root = path.resolve(dir);
  if (!input && !profilePath) throw new UsageError('planning needs a confirmed team profile');
  const profile = normalizeProfile(input ?? await loadJSON(path.resolve(profilePath)));
  const file = path.join(root, teamFile);
  await mkdir(path.dirname(file), { recursive: true });
  const plan = planForProfile(profile, capabilities ?? await detectCapabilities({ cwd: root, verified }));
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx' });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
  return plan;
}

export function formatTeam(plan) {
  const preface = [`${plan.profile.genre} · ${plan.profile.dimension} · ${plan.engine.selected} · ${plan.profile.style}`,
    plan.engine.reason, ...plan.blockers.map((note) => `Needs a decision — ${note}`)];
  return [...preface, ...plan.roles.map((role) => {
    const { title } = STUDIO_ROSTER.find(({ id }) => id === role.id) ?? { title: role.id };
    const state = role.status === 'staffed' ? 'Staffed' : role.status === 'blocked' ? 'Blocked' : 'Out of scope';
    return `${title} · ${state} — ${role.reason}`;
  })].join('\n');
}

export function clarifyTeamSummary(plan, lang = 'en') {
  const staffed = plan.roles.filter(({ staffed, toolPath }) => staffed && toolPath);
  const zh = lang === 'zh-CN';
  const getRole = (id) => STUDIO_ROSTER.find((role) => role.id === id);
  const named = staffed.map(({ id }) => getRole(id)[zh ? 'zh' : 'title']).join(zh ? '、' : ', ');
  const notable = staffed.filter(({ id }) => ['3d-modeler', '2d-artist', 'pixel-artist', 'engine-tools-programmer'].includes(id))
    .map(({ id, toolPath, fallback }) => zh
      ? `${getRole(id).zh}的方案是${artAndEnginePathsZh[toolPath]}${fallback ? `，备选为${artAndEnginePathsZh[fallback]}` : ''}。`
      : `${getRole(id).title} uses ${toolPaths[toolPath]}${fallback ? `, with ${toolPaths[fallback]} as fallback` : ''}`);
  return [zh ? `本轮启用 ${staffed.length} 个岗位：${named}。` : `The plan staffs ${staffed.length} roles — ${named}.`,
    ...notable, ...plan.blockers,
    zh ? '每个岗位的取舍和工具依据见 production/team.json。' : 'See production/team.json for each staffing and tool decision.'].join('\n');
}

/** Builds a review prompt for an enabled role and a named checkpoint, bound to a current revision. */
export function studioRoleReview(plan, roleId, { phase = 'slice', revision } = {}) {
  const role = STUDIO_ROSTER.find(({ id }) => id === roleId);
  const assignment = plan.roles.find(({ id }) => id === roleId);
  if (!role || !assignment?.staffed) throw new UsageError(`${roleId} is not staffed in production/team.json`);
  if (!phases.includes(phase) || !role.stages.includes(phase)) throw new UsageError(`${roleId} does not sign off at ${phase}`);
  if (!revision) throw new UsageError('studio role review needs a current build or checkpoint revision');
  const skill = fileURLToPath(new URL(`roles/${roleId}.md`, rosterDir));
  const shared = fileURLToPath(new URL('README.md', rosterDir));
  return { id: roleId, phase, revision, skill, prompt: `You are the independent ${role.title} for this ${phase} sign-off of revision ${revision}.
Use ${skill} and the Sign-off section of ${shared}. Work from the current revision, role inputs and the scoped evidence and preview. Apply only the role’s checklist and distinguish measured facts from missing evidence. Workspace and game files are read-only for sign-off.
Selected tool path: ${assignment.toolPath}. ${assignment.reason}
Return JSON fields role, phase, revision, verdict, checked, findings and missing. Findings have criterion, observed, evidence and fix. Include crop paths or other concrete evidence locators. Do not claim owner, visual reviewer or human playtest approval.` };
}
