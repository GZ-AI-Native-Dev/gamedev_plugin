import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { advice } from './rules/solver.mjs';
import { expectedRules } from './build-rules.mjs';

export const logicTemplates = ['logic-puzzle'];
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const integer = { type: 'integer' };
const array = (items) => ({ type: 'array', items });
const object = (properties) => ({ type: 'object', properties });
const LANGS = ['zh-CN', 'en'];
const MOVES = ['straight', 'cross-top', 'cross-bottom', 'undo', 'wait', 'test'];
const GOAL = 'Compose adjacent wire swaps while keeping every visible probe connected to its marked input.';
const STEPS = [
  { action: 'cross-top', prompt: 'first', confirm: 'confirm' },
  { action: 'cross-bottom', prompt: 'next', confirm: 'secondConfirm' },
];
const KNOWLEDGE = {
  version: 1,
  rules: [{
    id: 'K1', kind: 'skill', dependsOn: [],
    statement: 'A marked output has continuity to exactly the input carried through the connected plug sequence.',
    misconception: 'Any complete chain of plugs works, even when a crossing sends a different input to a marked socket.',
    sourceId: 'fixture-wire-map', section: 'Probe acceptance and isolated continuity',
    source: 'Three-wire test fixture, rev. 1.0. See the crossed-wires measurements in the registered instrument source.',
    accuracy: 'simplified', boundary: 'simplified',
    boundaryNote: 'Idealized three-wire signal identity. Electrical load, isolation failure, twist and interference are outside the model.',
    verification: 'Compare straight and crossed connectors at a required pin, and flip one marked input while replaying the same complete arrangement.',
  }],
};
const SOURCES = [
  { id: 'fixture-wire-map', publisher: 'Game-Anything', version: '1.0', file: 'design/wire-map-v1.md', scope: 'public',
    summary: 'This game fixture composes adjacent swaps and evaluates the source identity at each marked output.' },
  { id: 'microscanner-wire-map', publisher: 'Fluke Networks', date: '2014-02-26',
    url: 'https://www.flukenetworks.com/knowledge-base/microscanner2/twisted-pair-test-results-microscanner2', scope: 'public',
    summary: 'The wiremap tester distinguishes crossed wires and incorrect far-end pin mapping from an open conductor.' },
];

const beats = [
  { id: 'opening', kind: 'teach', intendedDifficulty: 1, newConcepts: ['Wire identity', 'Adjacent crossings'], rules: ['K1'] },
  { id: 'transfer', kind: 'practise', intendedDifficulty: 2, newConcepts: ['Marks between bays'], rules: ['K1'] },
  { id: 'dispatch', kind: 'climax', intendedDifficulty: 4, newConcepts: [], rules: ['K1'] },
];
const observation = object({
  board: object({ source: array(integer), slots: array(integer), checks: array(array(integer)), limit: integer }),
  pieces: array(integer), left: integer, round: integer, good: integer, target: integer,
});
// Use the same stage transitions that players use. Keep the earliest reachable
// instance of each live action so the browser probe can replay real prefixes.
function animationCases(kernelSource, compiledRules) {
  const window = {};
  runInNewContext(kernelSource + '\n' + compiledRules, { window });
  const { api } = window.GAKernel(window.GAME_RULES);
  const seed = 1;
  const cases = new Map();
  const prefix = [];
  api.reset(seed);
  while (api.status() === 'playing') {
    const phase = api.phase();
    for (const action of api.legalActions().filter(({ idle }) => !idle)) {
      const id = phase + '-' + action.id;
      if (!cases.has(id)) cases.set(id, { id, seed, prefix: prefix.slice(), action: action.id });
    }
    const state = api.state();
    const { move } = advice(state.boards[state.round], state.pieces);
    if (!api.step(move)) throw new Error('Invalid animation replay move: ' + move);
    prefix.push(move);
  }
  return [...cases.values()];
}

function validateTheme(theme, original) {
  const text = (value) => typeof value === 'string' && value.trim().length > 0;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id ?? '') || !text(theme.world) ||
      !['lane', 'stage', 'ridge'].includes(theme.art?.facade) ||
      !LANGS.every((lang) => Object.keys(original.locales[lang]).every((key) => text(theme.locales?.[lang]?.[key])))) {
    throw new Error('Wire-map theme needs a slug ID, domain, supported facade and complete en/zh-CN copy.');
  }
}

