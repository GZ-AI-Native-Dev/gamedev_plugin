import { runTemplateBuildCommand } from '../registry.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedStyleFiles } from '../balance-3d/pinned-style.mjs';
import { buildRules, grounds, phases } from './build-rules.mjs';
import { publishDirectory } from '../_shared/publish-dir.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../../..', import.meta.url));
const read = (name) => readFileSync(path.join(here, name), 'utf8');
const shared = (name) => read('../_shared/' + name);
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const parse = (name) => JSON.parse(read(name));
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const languages = ['zh-CN', 'en'];
const actions = ['arm', 'wait', 'pass', ...grounds];
const str = { type: 'string' };
const int = { type: 'integer' };
const enumeration = (ids) => ({ enum: ids });
const object = (properties) => ({ type: 'object', properties });
const array = (items, maxItems) => ({ type: 'array', items, maxItems });
const goal = 'Compare incoming statements with a signed record, intervene on the right ground in time, and let matching statements stand.';

function validateTheme(theme, config, pack) {
  if (typeof theme.id !== 'string' || !idPattern.test(theme.id) || !theme.world?.trim() || !theme.domain?.trim() || !['2d', '2.5d'].includes(pack.dimension) ||
      !['press', 'rail', 'vault'].includes(theme.art?.machine) || theme.art.symbols?.length !== grounds.length ||
      !theme.art.symbols.every((symbol) => typeof symbol === 'string' && symbol.trim())) throw new Error('Invalid courtroom reaction theme');
  const strings = ['title', 'room', 'speaker', 'sheet', 'wire', 'subject', 'hold', 'sent', 'stalled', 'lost', 'stopped', 'goal'];
  for (const lang of languages) {
    const copy = theme.locales?.[lang];
    if (!copy || !strings.every((key) => copy[key]?.trim()) || !copy.goal.includes('{target}') ||
        !grounds.every((key) => copy.fields?.[key]?.trim() && copy.grounds?.[key]?.trim()) ||
        !phases.every((phase) => copy.acts?.[phase]?.trim()) ||
        !config.scenarios.every(({ id }) => copy.scenarios?.[id]?.trim())) throw new Error('Incomplete courtroom reaction locale: ' + lang);
  }
}

function requirementFiles(manifest, config) {
  const checks = [
    { id: 'R1', source: 'template',
      text: 'Clear the matching call, then interrupt the second packet on its contradictory field.',
      check: { kind: 'state', seed: 1, script: ['pass', 'pass', 'pass', 'leading'],
        expect: 'st === "playing" && s.calls.map((call) => call.kind).join() === "passed,sustained" && s.jury === 25' } },
    { id: 'R2', source: 'domain', text: 'A correct ground expires after the decision window. The call enters the workflow and costs trust.',
      check: { kind: 'state', seed: 1, script: ['pass', 'pass', 'pass', 'wait', 'wait'],
        expect: 'st === "playing" && s.calls.at(-1).kind === "missed" && s.jury === 15' } },
    { id: 'R3', source: 'template',
      text: 'A correct objection adds four trust and preserves warning capacity.',
      check: { kind: 'state', seed: 1, script: ['pass', 'pass', 'pass', 'leading'],
        expect: 's.reward === 4 && s.patience === 5' } },
  ];
  return { version: 1, frozen: true, requirements: checks,
    ruleSources: [{ id: 'dispatch-spec', publisher: manifest.title, file: 'game/data/rules.json', version: String(config.version),
      summary: 'Authored dispatch procedure. Fields, comparators, ranges, claims and thresholds are defined per scenario.',
      scope: 'public' }] };
}

