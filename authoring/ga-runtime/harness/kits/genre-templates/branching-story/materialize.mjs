import { runTemplateBuildCommand } from '../registry.mjs';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { compileRules } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const langs = ['zh-CN', 'en'];
const stat = (type) => ({ type });
const enumOf = (...values) => ({ enum: values });
const observationSpace = {
  type: 'object',
  properties: {
    ...Object.fromEntries('index time reach target trust rush'.split(' ').map((id) => [id, stat('integer')])),
    ...Object.fromEntries('edited credit open commercial permission proofed volunteer reserved delivered standby'.split(' ')
      .map((id) => [id, stat('boolean')])),
    material: enumOf('none', 'feature', 'alternate', 'house'),
    promise: enumOf('none', 'creator', 'editor'),
    room: enumOf('none', 'side-room', 'front-desk'),
    restriction: enumOf('ND', 'SA', 'NC'),
  },
};
const goal = 'Carry a promise from intake through publication, balancing permissions, credit, audience and the deadline.';
const capabilities = [{
  id: 'commitment-conditioned-release',
  description: goal,
  eval: { split: 'heldout', scenario: 'solo', metrics: ['success', 'audience', 'minutes'] },
  leakCheck: 'Change the unrevealed creator schedule, travel delay and RNG while preserving the current desk and actions.',
}];
const read = (file) => readFileSync(path.join(here, file), 'utf8');
const readJSON = (file) => JSON.parse(read(file));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const localSpec = 'design/domain-protocol.md';
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const nonempty = (text) => typeof text === 'string' && text.trim();
const section = { ND: 'Section 2(a)(1)(B)', SA: 'Section 3(b)', NC: 'Section 2(a)(1)' };
const topics = {
  ND: ['Sharing a substantive adaptation requires permission beyond the NoDerivatives public grant.',
    'An unchanged print and a redrawn montage of the same credited image receive different verdicts without a separate release.'],
  SA: ['An adapted work must share the applicable ShareAlike terms, unless the rights holder separately clears the use.',
    'Identical credited remixes differ when the adapter selects BY-SA versus reserving exclusive rights, absent a separate release.'],
  NC: ['The NonCommercial grant covers the free nonprofit screening. For-profit ticket sales need separate permission.',
    'With the same credited reel and no separate permission, the free nonprofit show clears and the for-profit show does not.'],
};

