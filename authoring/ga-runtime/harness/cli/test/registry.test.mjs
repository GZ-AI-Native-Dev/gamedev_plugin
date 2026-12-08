import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { playableIdentity } from '../lib/blind.mjs';
import { checkEntry, checkEntryShape, checkRegistry, detachedEvidenceDigest, evidenceSet, pendingEvidence, PORTFOLIO_SUITES, packageDigest,
  playerCheckResults, suiteApplicability, verificationPlan, verificationProblems } from '../lib/registry.mjs';
import { changedPackages, machinePortions } from '../../../.github/verify-games.mjs';

const profiles = JSON.parse(readFileSync(new URL('./fixtures/diff-catalogue/manifests.json', import.meta.url), 'utf8'));

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const ga = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

// Test-only evidence. The CI path runs the executable gates and writes its own fresh report.
function setup(t, { level = 'auto', external = false, workspace,
  identity = { id: 'pond', title: 'Pond', catalogue: profiles.original.catalogue }, writeRegistry = true } = {}) {
  const scratch = fileURLToPath(new URL('../../../.ga-tmp/', import.meta.url));
  mkdirSync(scratch, { recursive: true });
  const root = workspace ?? mkdtempSync(path.join(scratch, 'registry-test-'));
  if (!workspace) t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = external ? { kind: 'standalone', source_url: 'https://example.org/pond.git', commit: 'e'.repeat(40) }
    : { kind: 'in-repo', path: 'games/' + identity.id };
  const dir = path.join(root, external ? '.ga-tmp/community-sources/' + identity.id : source.path);
  const evidenceDir = path.join(root, '.ga-tmp', 'release-evidence', identity.id);
  const put = (rel, value) => {
    const dest = path.join(rel.startsWith('qa/') ? evidenceDir : dir, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
  };
  const entry = {
    id: identity.id, title: identity.title, subject: 'Freshwater Ecology', engine: 'canvas', genre: 'Fishing',
    version: '1.0.0', entry: 'game/index.html', cover: 'game/assets/cover.png',
    source, contributors: [{ name: 'Fixture Author', url: 'https://example.org' }],
    license: { code: 'MIT', file: 'LICENSE' }, capabilities: ['habitat-selection'],
    verification: { report: 'qa/verification.json', level }, contentRating: 'everyone', original: true,
  };
  const manifest = {
    ...Object.fromEntries(['id', 'title', 'version', 'genre', 'entry', 'cover', 'subject', 'engine',
      'contributors', 'license', 'contentRating', 'original'].map((key) => [key, entry[key]])),
    knowledgeGoal: 'Choose a habitat before casting.', catalogue: identity.catalogue,
    i18n: { locales: ['en', 'zh-CN'], default: 'en' },
    env: { capabilities: [{ id: 'habitat-selection', description: 'Choose habitats based on conditions.' }],
      tasks: { difficulties: [1, 2, 3], splits: { train: { from: 100000, to: 199999 } } } },
  };
  put('ga.json', manifest);
  put('game/index.html', '<title>Registry test fixture</title>');
  put('game/assets/cover.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a92sAAAAASUVORK5CYII=', 'base64'));
  const asset = { path: 'cover.png', kind: 'background', source: { kind: 'made', license: 'CC0-1.0' } };
  put('game/assets/manifest.json', { assets: [asset] });
  put('LICENSE', 'License test fixture');
  put('requirements.json', { requirements: [{ id: 'R1', check: { kind: 'state' } }] });
  const build = playableIdentity(dir, manifest);
  const decision = {
    version: 1, buildDigest: build.digest,
    grades: { stability: 'S', playability: 'A', visuals: 'B', interactionFeedback: 'A' },
    visualReview: { reviewer: 'visual-reviewer', verdict: 'pass' },
    ownerAcceptance: { owner: 'fixture-owner', verdict: 'pass' },
  };
  put('qa/acceptance.json', decision);
  if (external) put('../' + identity.id + '.pin.json', source);
  if (level === 'reviewed') {
    put('qa/review.json', { reviewer: 'spec-session', builder: 'build-session', verdicts: [] });
    put('qa/art-review.json', { reviewer: 'art-session', builder: 'build-session', verdict: 'pass' });
    put('qa/playtest-v2.json', { player: 'play-session', reachedEnding: true, isolated: true,
      issues: [], pack: build });
    put('qa/maintainer-review.json', { maintainer: 'maintainer', game: entry.id, version: entry.version,
      at: '2026-11-30T01:01:00Z', verdict: 'pass' });
  }
  const plan = verificationPlan(manifest, { portfolio: true });
  const gates = level === 'reviewed' ? plan.names : plan.machineNames;
  const report = {
    version: 1, game: entry.id, gameVersion: entry.version, at: '2026-11-30T01:00:00Z', status: 'PASS', buildDigest: build.digest,
    scope: 'full', level, profile: 'portfolio', evidenceSet: evidenceSet(plan, build.digest),
    suites: Object.fromEntries(gates.map((gate) => [gate, { status: 'PASS' }])),
    community: { art: 'PASS', spec: 'PASS' },
  };
  function refresh() {
    report.digest = entry.digest = packageDigest(dir);
    report.evidenceDigest = detachedEvidenceDigest(evidenceDir);
    put(entry.verification.report, report);
    if (writeRegistry) put(path.relative(dir, path.join(root, 'registry.json')), { version: 1, games: [entry] });
  }
  refresh();
  return { root, dir, evidenceDir, entry, manifest, report, put, asset, decision, refresh };
}
const errors = (entry, root) => checkEntry(entry, root).problems.join('\n');

