import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const read = (file) => readFileSync(file, 'utf8');
const local = (file) => read(path.join(root, file));
const common = (file) => read(path.join(repo, 'harness/kits/genre-templates/_shared', file));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const languages = ['zh-CN', 'en'];
const object = (properties) => ({ type: 'object', properties });
const ints = (names) => Object.fromEntries(names.split(' ').map((name) => [name, { type: 'integer' }]));
const enumeration = (...values) => ({ enum: values });
const actions = ['strike', 'cross-strike', 'dodge', 'move-n', 'move-e', 'move-s', 'move-w', 'patch', 'fit-quick', 'fit-long', 'wait'];
const capability = 'timed-leverage-and-loadout';
const goal = 'Read a moving drive, dodge its sweep, and pick a bar that releases the latch from the open angle.';

function stageStyle(pack) {
  const { palette, type, spacing, radii, border, shadow } = pack.tokens;
  const tokens = {
    pack: pack.id, ...palette,
    font: type.serif ? 'Georgia, "Songti SC", serif' : 'system-ui, "PingFang SC", sans-serif',
    weight: type.serif ? 600 : 650, border: border + 'px', shadow,
    'radius-action': radii[0] + 'px', 'radius-edge': radii[1] + 'px',
    fast: pack.motion.fastMs + 'ms', idle: pack.motion.idleMs + 'ms', ease: pack.motion.ease,
    ...Object.fromEntries(type.scale.map((size, i) => ['type-' + ['small', 'body', 'label', 'title', 'display'][i], size + 'px'])),
    ...Object.fromEntries(spacing.map((size, i) => ['space-' + ['xs', 'sm', 'md', 'lg', 'xl'][i], size + 'px'])),
    'type-readable': 'max(18px, var(--ga-type-body))',
  };
  return ':root {\n' + Object.entries(tokens).map(([key, value]) => `  --ga-${key}: ${value};`).join('\n') +
    '\n}\n' + read(path.join(repo, 'harness/kits/style-packs/_shared/kit.css')) + '\n' + read(path.join(repo, 'harness/kits/style-packs', pack.id, 'theme.css'));
}

function sharedShell() {
  // The shared shell owns the API, tutorial, locale switch, audio, pause and result.
  // Inject this family's subtitle, keyboard controls and live beat clock at its view boundary.
  const substitutions = [
    ["    text($('.goal'), t('goal', S));", "    text($('.goal'), t('goal', S));\n    text($('.subtitle'), t('subtitle'));"],
    ["    const name = locale.names[announcementGuest ?? S.guest] ?? '';", "    const name = locale.names?.[announcementGuest ?? S.guest] ?? '';"],
    ["    const danger = status === 'playing' && S.round === config.rounds - 1 && S.good < S.target;\n", ""],
    ["      key: 'good', title: meterName, warn: danger && t('dueSoon'), deadline: { due: config.rounds, target: S.target } },",
      "      key: 'good', title: meterName },"],
    ["    text($('#end .recap'), t(won ? 'goalMet' : 'goalMissed', S));",
      "    text($('#end .recap'), t(won ? 'goalMet' : S.loss === 'timeOut' ? 'timeAdvice' : 'goalMissed', S));"],
    ["    cause.dataset.gaCause = won ? '' : 'good';", "    cause.dataset.gaCause = won ? '' : (S.loss === 'noStamina' ? 'hp' : 'time');"],
    ["      guideStep = 0;\n      guidePending = 'reset';", "      guideStep = 0;\n      guidePending = 'reset';\n      acted = false;"],
    ["let prevRound = 0;", "let prevRound = 0;\nlet lastPose = { x: 0, y: 1 };"],
    ["    prevRound = kernel.S.round;", "    prevRound = kernel.S.round;\n    lastPose = { x: kernel.S.x, y: kernel.S.y };"],
    ["    effect = { id: action.id, good: S.ok, newRound: S.round !== prevRound };",
      "    effect = { id: action.id, good: S.ok, newRound: S.round !== prevRound, fromX: lastPose.x, fromY: lastPose.y };\n    lastPose = { x: S.x, y: S.y };"],
    ["  if (event.key === 'Escape') pause(!paused);", `  if (event.key === 'Escape') { pause(!paused); return; }
  if (event.altKey || event.ctrlKey || event.metaKey ||
      (event.code === 'Space' && event.target.closest?.('button'))) return;
  const id = scene.keyAction(event.code);
  if (!id || !G.legalActions().some((action) => action.id === id)) return;
  event.preventDefault();
  if (!event.repeat || id.startsWith('move-')) act(id);`],
    [`    if (!fast && acted && scene.clock && G.status() === 'playing') {
      wallClock += dt;
      const cost = Math.min(kernel.S.time, config.rework) * 7000;
      if (wallClock >= cost) {
        // Idle play consumes the same budget as the Wait control. Timers run only in live play.
        const round = kernel.S.round;
        G.step('wait');
        wallClock = kernel.S.round === round ? wallClock - cost : 0;
        if (sound) playCue('miss', palette.wave);
      }
    }`, `    const interval = scene.actionInterval(kernel.S, config);
    if (!fast && acted && interval && G.status() === 'playing') {
      wallClock += dt;
      if (wallClock >= interval) {
        G.step('wait');
        wallClock -= interval;
        if (sound && kernel.S.events.includes('clipped')) playCue('miss', palette.wave);
      }
    }`],
  ];
  return substitutions.reduce((source, [from, to]) => {
    if (!source.includes(from)) throw new Error('The shared shell changed at: ' + from.trim().split('\n')[0]);
    return source.replace(from, to);
  }, common('shell.js'));
}

