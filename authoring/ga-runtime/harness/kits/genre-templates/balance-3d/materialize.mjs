import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pinnedStyleFiles } from './pinned-style.mjs';

const integer = { type: 'integer' };
const object = (properties) => ({ type: 'object', properties });
const ints = (names) => Object.fromEntries(names.split(' ').map((key) => [key, integer]));
const counters = 'round good bad target';
const statics = Object.freeze({
  'balance-3d': {
    genre: 'Torque balancing (3D lever balance)',
    workflow: 'system-sandbox',
    dimension: '3d',
    camera: 'Orthographic cutaway over a freestanding beam and its loading deck.',
    actions: ['socket-1', 'socket-2', 'socket-3'],
    keys: { '1': 'socket-1', '2': 'socket-2', '3': 'socket-3' },
    goal: 'Balance opposing torques by reading both the mass and its distance from the pivot.',
    capability: 'torque-balancing',
    misconception: 'Compare masses alone when deciding where to place a counterweight.',
    observationSpace: object({ ...ints(counters + ' tolerance counter'), load: { type: 'array', maxItems: 2, items: object(ints('mass arm')) } }),
    source: 'https://openstax.org/books/college-physics-2e/pages/9-2-the-second-condition-for-equilibrium',
    verification: 'At the same counterweight mass, the seed-1 opening needs the 2 m socket. The second load doubles its torque and needs 4 m.',
    boundary: 'Only gravity acts on a symmetric beam. Support force acts through the pivot. The tolerance models a level indicator in mass-distance units with gravity factored out.',
  },
  'conveyor-action': {
    genre: 'Conveyor sorting (realtime threshold sort)',
    workflow: 'timing-arcade',
    dimension: '2d',
    camera: 'Overhead orchard sorter with a moving belt, a mechanical gate and three receiving bins.',
    actions: ['bin-1', 'bin-2', 'bin-3'],
    keys: { '1': 'bin-1', '2': 'bin-2', '3': 'bin-3' },
    goal: 'Sort apples by diameter and give the diverter time to settle before each apple arrives.',
    capability: 'timed-size-sorting',
    misconception: 'Choose a bin for a different diameter or let the wrong gate stay in place as the fruit crosses.',
    observationSpace: object(ints(counters + ' size remaining travel command gate settle warmup')),
    source: 'https://www.ams.usda.gov/sites/default/files/media/Apples_for_Processing_Inspection_Instructions%5B1%5D.pdf#page=10',
    verification: 'The same fruit resolves differently when the active gate does not match the bin interval at the split. The lower boundary of each interval is inclusive.',
    boundary: 'A simulated sorter uses three local bin sizes and discrete gate travel. The linked agricultural source verifies sizing by measured diameter and threshold comparisons. Commercial grade criteria and tolerances are outside the model.',
  },
});
export const actionTemplates = Object.freeze(Object.keys(statics));
// Domain wording a theme may replace. Actions, spaces and the capability tag stay fixed for RL parity.
const themeKnowledge = ['goal', 'misconception', 'source', 'verification', 'boundary', 'camera'];

const familyDir = new URL('.', import.meta.url);
const languages = ['zh-CN', 'en'];
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const read = (location) => readFileSync(location, 'utf8');
const safeNumber = (n) => Number.isSafeInteger(n) && n > 0;
const text = (value) => typeof value === 'string' && value.trim();
const three = (values, accept) => Array.isArray(values) && values.length === 3 && values.every(accept);
const ascending = (a) => a.every((n, i) => i === 0 || n > a[i - 1]);