test('one plan folds the general suites into six headlines and keeps production in portfolio', () => {
  const plan = verificationPlan({});
  for (const id of ['onboarding', 'copy', 'firstlook', 'anim', 'art', 'env', 'spec']) {
    assert.ok(plan.names.includes(id), id);
  }
  const suites = Object.fromEntries(plan.names.map((id) => [id, { status: 'PASS' }]));
  delete suites.firstlook;
  const results = playerCheckResults(suites);
  assert.equal(results.length, 6);
  const folded = { plays: ['feel'], clear: ['ux', 'notext'], looks: ['world', 'life'],
    fair: ['coverage', 'dominance'], grounded: [], trainable: ['mastery'] };
  for (const { id, suites } of results) for (const name of folded[id]) assert.ok(suites.includes(name), name);
  assert.equal(results.find(({ id }) => id === 'clear').status, 'NOT_RUN');
  assert.deepEqual(verificationPlan({ pipeline: 2 }), plan);
  const portfolio = verificationPlan({}, { portfolio: true });
  assert.deepEqual(portfolio.names.filter((name) => !plan.names.includes(name)), PORTFOLIO_SUITES);
  assert.equal(portfolio.id, plan.id);
});

test('only declared suite exemptions can count as portfolio evidence', (t) => {
  const { entry, dir, manifest, report } = setup(t, { level: 'reviewed' });
  const plan = verificationPlan(manifest, { portfolio: true });
  const problems = (value) => verificationProblems(entry, report, report.buildDigest, plan, value, dir);
  for (const gate of ['production', 'notext', 'world', 'dominance']) {
    report.suites[gate] = { status: 'NOT_APPLICABLE', summary: 'declared scope' };
  }
  const textGame = { ...manifest, notext: { textDriven: true }, world: { layout: 'non-spatial' },
    balance: { strategy: 'scripted' } };
  assert.deepEqual(problems(manifest).filter((p) => p.includes('did not pass')).sort(),
    ['verification: dominance did not pass', 'verification: notext did not pass', 'verification: world did not pass']);
  assert.deepEqual(problems(textGame), ['verification: dominance did not pass']);
  report.suites.dominance.details = { episodes: 52 };
  assert.deepEqual(problems(textGame), []);
  assert.deepEqual(problems({ ...textGame, workflow: 'puzzle' }), ['verification: production did not pass']);
  assert.equal(suiteApplicability({ claims: { agents: false } }, 'mastery').status, 'NOT_APPLICABLE');
  assert.equal(suiteApplicability({ claims: { knowledge: false } }, 'coverage').status, 'NOT_APPLICABLE');
  assert.equal(suiteApplicability({ claims: { knowledge: false }, coverage: { content: ['door'] } }, 'coverage'), undefined);
});