function knowledgeMap(theme, config) {
  const rules = grounds.map((id, i) => {
    const label = theme.locales.en.grounds[id];
    const { test } = config.fields[id];
    const predicates = {
      exact: 'must match the signed record exactly',
      within: 'must fall within the inclusive tolerance on the signed record',
      minimum: 'must meet or exceed the minimum on the signed record',
      maximum: 'must stay at or below the maximum on the signed record',
    };
    return {
      id: 'K' + (i + 1), kind: 'fact', statement: label + ' on the incoming call ' + predicates[test] + '.',
      misconception: 'Let this field through when it contradicts the signed record, or stop a matching call on this ground.',
      sourceId: 'dispatch-spec', section: 'fields.' + id, boundary: 'exact', dependsOn: [],
      boundaryNote: 'Applies to this fictional dispatch procedure and the current signed record.',
      verification: 'Use the legal ground after the conflicting field is heard. Check inclusive numeric edges where the field is numeric.',
    };
  });
  const processRules = [
    { id: 'K8', kind: 'skill', section: 'scenarios[].acts[].turns and fields',
      statement: 'Stop a contradictory call on its conflicting field and send matching calls through.',
      misconception: 'Interrupt a clean call, pick a different field, or clear a call with a known contradiction.',
      verification: 'Seed 1, first four actions pass/pass/pass/leading. The cleared packet adds one trust and the sustained hold adds four.' },
    { id: 'K9', kind: 'fact', section: 'browserTier and scenarios[].acts',
      statement: 'Interruptions depend on the spoken prefix. A silent decision ends in release when its clock expires.',
      misconception: 'Call a contradiction before that part of the claim is spoken, or wait until the release fires.',
      verification: 'Test the advanced first-clause boundary and the standard 3.5-second timeout.' },
    { id: 'K10', kind: 'fact', section: 'scenarios[].acts[].turns[].record and readRecord',
      statement: 'Correcting the archived reference retains the full record, which adds three points at the closing review.',
      misconception: 'Let the wrong reference into the archive and expect an intact record.',
      verification: 'Fork before the archive decision and compare the reward at the final clean call.' },
  ];
  rules.push(...processRules.map((rule) => ({ ...rule, sourceId: 'dispatch-spec',
    boundary: 'exact', dependsOn: rule.id === 'K8' ? [] : ['K8'] })));
  return { version: 1, goal, player: 'A new player acting as the duty clerk during a live handoff.', rules };
}

function styleReferences(pack) {
  const sample = read('../../style-packs/' + pack.id + '/scene.mjs');
  if (!sample.trim()) throw new Error('Missing repository style specimen');
  const trait = { 'ink-and-paper': 'Flat pools of light, dark outlines and large unprinted surfaces.',
    'bold-comic': 'Halftone in broad shadow bands, dark contours and a diagonal line of action.',
    'monochrome-dither': 'Stable screen-space dither, dark field and isolated light silhouettes.' }[pack.id] ?? pack.render.recipe;
  return '# Style study\n\nRepository style specimen: `harness/kits/style-packs/' + pack.id + '/scene.mjs`. ' + trait +
    '\n\nThe template paints its own machinery and markings with the pack palette. Review the sample scene beside the opening, a ruling and an ending.\n';
}

