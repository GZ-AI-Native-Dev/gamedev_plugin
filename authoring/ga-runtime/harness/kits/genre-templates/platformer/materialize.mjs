import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { compileRules } from './build-rules.mjs';
import { chooseAction } from './agents/policy.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const sourceRepo = fileURLToPath(new URL('../../../..', import.meta.url));
const read = (file) => readFileSync(file, 'utf8');
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const phrases = (...lines) => lines.filter((line) => line.trim().length >= 2);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languages = ['zh-CN', 'en'];
const actions = ['run', 'jump', 'wait'];
const goal = 'Use takeoff speed and landing geometry to plan a crossing, then reach each pickup dock.';
const tutorial = { version: 1, goal: 'goal', steps: [
  { action: 'run', prompt: 'first', confirm: 'confirm' },
  { action: 'jump', prompt: 'next', confirm: 'openingDone' },
] };
const camera = 'Side-on cutaway with both ledges, the drop and checkpoint in the same view.';

function previewCss(pack, repo) {
  const { palette, type, spacing, radii, border, shadow } = pack.tokens;
  const vars = (names, values, unit = '') => Object.fromEntries(names.map((name, i) => [name, values[i] + unit]));
  const properties = {
    pack: pack.id, ...palette, font: '"Avenir Next", "PingFang SC", system-ui, sans-serif', weight: type.weight,
    ...vars(['type-small', 'type-body', 'type-label', 'type-title', 'type-display'], type.scale, 'px'),
    ...vars(['space-xs', 'space-sm', 'space-md', 'space-lg', 'space-xl'], spacing, 'px'),
    ...vars(['radius-action', 'radius-edge'], radii, 'px'),
    'type-readable': 'max(var(--ga-type-body), 18px)', border: border + 'px', shadow,
    fast: pack.motion.fastMs + 'ms', idle: pack.motion.idleMs + 'ms', ease: pack.motion.ease,
  };
  return ':root {\n' + Object.entries(properties).map(([name, value]) => `  --ga-${name}: ${value};`).join('\n') +
    '\n}\n' + read(path.join(repo, 'harness/kits/style-packs', '_shared', 'kit.css')) + '\n' +
    read(path.join(repo, 'harness/kits/style-packs', pack.id, 'theme.css'));
}

function manifest(theme, config, pack, locales, options, actionCases) {
  const numbers = 'x y vx vy brake gravity jump run speed'.split(' ');
  const observations = 'ground coyote buffer remaining round good bad target edge from to rise stride'.split(' ');
  const pairs = [...numbers.map((name) => [name, { type: 'number' }]),
    ...observations.map((name) => [name, { type: 'integer' }])];
  return {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', pipeline: 2, template: 'platformer',
    genre: '2D Platformer', engine: 'plain', workflow: 'platformer-metroidvania', entry: 'game/index.html',
    domain: theme.world, knowledgeGoal: goal, minutes: 2, viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: '2d', stylisation: pack.description.en, camera,
      palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code', staging: { cases: [
      { id: 'launch-run', seed: 1, prefix: [], action: 'run', actor: 'courier' },
      { id: 'first-crossing', seed: 1, prefix: ['run'], action: 'jump', actor: 'courier' },
    ] } }, templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: 'run' },
    // A one-character button label is too short to count as a newcomer answer on its own.
    firstlook: Object.fromEntries(languages.map((lang) => {
      const copy = locales[lang];
      return [lang, { about: [copy.title], goal: [copy.goal], firstAction: phrases(copy.first, copy.run),
        confirmed: [copy.confirm], nextAction: phrases(copy.next, copy.jump) }];
    })),
    anim: { cases: actionCases },
    inputWitness: {
      version: 2,
      cases: [
        { id: 'runway-pointer', seed: 1, events: [{ kind: 'click', target: '[data-ga-action="run"]' }],
          expect: { source: 'state', path: ['vx'], changes: true } },
        { id: 'keyboard-jump', seed: 1, events: [
          { kind: 'key', key: 'ArrowRight' }, { kind: 'key', key: 'Space', atMs: 95 },
        ], expect: { source: 'state', path: ['x'], atLeast: 130 } },
      ],
    },
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', switchKeys: ['language'], viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace: { type: 'object', properties: Object.fromEntries(pairs) },
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'], splits: {
        train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 },
      } },
      capabilities: [{ id: 'momentum-planning', description: goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified pickups', 'success', 'falls'] },
        leakCheck: 'Shift unopened landing decks and mutate the RNG while keeping the observed room and legal controls fixed.' }],
    },
  };
}