test('capability evidence is current and cannot replace a required release gate', (t) => {
  const { root, dir, entry, manifest, put, report, refresh } = setup(t);
  manifest.pipeline = 2;
  manifest.verification = { gates: ['env'] };
  manifest.inputWitness = { version: 2, cases: [{ id: 'timed-key' }] };
  manifest.env.version = 2;
  put('ga.json', manifest);
  report.buildDigest = playableIdentity(dir, manifest).digest;
  const plan = verificationPlan(manifest, { portfolio: true });
  assert.ok(plan.machineNames.includes('production'));
  assert.equal(plan.id, verificationPlan(manifest).id);
  report.evidenceSet = evidenceSet(plan, report.buildDigest);
  assert.deepEqual(Object.keys(pendingEvidence(plan, report.suites)), ['input', 'env']);
  refresh();
  assert.match(errors(entry, root), /current live input evidence is missing/);
  assert.match(errors(entry, root), /current reset, step and snapshot-continuation evidence is incomplete/);

  report.suites.input.details = { witness: { version: 2, records: [
    { id: 'timed-key', status: 'PASS', events: [{ kind: 'key' }] },
  ] } };
  report.suites.env.details = { equivalence: {
    descriptor: { seed: 17 }, steps: 3, mismatchAt: -1, continuedAfterRestore: true, terminal: true,
  } };
  refresh();
  assert.equal(errors(entry, root), '');

  report.evidenceSet.buildDigest = 'stale';
  delete report.suites.difficulty;
  refresh();
  assert.match(errors(entry, root), /incompatible evidence set/);
  assert.match(errors(entry, root), /difficulty did not pass/);
});

test('the CLI flushes a large JSON report before returning a failure exit code', (t) => {
  const { root } = setup(t);
  const games = Array(12_000).fill(null);
  writeFileSync(path.join(root, 'registry.json'), JSON.stringify({ version: 1, games }));
  const result = ga('registry', 'check', root, '--json');
  assert.equal(result.status, 1, result.error?.message || result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.problems, checkRegistry(root).problems);
});

test('checks an in-repo entry and its whole registry', (t) => {
  const { root, entry, report, refresh } = setup(t);
  assert.deepEqual(checkEntry(entry, root), { ok: true, problems: [] });
  assert.deepEqual(checkRegistry(root), { ok: true, problems: [], count: 1 });
  report.profile = 'default';
  refresh();
  assert.match(errors(entry, root), /catalogue submissions require ga verify <dir> --profile portfolio/);
  report.profile = 'portfolio';
  refresh();
  assert.equal(errors(entry, root), '');
});

test('registry check requires a named file and validates a custom preview explicitly', (t) => {
  const { root, dir } = setup(t, { writeRegistry: false });
  const file = path.join(root, 'custom-preview.json');
  const check = (...flags) => ga('registry', 'check', root, '--registry', file, '--json', ...flags);
  const missing = check('--preview');
  assert.equal(missing.status, 1, missing.stderr);
  const report = JSON.parse(missing.stdout);
  assert.equal(report.ok, false);
  assert.ok(report.problems.some((message) => message.includes(file)));
  assert.equal(ga('registry', 'check', root).status, 0);

  const published = ga('publish', dir, '--preview', '--registry', file);
  assert.equal(published.status, 0, published.stdout + published.stderr);
  const preview = check('--preview');
  assert.equal(preview.status, 0, preview.stdout + preview.stderr);
  assert.deepEqual(JSON.parse(preview.stdout), { ok: true, problems: [], count: 1 });
  assert.equal(check().status, 1);
});