export function courtroomFiles(name = 'default', options = {}) {
  if (!idPattern.test(name)) throw new Error('Theme must be a lowercase slug');
  const theme = parse(name === 'default' ? 'theme.json' : 'themes/' + name + '/theme.json');
  const config = parse('rules/' + name + '.json');
  if (options.style !== undefined) theme.pack = options.style;
  if (typeof theme.pack !== 'string' || !idPattern.test(theme.pack)) throw new Error('Style must be a pack slug');
  const pack = parse('../../style-packs/' + theme.pack + '/pack.json');
  validateTheme(theme, config, pack);
  const id = options.id ?? theme.id;
  if (typeof id !== 'string' || !idPattern.test(id) || [options.title, options.titleZh].some((title) => title !== undefined &&
       (typeof title !== 'string' || !title.trim()))) throw new Error('Invalid game ID or title');
  if (options.title) theme.locales.en.title = options.title;
  if (options.titleZh) theme.locales['zh-CN'].title = options.titleZh;
  const copy = parse('game/copy.json');
  const locales = Object.fromEntries(languages.map((lang) => [lang, { ...copy[lang], ...theme.locales[lang] }]));
  const authored = read('rules/domain.js');
  const rules = buildRules(config, authored);
  const kernel = shared('ga-kernel.js');
  const style = pinnedStyleFiles(repo, pack);
  const scenarioIds = config.scenarios.map(({ id }) => id);
  const observationSpace = object({
    taskId: enumeration(scenarioIds), act: enumeration([...phases, 'end']),
    examination: enumeration(['direct', 'cross', 'none']), phase: enumeration(['ask', 'decide', 'armedWait', 'end']),
    question: str,
    checks: array(object({ id: enumeration(grounds), test: enumeration(['exact', 'within', 'minimum', 'maximum']),
      expected: str, tolerance: int }), 3),
    claims: array(object({ id: enumeration(grounds), value: str }), 3),
    actionMask: { ...array({ type: 'boolean' }, actions.length), minItems: actions.length },
    practice: { type: 'boolean' }, secondsLeft: { type: 'number', minimum: 0, maximum: 5 },
    jury: int, patience: int, record: enumeration(['none', 'full', 'crop']),
  });
  const firstlook = Object.fromEntries(languages.map((lang) => {
    const t = locales[lang];
    return [lang, {
      about: [t.title, t.room, t.openHelp], goal: [t.goal.replace('{target}', config.scenarios[0].thresholds.acquit)],
      firstAction: [t.pickUp, t.first], confirmed: [t.confirm, t.onAir], nextAction: [t.hearRest, t.next],
    }];
  }));
  const manifest = {
    id, title: locales.en.title, version: '0.1.0', pipeline: 2, entry: 'game/index.html',
    genre: 'Courtroom reaction', workflow: 'timing-arcade', template: 'courtroom-reaction', engine: 'realtime',
    domain: theme.domain, knowledgeGoal: goal, minutes: 2,
    platforms: ['desktop', 'phone'], orientation: 'any', viewport: { width: 1280, height: 800 },
    catalogue: { setting: theme.id, era: 'contemporary', coreVerb: 'stop-contradiction',
      layout: 'dispatch-desk', paletteFamily: pack.id },
    look: { dimension: pack.dimension, style: pack.style, palette: Object.values(pack.tokens.palette),
      stylisation: pack.description.en, camera: 'Across the dispatch desk, with machinery to one side and the intercom and signed record to the other.', conceit: theme.world },
    art: { line: 'code' }, style: { pack: pack.id },
    i18n: { default: 'zh-CN', locales: languages, dir: 'game/i18n', viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    onboarding: { firstAction: 'wait' }, firstlook, playtest: { maxSteps: 120 },
    anim: { cases: [{ id: 'clear-opening', seed: 1, prefix: ['pass'], action: 'pass' },
      { id: 'block-mismatch', seed: 1, prefix: ['pass', 'pass', 'pass'], action: 'leading' }] },
    inputWitness: { version: 2, cases: ['click', 'key'].map((kind) => ({
      id: 'clear-opening-' + kind, seed: 1, events: kind === 'click' ? [
        { kind, target: '[data-ga-action="wait"]' },
        { kind, target: '[data-ga-action="pass"]' }, { kind, target: '[data-ga-action="pass"]' },
      ] : [{ kind, key: 'Space' }, { kind, key: 'Enter' }, { kind, key: 'Enter' }],
      expect: { source: 'state', path: ['jury'], equals: 21 },
    })) },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1, observationSpace, actionSpace: Object.fromEntries(actions.map((key) => [key, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { scenarios: scenarioIds, difficulties: [0, 1, 2], defaultDifficulty: config.browserTier,
        splits: { train: { from: 1000, to: 1999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: 'timely-contradiction-intervention', description: goal,
        eval: { split: 'heldout', difficulties: [0, 1, 2], metrics: ['clearance', 'trust', 'archived record'] },
        leakCheck: 'Reverse unrevealed future packets and alter private RNG while preserving the signed sheet, current radio prefix and available actions.' }],
    },
  };
  const identity = { id, version: manifest.version,
    digest: createHash('sha256').update(JSON.stringify([[kernel, rules], manifest.env])).digest('hex') };
  const tutorial = { version: 1, goal: 'goal', steps: [
    { action: 'wait', prompt: 'first', confirm: 'confirm' },
    { action: 'pass', prompt: 'next', confirm: 'approved' },
  ] };
  const knowledge = knowledgeMap(theme, config);
  const levels = { version: 1, sessionMinutes: 2,
    beats: [...phases, 'end'].map((phase, i) => ({
      id: phase, kind: ['teach', 'practise', 'practise', 'rest'][i], intendedDifficulty: [1, 2, 4, 1][i],
      newConcepts: i === 0 ? ['Check the signed record before letting the call through.'] : [],
      rules: knowledge.rules.slice(0, [3, 5, 7, 7][i]).map(({ id }) => id).concat('K8', 'K9', ...(i >= 2 ? ['K10'] : [])), goal,
    })),
    turnPressure: { turnPath: ['calls', 'length'], pressurePath: ['pressure'],
      checkpoints: phases.map((_phase, index) => ({
        turn: config.scenarios[0].acts.slice(0, index).reduce((count, act) => count + act.turns.length, 0),
        intendedDifficulty: [1, 2, 4][index],
      })) },
  };
  const html = shared('index.html')
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-pack="' + pack.id + '">')
    .replace('<link rel="stylesheet" href="graybox.css" data-ga-graybox>', '<link rel="stylesheet" href="style-pack/entry.css" data-ga-style>')
    .replace(/<main[\s\S]*?<\/main>/, read('game/layout.html').trim());
  return {
    ...style.files, 'ga.json': json(manifest), 'requirements.json': json(requirementFiles(manifest, config)),
    'theme.json': json(theme),
    'design/knowledge.json': json(knowledge), 'design/levels.json': json(levels),
    'design/references.md': styleReferences(pack),
    'env-card.md': read('env-card.md'),
    'build-rules.mjs': read('build-rules.mjs').replace('../_shared/build-rules.mjs', './game/data/compiler.mjs'),
    'agents/policy.mjs': read('agents/policy.mjs'), 'agents/informed.mjs': read('agents/informed.mjs'),
    'game/assets/manifest.json': json({
      assets: style.assets,
      reuse: style.assets.filter(({ path }) => /\.(woff2|ogg|png)$/.test(path)).map((item) => ({
        path: 'assets/' + item.path, source: item.source, version: String(pack.version),
        licenseFile: 'assets/style-' + pack.id + '/' + (item.path.endsWith('.woff2') ? 'OFL.txt' :
          item.path.endsWith('.ogg') ? 'CC0.txt' : 'art-cc0.txt'),
      })),
    }),
    'game/index.html': html, 'game/ga-kernel.js': kernel, 'game/rules.js': rules,
    'game/data/compiler.mjs': shared('build-rules.mjs'), 'game/data/rules.json': json(config),
    'game/data/domain.source.txt': authored,
    'game/shell.js': read('game/shell.js'), 'game/scene.js': read('game/scene.js'),
    'game/scene.css': read('game/scene.css'), 'game/shell.css': shared('shell.css'),
    'game/sound.js': shared('sound.js'), 'game/tutorial.css': shared('tutorial.css'),
    'game/tutorial.mjs': read('../../../skills/ga-ux-flow/kit/tutorial.mjs'),
    'game/env-runtime.mjs': read('../../../agent-api/js/env-runtime.mjs'),
    'game/presentation.js': 'export default ' + json({ art: theme.art, manifest, identity, tutorial,
      keys: Object.fromEntries(grounds.map((key, i) => [i + 1, key])) }),
    ...Object.fromEntries(languages.map((lang) => ['game/i18n/' + lang + '.json', json(locales[lang])])),
  };
}

function write(root, files) {
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body);
  }
}

export function materializeCourtroom(target, options = {}) {
  const files = courtroomFiles(options.theme ?? 'default', options);
  target = path.resolve(target);
  if (existsSync(target)) throw new Error(target + ' already exists');
  mkdirSync(path.dirname(target), { recursive: true });
  const staging = mkdtempSync(path.join(path.dirname(target), '.ga-courtroom-'));
  try {
    write(staging, files);
    publishDirectory(staging, target);
  } finally { rmSync(staging, { recursive: true, force: true }); }
  return target;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [name, target] = process.argv.slice(2);
  if (['--sync-default', '--check'].includes(name)) {
    runTemplateBuildCommand('courtroom-reaction', name);
  } else if (target) {
    console.log(materializeCourtroom(target, { theme: name }));
  } else {
    console.error('Usage: node materialize.mjs <default|funicular|seed-bank> <new-directory> | --sync-default | --check');
    process.exitCode = 2;
  }
}