function validate(cfg, theme, def, pack, threeDimensional) {
  const dataReady = safeNumber(cfg.rounds) && cfg.rounds >= 9 && cfg.rounds <= 30 &&
    [0, 1, 2].includes(cfg.browserTier) && three(cfg.targets, (value) => safeNumber(value) && value <= cfg.rounds) &&
    ascending(cfg.targets) && Array.isArray(cfg.opening) && cfg.opening.length === 2;
  if (!dataReady) throw new Error('Rules need 9–30 rounds, two opening jobs and three ascending reachable targets');
  if (!pack || pack.dimension !== def.dimension) throw new Error('Pick a ' + def.dimension + ' style pack for this template');
  const colorKeys = threeDimensional ? ['crown', 'roof', 'rail', 'load', 'counter'] : ['fruit', 'highlight', 'belt'];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id) || !text(theme.domain) ||
      !colorKeys.every((key) => typeof theme.art?.[key] === 'string' && /^#[0-9a-f]{6}$/i.test(theme.art[key]))) {
    throw new Error('The theme needs a slug, a domain and a hex color for each world-art slot');
  }
  for (const lang of languages) {
    const copy = theme.locales?.[lang];
    const names = ['title', 'subtitle', 'goal', 'score', 'switchLanguage', 'pause', 'resume', 'restart', 'sound', 'mute',
      'won', 'lost', 'wonReason', 'lostReason', 'finalScore', ...(threeDimensional
        ? ['load', 'counter', 'margin', 'balanced', 'heavyLoad', 'heavyCounter', 'passed']
        : ['size', 'cutLow', 'cutMid', 'cutHigh', 'firstSorted', 'sorted', 'missed', 'wrongBin', 'lateSwitch', 'gateLocked', 'gateMoving', 'gateReady'])];
    if (!copy || !names.every((key) => text(copy[key])) || ![...def.actions, 'wait'].every((key) => text(copy.controls?.[key])) ||
        !Array.isArray(copy.prompts) || copy.prompts.length !== 2 || !copy.prompts.every(text) ||
        !['about', 'goal', 'firstAction', 'confirmed', 'nextAction'].every((field) => {
          const phrases = theme.firstlook?.[lang]?.[field];
          return Array.isArray(phrases) && phrases.length > 0 && phrases.length <= 8 && phrases.every(text);
        })) throw new Error('Missing localized game copy or first-look answer key for ' + lang);
  }
  if (threeDimensional) {
    const torque = (job) => job.load.reduce((sum, { mass, arm }) => sum + mass * arm, 0);
    if (!three(cfg.arms, (n) => safeNumber(n) && n % 2 === 0) || !ascending(cfg.arms) || cfg.arms[2] > 6 ||
        !Array.isArray(cfg.masses) || !cfg.masses.length || !cfg.masses.every((n) => safeNumber(n) && n >= 2 && n <= 16) ||
        !three(cfg.tolerances, (row) => three(row, (n) => Number.isInteger(n) && n >= 0)) ||
        !cfg.opening.every((job, i) => safeNumber(job?.counter) && Array.isArray(job.load) && job.load.length > 0 && job.load.length <= 2 &&
          job.load.every(({ mass, arm }) => safeNumber(mass) && safeNumber(arm) && arm <= 6) &&
          torque(job) === job.counter * cfg.arms[i])) throw new Error('Balance data needs compatible loads, arms and tolerances');
  } else {
    const positive = (n) => safeNumber(n) && n <= 20;
    if (!(safeNumber(cfg.tickMs) && cfg.tickMs >= 250 && cfg.tickMs <= 2000) || !positive(cfg.settle) || !positive(cfg.launchTicks) ||
        !three(cfg.travel, (times) => Array.isArray(times) && times.length === 2 && times.every((n) => positive(n) && n > cfg.settle)) ||
        !Array.isArray(cfg.cuts) || cfg.cuts.length !== 2 || !cfg.cuts.every(safeNumber) || !ascending(cfg.cuts) ||
        !Array.isArray(cfg.sizes) || cfg.sizes.length < 3 || !cfg.sizes.every(safeNumber) ||
        cfg.opening.some((size, i) => !safeNumber(size) || cfg.cuts.filter((cut) => size >= cut).length !== i)) {
      throw new Error('Sorter needs ascending cuts, viable travel and settle timings, and one small then one medium opening apple');
    }
  }
}

// Theme art lives in <template>/art/<theme>/ with a provenance.json holding each prompt.
function themeArt(root, name) {
  const dir = path.join(root, 'art', name);
  if (!existsSync(dir)) return [];
  const provenance = JSON.parse(readFileSync(path.join(dir, 'provenance.json'), 'utf8'));
  return readdirSync(dir).filter((file) => file !== 'provenance.json').sort().map((file) => {
    const bytes = readFileSync(path.join(dir, file));
    const record = provenance[file];
    if (!record) throw new Error('Theme art needs provenance for ' + name + '/' + file);
    const anchor = Object.keys(provenance).find((key) => provenance[key].anchor);
    return { file, bytes, entry: {
      path: 'art/' + file, kind: file.startsWith('cast') ? 'sprite' : 'background',
      ...(record.anchor ? { anchor: true } : { derivedFrom: 'art/' + anchor }),
      source: { kind: 'generated', provider: record.provider, tool: record.tool, prompt: record.prompt,
        processing: record.processing, license: 'own', sha256: createHash('sha256').update(bytes).digest('hex') },
    } };
  });
}

