import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPackage, openBrowser, openGame, serve } from '../../cli/lib/runtime.mjs';

const [out, ...roots] = process.argv.slice(2);
if (!out || !roots.length) throw new Error('Usage: node harness/kits/genre-templates/evidence.mjs <evidence-dir> <package>...');
const browser = await openBrowser();
try {
  for (const root of roots) {
    const pkg = loadPackage(root);
    const policy = await import(pathToFileURL(pkg.path(pkg.manifest.baselines.informed)));
    const server = await serve(pkg.root);
    const output = path.resolve(out, path.basename(root));
    await mkdir(output, { recursive: true });
    try {
      for (const [name, width, height] of [['desktop', 1280, 800], ['phone', 390, 844]]) {
        for (const lang of ['en', 'zh-CN']) {
          const { page, context, errors, apiReady, readinessError } = await openGame(browser, pkg, server.base,
            { seed: 1, fast: false, viewport: { width, height }, lang });
          try {
            if (!apiReady || errors.length) throw new Error([readinessError, ...errors].filter(Boolean).join(' | '));
            await page.screenshot({ path: path.join(output, `first-${name}-${lang}.png`) });
            if (name !== 'desktop' || lang !== 'en') continue;
            const snapshot = () => page.evaluate(() => window.__GA__.snapshot());
            const atStart = JSON.stringify(await snapshot());
            await page.locator('#pause').click();
            if (!(await page.locator('#resume').isVisible())) throw new Error('Pause did not open');
            await page.locator('#resume').click();
            await page.locator('#locale').click();
            if (await page.locator('html').getAttribute('lang') !== 'zh-CN' ||
                JSON.stringify(await snapshot()) !== atStart) throw new Error('Language switch changed the episode');
            await page.locator('#locale').click();
            let turns = 0;
            while (true) {
              const view = await page.evaluate(() => {
                const G = window.__GA__;
                return { observation: window.GAME_RULES.env.observe(G.state()), legal: G.legalActions(), status: G.status() };
              });
              if (view.status !== 'playing') {
                await page.screenshot({ path: path.join(output, 'result.png') });
                console.log(`${pkg.manifest.id}: ${view.status} after ${turns} visible clicks; ${view.observation.good}/${view.observation.target}`);
                if (view.status !== 'won') throw new Error('The informed browser replay lost');
                break;
              }
              const id = policy.act(view);
              await page.locator(`[data-ga-action="${id}"]`).click({ timeout: 5000 });
              if (++turns === 13) await page.screenshot({ path: path.join(output, 'mid-play.png') });
              if (turns >= pkg.playtest.maxSteps) throw new Error('Visible replay did not reach an ending');
            }
            await page.locator('#restart').click();
            if (JSON.stringify(await snapshot()) !== atStart) throw new Error('Restart did not restore seed 1');
            await page.waitForFunction(() => window.__GA__.status() === 'playing');
          } finally { await context.close(); }
        }
      }
      const copy = JSON.parse(await readFile(pkg.path('game/i18n/en.json'), 'utf8'));
      console.log(`${copy.title}: ${output}`);
    } finally { await server.close(); }
  }
} finally { await browser.close(); }