const tutorial = { version: 1, goal: 'goal', steps: [
  { action: 'strike', prompt: 'first', confirm: 'confirm' },
  { action: 'dodge', prompt: 'next', confirm: 'openingDone' },
] };

const cases = [
  ['starter-contact', [], 'strike'],
  ['step-east', [], 'move-e'],
  ['step-west', [], 'move-w'],
  ['dodge-jab', ['strike'], 'dodge'],
  ['backstep', ['strike'], 'move-s'],
  ['close-distance', ['strike', 'dodge'], 'move-n'],
  ['use-wrap', ['strike', 'wait'], 'patch'],
  ['angled-contact', ['move-e'], 'strike'],
  ['cross-contact', ['strike', 'dodge', 'move-n'], 'cross-strike'],
].map(([id, prefix, action]) => ({ id, seed: 1, prefix, action }));

const observationSpace = object({
  ...ints('round good bad target guide x y hp hpMax time supplies tier cooldown dodgeCooldown nextThreshold nextWindow'),
  mode: enumeration('fight', 'bench'), gear: enumeration('quick', 'long'),
  enemy: object({
    ...ints('latches threshold window windup damage left clock aimX aimY'),
    axis: enumeration('x', 'y'), attack: enumeration('jab', 'sweep', 'burst', 'split'),
    stance: enumeration('open', 'warn'), aimRow: { type: 'boolean' },
  }),
});

function validate(config, theme) {
  const validPack = ['cozy-pixel', 'bold-comic', 'ink-and-paper'].includes(theme.pack);
  const integer = (n, low = 1, high = 60) => Number.isSafeInteger(n) && n >= low && n <= high;
  const tool = (item) => item && integer(item.force) && integer(item.arm) &&
    Number.isFinite(item.reach) && item.reach >= 1 && item.reach <= 3 && integer(item.recovery, 0, 3);
  const tier = (item) => integer(item.hp) && integer(item.supplies, 0, 3) &&
    ['limits', 'latches'].every((key) => item[key]?.length === 4 && item[key].every((n) => integer(n, 1, key === 'limits' ? 100 : 10))) &&
    item.latches[0] >= 2 &&
    integer(item.thresholdOffset, -20, 0) && integer(item.windowBonus, 0, 8) &&
    integer(item.windupBonus, 0, 8) && integer(item.damageOffset, -5, 5);
  if (!validPack || !slug.test(theme.id) || !theme.world ||
      !['glass', 'kiln', 'clock'].includes(theme.art) || !languages.every((lang) => {
        const row = theme.locales?.[lang];
        return row && ['title', 'subtitle', 'goal', 'first', 'confirm', 'next', 'openingDone', 'win', 'loss'].every((key) =>
          typeof row[key] === 'string' && row[key].trim()) && row.rooms?.length === 4 && row.rooms.every(Boolean);
      })) throw new Error('Action RPG needs a compatible art slot, style pack and complete bilingual theme');
  if (config.version !== 1 || !integer(config.tickMs, 1020, 1800) ||
      !integer(config.browserTier, 0, 2) || !integer(config.patchHeal) || !integer(config.benchHeal) ||
      !tool(config.gear?.quick) || !tool(config.gear?.long) || config.tiers?.length !== 3 || !config.tiers.every(tier) ||
      config.rooms?.length !== 4 || !config.rooms.every((room, i) =>
        ['jab', 'sweep', 'burst', 'split'].includes(room.attack) && integer(room.threshold) &&
        integer(room.bias, 0, 5) && (room.afterFirstThreshold === undefined || integer(room.afterFirstThreshold, 1, room.threshold)) && integer(room.window) && integer(room.windup) && integer(room.damage) &&
        room.threshold + (i ? room.bias : 0) <= (i ? config.gear.long.force * config.gear.long.arm :
          config.gear.quick.force * config.gear.quick.arm))) {
    throw new Error('Action RPG needs four reachable fixtures, two bars and three difficulty tiers');
  }
}

