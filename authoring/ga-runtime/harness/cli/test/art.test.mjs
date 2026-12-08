// Two-sided tests for the assets and art gates, on throwaway packages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { playableIdentity } from '../lib/blind.mjs';
import { projectStyle } from '../lib/styles.mjs';
import { loadPackage } from '../lib/runtime.mjs';
import { checkManifest } from '../lib/assets.mjs';
import { artSuite, catalogueProblems, reviewedLook } from '../lib/art.mjs';

// 1×1 RGBA PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const profiles = JSON.parse(readFileSync(new URL('./fixtures/diff-catalogue/manifests.json', import.meta.url), 'utf8'));

function pkg({ userWords = 'make me a bank game', manifest, references = 12, rounds = [], review } = {}) {
  const root = path.join(mkdtempSync(path.join(os.tmpdir(), 'ga-art-')), 'game-package');
  mkdirSync(root);
  writeFileSync(path.join(root, 'ga.json'), JSON.stringify({ ...profiles.original, id: 't', title: 'T', knowledgeGoal: 'x', genre: 'y', entry: 'game/index.html', version: '0', look: { dimension: '2d', style: 'pixel', stylisation: 's', palette: 'p', camera: 'c', conceit: 'k' } }));
  writeFileSync(path.join(root, 'requirements.json'), JSON.stringify({ version: 1, frozen: true, userWords, requirements: [] }));
  mkdirSync(path.join(root, 'game', 'assets'), { recursive: true });
  mkdirSync(path.join(root, 'design'), { recursive: true });
  if (manifest) {
    for (const a of manifest.assets) writeFileSync(path.join(root, 'game', 'assets', a.path), PNG);
    writeFileSync(path.join(root, 'game', 'assets', 'manifest.json'), JSON.stringify(manifest));
  }
  writeFileSync(path.join(root, 'design', 'references.md'),
    Array.from({ length: references }, (_, i) => `- ref ${i}: https://example.org/${i} — what to learn`).join('\n'));
  mkdirSync(path.join(root, 'qa', 'art'), { recursive: true });
  rounds.forEach((d, i) => {
    const n = i + 1;
    writeFileSync(path.join(root, 'qa', 'art', `ROUND_${String(n).padStart(2, '0')}.md`),
      `\`\`\`json\n${JSON.stringify({ round: n, flagshipDefects: d, ratings: { silhouette: 3 } })}\n\`\`\`\n`);
    const dir = path.join(root, 'qa', 'art', `r${String(n).padStart(2, '0')}`);
    mkdirSync(dir, { recursive: true });
    const shots = [1001, 1002].flatMap((s) => [0, 10, 30, 'end'].map((t) => ({ id: `s${s}-t${t}`, file: 'x', flatShare: 0.2, textOverlaps: [], worldShare: 0.9, actions: 3, actionsInWorld: 3, words: 20, errors: [] })));
    writeFileSync(path.join(dir, 'metrics.json'), JSON.stringify({ round: n, all: true, shots }));
  });
  if (review) writeFileSync(path.join(root, 'qa', 'art-review.json'), JSON.stringify(review));
  return loadPackage(root);
}
const asset = (source) => ({ path: 'a.png', kind: 'sprite', size: { w: 1, h: 1 }, source });

test('code-drawn art needs no manifest', () => assert.equal(checkManifest(pkg()).ok, true));
test('reused open-source asset with provenance passes', () =>
  assert.equal(checkManifest(pkg({ manifest: { assets: [asset({ kind: 'reuse', url: 'https://x', author: 'A', license: 'MIT' })] } })).ok, true));
test('generated hero anchor with provider and prompt passes', () =>
  assert.equal(checkManifest(pkg({ manifest: { assets: [{ ...asset({ kind: 'generated', provider: 'openai', prompt: 'p', license: 'openai terms' }), anchor: true }] } })).ok, true));
test('generated asset with no anchor or derivation fails (style drift)', () =>
  assert.equal(checkManifest(pkg({ manifest: { assets: [asset({ kind: 'generated', provider: 'host-imagegen', prompt: 'p', license: 'host terms' })] } })).ok, false));
test('generated asset without provider/prompt fails', () =>
  assert.equal(checkManifest(pkg({ manifest: { assets: [{ ...asset({ kind: 'generated', license: 'x' }), anchor: true }] } })).ok, false));
