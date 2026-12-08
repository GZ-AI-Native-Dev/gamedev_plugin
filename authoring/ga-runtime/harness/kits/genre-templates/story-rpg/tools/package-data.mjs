const integer = { type: 'integer' };
const enumeration = (...values) => ({ enum: values });
const integers = (keys) => Object.fromEntries(keys.split(' ').map((key) => [key, integer]));
const actions = ['read', 'witness', 'escort', 'evidence', 'assure', 'bargain', 'vote', 'recall', 'wait'];
const replyActions = ['evidence', 'assure', 'bargain'];
const capability = 'contingent-party-negotiation';
const objective = 'Use public objections and prior commitments to win a valid final vote.';
const phases = ['petition', 'hearing', 'verdict'];

const firstLook = (l) => ({
  about: [l.title, l.props[1]], goal: [l.goal], firstAction: [l.first, l.choices[0]],
  confirmed: [l.confirm], nextAction: [l.next, l.choices[1], l.choices[2]],
});

function motionPlan(config) {
  const cases = [
    { id: 'read-petition', prefix: [], action: 'read' },
    ...['witness', 'escort'].map((action) => ({ id: 'pledge-' + action, prefix: ['read'], action })),
  ];
  const prefix = ['read', 'witness'];
  for (const phase of phases) {
    for (const action of replyActions) cases.push({ id: phase + '-' + action, prefix: [...prefix], action });
    prefix.push(...Array(config.beats).fill('evidence'));
    if (phase === 'verdict') cases.push({ id: 'verdict-recall', prefix: [...prefix], action: 'recall' });
    cases.push({ id: phase + '-vote', prefix: [...prefix], action: 'vote' });
    prefix.push('vote');
  }
  return cases.map((item) => ({ seed: 1, ...item }));
}

export function makeManifest(theme, config, pack) {
  return {
    id: theme.id, title: theme.locales.en.title, version: '0.1.0', engine: 'plain', template: 'story-rpg',
    genre: 'Story RPG', entry: 'game/index.html', domain: theme.world, knowledgeGoal: objective, minutes: 3,
    platforms: ['desktop', 'phone'], orientation: 'any',
    viewport: { width: 1280, height: 800 },
    look: { style: pack.style, dimension: pack.dimension, stylisation: pack.description.en,
      camera: 'Side-on council tableau around a low lectern', palette: Object.values(pack.tokens.palette), conceit: theme.world },
    art: { line: 'code', staging: { cases: [
      { id: 'open-artifact', seed: 1, actor: 'actor-0', action: 'read', prefix: [] },
      { id: 'promise-witness', seed: 1, actor: 'actor-3', action: 'witness', prefix: ['read'] },
      { id: 'answer-cost', seed: 1, actor: 'actor-0', action: 'evidence', prefix: ['read', 'witness'] },
      { id: 'restore-quorum', seed: 1, actor: 'actor-4', action: 'recall',
        prefix: motionPlan(config).find(({ action }) => action === 'recall').prefix },
    ] } }, templateStyle: { pack: pack.id, version: pack.version, status: 'preview' },
    onboarding: { firstAction: 'read' },
    firstlook: Object.fromEntries(Object.entries(theme.locales).map(([lang, l]) => [lang, firstLook(l)])),
    anim: { cases: motionPlan(config) },
    i18n: { default: 'zh-CN', locales: ['zh-CN', 'en'], dir: 'game/i18n',
      viewports: { phone: { width: 390, height: 844, dpr: 3 } } },
    baselines: { informed: 'agents/informed.mjs' },
    env: {
      version: 1,
      observationSpace: { type: 'object', properties: {
        ...integers('round intent yes no present quorum rebuttal good bad target'),
        mode: enumeration('read', 'pledge', 'debate', 'vote', 'end'),
        pledge: enumeration('none', 'witness', 'escort'),
        record: { type: 'array', items: { type: 'object', properties: {
          ...integers('round yes no present quorum'), passed: { type: 'boolean' },
          notice: enumeration('noQuorum', 'votePassed', 'voteFailed'),
        } } },
      } },
      actionSpace: Object.fromEntries(actions.map((id) => [id, {}])),
      seats: { mode: 'turn', ids: ['player'] },
      tasks: { difficulties: [0, 1, 2], defaultDifficulty: 2, scenarios: ['solo'],
        splits: { train: { from: 100000, to: 199999 }, heldout: { from: 400000, to: 499999 },
          showcase: { from: 700000, to: 709999 } } },
      capabilities: [{ id: capability, description: objective,
        eval: { split: 'heldout', scenario: 'solo', metrics: ['verified success', 'passed motions'] },
        leakCheck: 'Change the hidden debate sequences and RNG while keeping current objections and past votes.' }],
    },
  };
}