test('registry names process files and binds release evidence outside the package', (t) => {
  const { root, dir, entry, decision, put, refresh } = setup(t);
  for (const relative of ['qa/verification.json', 'design/brief.md', 'tools/build.mjs']) {
    const file = path.join(dir, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '{}');
  }
  const rejected = ga('registry', 'check', root, '--json');
  assert.equal(rejected.status, 1);
  assert.deepEqual(JSON.parse(rejected.stdout).problems.filter((message) => /process path/.test(message)), [
    'pond: design/brief.md: process path; move it outside the game package',
    'pond: qa/verification.json: process path; move it outside the game package',
    'pond: tools/build.mjs: process path; move it outside the game package',
  ]);
  put('qa/acceptance.json', { ...decision, ownerAcceptance: { ...decision.ownerAcceptance, owner: 'other' } });
  assert.match(errors(entry, root), /detached evidence changed/);
  refresh();
  assert.doesNotMatch(errors(entry, root), /detached evidence changed/);
});

test('the CLI rejects the retired verification flag with a migration message', () => {
  const result = ga('verify', './missing', '--legacy');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--legacy has been removed.*--profile portfolio/);
});

test('catalogue rejects each claim opt-out and a single-language submission', (t) => {
  const { root, entry, manifest, put, refresh } = setup(t);
  for (const claim of ['knowledge', 'agents']) {
    put('ga.json', { ...manifest, claims: { [claim]: false } });
    refresh();
    assert.match(errors(entry, root), new RegExp(`catalogue requires claims[.]${claim} to be true`));
  }
  put('ga.json', { ...manifest, i18n: { default: 'en', locales: ['en'] } });
  refresh();
  assert.match(errors(entry, root), /portfolio requires both en and zh-CN/);
});

test('ga verify opts into registered peer and art record checks only with --profile portfolio', (t) => {
  const { root, dir, entry, manifest, put } = setup(t);
  const peer = setup(t, { workspace: root, external: true, writeRegistry: false,
    identity: { id: 'peer', title: 'Pond Peer', catalogue: manifest.catalogue } });
  const launch = setup(t, { workspace: root, writeRegistry: false,
    identity: { id: 'launch', title: 'Launch Pond', catalogue: manifest.catalogue } });
  const fixture = new URL('./fixtures/art-checks/', import.meta.url);
  const { shots, art, playtest } = JSON.parse(readFileSync(new URL('ga.json', fixture)));
  const look = { dimension: '2d', style: 'painterly-realistic', stylisation: 'Ink silhouettes',
    palette: 'Warm earth', camera: 'Side view', conceit: 'Working dock' };
  put('ga.json', { ...manifest, pipeline: 2, shots, art, playtest, look });
  put('game/index.html', readFileSync(new URL('game/index.html', fixture)));
  peer.put('ga.json', { ...peer.manifest, look });
  launch.put('ga.json', { ...launch.manifest, look });
  mkdirSync(path.join(launch.dir, 'store'));
  mkdirSync(path.join(root, 'gamehub'));
  writeFileSync(path.join(root, 'gamehub/catalog.config.json'), JSON.stringify({ firstParty: ['launch'] }));
  writeFileSync(path.join(root, 'registry.json'), JSON.stringify({ version: 1, games: [entry, peer.entry] }));

  const verify = (...args) => {
    const result = ga('verify', dir, '--only', 'art', '--json', ...args);
    assert.ok(result.stdout, result.error?.message || result.stderr);
    return { exit: result.status, report: JSON.parse(result.stdout) };
  };
  const standalone = verify();
  const artResult = standalone.report.suites.art;
  assert.equal(standalone.exit, 0, artResult.summary);
  assert.equal(standalone.report.profile, 'default');
  assert.equal(artResult.details.live.status, 'PASS');
  assert.equal(artResult.details.shots.status, 'NOT_APPLICABLE');
  assert.deepEqual(artResult.details.style.details.checks, { STYLE003: 'NOT_APPLICABLE', STYLE004: 'NOT_APPLICABLE' });
  assert.match(artResult.summary, /Portfolio art record is optional/);
  assert.doesNotMatch(artResult.summary, /painterly-realistic appears more than once/);

  const portfolio = verify('--profile', 'portfolio');
  assert.equal(portfolio.exit, 1);
  assert.equal(portfolio.report.profile, 'portfolio');
  const { record, live } = portfolio.report.suites.art.details;
  assert.equal(live.status, 'PASS');
  const failures = record.details.problems.join('\n');
  assert.match(failures, /catalogue matches peer on 6\/6 axes:.*title words \(pond\)/);
  assert.match(failures, /catalogue matches launch on 6\/6 axes:.*title words \(pond\)/);
  assert.match(failures, /look.style "painterly-realistic" is already used by catalogue entry peer/);
  assert.match(failures, /look matches peer/);
  assert.match(failures, /design\/references.md is missing/);
  assert.match(failures, /0 polish rounds logged \(need ≥ 5\)/);
  assert.match(failures, /no independent art review/);
  assert.match(record.details.warnings.join(), /painterly-realistic appears more than once/);
});