function packageMetadata(config, theme, options, locales, pack) {
  const [statement, verification] = topics[config.restriction];
  const licence = theme.licence.toLowerCase();
  const sources = [
    { id: 'primary-licence', publisher: 'Creative Commons', version: '4.0 International',
      url: `https://creativecommons.org/licenses/${licence}/4.0/legalcode.en`,
      summary: 'Declared public grant and conditions for the feature.', scope: 'public' },
    { id: 'alternate-licence', publisher: 'Creative Commons', version: '4.0 International',
      url: 'https://creativecommons.org/licenses/by/4.0/legalcode.en',
      summary: 'Declared attribution requirement for the alternate.', scope: 'public' },
    { id: 'house-protocol', publisher: 'Game-Anything template authors', version: '1.0',
      file: localSpec, summary: 'Fictional dispatch procedure, relationships and short-run pacing.', scope: 'public' },
  ];
  const rules = [
    { id: 'K1', kind: 'skill', statement, sourceId: 'primary-licence', section: section[config.restriction],
      boundary: 'simplified', boundaryNote: theme.accuracy, verification, dependsOn: [] },
    { id: 'K2', kind: 'skill', statement: 'Carry supplied credit information into the public release.',
      sourceId: 'primary-licence', section: 'Section 3(a)(1)',
      boundary: 'simplified', boundaryNote: 'A single intact credit block covers all applicable information supplied with the fictional work. The separate release also requires that credit.',
      verification: 'With permission cleared and identical delivery, dropping the credit in the release step blocks a hard-tier edition.', dependsOn: [] },
    { id: 'K3', kind: 'fact', statement: 'The creator waits only for a promised viewing and enough follow-through.',
      sourceId: 'house-protocol', section: 'Relationships and the side room', boundary: 'fictionalised',
      boundaryNote: 'The author sets the schedule and trust units.',
      verification: 'With seed and follow-through fixed, changing the first promise can open the side room instead of the dispatch desk.', dependsOn: [] },
  ];
  const prefix = ['open', 'read', 'left', 'right', 'left', 'left', 'left'];
  const toRelease = [...prefix, config.restriction === 'ND' ? 'left' : 'right', 'left', 'left', 'left', 'left', 'right', 'right'];
  const animCase = (id, prefix, action) => ({ id, seed: 1, prefix, action });
  const toSwitch = ['open', 'read', 'right', 'right', 'left', 'left', 'right',
    'left', 'left', 'left', 'left', 'right', 'right', 'right',
    'left', 'right', 'right', 'right', 'left', 'right'];
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', pipeline: 2,
    genre: 'Branching story', engine: 'plain', entry: 'game/index.html', workflow: 'branching-story',
    template: 'branching-story', domain: theme.world, knowledgeGoal: goal, minutes: 3,
    viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, palette: Object.values(pack.tokens.palette),
      stylisation: pack.description.en, camera: 'Frontal cutaway over a production desk, faces and work in the same shot', conceit: theme.world },
    art: { line: 'code', staging: { cases: [
      { ...animCase('take-envelope', [], 'open'), actor: 'creator' },
      { ...animCase('work-the-proof', prefix, 'left'), actor: 'creator' },
      { ...animCase('release-with-credit', toSwitch, 'left'), actor: 'editor' },
      { ...animCase('reject-missing-credit', toSwitch, 'right'), actor: 'editor' },
    ] } }, style: { pack: pack.id },
    onboarding: { firstAction: 'open' },
    firstlook: Object.fromEntries(langs.map((lang) => {
      const C = locales[lang];
      return [lang, { about: [C.title, C.subtitle], goal: [C.goal], firstAction: [C.first, C.beats.packet.left],
        confirmed: [C.confirm], nextAction: [C.next, C.beats.license.left] }];
    })),
    i18n: { default: 'zh-CN', locales: langs, dir: 'game/i18n', switchKeys: ['language'],
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    anim: { cases: [
      animCase('intake-open', [], 'open'), animCase('intake-read', ['open'], 'read'),
      animCase('intake-promise-creator', ['open', 'read'], 'left'), animCase('intake-promise-editor', ['open', 'read'], 'right'),
      animCase('proof-original', prefix, 'left'), animCase('proof-adapt', prefix, 'right'),
      animCase('release-current', toRelease, 'left'), animCase('release-house', toRelease.map((id, i) => i === 2 ? 'right' : id), 'right'),
    ] },
    baselines: { informed: 'agents/informed.mjs' },
    env: { version: 1, observationSpace, actionSpace: { open: {}, read: {}, left: {}, right: {}, wait: {} },
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities },
  };
  const requirements = { version: 1, frozen: true, ruleSources: sources, requirements: [
    { id: 'R1', source: 'template',
      text: 'Opening the prompted object advances to the rights slip.', check: {
        kind: 'state', seed: 1, script: ['open'], expect: 'st === "playing" && s.index === 1 && s.reach === 1',
      } },
    { id: 'R2', source: 'template',
      text: 'A promise can open a different room and offer a separate release.', check: {
        kind: 'state', seed: 1, script: [...toRelease.slice(0, 12)],
        expect: 'st === "playing" && s.room === "side-room" && s.promise === "creator"',
      } },
    { id: 'R3', source: 'template',
      text: 'Reach a result and retry on desktop and phone.', check: { kind: 'play' } },
  ] };
  const beats = ['intake', 'proof', 'release'].map((id, i) => ({
    id, kind: ['teach', 'practise', 'climax'][i], intendedDifficulty: [1, 3, 5][i], minutes: 1,
    newConcepts: [['Public licence', 'Witnessed promise'], ['Proof and applicable credit'], []][i],
    rules: [['K1', 'K3'], ['K1', 'K2', 'K3'], ['K1', 'K2', 'K3']][i], goal,
  }));
  const levels = { version: 1, sessionMinutes: 3, beats,
    turnPressure: { turnPath: ['index'], pressurePath: ['pressure'],
      checkpoints: [0, 7, 14].map((turn, i) => ({ turn, intendedDifficulty: beats[i].intendedDifficulty })) } };
  return { manifest, requirements, knowledge: { version: 1, rules }, levels };
}

