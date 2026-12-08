import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openBrowser, openGame, loadPackage, serve } from '../../../cli/lib/runtime.mjs';

const [outputRoot, ...roots] = process.argv.slice(2);
if (!outputRoot || !roots.length) {
  throw new Error('Usage: node harness/kits/genre-templates/traffic-3d/evidence.mjs <evidence-dir> <package>...');
}
const packages = roots.map(loadPackage);
const browser = await openBrowser(undefined, { manifest: packages[0].manifest });

async function checkLive(page, policy, output, name, lang) {
  const start = () => page.evaluate(() => window.__GA__.snapshot());
  const before = await start();
  await page.locator('#pause').click();
  assert(await page.locator('#resume').isVisible());
  await page.locator('#resume').click();
  await page.locator('#locale').click();
  assert.equal(await page.locator('html').getAttribute('lang'), lang === 'en' ? 'zh-CN' : 'en');
  assert.deepEqual(await start(), before);
  await page.locator('#locale').click();
  let view;
  let mid = false;
  let turns = 0;
  for (;;) {
    view = await page.evaluate(() => {
      const api = window.__GA__;
      return { observation: window.GAME_RULES.env.observe(api.state()), legal: api.legalActions(), status: api.status() };
    });
    if (view.status !== 'playing') break;
    if (!mid && view.observation.junctions.every((j) => j.open)) {
      mid = true;
      await page.screenshot({ path: path.join(output, 'mid-play-' + name + '-' + lang + '.png') });
    }
    const id = policy.act(view);
    await page.locator(`[data-ga-action="${id}"]`).click({ timeout: 5000 });
    assert(++turns <= view.observation.periods * 6, 'Replay did not finish');
  }
  assert(mid, 'Replay ended before all gates opened');
  await page.screenshot({ path: path.join(output, 'result-' + name + '-' + lang + '.png') });
  assert.equal(view.status, 'won', 'Informed policy should win seed 1');
  await page.locator('#restart').click();
  assert.deepEqual(await start(), before);
  console.log(`${name}/${lang} won in ${turns} visible clicks; ${view.observation.avgDelay} s avg wait`);
}

const failures = [];
try {
  for (const pkg of packages) {
    const policy = await import(pathToFileURL(pkg.path(pkg.manifest.baselines.informed)));
    const output = path.resolve(outputRoot, pkg.manifest.id);
    await mkdir(output, { recursive: true });
    const server = await serve(pkg.root);
    try {
      for (const [name, width, height, dpr] of [['desktop', 1280, 800, 1], ['phone', 390, 844, 3]]) {
        for (const lang of ['en', 'zh-CN']) {
          const { page, context, errors, apiReady, readinessError } = await openGame(browser, pkg, server.base, {
            seed: 1, fast: false, viewport: { width, height }, lang, deviceScaleFactor: dpr, timeout: 14000, injectAgent: false,
          });
          try {
            assert(apiReady, [readinessError, ...errors].filter(Boolean).join(' | '));
            assert.deepEqual(errors, []);
            const opening = await page.locator('[data-ga-action="main-0"]').boundingBox();
            assert(opening && opening.x >= 0 && opening.y >= 0 && opening.x + opening.width <= width && opening.y + opening.height <= height);
            await page.screenshot({ path: path.join(output, `first-${name}-${lang}.png`) });
            const card = await page.locator('.gate[data-open="true"]').boundingBox();
            const hint = await page.locator('[data-ga-prompt="main-0"]').boundingBox();
            assert(card && hint && (hint.y + hint.height <= card.y + 1 || hint.y >= card.y + card.height - 1
              || hint.x + hint.width <= card.x + 1 || hint.x >= card.x + card.width - 1),
            'The opening hint covers its gate controls');
            const mast = await page.locator('#mast').boundingBox();
            assert(mast && hint.y >= mast.y + mast.height - 1, 'The opening hint covers the status display');
            await checkLive(page, policy, output, name, lang);
            assert.deepEqual(errors, []);
          } catch (error) {
            failures.push(`${pkg.manifest.id}/${name}/${lang}: ${error.message}`);
          } finally { await context.close(); }
        }
      }
      console.log(output);
    } finally { await server.close(); }
  }
} finally { await browser.close(); }

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