export function logicFiles(family, root, config, theme, options, styleFiles, { compile, readShared }) {
  if (!logicTemplates.includes(family)) throw new Error('Unrecognized wire-map template');
  const files = (name) => readFileSync(path.join(root, name), 'utf8');
  validateTheme(theme, JSON.parse(files('theme.json')));
  const locales = structuredClone(theme.locales);
  if (options.title) locales.en.title = options.title;
  if (options.titleZh) locales['zh-CN'].title = options.titleZh;
  const { css, pack, look } = styleFiles(theme, {
    title: 'Wire map', style: 'motion-graphics', dimension: '2d',
    camera: 'Straight-on continuity bench with an open window over the light fixtures',
    palette: ['#fbf4da', '#fff8e2', '#163346', '#3a6357', '#fff7dc', '#ad402c', '#387664', '#5699ac', '#173449', '#d0dfb3'],
  });
  const rules = expectedRules(config, compile);
  const kernel = readShared('ga-kernel.js');
  const cases = animationCases(kernel, rules);
  const manifest = {
    pipeline: 2, id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', engine: 'plain',
    genre: 'Logic Puzzle', template: family, workflow: 'logic-puzzle', entry: 'game/index.html',
    domain: theme.world, knowledgeGoal: GOAL, minutes: 4, viewport: { width: 1280, height: 800 },
    look, art: { line: 'code', staging: { cases: cases
      .filter(({ id }) => ['opening-cross-top', 'opening-straight', 'transfer-cross-bottom', 'dispatch-test'].includes(id))
      .map((item) => ({ ...item, actor: 'tester' })) } },
    ...(pack && { templateStyle: { pack: pack.id, version: pack.version, status: 'preview' } }),
    onboarding: { firstAction: STEPS[0].action },
    firstlook: Object.fromEntries(LANGS.map((lang) => {
      const copy = locales[lang];
      return [lang, { about: [copy.title, copy.subtitle], goal: [copy.goal],
        firstAction: [copy['cross-top']], confirmed: [copy.confirm], nextAction: [copy['cross-bottom']] }];
    })),
    anim: { cases },
    perf: { firstFrameMark: true, actions: ['cross-top', 'cross-bottom'] },
    playtest: { maxSteps: 100 },
    i18n: { default: 'zh-CN', locales: LANGS, dir: 'game/i18n', switchKeys: ['language'], viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace: observation, actionSpace: Object.fromEntries(MOVES.map((id) => [id, {}])),
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: 2, scenarios: ['solo'], splits: {
        train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 },
      } },
      capabilities: [{ id: 'constraint-composition', description: GOAL,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'valid boards'] },
        leakCheck: 'Change the signal identity of future boards and the private RNG without modifying the current board.' }],
    },
  };
  const requirements = {
    version: 1, frozen: true,
    ruleSources: SOURCES, requirements: [
      { id: 'R1', source: 'template',
        text: 'The opening crossing lights its first probe.', check: {
          kind: 'state', seed: 1, script: ['cross-top'], expect: 'st === "playing" && s.pieces[0] === 1 && s.ok',
        } },
      { id: 'R2', source: 'template',
        text: 'Finish a three-board shift, view the result and retry.', check: { kind: 'play' } },
      { id: 'R3', source: 'template',
        text: 'Review both screen sizes and locales.', check: { kind: 'visual' } },
    ],
  };
  const levels = { version: 1, sessionMinutes: 4, beats,
    turnPressure: { turnPath: ['turn'], pressurePath: ['pressure'], checkpoints: [
      { turn: 0, intendedDifficulty: 1 }, { turn: 5, intendedDifficulty: 2 }, { turn: 13, intendedDifficulty: 4 },
    ] },
  };
  return {
    ...Object.fromEntries(['materialize.mjs', 'build-rules.mjs', 'env-card.md', 'rules/solver.mjs', 'rules/domain.js',
      'agents/informed.mjs', 'design/art.md', 'design/design.md', 'design/references.md',
      'design/wire-map-v1.md', 'game/scene.js', 'game/scene.css', 'game/shell.js'].map((file) => [file, files(file)])),
    'agents/solver.mjs': files('rules/solver.mjs'),
    'agents/policy.mjs': files('agents/policy.mjs').replace('../rules/solver.mjs', './solver.mjs'),
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json({ ...theme, locales }),
    'design/knowledge.json': json(KNOWLEDGE), 'design/levels.json': json(levels),
    'game/graybox.css': css,
    'game/index.html': files('game/index.html').replace(/data-facade="[^"]*"/, 'data-facade="' + theme.art.facade + '"')
      .replace(/data-pack="[^"]*"/, 'data-pack="' + (pack?.id || 'template-default') + '"'),
    'game/tutorial.mjs': files('game/tutorial.mjs'),
    'game/shell.css': readShared('shell.css'), 'game/tutorial.css': readShared('tutorial.css'),
    'game/ga-kernel.js': kernel, 'game/sound.js': readShared('sound.js'),
    'game/presentation.js': 'export default ' + JSON.stringify({ tutorial: { version: 1, goal: 'goal', steps: STEPS } }) + ';\n',
    'game/data/rules.json': json(config), 'game/rules.js': rules,
    'game/assets/manifest.json': json({ assets: [], provenance: [
      { source: 'Game-Anything template', files: ['game/scene.js', 'game/scene.css'], use: 'Original code-drawn workbench and scenery' },
      { source: 'Game-Anything shared template', files: ['game/ga-kernel.js', 'game/shell.css', 'game/sound.js', 'game/tutorial.mjs'],
        use: 'In-repository runtime, control shell, synthesized audio and tutorial' },
      { source: 'Game-Anything style catalogue', files: ['game/graybox.css'], use: pack ? pack.id + ' preview tokens and component rules' : 'Template tokens' },
    ] }),
    ...Object.fromEntries(LANGS.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}