export function branchingStoryFiles(config, theme, options = {}) {
  if (!slug.test(theme.id) || !slug.test(theme.pack) || !nonempty(theme.world)) {
    throw new Error('Choose a theme ID, style pack slug and domain');
  }
  const graph = readJSON('design/branch-graph.json');
  const authoredBeats = graph.nodes.filter((node) => !node.terminal).map(({ id }) => id);
  for (const lang of langs) {
    const table = theme.locales?.[lang];
    if (!table || !['title', 'subtitle', 'goal', 'licence', 'first', 'next', 'feature', 'alternate', 'house', 'reasonRights']
      .every((key) => nonempty(table[key])) ||
      !['names', 'life'].every((key) => Array.isArray(table[key]) && table[key].length === 3 && table[key].every(nonempty)) ||
      !authoredBeats.every((id) => ['cue', 'left', 'right'].every((key) => nonempty(table.beats?.[id]?.[key])))) {
      throw new Error('The theme needs complete opening, cast, beat and result text for ' + lang);
    }
  }
  const pack = JSON.parse(readFileSync(path.join(repo, 'harness/kits/style-packs', theme.pack, 'pack.json'), 'utf8'));
  if (!['2d', '2.5d'].includes(pack.dimension)) throw new Error('Choose a 2D or 2.5D style pack');
  if (!['press', 'radio', 'cinema'].includes(theme.art?.room) ||
      theme.licence !== 'BY-' + config.restriction || !theme.accuracy?.trim()) {
    throw new Error('Choose an illustrated room and matching licence in the theme and rules');
  }
  const common = readJSON('copy.json');
  const locales = Object.fromEntries(langs.map((lang) => [lang, { ...common[lang], ...theme.locales[lang] }]));
  if (options.title) locales.en.title = options.title;
  if (options.titleZh) locales['zh-CN'].title = options.titleZh;
  const { manifest, requirements, knowledge, levels } = packageMetadata(config, theme, options, locales, pack);
  const pinned = pinnedStyleFiles(repo, { ...pack, review: undefined });
  const domain = read('rules/domain.js');
  const configSource = json(config);
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: 'open', prompt: 'first', confirm: 'confirm' },
    { action: 'read', prompt: 'next', confirm: 'openingDone' },
  ] };
  return {
    ...pinned.files,
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json(theme),
    'design/levels.json': json(levels), 'design/knowledge.json': json(knowledge),
    'game/data/rules.json': configSource, 'game/data/domain.source.txt': domain, 'game/rules.js': compileRules(config, domain),
    'game/presentation.js': 'export default ' + json({ tutorial, art: theme.art }),
    'game/assets/manifest.json': json({ assets: pinned.assets }),
    ...Object.fromEntries(langs.map((lang) => [`game/i18n/${lang}.json`, json(locales[lang])])),
    ...Object.fromEntries([
      'build-rules.mjs', 'env-card.md', localSpec, 'design/branches.md', 'design/branch-graph.json', 'design/art.md',
      'agents/informed.mjs', 'agents/policy.mjs',
      ...['index.html', 'ga-kernel.js', 'shell.js', 'scene.js', 'draw.js', 'sound.js', 'shell.css', 'scene.css',
        'tutorial.css', 'tutorial.mjs'].map((file) => 'game/' + file),
    ].map((file) => [file, read(file)])),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [name, output] = process.argv.slice(2);
  if (!slug.test(name ?? '') || !output) {
    throw new Error('Usage: node harness/kits/genre-templates/branching-story/materialize.mjs <theme> <new-directory|--sync-default|--check-default>');
  }
  if (['--sync-default', '--check-default'].includes(output)) {
    runTemplateBuildCommand('branching-story', output);
  } else {
    const theme = readJSON(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
    const files = branchingStoryFiles(readJSON('rules/' + name + '.json'), theme);
    const target = path.resolve(output);
    if (existsSync(target)) throw new Error(target + ' already exists');
    mkdirSync(path.dirname(target), { recursive: true });
    const staging = mkdtempSync(path.join(path.dirname(target), '.ga-story-'));
    try {
      for (const [file, body] of Object.entries(files)) {
        const destination = path.join(staging, file);
        mkdirSync(path.dirname(destination), { recursive: true });
        writeFileSync(destination, body);
      }
      publishDirectory(staging, target);
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
    console.log(target);
  }
}
