import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { loadEnv } from './env.mjs';
import { openBrowser, openGame, serve, UsageError } from './runtime.mjs';

export async function saveReplay(ctx, name, replay) {
  if (!ctx.shotsDir) return null;
  const file = path.join(ctx.shotsDir, `${name}-replay.json`);
  await mkdir(ctx.shotsDir, { recursive: true });
  await writeFile(file, JSON.stringify({ version: 1, ...replay }, null, 2) + '\n', { mode: 0o600 });
  return path.relative(ctx.pkg.evidenceRoot ?? ctx.pkg.root, file).split(path.sep).join('/');
}

function difference(a, b, prefix = '$') {
  if (isDeepStrictEqual(a, b)) return null;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return prefix;
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const field = `${prefix}[${JSON.stringify(key)}]`;
    if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) return field;
    const problem = difference(a[key], b[key], field);
    if (problem) return problem;
  }
  return prefix;
}

export async function parityDifference(page, env, { extended, observed, expected } = {}) {
  const browser = await page.evaluate((structured) => {
    const api = window.__GA__;
    return structured ? { state: api.env.snapshot().state, hash: api.env.hash() }
      : { state: api.state(), hash: window.__GA_AGENTS__.hash(api.state()) };
  }, Boolean(extended));
  const headless = env.snapshot().state;
  return { path: difference(headless, browser.state) ?? difference(expected, observed),
    hashes: { browser: browser.hash, headless: env.hash() } };
}

async function replayBrowser(open, script) {
  const run = async () => {
    const game = await open();
    try {
      const value = await game.page.evaluate(({ seed, actions }) =>
        window.__GA_AGENTS__.runScript(seed, actions), script);
      if (script.waitMs) {
        await game.page.waitForTimeout(script.waitMs);
        const hash = await game.page.evaluate(() => window.__GA_AGENTS__.hash(window.__GA__.state()));
        value.drift = hash !== value.hashes.at(-1);
      }
      return value;
    } finally { await game.context.close(); }
  };
  const a = await run();
  const b = script.waitMs ? a : await run();
  const index = a.hashes.findIndex((hash, step) => b.hashes[step] !== hash);
  return { matches: !a.drift && !a.missing.length && !b.missing.length && index < 0,
    step: index, missing: a.missing[0] ?? b.missing[0], drift: a.drift ?? false,
    path: difference(a.state, b.state) };
}

async function replayEnvironment(game, pkg, script) {
  const env = await loadEnv(pkg.root);
  const { page } = game;
  const extended = script.mode === 'structured';
  try {
    const call = (op, value) => page.evaluate(([op, value, extended]) => {
      const api = window.__GA__;
      if (!extended) {
        api[op](value);
        return { hash: window.__GA_AGENTS__.hash(api.state()) };
      }
      const result = api.env[op](value);
      return { result, hash: api.env.hash() };
    }, [op, value, extended]);
    const compare = async (op, value, expected, phase, step) => {
      const browser = await call(op, value);
      if (browser.hash === env.hash() && (!extended || isDeepStrictEqual(expected, browser.result))) return null;
      return { matches: false, phase, step, difference: await parityDifference(page, env,
        { extended, expected, observed: browser.result }) };
    };
    const expected = env.reset(script.descriptor);
    const initial = await compare('reset', script.descriptor, expected, 'reset', 0);
    if (initial) return initial;
    for (const [i, action] of script.actions.entries()) {
      const snapshot = extended && i < 2 ? env.snapshot() : null;
      const browserSnapshot = snapshot && (await call('snapshot')).result;
      const request = extended ? action : { action };
      const stepped = await compare('step', action, env.step(request), 'step', i + 1);
      if (stepped) return stepped;
      if (snapshot) {
        const restored = await compare('restore', browserSnapshot, env.restore(snapshot), 'restore', i + 1);
        if (restored) return restored;
        const continued = await compare('step', action, env.step(request), 'continuation', i + 1);
        if (continued) return continued;
      }
    }
    return { matches: true, steps: script.actions.length };
  } finally { env.close(); }
}

export async function replayCommand(pkg, file) {
  const script = JSON.parse(await readFile(file, 'utf8'));
  if (script?.version !== 1 || !['browser', 'legacy', 'structured'].includes(script.mode) || !Array.isArray(script.actions)) {
    throw new UsageError('expected a version 1 evaluator replay');
  }
  const browser = await openBrowser(undefined, { manifest: pkg.manifest });
  let server;
  try {
    server = await serve(pkg.root);
    const open = async () => {
      const game = await openGame(browser, pkg, server.base, { seed: script.seed ?? 17 });
      if (game.agentReady) return game;
      await game.context.close();
      throw new Error(game.readinessError ?? 'Expose the Game API before replay.');
    };
    let result;
    if (script.mode === 'browser') result = await replayBrowser(open, script);
    else {
      const game = await open();
      try { result = await replayEnvironment(game, pkg, script); }
      finally { await game.context.close(); }
    }
    console.log(JSON.stringify(result));
    return result.matches ? 0 : 1;
  } finally {
    await server?.close();
    await browser.close();
  }
}