test('non-commercial pack licence fails; CC0 pack passes', () => {
  assert.equal(checkManifest(pkg({ manifest: { assets: [asset({ kind: 'pack', url: 'https://x', author: 'A', license: 'CC-BY-NC-4.0' })] } })).ok, false);
  assert.equal(checkManifest(pkg({ manifest: { assets: [asset({ kind: 'pack', url: 'https://x', author: 'A', license: 'CC0-1.0' })] } })).ok, true);
});
test('unlisted shipped file fails', () => {
  const p = pkg({ manifest: { assets: [] } });
  writeFileSync(p.path('game', 'assets', 'stray.png'), PNG);
  assert.equal(checkManifest(p).ok, false);
});
test('CC-BY without credit fails', () =>
  assert.equal(checkManifest(pkg({ manifest: { assets: [asset({ kind: 'reuse', url: 'https://x', author: 'Kim', license: 'CC-BY-4.0' })] } })).ok, false));

const passReview = { reviewer: 'independent', builder: 'builder', round: 5, verdict: 'pass' };
test('portfolio art: five rounds, two clean, references, independent pass → PASS', () =>
  assert.equal(artSuite(pkg({ rounds: [4, 3, 1, 0, 0], review: passReview }), { portfolio: true }).status, 'PASS'));
test('portfolio art: fewer than five rounds → FAIL', () =>
  assert.equal(artSuite(pkg({ rounds: [2, 0, 0], review: { ...passReview, round: 3 } }), { portfolio: true }).status, 'FAIL'));
test('portfolio art: last round still has flagship defects → FAIL', () =>
  assert.equal(artSuite(pkg({ rounds: [4, 3, 1, 0, 1], review: passReview }), { portfolio: true }).status, 'FAIL'));
test('portfolio art: builder reviewed own work → FAIL', () =>
  assert.equal(artSuite(pkg({ rounds: [4, 3, 1, 0, 0], review: { ...passReview, reviewer: 'builder' } }), { portfolio: true }).status, 'FAIL'));
test('portfolio art: review read an older round → FAIL', () =>
  assert.equal(artSuite(pkg({ rounds: [4, 3, 1, 0, 0], review: { ...passReview, round: 4 } }), { portfolio: true }).status, 'FAIL'));
test('portfolio art: thin reference board → FAIL', () =>
  assert.equal(artSuite(pkg({ references: 3, rounds: [4, 3, 1, 0, 0], review: passReview }), { portfolio: true }).status, 'FAIL'));
import { tighten } from '../lib/runtime.mjs';
test('a game cannot loosen its gates', () => {
  const t = tighten({ informedWin: 0.6, randomWin: 0.05 }, { informedWin: 0.2, randomWin: 0.5 });
  assert.deepEqual(t, { informedWin: 0.6, randomWin: 0.05 });
  assert.deepEqual(tighten({ informedWin: 0.6 }, { informedWin: 0.8 }), { informedWin: 0.8 });
});
import { judgeWorld } from '../lib/art.mjs';
const shot = (id, worldShare, actions, actionsInWorld, words) => ({ id, worldShare, actions, actionsInWorld, words });
test('world: early physics screens fail the coverage and input checks', () => {
  const shots = [shot('a-desktop', 0.335, 4, 0, 161), shot('b-desktop', 0.335, 2, 0, 131), shot('c-phone', 0.238, 4, 0, 137)];
  assert.ok(judgeWorld(shots).length >= 3);
});
test('world: full-screen scene with hotspots and a speech bubble passes', () => {
  const shots = [shot('a-desktop', 0.92, 5, 4, 30), shot('b-desktop', 0.88, 4, 3, 60), shot('c-phone', 0.7, 4, 3, 40)];
  assert.deepEqual(judgeWorld(shots), []);
});
test('world: a dialogue screen may run long once, not as the median', () => {
  const shots = [shot('a-desktop', 0.9, 2, 2, 20), shot('b-desktop', 0.9, 2, 2, 150), shot('c-desktop', 0.9, 2, 2, 30)];
  assert.equal(judgeWorld(shots).length, 1);
});
import { sameLook, lookProblems } from '../lib/art.mjs';
test('look: reworded clone counts as the same; a different conceit does not', () => {
  assert.equal(sameLook('warm paper cards', 'warm paper card panels'), true);
  assert.equal(sameLook('isometric cutaway diorama', 'side view'), false);
});
function catalogue(t) {
  const games = mkdtempSync(path.join(os.tmpdir(), 'ga-look-'));
  t.after(() => rmSync(games, { recursive: true, force: true }));
  return (id, look, identity = { catalogue: Object.fromEntries(
    Object.entries(profiles.original.catalogue).map(([axis, value]) => [axis, value + '-' + id])),
  }) => {
    const root = path.join(games, id);
    mkdirSync(root);
    writeFileSync(path.join(root, 'ga.json'), JSON.stringify({
      id, title: 'Fixture ' + id, knowledgeGoal: 'x', genre: 'y', entry: 'e', version: '0', look, ...identity,
    }));
    return loadPackage(root);
  };
}
const paper = { dimension: '2d', style: 'paper-cut', stylisation: 'flat vector painted light',
  palette: 'warm paper green', camera: 'front panel', conceit: 'paper cards' };
