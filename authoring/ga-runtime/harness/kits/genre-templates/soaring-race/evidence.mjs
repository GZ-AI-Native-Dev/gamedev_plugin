import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPackage, openBrowser, openGame, serve } from '../../../cli/lib/runtime.mjs';
import { loadEnv } from '../../../cli/lib/env.mjs';

const [directory, ...packages] = process.argv.slice(2);
if (!directory || !packages.length) throw new Error('Usage: node evidence.mjs <output> <materialized package>...');
const browser = await openBrowser();
const readState = (page) => page.evaluate(() => window.__GA__.snapshot());
const firstClimb = ({ observation: o }, state) => o.bank > 0 && o.vario > 1.1 && state.turn > 18;

async function openPhone(pkg, base, width, height, dpr, lang) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr,
    isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    const response = await page.goto(base + '/' + pkg.manifest.entry + '?seed=1&fast=1&lang=' + lang);
    assert.equal(response.status(), 200);
    await page.waitForFunction(() => window.__GA_READY__ === true);
    return { page, context, apiReady: true, errors };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function recordRace(page, policy, output, env) {
  const first = await readState(page);
  env.reset(1);
  assert.deepEqual(first, env.snapshot().state);
  const initialRenderer = await page.evaluate(() => window.__GA_PERF__());
  await page.locator('#pause').click();
  assert.equal(await page.locator('#resume').isVisible(), true);
  await page.locator('#resume').click();
  await page.locator('#locale').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  assert.deepEqual(await readState(page), first);
  await page.locator('#locale').click();
  await page.locator('[data-ga-action="faster"]').click();
  await page.locator('[data-ga-confirmed="faster"]:visible').waitFor();
  let model = env.step({ action: 'faster' });
  let race = await readState(page);
  assert.deepEqual(race, env.snapshot().state);
  const plan = [];
  let midIndex = -1;
  while (model.active.length && plan.length < env.manifest.playtest.maxSteps) {
    const move = policy.act({ observation: model.observation, legal: model.legal });
    model = env.step({ action: move });
    const state = env.snapshot().state;
    if (midIndex === -1 && firstClimb(model, state)) midIndex = plan.length;
    plan.push({ move, state });
  }
  assert.equal(model.status, 'won', 'the headless plan should finish within the episode cap');
  assert(midIndex >= 0, 'the informed run should show a substantial climb');
  let mid = null;
  for (let index = 0; index < plan.length;) {
    const from = index;
    if (plan[index].move === 'wait') {
      while (index < plan.length && plan[index].move === 'wait' && index - from < 20) {
        index++;
        if (index - 1 === midIndex) break;
      }
      const observed = await page.evaluate((count) => {
        const g = window.__GA__;
        const hold = document.querySelector('[data-ga-action="wait"]');
        return Array.from({ length: count }, () => {
          hold.click();
          return g.snapshot();
        });
      }, index - from);
      assert.deepEqual(observed, plan.slice(from, index).map(({ state }) => state));
      race = observed.at(-1);
    } else {
      await page.locator(`[data-ga-action="${plan[index].move}"]`).click();
      race = await readState(page);
      assert.deepEqual(race, plan[index].state);
      index++;
    }
    if (index - 1 === midIndex) {
      await page.waitForTimeout(320);
      await page.screenshot({ path: path.join(output, 'mid-play.png') });
      mid = { turn: race.turn, renderer: await page.evaluate(() => window.__GA_PERF__()) };
    }
  }
  assert(mid, 'the replay should show a substantial climb');
  assert.equal(race.status, 'won');
  await page.locator('#end:visible').waitFor();
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(output, 'result.png') });
  const outcome = await page.evaluate(() => window.GAME_RULES.env.verify(window.__GA__.state()));
  assert.deepEqual(outcome, env.verify());
  console.log(JSON.stringify({ result: race.status, turns: race.turn, ...outcome,
    initialRenderer, midRenderer: mid.renderer, parity: 'exact' }));
  await page.locator('#restart').click();
  assert.deepEqual(await readState(page), first);

  const loss = await page.evaluate(() => {
    const game = window.__GA__;
    const limit = window.GAME_RULES.DAYS[game.state().day].ticks;
    for (let i = 0; i < limit && game.status() === 'playing'; i++) {
      const legal = new Set(game.legalActions().map(({ id }) => id));
      game.step(['slower', 'steeper', 'wait'].find((action) => legal.has(action)));
    }
    return game.snapshot();
  });
  assert.equal(loss.status, 'lost');
  await page.locator('#end:visible').waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(output, 'loss.png') });
  console.log(JSON.stringify({ result: loss.status, ending: loss.ending, turns: loss.turn }));
  await writeFile(path.join(output, 'flight.json'), JSON.stringify({ seed: 1, actions: ['faster', ...plan.map(({ move }) => move)],
    initial: first, initialRenderer, mid, terminal: race, outcome, loss }, null, 2) + '\n');

}

try {
  for (const root of packages) {
    const pkg = loadPackage(root);
    const server = await serve(pkg.root);
    const output = path.resolve(directory, pkg.manifest.id);
    await mkdir(output, { recursive: true });
    const policy = await import(pathToFileURL(pkg.path(pkg.manifest.baselines.informed)));
    const env = await loadEnv(pkg.root);
    console.log(pkg.manifest.id + ' -> ' + output);
    try {
      for (const [name, width, height, dpr] of [['desktop', 1280, 800, 1], ['phone', 390, 844, 3]]) {
        for (const lang of ['en', 'zh-CN']) {
          const { page, context, apiReady, readinessError, errors } = name === 'phone'
            ? await openPhone(pkg, server.base, width, height, dpr, lang)
            : await openGame(browser, pkg, server.base, { viewport: { width, height }, lang, seed: 1 });
          try {
            assert.equal(apiReady, true, [readinessError, ...errors].filter(Boolean).join(' | '));
            await page.locator('[data-ga-prompt="faster"]:visible').waitFor();
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({ path: path.join(output, `first-${name}-${lang}.png`), scale: 'css' });
            if (name === 'desktop' && lang === 'en') await recordRace(page, policy, output, env);
            if (name === 'phone') {
              const layout = await page.locator('[data-ga-action]:visible').evaluateAll((nodes) => nodes.map((node) => {
                const { top, left, bottom, right, width, height } = node.getBoundingClientRect();
                return { top, left, bottom, right, width, height };
              }));
              assert.equal(layout.length, 5);
              assert(layout.every((rect) => rect.width >= 44 && rect.height >= 44 &&
                rect.top >= 0 && rect.left >= 0 && rect.right <= width && rect.bottom <= height));
              const promptTouchesInstruments = await page.evaluate(() => {
                const prompt = document.querySelector('[data-ga-prompt="faster"]').getBoundingClientRect();
                const panel = document.querySelector('#stats').getBoundingClientRect();
                return prompt.left < panel.right && prompt.right > panel.left &&
                  prompt.top < panel.bottom && prompt.bottom > panel.top;
              });
              assert.equal(promptTouchesInstruments, false, 'the tutorial prompt should leave the instruments readable');
              await page.locator('[data-ga-action="faster"]').tap();
              await page.locator('[data-ga-confirmed="faster"]:visible').waitFor();
              assert.equal((await readState(page)).turn, 1);
            }
            assert.deepEqual(errors, []);
          } finally { await context.close(); }
        }
      }
    } finally {
      env.close();
      await server.close();
    }
  }
} finally { await browser.close(); }
