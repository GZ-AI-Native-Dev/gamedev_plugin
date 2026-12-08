import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { fetchAsset } from '../lib/assets-fetch.mjs';
import { checkManifest, pngHasAlpha } from '../lib/assets.mjs';
import { loadPackage, openBrowser, openGame, serve } from '../lib/runtime.mjs';
import { listStylePacks, scanStyleSource, styleConformance, stylePackDigest, styleReview } from '../lib/styles.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const temp = (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ga-styles-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const byId = (rows) => rows.map(({ id }) => id);

test('styling Action RPG keeps the template’s realtime engine declaration', (t) => {
  const root = path.join(temp(t), 'action');
  execFileSync(process.execPath, [path.join(repo, 'harness/cli/ga.mjs'), 'init', root, '--id', 'action',
    '--title', 'Vent service', '--template', 'action-rpg', '--style', 'bold-comic']);
  const { manifest } = loadPackage(root);
  assert.equal(manifest.engine, 'realtime');
  assert.equal(manifest.style.pack, 'bold-comic');
});

test('Room Management stations fit phone layouts and dark packs provide readable opening labels', async (t) => {
  const dir = temp(t);
  const browser = await openBrowser();
  t.after(() => browser.close());
  for (const pack of [null, 'cozy-pixel', 'monochrome-dither']) {
    const root = path.join(dir, pack ?? 'default');
    execFileSync(process.execPath, [path.join(repo, 'harness/cli/ga.mjs'), 'init', root,
      '--id', 'bakery', '--title', 'Bakery', '--template', 'room-management', ...(pack ? ['--style', pack] : [])]);
    const pkg = loadPackage(root);
    const server = await serve(root);
    try {
      for (const lang of ['en', 'zh-CN']) {
        for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
          const { page, context, apiReady } = await openGame(browser, pkg, server.base, { lang, viewport });
          try {
            assert(apiReady);
            await page.locator('.station').first().waitFor();
            const clipped = await page.locator('.station').evaluateAll((stations) => stations
              .filter((station) => {
                const { left, right } = station.getBoundingClientRect();
                return left < 0 || right > innerWidth;
              }).map((station) => station.dataset.gaAction));
            assert.deepEqual(clipped, [], [pack, lang, viewport.width].join('/'));
            if (pack) {
              const colors = await page.locator('#mast h1, #mast .goal').evaluateAll((labels) => labels.map((label) => {
                const { color, backgroundColor } = getComputedStyle(label);
                return { color, backgroundColor };
              }));
              const luminance = (rgb) => rgb.match(/\d+/g).map(Number).reduce((total, value, i) => {
                const c = value / 255;
                return total + [0.2126, 0.7152, 0.0722][i] *
                  (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
              }, 0);
              assert.equal(colors.length, 2);
              for (const { color, backgroundColor } of colors) {
                assert.match(backgroundColor, /^rgb\(/, 'opening copy needs an opaque backing');
                const [dark, light] = [luminance(color), luminance(backgroundColor)].sort((a, b) => a - b);
                assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, [pack, lang, viewport.width].join('/'));
              }
            }
          } finally { await context.close(); }
        }
      }
    } finally { await server.close(); }
  }
});

async function styleCheck(t, pkg) {
  const browser = await openBrowser();
  t.after(() => browser.close());
  const server = await serve(pkg.root);
  t.after(() => server.close());
  return () => styleConformance(repo, { pkg, browser, base: server.base });
}