export function actionRpgFiles(name = 'default', options = {}) {
  if (!slug.test(name)) throw new Error('Theme must be a lowercase slug');
  const theme = JSON.parse(local(name === 'default' ? 'theme.json' : `themes/${name}/theme.json`));
  const config = { ...JSON.parse(local(`rules/${name}.json`)), family: 'action-rpg', rounds: 4 };
  theme.pack = options.style ?? theme.pack;
  validate(config, theme);
  if (options.id !== undefined && !slug.test(options.id)) throw new Error('Game id must be a lowercase slug');
  for (const title of [options.title, options.titleZh]) {
    if (title !== undefined && (typeof title !== 'string' || !title.trim())) throw new Error('Title must be nonempty');
  }
  const pack = JSON.parse(read(path.join(repo, 'harness/kits/style-packs', theme.pack, 'pack.json')));
  const base = JSON.parse(local('game/copy.json'));
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...base[lang], ...theme.locales[lang] }]));
  locales.en.title = options.title ?? locales.en.title;
  locales['zh-CN'].title = options.titleZh ?? locales['zh-CN'].title;
  const firstlook = Object.fromEntries(languages.map((lang) => {
    const row = locales[lang];
    return [lang, { about: [row.title, row.subtitle], goal: [row.goal], firstAction: [row.first, row.strike],
      confirmed: [row.confirm], nextAction: [row.next, row.dodge] }];
  }));
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', template: 'action-rpg',
    engine: 'realtime', genre: 'Action RPG', workflow: 'action-rpg', entry: 'game/index.html',
    domain: theme.world, knowledgeGoal: goal, minutes: 3, viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, stylisation: pack.description.en,
      camera: 'High fixed camera over four enclosed mechanical bays with floor-contact silhouettes.',
      palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code' }, templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: 'strike' }, firstlook, anim: { cases },
    perf: { actions: ['strike', 'dodge'] },
    baselines: { informed: 'agents/informed.mjs' },
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', switchKeys: ['language'], viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    runCard: { copy: Object.fromEntries(languages.map((lang) => {
      const t = locales[lang];
      return [lang, { title: t.title, description: t.goal, success: t.win,
        policies: { random: t.randomPolicy, informed: t.informedPolicy } }];
    })) },
    env: { version: 1, observationSpace,
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'drives', 'stamina'] },
        leakCheck: 'Alter future drive thresholds, entrances and private RNG while preserving the active bay.' }],
    },
  };
  const geometry = local('rules/geometry.js');
  const domain = local('rules/domain.js');
  const result = {
    'ga.json': json(manifest), 'theme.json': json(theme),
    'build-rules.mjs': common('build-rules.mjs'),
    'env-card.md': local('env-card.md'),
    'requirements.json': local('requirements.json'),
    'game/index.html': common('index.html')
      .replace(/<html lang="zh-CN">/u, `<html lang="zh-CN" data-pack="${pack.id}">`)
      .replace('<p class="goal"', '<p class="subtitle" data-ga-copy="subtitle"></p>\n      <p class="goal"')
      .replace('<canvas aria-hidden="true">', '<canvas aria-hidden="true" data-ga-action-object="drive">'),
    'game/graybox.css': stageStyle(pack),
    'game/shell.js': sharedShell(),
    'game/tutorial.mjs': read(path.join(repo, 'harness/skills/ga-ux-flow/kit/tutorial.mjs')),
    'game/presentation.js': 'export default ' + json({ tutorial, cues: null }),
    'game/art-settings.js': 'export default ' + json({ decor: theme.art, pack: theme.pack }),
    'game/rules.js': compileRules(config, geometry, domain),
    'game/data/rules.json': json(config),
    'game/data/environment.source.txt': geometry,
    'game/data/domain.source.txt': domain,
    'game/assets/manifest.json': json({ assets: [] }),
    ...Object.fromEntries(['ga-kernel.js', 'shell.css', 'sound.js', 'tutorial.css'].map((file) => ['game/' + file, common(file)])),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
  for (const file of ['design/art.md', 'design/concept.md', 'design/knowledge.json', 'design/levels.json',
    'design/references.md', 'design/fixture-spec.md', 'game/scene.js', 'game/scene.css', 'game/stage.js',
    'agents/policy.mjs', 'agents/informed.mjs']) {
    result[file] = local(file);
  }
  return result;
}

function writeFiles(target, files) {
  for (const [file, data] of Object.entries(files)) {
    const dest = path.join(target, file);
    if (existsSync(dest) && read(dest) === data) continue;
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, data);
  }
}

export function materializeActionRpg(target, options = {}) {
  const files = actionRpgFiles(options.theme, options);
  target = path.resolve(target);
  if (existsSync(target)) throw new Error(target + ' already exists');
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-action-rpg-'));
  try {
    writeFiles(staging, files);
    publishDirectory(staging, target);
  } finally { rmSync(staging, { recursive: true, force: true }); }
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [theme, target] = process.argv.slice(2);
  if (['--sync-defaults', '--check'].includes(theme)) {
    runTemplateBuildCommand('action-rpg', theme);
  } else if (theme && target) {
    console.log(materializeActionRpg(target, { theme }));
  } else {
    console.error('Usage: node materialize.mjs <theme> <new-directory> | --sync-defaults | --check');
    process.exitCode = 2;
  }
}