export function actionFiles(family, root, config, theme, options, style, dependencies) {
  // A theme may bring its own domain knowledge; the rule kernel, actions and spaces stay the template's.
  const knowledge = Object.entries(theme.knowledge ?? {}).filter(([key]) => themeKnowledge.includes(key));
  const def = { ...statics[family], ...Object.fromEntries(knowledge) };
  const threeDimensional = family === 'balance-3d';
  const { pack, look } = style(theme, { ...def, title: def.genre });
  validate(config, theme, def, pack, threeDimensional);
  const { compile, readShared, repo } = dependencies;
  const readSource = (file) => read(path.join(root, file));
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...theme.locales[lang] }]));
  const generated = themeArt(root, theme.id);
  const stylePack = pinnedStyleFiles(repo, pack);
  if (options.title) locales.en.title = options.title;
  if (options.titleZh) locales['zh-CN'].title = options.titleZh;
  const target = config.targets[config.browserTier];
  const expand = (s) => s.replaceAll('{target}', target).replaceAll('{rounds}', config.rounds);
  for (const table of Object.values(locales)) {
    table.goal = expand(table.goal);
    if (threeDimensional) {
      table.controls = { ...table.controls };
      for (const [i, distance] of config.arms.entries()) {
        const id = 'socket-' + (i + 1);
        table.controls[id] = table.controls[id].replaceAll('{distance}', distance);
      }
      table.prompts = table.prompts.map((prompt, i) => prompt.replaceAll('{distance}', config.arms[i]));
    }
  }
  const firstlook = Object.fromEntries(languages.map((lang) => {
    const key = theme.firstlook[lang];
    const about = [locales[lang].title, ...key.about.filter((text) => text !== locales[lang].title)].slice(0, 8);
    const output = { ...key, about, goal: key.goal.map(expand), confirmed: key.confirmed.map(expand) };
    if (threeDimensional) {
      output.firstAction = key.firstAction.map((text) => text.replaceAll('2', config.arms[0]));
      output.nextAction = key.nextAction.map((text) => text.replaceAll('4', config.arms[1]));
    }
    const observedPrompt = (answers, prompt) => [...new Set([prompt, ...answers])].slice(0, 8);
    output.firstAction = observedPrompt(output.firstAction, locales[lang].prompts[0]);
    output.nextAction = observedPrompt(output.nextAction, locales[lang].prompts[1]);
    return [lang, output];
  }));
  const manifest = {
    id: options.id ?? theme.id, title: locales.en.title, version: '0.1.0', pipeline: 2,
    genre: def.genre, engine: threeDimensional ? '3d' : 'realtime', entry: 'game/index.html', workflow: def.workflow,
    domain: theme.domain, knowledgeGoal: def.goal, minutes: 1,
    viewport: { width: 1280, height: 800 },
    catalogue: {
      setting: theme.domain.replaceAll(' ', '-'), era: 'contemporary', coreVerb: threeDimensional ? 'balance' : 'sort',
      ...(threeDimensional ? { layout: 'orthographic-weigh-yard' } : { layout: 'overhead-belt-and-fork' }),
      paletteFamily: pack.id,
    },
    look: { ...look, camera: def.camera, conceit: theme.domain }, art: { line: generated.length ? 'gen' : 'open' },
    style: { pack: pack.id },
    anim: { cases: def.actions.map((action) => ({ id: 'opening-' + action, seed: 1, prefix: [], action })) },
    onboarding: { firstAction: def.actions[0] }, firstlook,
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace: def.observationSpace,
      actionSpace: Object.fromEntries([...def.actions, 'wait'].map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: config.browserTier, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 }, showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: def.capability, description: def.goal,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['success', 'score'] },
        leakCheck: 'Mutate future arrivals and the private generator while preserving the current work and legal actions.' }],
    },
  };
  const skill = { id: 'K1', kind: 'skill', statement: def.goal, misconception: def.misconception,
    source: def.source, accuracy: 'simplified', boundary: 'simplified', boundaryNote: def.boundary,
    verification: def.verification, dependsOn: [] };
  const phases = ['opening', 'shift', 'handover'];
  const beats = phases.map((id, i) => ({
    id, kind: ['teach', 'practise', 'climax'][i], intendedDifficulty: [1, 2, 4][i],
    newConcepts: i ? [] : [skill.statement], rules: ['K1'], goal: def.goal,
  }));
  const marks = threeDimensional ? [0, Math.ceil(config.rounds / 3), Math.ceil(config.rounds * 2 / 3)]
    : [0, 2, Math.ceil(config.rounds / 2)];
  const levels = {
    version: 1, beats, sessionMinutes: 1,
    turnPressure: { turnPath: [threeDimensional ? 'turn' : 'round'], pressurePath: ['pressure'],
      checkpoints: marks.map((turn, i) => ({ turn, intendedDifficulty: beats[i].intendedDifficulty })) },
  };
  const requirements = { version: 1, frozen: true, requirements: [
    { id: 'R1', source: 'template', text: 'The named first action succeeds on seed 1.',
      check: { kind: 'state', seed: 1, script: [def.actions[0]], expect: 'st === "playing" && s.turn === 1 && s.good === 1' } },
  ] };
  const environment = readShared('environment.js');
  const domain = readSource('rules/domain.js');
  const assets = {};
  const assetLedger = { assets: [...stylePack.assets, ...generated.map(({ file, entry }) => entry)] };
  for (const { file, bytes } of generated) assets['game/assets/art/' + file] = bytes;
  if (threeDimensional) {
    const engineDir = path.join(repo, 'harness/kits/engine-templates/3d/game/assets/three');
    for (const name of ['three.module.js', 'three.core.js']) {
      assets['game/assets/three/' + name] = read(path.join(engineDir, name));
    }
    assets['game/THIRD-PARTY-NOTICES.md'] = read(path.join(engineDir, '../../THIRD-PARTY-NOTICES.md'));
    const version = 'r187';
    const source = { kind: 'reuse', author: 'three.js authors', license: 'MIT',
      url: 'https://github.com/mrdoob/three.js/releases/tag/' + version };
    assetLedger.assets.push(...['three.module.js', 'three.core.js'].map((name) => ({
      path: 'three/' + name, kind: 'reference', source,
    })));
    assetLedger.reuse = ['three.module.js', 'three.core.js'].map((name) => ({
      path: 'assets/three/' + name, licenseFile: 'THIRD-PARTY-NOTICES.md', version, source,
    }));
  }
  const html = readShared('index.html')
    .replace('<link rel="stylesheet" href="graybox.css" data-ga-graybox>', '<link rel="stylesheet" href="style-pack/entry.css" data-ga-style>')
    .replace('  <link rel="stylesheet" href="shell.css">\n', '')
    .replace('tutorial.css', 'fixture.css')
    .replace('<p class="goal"', '<p class="subtitle" data-ga-copy="subtitle"></p>\n      <p class="goal"')
    .replace('shell.js', 'runtime.js');
  return {
    ...assets, ...stylePack.files,
    'ga.json': json(manifest), 'requirements.json': json(requirements), 'theme.json': json(theme),
    'design/levels.json': json(levels), 'design/knowledge.json': json({ version: 1, rules: [skill] }),
    'design/references.md': readSource('references.md'),
    'env-card.md': '# ' + manifest.title + '\n\n' + def.goal + '\n\nThe table in game/data/rules.json controls quotas and pressure. ' +
      'The observation exposes the current encounter and the tool state. Future encounters and RNG stay private. ' +
      'The terminal score is the number of successful jobs. Compare informed with random using ga arena on the held-out split.\n',
    'build-rules.mjs': readShared('build-rules.mjs'),
    'game/index.html': html, 'game/assets/manifest.json': json(assetLedger),
    'game/scene.css': readSource('game/scene.css'),
    'game/fixture.css': read(new URL('game/fixture.css', familyDir)),
    'game/runtime.js': read(new URL('game/runtime.js', familyDir)),
    'game/scene.js': readSource('game/scene.js'),
    'game/presentation.js': 'export default ' + json({ opening: def.actions.slice(0, 2), keys: { ...def.keys, ' ': 'wait' } }),
    'game/art-settings.js': 'export default ' + json({ art: theme.art }),
    'game/ga-kernel.js': readShared('ga-kernel.js'), 'game/sound.js': readShared('sound.js'),
    ...(!threeDimensional && { 'game/draw.js': readShared('draw.js') }),
    'game/rules.js': compile(config, environment, domain),
    'game/data/rules.json': json(config), 'game/data/environment.source.txt': environment, 'game/data/domain.source.txt': domain,
    'agents/informed.mjs': readSource('informed.mjs'),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}