test('ga init copies style provenance and the gate accepts only pinned kit fonts and licences', async (t) => {
  const root = path.join(temp(t), 'styled');
  execFileSync(process.execPath, [path.join(repo, 'harness/cli/ga.mjs'), 'init', root, '--id', 'styled',
    '--title', 'Styled game', '--style', 'flat-vector']);
  const pack = listStylePacks(repo).find(({ id }) => id === 'flat-vector');
  const pkg = loadPackage(root);
  const ledger = JSON.parse(readFileSync(pkg.path('game', 'assets', 'manifest.json'), 'utf8'));
  const font = pack.assets.find(({ kind }) => kind === 'font');
  const fontDir = 'style-' + pack.id;
  assert.match(readFileSync(pkg.path('game', 'assets', fontDir, font.licensePath), 'utf8'), /SIL OPEN FONT LICENSE/i);
  assert.ok(ledger.assets.some(({ path, source }) => path === fontDir + '/' + font.path && source.license === font.license));
  assert.deepEqual(checkManifest(pkg).problems, []);
  assert.equal(existsSync(pkg.path('game', 'CREDITS.md')), false);
  for (const file of [font.path, font.licensePath]) {
    cpSync(pkg.path('game', 'assets', fontDir, file), pkg.path('game', 'style-pack', file));
  }
  const verify = await styleCheck(t, pkg);
  const healthy = await verify();
  assert.equal(healthy.status, 'PASS', JSON.stringify(healthy.details.problems));
  const cssFile = pkg.path('game', 'raw-colour.css');
  writeFileSync(cssFile, 'body { color: #123abc; padding: 17px; font-size: 21px }');
  const raw = await verify();
  assert.equal(raw.status, 'FAIL');
  assert.ok(raw.details.problems.some(({ id, path }) => id === 'STYLE003' && path === 'game/raw-colour.css'));
  rmSync(cssFile);

  pkg.manifest.look.style = 'voxel';
  const adapted = await verify();
  assert.equal(adapted.status, 'PASS', JSON.stringify(adapted.details.problems));
  assert.deepEqual(byId(adapted.details.warnings), ['STYLE009']);
  pkg.manifest.stylePackFidelity = true;
  const fidelity = await verify();
  assert.equal(fidelity.status, 'FAIL');
  assert.ok(byId(fidelity.details.problems).includes('STYLE009'));
  delete pkg.manifest.stylePackFidelity;
  pkg.manifest.look.style = pack.style;
  writeFileSync(pkg.path('game', 'style-pack', font.licensePath), 'changed licence');
  const changed = await verify();
  assert.equal(changed.status, 'FAIL');
  assert.ok(changed.details.problems.some(({ id, path: file }) =>
    id === 'STYLE002' && file === 'game/style-pack/' + font.licensePath));
});