test('requires named registry contributors and validates optional HTTPS links', (t) => {
  const { entry, root } = setup(t);
  assert.ok(checkEntryShape(entry).ok);
  assert.ok(checkEntryShape({ ...entry, contributors: [{ name: 'Name only' }] }).ok);
  assert.ok(checkEntryShape({ ...entry, genre: { en: 'Puzzle', 'zh-CN': '解谜' } }).ok);
  for (const contributors of [undefined, [], [{ name: '   ' }],
    ...['http://example.org', 'https://u@example.org', 'https:///path', 'https://example.org:bogus',
      'https://example.org\\path'].map((url) => [{ name: 'Author', url }])]) {
    assert.equal(checkEntryShape({ ...entry, contributors }).ok, false);
  }
  const malformed = { ...entry, contributors: [{ name: 'Author', url: 'https://example.org:bogus' }] };
  writeFileSync(path.join(root, 'registry.json'), JSON.stringify({ version: 1, games: [malformed] }));
  assert.match(checkRegistry(root).problems.join('\n'), /contributors.*HTTPS/);
});

test('public registry refuses private rule sources and requires both portfolio locales', (t) => {
  const { root, dir, entry, manifest, report, decision, put, refresh } = setup(t);
  const source = { id: 'manual', publisher: 'Fixture Author', summary: 'Pond conditions',
    version: '1', file: 'game/data/manual.md', scope: 'public' };
  put('game/data/manual.md', '# Pond conditions');
  report.buildDigest = playableIdentity(dir, manifest).digest;
  report.evidenceSet.buildDigest = report.buildDigest;
  put('qa/acceptance.json', { ...decision, buildDigest: report.buildDigest });
  put('requirements.json', { ruleSources: [source] });
  refresh();
  assert.equal(errors(entry, root), '');

  put('requirements.json', { ruleSources: [{ ...source, scope: 'private' }] });
  refresh();
  assert.match(errors(entry, root), /ruleSources\[0\] is private and cannot be distributed/u);

  put('requirements.json', { ruleSources: [source] });
  put('ga.json', { ...manifest, i18n: { locales: ['en'], default: 'en' } });
  refresh();
  assert.match(errors(entry, root), /portfolio requires both en and zh-CN/u);
});

test('ga publish writes an entry checkRegistry accepts and leaves the registry intact on rejection', (t) => {
  const { root, dir, entry, manifest, report, put } = setup(t, { level: 'reviewed' });
  const registry = path.join(root, 'registry.json');
  const publish = (...args) => ga('publish', dir, '--registry', registry, ...args);
  const originalDigest = report.buildDigest;
  unlinkSync(registry);
  delete manifest.original;
  put('ga.json', manifest);
  report.digest = packageDigest(dir);
  put(entry.verification.report, report);
  const incomplete = publish();
  assert.equal(incomplete.status, 1, incomplete.stderr);
  assert.match(incomplete.stdout, /registry\.games\[0\]\.original: expected true/);
  assert.equal(existsSync(registry), false);

  manifest.original = true;
  put('ga.json', manifest);
  report.digest = packageDigest(dir);
  put(entry.verification.report, report);
  const published = publish();
  assert.equal(published.status, 0, published.stdout + published.stderr);
  assert.deepEqual(checkRegistry(root), { ok: true, problems: [], count: 1 });
  const bytes = readFileSync(registry, 'utf8');
  const { subject, ...rest } = entry;
  assert.deepEqual(JSON.parse(bytes).games, [{ ...rest, domain: subject, digest: report.digest,
    verification: { ...entry.verification, level: 'auto' } }]);
  const checked = ga('registry', 'check', root, '--json');
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);

  report.scope = 'subset';
  put(entry.verification.report, report);
  assert.equal(publish().status, 1);
  report.scope = 'full';
  put('game/index.html', '<title>Later playable build</title>');
  report.digest = packageDigest(dir);
  put(entry.verification.report, report);
  assert.equal(report.buildDigest, originalDigest);
  assert.equal(publish().status, 1);
  assert.equal(readFileSync(registry, 'utf8'), bytes);
});

