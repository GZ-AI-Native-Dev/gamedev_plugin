import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { frameMetrics } from '../lib/art.mjs';
import { tableProblems } from '../lib/i18n.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const cli = fileURLToPath(new URL('../ga.mjs', import.meta.url));
const examples = {
  plain: {
    opening: ['#hud', 'Day 1/10 · Harvest 0/2', '第 1/10 天 · 收成 0/2'],
    control: ['[data-ga-action="tend-plot-0"] .tag', 'Tend', '照料'],
    win: ['#hud', 'Harvest saved', '收成保住了'],
    loss: ['#hud', 'Frost took the crop', '庄稼冻坏了'],
  },
  realtime: {
    opening: ['#score', 'Sparks 0 / 4', '火花 0 / 4'],
    control: ['#yard', 'Three lanes with sparks and striped barriers approaching a crossing.', '三条车道上的火花和条纹路障正接近道口。', 'aria-label'],
    win: ['#message', 'You cleared the yard.', '驶过了道岔场。'],
    loss: ['#message', 'You hit a barrier.', '撞上路障了。'],
  },
  scene: {
    opening: ['#counter', 'Approach · 01/22', '入口 · 01/22'],
    control: ['[data-ga-action="upper"]', 'Latch upper relay', '扣合上方继电器', 'aria-label'],
    win: ['#counter', 'Grid live', '电网已通'],
    loss: ['#counter', 'Line down', '线路中断'],
  },
  '3d': {
    opening: ['#brief', 'Disable the scout', '击落巡逻机'],
    control: ['[data-ga-action="forward"]', 'Forward', '前进', 'aria-label'],
    win: ['#brief', 'Relay secured', '中继站已占领'],
    loss: ['#brief', 'Armor lost', '装甲耗尽'],
  },
};

function expectCopy(page, example, lang) {
  const [selector, en, zh, attr] = example;
  return page.waitForFunction(({ selector, expected, attr }) => {
    const el = document.querySelector(selector);
    const copy = attr ? el?.getAttribute(attr) : el?.textContent;
    return copy?.includes(expected);
  }, { selector, expected: lang === 'en' ? en : zh, attr });
}

async function assertMobileFit(page) {
  assert.deepEqual((await frameMetrics(page)).textOverlaps, []);
  const clipped = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const clipped = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || el.closest('script, style, [hidden]')) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== 'visible' || Number(style.opacity) <= 0.05) continue;
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some((r) => r.width > 1 && r.height > 1
          && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1))) {
        clipped.push(node.textContent.trim());
      }
    }
    return clipped;
  });
  assert.deepEqual(clipped, []);
}

test('fresh starters localize phone layouts, controls and both endings without changing game state', async (t) => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ga-starter-i18n-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const browser = await openBrowser();
  t.after(() => browser.close());

  for (const [engine, copy] of Object.entries(examples)) {
    await t.test(engine, async () => {
      const dir = path.join(tmp, engine);
      const args = [cli, 'init', dir, '--engine', engine, '--id', 'starter-i18n', '--title', 'Starter test'];
      if (engine === 'plain') args.push('--title-zh', '起步测试');
      execFileSync(process.execPath, args);
      assert.deepEqual(tableProblems(loadPackage(dir)), []);
      const server = await serve(dir);
      const runs = [];
      try {
        for (const lang of ['en', 'zh-CN']) {
          const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
          const errors = [];
          page.on('pageerror', (error) => errors.push(error.message));
          try {
            if (engine === 'scene') {
              // The first line changes after 2.3 seconds. Observe it even if
              // the driver is still measuring the rest of the opening screen.
              await page.addInitScript(() => {
                const observer = new MutationObserver(() => {
                  const line = document.querySelector('#bubble[data-ga-life-speech]:not([hidden]) #line');
                  if (!line) return;
                  window.sceneOpeningLine = line.textContent;
                  observer.disconnect();
                });
                observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-ga-life-speech'] });
              });
            }
            const fast = engine === 'realtime' || engine === '3d' ? '&fast=1' : '';
            await page.goto(`${server.base}/game/index.html?lang=${lang}&seed=7${fast}`);
            await page.waitForFunction(() => window.__GA__?.version === 1);
            assert.equal(await page.locator('html').getAttribute('lang'), lang);
            assert.equal(/\p{Script=Han}/u.test(await page.title()), lang === 'zh-CN');
            await expectCopy(page, copy.opening, lang);
            await expectCopy(page, copy.control, lang);
            await assertMobileFit(page);

            if (engine === 'plain') {
              await page.evaluate(() => {
                for (let i = 0; i < 6; i++) window.__GA__.step('tend-plot-0');
              });
              await expectCopy(page, ['#ceremony', 'Harvest!', '丰收！'], lang);
            }
            if (engine === 'scene') {
              await page.waitForFunction(() => window.sceneOpeningLine !== undefined);
              assert.equal(await page.evaluate(() => window.sceneOpeningLine),
                lang === 'en' ? 'Match the open ports.' : '对准两处接口。');
              await page.getByRole('button', { name: lang === 'en' ? 'Talk to keeper' : '和站务员说话' }).tap();
              await expectCopy(page, ['#line', 'ports meet.', '接口对齐了。'], lang);
              await page.evaluate(() => {
                const G = window.__GA__;
                for (let i = 0; i < 6; i++) {
                  G.step(G.legalActions().find((action) => G.actionTags(action).includes('K1:follow')));
                }
              });
              await expectCopy(page, ['#stamp', 'SECTOR LIVE', '本区通电'], lang);
              await assertMobileFit(page);
            }

            const winning = await page.evaluate((engine) => {
              const G = window.__GA__;
              for (let i = 0; i < 150 && G.status() === 'playing'; i++) {
                const s = G.state();
                if (engine === 'plain') G.step('wait');
                if (engine === 'scene') G.step(G.legalActions().find((action) => G.actionTags(action).includes('K1:follow')));
                if (engine === 'realtime') {
                  const { spark } = s.waves[s.nextWave];
                  G.step(s.lane < spark ? 'right' : s.lane > spark ? 'left' : 'wait');
                }
                if (engine === '3d') {
                  const pulse = G.legalActions().find(({ id }) => id === 'pulse');
                  if (s.scout.hp) G.step('fire');
                  else if (s.z > -2) G.step('forward');
                  else if (pulse && G.actionTags(pulse).includes('K1:follow')) G.step(pulse);
                  else G.step('wait');
                }
              }
              return { status: G.status(), state: G.state() };
            }, engine);
            assert.equal(winning.status, 'won');
            await expectCopy(page, copy.win, lang);
            await assertMobileFit(page);
            const losing = await page.evaluate(() => {
              const G = window.__GA__;
              G.reset(7);
              for (let i = 0; i < 150 && G.status() === 'playing'; i++) G.step('wait');
              return { status: G.status(), state: G.state() };
            });
            assert.equal(losing.status, 'lost');
            await expectCopy(page, copy.loss, lang);
            await assertMobileFit(page);
            assert.deepEqual(errors, []);
            runs.push({ winning, losing });
          } finally {
            await page.close();
          }
        }
        assert.deepEqual(runs[0], runs[1]);
      } finally {
        await server.close();
      }
    });
  }
});