test('hand-built styles permit raw paint, size, font and inline styling while retaining live declaration checks', async (t) => {
  const root = temp(t);
  mkdirSync(path.join(root, 'game'));
  mkdirSync(path.join(root, 'design'));
  const file = (...parts) => path.join(root, ...parts);
  const write = (relative, data) => writeFileSync(file(relative), data);
  write('ga.json', JSON.stringify({ id: 'project', title: 'Project', genre: 'fixture', version: '1',
    knowledgeGoal: 'fixture', entry: 'game/index.html',
    style: { source: 'project', artBible: 'design/art.md', palette: 'design/palette.json', fonts: [] } }));
  write('design/art.md', '# Ink and paper');
  write('design/palette.json', JSON.stringify({ palette: { ink: '#22303c', paper: '#f2e8d0' },
    properties: { '--project-font': 'system-ui, sans-serif', '--project-body': '18px' } }));
  write('game/index.html', '<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="style.css">' +
    '<button style="padding:17px">Play</button><canvas></canvas><script src="draw.js"></script>');
  const tokens = ':root { --ink: #22303c; --paper: #f2e8d0; --project-font: system-ui, sans-serif; --project-body: 18px; }';
  const rules = 'button { color: #22303c; background: var(--paper); font: var(--project-body) var(--project-font); }';
  const css = tokens + rules;
  const draw = (color) => `window.__GA__ = { version: 1 };
    const inks = ['${color}', 'rgba(34, 48, 60, .4)'];
    const ctx = document.querySelector('canvas').getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const body = parseFloat(css.getPropertyValue('--project-body'));
    const family = css.getPropertyValue('--project-font').trim();
    ctx.font = \`\${body}px \${family}\`;
    ctx.fillStyle = inks[0]; ctx.fillRect(0, 0, 20, 20);`;
  write('game/style.css', css + 'body { color: #123abc; padding: 17px; font: 21px serif }');
  write('game/draw.js', draw('#bada55'));
  const verify = await styleCheck(t, loadPackage(root));
  const healthy = await verify();
  assert.equal(healthy.status, 'PASS', JSON.stringify(healthy.details.problems));
  assert.deepEqual(healthy.details.checks, { STYLE003: 'NOT_APPLICABLE', STYLE004: 'NOT_APPLICABLE' });
  const expectProblem = (result, id, path, detail) => {
    assert.equal(result.status, 'FAIL');
    assert.ok(result.details.problems.some((row) => row.id === id && row.path === path && detail.test(row.message)),
      JSON.stringify(result.details.problems));
  };
  write('game/style.css', css + ':root { --project-body: 22px }');
  const offType = await verify();
  expectProblem(offType, 'STYLE008', 'game/index.html', /--project-body/);
  write('game/style.css', rules);
  expectProblem(await verify(), 'STYLE008', 'game/index.html', /#22303c/);
});

test('catalogue has eight distinct packs, coherent art families and all dimensions', () => {
  const packs = listStylePacks(repo);
  assert.ok(packs.length >= 8);
  assert.equal(new Set(packs.map(({ style }) => style)).size, packs.length);
  assert.deepEqual(new Set(packs.map(({ dimension }) => dimension)), new Set(['2d', '2.5d', '3d']));
  assert.ok(!byId(packs).some((id) => /harbou?r|storm/.test(id)));
  for (const pack of packs) {
    assert.match(stylePackDigest(repo, pack.id), /^[a-f0-9]{64}$/);
    const art = pack.assets.filter(({ kind }) => ['sprite', 'model', 'texture', 'tile'].includes(kind));
    assert.ok(art.length);
    art.forEach(({ author, sourceUrl }) => {
      assert.equal(author, pack.family.author);
      assert.equal(sourceUrl, pack.family.sourceUrl);
    });
  }
});

test('art approval is separate from integrity and gets invalidated by a new sample', (t) => {
  const root = temp(t);
  const id = 'cozy-pixel';
  cpSync(path.join(repo, 'harness/kits/style-packs', '_shared'), path.join(root, 'harness/kits/style-packs', '_shared'), { recursive: true });
  const addons = 'harness/kits/engine-templates/3d/game/vendor/three/addons';
  cpSync(path.join(repo, addons), path.join(root, addons), { recursive: true });
  cpSync(path.join(repo, 'harness/kits/style-packs', id), path.join(root, 'harness/kits/style-packs', id), { recursive: true });
  const dir = path.join(root, 'harness/kits/style-packs', id);
  const record = {
    reviewer: 'unit-test fixture only', host: 'fixture', builderSession: 'builder', reviewSession: 'reviewer',
    sampleDigest: stylePackDigest(root,id), verdict: 'pass', visualReviewerApproved: true, evidence: 'fixture', defects: [],
    ratings: Object.fromEntries('silhouette material lighting animation effects composition palette ui identity life'.split(' ').map((dimension) => [dimension,4])),
  };
  const review = (value) => writeFileSync(path.join(dir, 'review.json'), JSON.stringify(value));
  review({ ...record, visualReviewerApproved: false });
  assert.equal(styleReview(root,id).status,'NOT_RUN');
  review({ ...record, reviewSession: 'builder' });
  assert.equal(styleReview(root,id).status,'NOT_RUN');
  review({ ...record, ratings: { ...record.ratings, ui: 3 } });
  assert.equal(styleReview(root,id).status,'NOT_RUN');
  review(record);
  assert.equal(styleReview(root,id).status,'PASS');
  writeFileSync(path.join(dir,'sample.css'), '/* edited fixture sample */');
  assert.equal(styleReview(root,id).details.review.current,false);
  assert.equal(styleReview(root,id).status,'NOT_RUN');
});

test('source scanner flags raw values, duplicated kit, inline overrides and checker probes', () => {
  const { tokens } = listStylePacks(repo).find(({ id }) => id === 'flat-vector');
  const scan = (filename, data) => byId(scanStyleSource(filename,data,tokens));
  assert.deepEqual(scan('game/play.css', '.stage { padding: var(--ga-space-sm); background: var(--ga-sky); border: 0; }'), []);
  assert.deepEqual(scan('game/index.html', '<button class="target" style="top: 25%; left: 6px">Go</button>'), []);
  assert.ok(scan('game/play.css', '.ga-button { background: rebeccapurple; padding: 17px; }').includes('STYLE004'));
  assert.ok(scan('game/play.css', '.custom { gap: 7px; color: #123abc; }').includes('STYLE003'));
  assert.ok(scan('game/play.css', '.modal { backdrop-filter: blur(6px); }').includes('STYLE007'));
  assert.ok(scan('game/index.html', '<button style="font-family: Inter">Go</button>').includes('STYLE004'));
  assert.ok(scan('game/view.mjs', 'ctx.fillStyle = "#1a2b3c";').includes('STYLE003'));
  assert.ok(scan('game/view.mjs', 'const probe = navigator["webdriver"];').includes('STYLE006'));
  assert.ok(scan('game/index.html', '<img src="https://example.com/other-art.png">').includes('STYLE005'));
  assert.ok(scan('game/view.mjs', 'document.body.style.color = color;').includes('STYLE004'));
});

test('STYLE003 checks raw lengths in font shorthand even when the family uses a token', () => {
  const { tokens } = listStylePacks(repo).find(({ id }) => id === 'flat-vector');
  const scan = (font) => byId(scanStyleSource('game/play.css', `.stage { font: ${font}; }`, tokens));
  assert.deepEqual(scan('700 var(--ga-type-body)/1.25 var(--ga-font)'), []);
  assert.deepEqual(scan('var(--ga-type-body) "Face 12px", var(--ga-font)'), []);
  assert.deepEqual(scan('inherit'), []);
  assert.deepEqual(scan('700 18px/1.25 var(--ga-font)'), ['STYLE003']);
  assert.deepEqual(scan('clamp(.8rem, 2vw, 21px) var(--ga-font)'), ['STYLE003']);
  assert.deepEqual(scan('120% var(--ga-font)'), ['STYLE003']);
});

test('STYLE003 checks canvas font size against project tokens and pack tokens', () => {
  const { tokens: pack } = listStylePacks(repo).find(({ id }) => id === 'flat-vector');
  const project = { project: true, palette: { ink: '#22303c' }, properties: { '--body': '18px', '--weight': '700' } };
  const scan = (tokens, source, file = 'game/draw.js') => byId(scanStyleSource(file, source, tokens));
  for (const tokens of [project, pack]) {
    const sizeToken = tokens === project ? '--body' : '--ga-type-body';
    const css = 'const css = getComputedStyle(document.documentElement);';
    assert.deepEqual(scan(tokens, "ctx.font = '377px system-ui';"), ['STYLE003']);
    assert.deepEqual(scan(tokens, css + `ctx.font = \`\${css.getPropertyValue('${sizeToken}').trim()} \${family}\`;`), []);
    assert.deepEqual(scan(tokens, css +
      `const weight = 700, size = parseFloat(css.getPropertyValue('${sizeToken}'));\nctx.font = \`\${weight} \${size}px \${family}\`;`), []);
    const scaled = css + `\nconst base = parseFloat(css.getPropertyValue('${sizeToken}'));\n`;
    assert.deepEqual(scan(tokens, scaled + 'const size = Math.max(base, Math.round(base * cam.s));\nctx.font = `${size}px ${family}`;'), []);
    assert.deepEqual(scan(tokens, scaled + 'ctx.font = `${base * viewport.width / 1280}px ${family}`;'), []);
    assert.deepEqual(scan(tokens, scaled + 'ctx.font = `${Math.max(11, base * cam.s)}px ${family}`;'), ['STYLE003']);
    assert.deepEqual(scan(tokens, scaled + 'ctx.font = `${base + cam.s}px ${family}`;'), ['STYLE003']);
    assert.deepEqual(scan(tokens, scaled + 'ctx.font = `${Math.round(26 * cam.s)}px ${family}`;'), ['STYLE003']);
    assert.deepEqual(scan(tokens, 'ctx.font = `${viewport.width / 3}px ${family}`;'), ['STYLE003']);
    assert.deepEqual(scan(tokens, 'ctx.font = `${({ size: 22 }).size}px sans-serif`;'), ['STYLE003']);
    assert.deepEqual(scan(tokens, 'ctx.font = `${unrelatedSize} ${family}`;'), ['STYLE003']);
    assert.deepEqual(scan(tokens, css + "ctx.font = `${parseFloat(css.getPropertyValue('--unknown'))}px ${family}`;"), ['STYLE003']);
    assert.deepEqual(scan(tokens, `ctx.font = \`\${mock.getPropertyValue('${sizeToken}')} \${family}\`;`), ['STYLE003']);
    assert.deepEqual(scan(tokens, '<script>ctx.font = `${size}px ${family}`;</script>', 'game/index.html'), ['STYLE003']);
  }
  assert.deepEqual(scan(pack, "import tokens from './style-pack/tokens.mjs'; ctx.font = `${tokens.type.scale[1]}px ${family}`;"), []);
  assert.deepEqual(scan(pack, "import tokens from './style-pack/tokens.mjs'; ctx.font = `${tokens.type.scale[9]}px ${family}`;"), ['STYLE003']);
  assert.deepEqual(scan(pack, "ctx.font = `${getComputedStyle(document.documentElement).getPropertyValue('--ga-type-fluid-title')} ${family}`;"), []);
  assert.deepEqual(scan(project, "const tokens = { '--body': '18px' }; ctx.font = `${tokens['--body']} ${family}`;"), []);
  assert.deepEqual(scan(project, "const css = getComputedStyle(document.documentElement);" +
    "const tokens = { body: css.getPropertyValue('--body') }; const size = tokens.body; ctx.font = `${size} ${family}`;"), []);
  assert.deepEqual(scan(project, "const tokens = { '--body': '377px' }; ctx.font = `${tokens['--body']} ${family}`;"), ['STYLE003']);
});

test('chunky-8bit ships its checksum-pinned orchard atlas', () => {
  const pack = listStylePacks(repo).find(({ id }) => id === 'chunky-8bit');
  const atlas = pack.assets.find(({ path: file }) => file === 'orchard-atlas.png');
  assert.ok(atlas, 'The pack must declare its orchard atlas');
  const pin = path.join(repo, 'harness/kits/style-packs/_pinned', atlas.sha256);
  assert.equal(createHash('sha256').update(readFileSync(pin)).digest('hex'), atlas.sha256);
});

test('pinned file cache verifies the bytes and recognises alpha in indexed PNG sprites', async (t) => {
  const root = temp(t);
  const cache = path.join(root,'cache');
  mkdirSync(cache);
  const pkg = { manifest: { art: { line: 'open' } }, path: (...parts) => path.join(root,...parts) };
  const checksum = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const picture = await sharp(Buffer.from([1,2,3,255,4,5,6,0]), { raw: {width:2,height:1,channels:4} })
    .png({ palette: true }).toBuffer();
  const opaque = await sharp(Buffer.from([1,2,3,4,5,6]), { raw: {width:2,height:1,channels:3} })
    .png({ palette: true }).toBuffer();
  assert.equal(picture[25],3);
  assert.equal(pngHasAlpha(picture),true);
  assert.equal(pngHasAlpha(opaque),false);
  writeFileSync(path.join(cache, checksum(picture)),picture);
  const args = { url: 'https://example.invalid/sprite.png', license: 'CC0-1.0', author: 'Fixture',
    sha256: checksum(picture), pinnedCache: cache, kind: 'sprite', sourceKind: 'reuse' };
  await assert.rejects(fetchAsset(pkg, { ...args, url: 'http://example.invalid/sprite.png', httpsOnly: true }),
    /require HTTPS and SHA-256/);
  const { file } = await fetchAsset(pkg, { ...args, httpsOnly: true });
  assert.deepEqual(readFileSync(file),picture);
  assert.equal(checkManifest(pkg).ok,true);
  writeFileSync(path.join(cache, checksum(picture)),opaque);
  await assert.rejects(fetchAsset(pkg,{ ...args, out: 'tampered.png' }),/checksum mismatch/);
});