const neon = { dimension: '3d', style: 'cel-shaded', stylisation: 'toon extrusion',
  palette: 'night neon', camera: 'isometric cutaway', conceit: 'glass figurines' };

const peers = (...packages) => packages.map(({ manifest }) => ({ name: manifest.id, manifest }));
const listedProblems = (pkg, ...others) => catalogueProblems(pkg.root, pkg.manifest, peers(...others));

test('look: reworded visual clone fails even under a different style key', (t) => {
  const add = catalogue(t);
  const original = add('a', paper);
  const clone = add('b', { ...paper, style: 'neon-vector', stylisation: 'flat vector with painted light',
    palette: 'warm paper and deep green', camera: 'front panel view' });
  const other = add('c', neon);
  assert.match(listedProblems(clone, original, other).join(), /look matches a/);
  assert.deepEqual(lookProblems(other), []);
  assert.deepEqual(lookProblems(clone), []);
  assert.match(listedProblems(original, clone, other).join(), /look matches b/);
});

test('look: a controlled style is exclusive across dimensions and visual descriptions', (t) => {
  const add = catalogue(t);
  const original = add('a', paper);
  const other = add('b', neon);
  assert.deepEqual(lookProblems(original), []);
  assert.deepEqual(lookProblems(other), []);
  const duplicate = add('c', { ...neon, style: paper.style });
  assert.deepEqual(lookProblems(original), []);
  assert.deepEqual(listedProblems(original, duplicate), ['look.style "paper-cut" is already used by catalogue entry c']);
  assert.ok(listedProblems(duplicate, original).includes('look.style "paper-cut" is already used by catalogue entry a'));
});

test('look: rejects missing dimension and unrecognised style', (t) => {
  const p = catalogue(t)('a', { ...paper, dimension: undefined, style: 'photographic' });
  assert.match(lookProblems(p).join(), /look\.dimension must be one of/);
  assert.match(lookProblems(p).join(), /look\.style must be one of/);
});

test('look: repeated painterly realism adds a warning in addition to duplicate failure', (t) => {
  const add = catalogue(t);
  const a = add('a', { ...paper, style: 'painterly-realistic' });
  assert.deepEqual(artSuite(a, { portfolio: true }).details.warnings, []);
  const b = add('b', { ...neon, style: 'painterly-realistic' });
  const warnings = [];
  const problems = catalogueProblems(a.root, a.manifest, peers(b), warnings);
  assert.ok(problems.includes('look.style "painterly-realistic" is already used by catalogue entry b'));
  assert.deepEqual(warnings, ['painterly-realistic appears more than once in this catalogue (a, b)']);
  const standalone = artSuite(a, { peers: peers(b) });
  assert.equal(standalone.status, 'PASS');
  assert.doesNotMatch(standalone.summary, /painterly/);
  assert.deepEqual(artSuite(a, { portfolio: true, peers: peers(b) }).details.warnings, warnings);
});

test('explicit catalogue rejects an entry matching exactly three axes under a distinct style', (t) => {
  const add = catalogue(t);
  const original = add(profiles.original.id, profiles.original.look, profiles.original);
  const distinct = add(profiles.distinct.id, profiles.distinct.look, profiles.distinct);
  assert.deepEqual(lookProblems(original), []);
  assert.deepEqual(lookProblems(distinct), []);
  const clone = add(profiles.clone.id, profiles.clone.look, profiles.clone);
  assert.match(listedProblems(clone, original, distinct).join('\n'),
    /catalogue matches court-rally on 3\/6 axes: setting\/place \(indoor-court\), era \(contemporary\), title words \(court\)/);
  assert.match(listedProblems(original, clone).join('\n'), /catalogue matches court-practice on 3\/6 axes/);
  assert.deepEqual(lookProblems(distinct), []);
});