function animationCases(kernel, rules) {
  const context = createContext({ window: {} });
  runInContext(kernel + '\n' + rules, context);
  const engine = context.window.GAKernel(context.window.GAME_RULES);
  const api = engine.api;
  const prefix = [], cases = [], observed = new Set();
  api.reset(1);
  while (api.status() === 'playing' && prefix.length < 120) {
    const legal = api.legalActions();
    const action = chooseAction({ observation: engine.def.env.observe(engine.S), legal });
    const id = api.phase() + '-' + action;
    if (action !== 'wait' && !observed.has(id)) {
      observed.add(id);
      cases.push({ id, seed: 1, prefix: [...prefix], action });
    }
    api.step(action);
    prefix.push(action);
  }
  if (api.status() !== 'won' || cases.length !== 6) throw new Error('Seed 1 must show running and jumping throughout the route');
  return cases;
}

export function platformerFiles(root, config, theme, options = {}, repo = sourceRepo) {
  const readSource = (file) => read(path.join(root, file));
  if (!slug.test(theme.id) || typeof theme.world !== 'string' ||
      !['greenhouse', 'quarry', 'pressworks'].includes(theme.art?.setting)) throw new Error('Invalid platformer theme');
  const packId = options.style || theme.pack;
  if (!slug.test(packId)) throw new Error('Style must be a pack slug');
  const pack = JSON.parse(read(path.join(repo, 'harness/kits/style-packs', packId, 'pack.json')));
  if (pack.dimension !== '2d') throw new Error('Platformer requires a 2D style pack');
  const locales = Object.fromEntries(languages.map((lang) => {
    const table = theme.locales?.[lang];
    if (!table?.title || !table.subtitle || !table.goal || !table.first || !table.next || table.rooms?.length !== config.rounds) {
      throw new Error('Platformer requires opening prompts and a name for each room in ' + lang);
    }
    return [lang, { ...table, title: (lang === 'en' ? options.title : options.titleZh) ?? table.title }];
  }));
  const authoredSource = readSource('rules/domain.js');
  const { family, ...authoredConfig } = config;
  const kernel = read(path.join(repo, 'harness/kits/genre-templates', '_shared', 'ga-kernel.js'));
  const rules = compileRules(authoredConfig, authoredSource);
  const shipped = [
    'requirements.json', 'env-card.md', 'build-rules.mjs', 'game/assets/manifest.json',
    'design/knowledge.json', 'design/levels.json', 'design/design.md', 'design/references.md',
    'agents/informed.mjs', 'agents/policy.mjs', 'game/draw.js', 'game/sound.js',
    'game/shell.js', 'game/shell.css', 'game/scene.js', 'game/scene.css', 'game/tutorial.css', 'game/tutorial.mjs',
  ];
  return {
    ...Object.fromEntries(shipped.map((file) => [file, readSource(file)])),
    'ga.json': json(manifest(theme, authoredConfig, pack, locales, options, animationCases(kernel, rules))),
    'theme.json': json(theme),
    'game/index.html': readSource('game/index.html').replace(/<html lang="zh-CN"(?: data-pack="[^"]*")?>/,
      `<html lang="zh-CN" data-pack="${pack.id}">`),
    'game/graybox.css': previewCss(pack, repo),
    'game/ga-kernel.js': kernel,
    'game/data/rules.json': json(authoredConfig),
    'game/data/domain.source.txt': authoredSource,
    'game/rules.js': rules,
    'game/presentation.js': 'export default ' + json({ tutorial, art: theme.art, pack: pack.id }),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}

function defaultInput(theme) {
  if (!slug.test(theme)) throw new Error('Theme must be a lowercase slug');
  const config = JSON.parse(read(path.join(here, 'rules', theme + '.json')));
  const authored = JSON.parse(read(path.join(here, ...(theme === 'default' ? [] : ['themes', theme]), 'theme.json')));
  return platformerFiles(here, config, authored);
}

function write(root, files) {
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(root, file);
    if (existsSync(target) && read(target) === text) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, target] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(mode)) {
    runTemplateBuildCommand('platformer', mode);
  } else {
    if (!target) throw new Error('Usage: node materialize.mjs <theme> <new-directory> | --sync-default | --check');
    const files = defaultInput(mode);
    const destination = path.resolve(target);
    if (existsSync(destination)) throw new Error(destination + ' already exists');
    mkdirSync(path.dirname(destination), { recursive: true });
    const staging = mkdtempSync(path.join(path.dirname(destination), '.ga-platformer-'));
    try {
      write(staging, files);
      publishDirectory(staging, destination);
    } finally { rmSync(staging, { recursive: true, force: true }); }
    console.log(destination);
  }
}