test('public publish and registry checks require a complete, current play-first decision at both levels', (t) => {
  const { root, dir, evidenceDir, entry, decision, put, refresh } = setup(t, { level: 'reviewed', writeRegistry: false });
  const registry = path.join(root, 'registry.json');
  const publish = (level) => ga('publish', dir, '--registry', registry, '--level', level);
  for (const level of ['auto', 'reviewed']) {
    const published = publish(level);
    assert.equal(published.status, 0, published.stdout + published.stderr);
    assert.equal(checkRegistry(root).ok, true);
  }
  const saved = readFileSync(registry, 'utf8');
  const file = 'qa/acceptance.json';
  const cases = [
    ['absent', /missing play-first acceptance decision/],
    ['stale', /stale or missing playable buildDigest/, (row) => { row.buildDigest = 'sha256:old'; }],
    ['pending', /playability grade is missing, pending or invalid/, (row) => { row.grades.playability = 'pending'; }],
    ['below floor', /visuals grade C is below B/, (row) => { row.grades.visuals = 'C'; }],
    ['missing grade', /stability grade is missing, pending or invalid/, (row) => { delete row.grades.stability; }],
    ['pending visual review', /visual review requires a passing verdict/, (row) => { row.visualReview.verdict = 'pending'; }],
    ['pending owner acceptance', /owner acceptance requires a passing verdict/, (row) => { row.ownerAcceptance.verdict = 'pending'; }],
  ];
  for (const [name, message, change] of cases) {
    if (change) {
      const row = structuredClone(decision);
      change(row);
      put(file, row);
    } else {
      unlinkSync(path.join(evidenceDir, file));
    }
    refresh(); // Keep all machine evidence current while changing the decision.
    assert.match(errors(entry, root), message, name);
    for (const level of ['auto', 'reviewed']) {
      const refused = publish(level);
      assert.equal(refused.status, 1, refused.stdout + refused.stderr);
      assert.match(refused.stdout, message, name);
      assert.equal(readFileSync(registry, 'utf8'), saved);
    }
  }
});

test('checks a pinned standalone entry and rejects a mismatched checkout pin', (t) => {
  const { root, entry, put } = setup(t, { external: true });
  assert.equal(checkRegistry(root).ok, true);
  put('../pond.pin.json', { ...entry.source, commit: 'a'.repeat(40) });
  assert.match(errors(entry, root), /does not match the registry pin/);
});

test('rejects bad paths, unsupported code licenses and non-original entries', (t) => {
  const { root, entry } = setup(t);
  for (const candidate of [
    { source: { kind: 'in-repo', path: '../pond' } },
    { entry: 'game/../secret.html' },
    { source: { kind: 'standalone', source_url: 'https://user:token@example.org/pond.git', commit: 'a'.repeat(40) } },
    { source: { kind: 'standalone', source_url: 'https://example.org/pond.git', commit: 'main' } },
    { license: { code: 'CC-BY-NC-4.0', file: 'LICENSE' } },
    { original: false },
    { contentRating: 'unknown' },
  ]) assert.equal(checkEntry({ ...entry, ...candidate }, root).ok, false);
});