export function levels(config) {
  const starts = [0, config.beats + 3, config.beats * 2 + 4];
  const goals = ['Win the opening vote', 'Earn public backing at the hearing', 'Reach quorum and pass the final vote'];
  return {
    version: 1, sessionMinutes: 3,
    beats: phases.map((id, index) => ({
      id, kind: ['teach', 'practise', 'climax'][index], intendedDifficulty: [1, 2, 4][index],
      minutes: 1, goal: goals[index], rules: ['K1', 'K2', 'K3', 'K4'],
      newConcepts: index === 0 ? ['Present voters and quorum', 'Reply to an objection'] : [],
    })),
    turnPressure: {
      turnPath: ['turn'], pressurePath: ['pressure'],
      checkpoints: starts.map((turn, index) => ({ turn, intendedDifficulty: [1, 2, 4][index] })),
    },
  };
}

export function contract(theme) {
  const isWard = theme.world === 'ward-council';
  const authority = { id: 'parliamentary-defaults', publisher: 'Robert’s Rules Association',
    url: 'https://robertsrules.com/frequently-asked-questions/',
    version: '12th edition', scope: 'public', summary: 'Quorum, majority of votes cast, and the effect of abstentions.' };
  const charter = { id: 'scenario-charters', publisher: 'Story RPG template authors', file: 'design/charters.md',
    version: '1', scope: 'public', summary: 'Authored attendance, concessions and ballot rules for the three settings.' };
  const sourceId = isWard ? authority.id : charter.id;
  const section = isWard ? 'FAQ 3 / RONR 40:12' : 'Common scenario attendance';
  const ballotSection = isWard ? 'FAQs 4, 6 / RONR 44:1' : theme.world === 'sound-archive' ? 'Echo Archive' : 'Zenith Relay';
  const statement = isWard ? 'An ordinary majority requires more than half of votes cast.' :
    theme.world === 'sound-archive' ? 'A release needs at least two thirds of votes cast.' :
      'The last vote needs more than half of members present to vote yes.';
  const boundary = isWard ? 'simplified' : 'fictionalised';
  const knowledge = { version: 1, rules: [
    { id: 'K1', kind: 'skill', sourceId, section, boundary,
      boundaryNote: 'The chair knows the live headcount. Each charter fixes its own quorum; only substantive votes appear here.',
      statement: 'Restore quorum before attempting the final vote.',
      misconception: 'Call a substantive vote while too few members are present.',
      verification: 'rules.test.mjs: enough votes cannot override quorum; compare vote and recall from the same saved scene.',
      dependsOn: [] },
    { id: 'K2', kind: 'fact', sourceId, section: ballotSection, boundary,
      boundaryNote: 'Simple counted yes and no votes; no ballot challenges, proxy votes or override clauses.',
      statement, misconception: theme.world === 'observatory-charter'
        ? 'Count only yes and no votes in the final headcount.' : 'Every present member always belongs in the denominator.',
      verification: 'rules.test.mjs: ties, exact fractions and attendance denominators.', dependsOn: ['K1'] },
    { id: 'K3', kind: 'fact', sourceId: charter.id, section: 'Common scenario attendance', boundary: 'fictionalised',
      boundaryNote: 'Scripted favors and concerns are the scenario model.',
      statement: 'Only a kept witness commitment carries its endorsement into the final sitting.',
      misconception: 'Both favors leave the same slate of supporters and delegates.',
      verification: 'rules.test.mjs: same-seed witness and escort branches.', dependsOn: [] },
    { id: 'K4', kind: 'skill', sourceId: charter.id, section: 'Common scenario attendance', boundary: 'fictionalised',
      boundaryNote: 'Concerns and responses follow the authored scene, with no general claim about persuasion.',
      statement: 'Have the party member with the relevant specialty answer the concern on the floor.',
      misconception: 'A good answer to a different objection will win the current delegate’s support.',
      verification: 'rules.test.mjs: match the objection to earn a yes; compare a mismatched reply on the same state.',
      dependsOn: [] },
  ] };
  const requirements = {
    version: 1, frozen: true,
    ruleSources: [...(isWard ? [authority] : []), charter],
    requirements: [
      { id: 'R1', source: 'template',
        text: 'The named artifact opens a dialogue choice.',
        check: { kind: 'state', seed: 1, script: ['read'], expect: 's.turn === 1 && s.mode === "pledge" && st === "playing"' } },
      { id: 'R2', source: 'template',
        text: 'Reach a result and retry using the visible controls.', check: { kind: 'play' } },
      { id: 'R3', source: 'template',
        text: 'Play in both locales and inspect the four opening frames.', check: { kind: 'visual' } },
    ],
  };
  return { knowledge, requirements };
}