test('art catalogue checks layout, core verb and palette independently of title and setting', (t) => {
  const add = catalogue(t);
  const original = add(profiles.original.id, profiles.original.look, profiles.original);
  const { coreVerb, layout, paletteFamily } = profiles.original.catalogue;
  const differentPlace = { ...profiles.distinct, title: 'Parallel Test',
    catalogue: { ...profiles.distinct.catalogue, setting: 'training-hall', era: 'industrial',
      coreVerb, layout, paletteFamily } };
  const match = add(differentPlace.id, differentPlace.look, differentPlace);
  assert.match(listedProblems(match, original).join('\n'),
    /3\/6 axes: core verb \(return\), camera\/layout \(broadcast\), palette family \(warm-earth\)/);
});

test('art catalogue compares Chinese title words and requires a complete real profile', (t) => {
  const add = catalogue(t);
  const original = add(profiles.original.id, profiles.original.look, { ...profiles.original, title: '铁路竞速' });
  const other = add(profiles.clone.id, profiles.clone.look, { ...profiles.clone, title: '铁路调度',
    catalogue: { ...profiles.clone.catalogue, layout: 'placeholder' } });
  const problems = listedProblems(other, original).join('\n');
  assert.match(problems, /catalogue needs canonical IDs for layout/);
  assert.match(problems, /3\/6 axes:.*title words \(铁路\)/);
});

test('art catalogue detects shipped template rules after the title and manifest are replaced', (t) => {
  const p = catalogue(t)(profiles.original.id, profiles.original.look, profiles.original);
  mkdirSync(p.path('game'));
  const rules = p.path('game', 'rules.js');
  for (const starter of ['browser', 'realtime', 'scene', '3d', 'starter-godot', 'starter-unity']) {
    const source = readFileSync(new URL(`../../kits/engine-templates/${starter}/game/rules.js`, import.meta.url), 'utf8');
    writeFileSync(rules, source.replace(/^\/\/ GA-STARTER-SAMPLE[^\n]*\n/, ''));
    assert.match(lookProblems(p).join('\n'), /template sample is still present/, starter);
  }
  writeFileSync(rules, 'window.GAME_RULES = {};');
  assert.deepEqual(lookProblems(p), []);
});

test('project style binds an independent current-build review to palette, art bible and fonts', async (t) => {
  const game = catalogue(t)('a', { ...paper, style: 'typographic-map' }, {
    catalogue: profiles.original.catalogue,
    i18n: { locales: ['fr'], default: 'fr' },
    entry: 'game/index.html',
    style: { source: 'project', artBible: 'design/art.md', palette: 'design/palette.json', fonts: ['game/font.woff2'] },
  });
  for (const dir of ['game', 'design', 'qa']) mkdirSync(game.path(dir));
  writeFileSync(game.path('game/index.html'), '<title>Carte</title>');
  writeFileSync(game.path('game/font.woff2'), 'test font bytes');
  writeFileSync(game.path('design/art.md'), '# Carte\nLes lignes montrent le voyage.');
  writeFileSync(game.path('design/palette.json'), '["#000000", "#ecd8b0"]');
  const style = await projectStyle(game);
  assert.equal((await reviewedLook(game)).status, 'NOT_RUN');
  for (const [index, [file, width, height]] of [
    ['desktop', 1280, 800], ['phone', 390, 844], ['mid', 400, 200], ['result', 400, 200],
  ].entries()) {
    await sharp({ create: { width, height, channels: 3, background: { r: index, g: 0, b: 0 } } })
      .png().toFile(game.path('qa', file + '.png'));
  }
  const review = {
    reviewer: 'reader', builder: 'author', verdict: 'pass', visualReviewerDecided: true,
    projectStyleDigest: style.digest,
    session: { buildDigest: playableIdentity(game.root, game.manifest).digest },
    visualEvidence: {
      openings: { fr: { desktop: 'qa/desktop.png', phone: 'qa/phone.png' } },
      midPlay: 'qa/mid.png', result: 'qa/result.png',
    },
  };
  const file = game.path('qa/art-review.json');
  writeFileSync(file, JSON.stringify({ ...review, reviewer: 'author' }));
  assert.equal((await reviewedLook(game)).status, 'NOT_RUN');
  writeFileSync(file, JSON.stringify(review));
  assert.equal((await reviewedLook(game)).status, 'PASS');
  writeFileSync(game.path('design/palette.json'), '["#030402"]');
  assert.equal((await reviewedLook(game)).status, 'NOT_RUN');
  game.manifest.style.artBible = '../outside.md';
  await assert.rejects(projectStyle(game), /invalid package path/);
});