test('rejects missing artifacts, duplicate listings, wrong capabilities and missing gate evidence', (t) => {
  const { root, evidenceDir, entry, report, put } = setup(t);
  put('../../registry.json', { version: 1, games: [entry, { ...entry, title: 'Duplicate' }] });
  assert.match(checkRegistry(root).problems.join('\n'), /duplicate game id/);
  assert.match(errors({ ...entry, capabilities: ['other'] }, root), /capabilities must match/);
  report.suites.world.status = 'FAIL';
  delete report.suites.env;
  put(entry.verification.report, report);
  const invalid = errors(entry, root);
  assert.match(invalid, /env did not pass/);
  assert.match(invalid, /world did not pass/);
  unlinkSync(path.join(evidenceDir, entry.verification.report));
  assert.match(errors(entry, root), /missing qa\/verification\.json/);
});

test('rejects stale digests and accepts regenerated screenshots and recordings', (t) => {
  const { root, dir, entry, manifest, report, put, decision, refresh } = setup(t);
  put('qa/shots/path-000.png', 'fixture');
  put('qa/video/preview.webm', 'fixture');
  assert.equal(checkEntry(entry, root).ok, true);
  put('game/index.html', '<title>Different build</title>');
  assert.match(errors(entry, root), /digest mismatch/);
  refresh();
  // A current package digest alone cannot certify the verification report's playable build.
  assert.deepEqual(checkRegistry(root).problems, [
    'pond: verification: stale or missing playable buildDigest',
    'pond: verification: stale, incomplete or incompatible evidence set',
    'pond: qa/acceptance.json: stale or missing playable buildDigest',
  ]);
  delete report.buildDigest;
  refresh();
  assert.match(errors(entry, root), /missing playable buildDigest/);
  report.buildDigest = playableIdentity(dir, manifest).digest;
  report.evidenceSet.buildDigest = report.buildDigest;
  put('qa/acceptance.json', { ...decision, buildDigest: report.buildDigest });
  refresh();
  assert.equal(checkRegistry(root).ok, true);
});

test('requires explicit, open licences and rejects undeclared artwork', (t) => {
  const { root, entry, put, asset, refresh } = setup(t);
  put('game/assets/manifest.json', { assets: [{ ...asset, source: { kind: 'made', license: 'CC-BY-ND-4.0' } }] });
  put('game/other.svg', '<svg/>');
  refresh();
  assert.match(errors(entry, root), /approved SPDX asset licence[\s\S]+other\.svg/);
});

test('rejects symlinks before reading and checks the single-file budget', (t) => {
  const { root, dir, entry, put } = setup(t);
  const file = path.join(dir, 'game', 'stray.js');
  symlinkSync(path.join(dir, 'LICENSE'), file);
  assert.match(errors(entry, root), /must be a regular file/);
  unlinkSync(file);
  put('game/stray.js', '');
  truncateSync(file, 64 * 1024 ** 2 + 1);
  assert.match(errors(entry, root), /64 MiB/);
});

test('reviewed needs distinct passing review sessions and maintainer evidence', (t) => {
  const { root, evidenceDir, entry, put, refresh } = setup(t, { level: 'reviewed' });
  assert.equal(checkEntry(entry, root).ok, true);
  put('qa/art-review.json', { reviewer: 'art-session', builder: 'build-session', verdict: 'pass',
    session: { buildDigest: 'sha256:old' } });
  put('qa/review.json', { reviewer: 'build-session', builder: 'build-session', verdicts: [] });
  refresh();
  assert.match(errors(entry, root), /separate sessions/);
  assert.match(errors(entry, root), /qa\/art-review.json: stale playable buildDigest/);
  unlinkSync(path.join(evidenceDir, 'qa', 'maintainer-review.json'));
  refresh();
  assert.match(errors(entry, root), /missing qa\/maintainer-review\.json/);
});

test('identifies changed package files and registry-only pin changes', () => {
  const game = { id: 'pond', source: { kind: 'in-repo', path: 'games/pond' } };
  const ext = { id: 'river', source: { kind: 'standalone', commit: 'one' } };
  const before = { games: [game, ext] };
  const added = { ...ext, source: { ...ext.source, commit: 'two' } };
  const after = { games: [game, added] };
  const targets = changedPackages(before, after, ['registry.json', 'games/pond/game/scene.mjs', 'games/city/ga.json'], () => true);
  assert.deepEqual([...targets.packages], [['games/pond', game], ['games/city', null]]);
  assert.deepEqual(targets.standalone, [added]);
  assert.deepEqual(changedPackages(before, before, ['README.md'], () => true).standalone, []);
});

test('separates hybrid review requirements without relaxing their automated checks', () => {
  const requirements = { requirements: [{ id: 'R1', check: { kind: 'state' } }] };
  const suites = {
    art: { details: { live: { status: 'PASS' }, shots: { status: 'PASS' },
      record: { details: { problems: ['no independent art review (qa/art-review.json)'] } } } },
    spec: { details: { rows: [{ id: 'R1', kind: 'state', status: 'built' }] } },
  };
  assert.deepEqual(machinePortions(suites, requirements), { art: 'PASS', spec: 'PASS' });
  suites.art.details.record.details.problems.push('the shot set is incomplete');
  suites.spec.details.rows[0].status = 'broken';
  assert.deepEqual(machinePortions(suites, requirements), { art: 'FAIL', spec: 'FAIL' });
});

test('registry checks the live manifest of a standalone peer against an in-repo entry', (t) => {
  const original = setup(t, { identity: profiles.original, external: true });
  const distinct = setup(t, { workspace: original.root, identity: profiles.distinct, writeRegistry: false });
  const clone = setup(t, { workspace: original.root, identity: profiles.clone, writeRegistry: false });
  const registry = path.join(original.root, 'registry.json');
  const write = (...games) => writeFileSync(registry, JSON.stringify({ version: 1, games }));
  write(original.entry, distinct.entry);
  assert.deepEqual(checkRegistry(original.root), { ok: true, problems: [], count: 2 });
  assert.match(errors(clone.entry, original.root), /catalogue matches court-rally on 3\/6 axes/);
  const selected = { version: 1, games: [original.entry, distinct.entry] };
  write(distinct.entry);
  assert.deepEqual(checkEntry(clone.entry, original.root), { ok: true, problems: [] });
  assert.match(checkEntry(clone.entry, original.root, { registry: selected }).problems.join('\n'),
    /catalogue matches court-rally on 3\/6 axes/);
  write(original.entry, distinct.entry, clone.entry);
  const checked = ga('registry', 'check', original.root, '--json');
  assert.equal(checked.status, 1, checked.stderr);
  const { problems } = JSON.parse(checked.stdout);
  assert.equal(problems.length, 2);
  assert.match(problems.join('\n'), /court-rally: catalogue matches court-practice/);
  assert.match(problems.join('\n'), /court-practice: catalogue matches court-rally/);
});

test('registry refuses a template sample even with a full profile and current evidence', (t) => {
  const fixture = setup(t);
  fixture.put('game/rules.js', '// GA-STARTER-SAMPLE');
  fixture.report.buildDigest = playableIdentity(fixture.dir, fixture.manifest).digest;
  fixture.refresh();
  assert.match(errors(fixture.entry, fixture.root), /^template sample is still present/);
});

test('publish and registry check share an explicit staging root for existing standalone listings', (t) => {
  const local = setup(t, { identity: profiles.distinct, writeRegistry: false });
  const pinned = setup(t, { identity: profiles.original, external: true, writeRegistry: false });
  cpSync(pinned.evidenceDir, path.join(path.dirname(local.evidenceDir), pinned.entry.id), { recursive: true });
  const file = path.join(local.root, 'registry.json');
  const original = JSON.stringify({ version: 1, games: [pinned.entry] });
  writeFileSync(file, original);
  const publish = (...flags) => ga('publish', local.dir, '--registry', file, ...flags);
  const missing = publish();
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stdout, /court-rally:.*community-sources/);
  assert.equal(readFileSync(file, 'utf8'), original);
  const accepted = publish('--standalone-root', pinned.root);
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  const checked = ga('registry', 'check', local.root, '--standalone-root', pinned.root, '--json');
  assert.equal(checked.status, 0, checked.stderr);
  assert.deepEqual(JSON.parse(checked.stdout), { ok: true, problems: [], count: 2 });
});
