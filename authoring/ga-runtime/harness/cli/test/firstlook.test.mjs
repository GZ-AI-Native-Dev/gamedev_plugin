import assert from 'node:assert/strict';
import { cpSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { firstlook, firstlookPrompt, scoreFirstlook } from '../lib/firstlook.mjs';
import { reviewFirstlookImage } from '../lib/firstlook.mjs';
import { loadPackage, openBrowser, serve } from '../lib/runtime.mjs';

const fixtures = new URL('./fixtures/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('firstlook-clear/ga.json', fixtures)));
let browser;
before(async () => { browser = await openBrowser(); });
after(async () => browser?.close());

async function withGame(t, variant, run) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-firstlook-test-'));
  cpSync(fileURLToPath(new URL(`firstlook-${variant}/`, fixtures)), root, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const server = await serve(root);
  try {
    return await run({ pkg: loadPackage(root), browser, base: server.base });
  } finally { await server.close(); }
}

async function run(t, variant, review, judge, firstlookKey) {
  return withGame(t, variant, async (ctx) => {
    if (firstlookKey) ctx.pkg.manifest.firstlook = firstlookKey;
    const calls = [];
    const result = await firstlook(ctx, (...args) => {
      assert.equal(args.length, 3, 'review only receives image, locale and phase');
      const [image, lang, phase] = args;
      assert.equal(image.subarray(1, 4).toString(), 'PNG');
      calls.push({ lang, phase, image });
      return review(lang, phase);
    }, judge);
    assert.equal(calls.length, 4);
    for (const lang of ['en', 'zh-CN']) {
      const [opening, after] = calls.filter((row) => row.lang === lang);
      assert.equal(opening.phase, 'opening');
      assert.equal(after.phase, 'after');
      assert.notDeepEqual(opening.image, after.image);
    }
    t.diagnostic(`${result.status} ${result.summary}`);
    return result;
  });
}

test('firstlook scoring accepts complete phrases and rejects word overlap, idle guesses and omissions', () => {
  const score = scoreFirstlook({
    about: 'Guide a cargo boat through a canal!',
    goal: 'Stop the cargo boat from getting past the gate',
    firstAction: '?',
  }, manifest.firstlook.en, 'en', 'opening');
  assert.equal(score.about.correct, true);
  assert.equal(score.goal.correct, false);
  assert.equal(score.firstAction.correct, false);
  const zh = scoreFirstlook({ confirmed: '水闸已升起。', nextAction: '点击「开动　货船」按钮' },
    manifest.firstlook['zh-CN'], 'zh-CN', 'after');
  assert.ok(Object.values(zh).every(({ correct }) => correct));
  const en = scoreFirstlook({ confirmed: 'Gate raised', nextAction: 'Click on the “Move the boat” button' },
    manifest.firstlook.en, 'en', 'after');
  assert.ok(Object.values(en).every(({ correct }) => correct));
});

// These deterministic reviewer doubles exercise live browser capture and host-side scoring.
test('firstlook passes when all five answers from the clear screenshots match in both locales', async (t) => {
  let judged = false;
  const result = await run(t, 'clear', (lang, phase) => Object.fromEntries(
    (phase === 'opening' ? ['about', 'goal', 'firstAction'] : ['confirmed', 'nextAction'])
      .map((field) => [field, manifest.firstlook[lang][field][0]])), () => { judged = true; });
  assert.equal(result.status, 'PASS');
  assert.equal(judged, false);
  assert.ok(result.details.rows.every(({ scores }) => Object.values(scores).every(({ correct }) => correct)));
});

test('firstlook fails riddle answers despite a working first action and two screenshots', async (t) => {
  const result = await run(t, 'riddle', (lang, phase) => phase === 'opening'
    ? { about: '?', goal: lang === 'en' ? 'Complete the alignment' : '完成调和', firstAction: '?' }
    : { confirmed: '?', nextAction: lang === 'en' ? 'Align' : '定向' });
  assert.equal(result.status, 'FAIL');
  assert.equal(result.details.rows.length, 4);
  assert.match(result.details.problems.join('\n'), /en opening: goal was "Complete the alignment"/);
  assert.match(result.details.problems.join('\n'), /zh-CN after: nextAction was "定向"/);
});

test('firstlook cannot pass without live reviewer answers', async (t) => {
  const result = await run(t, 'clear', () => { throw new Error('host offline'); });
  assert.equal(result.status, 'NOT_RUN');
  assert.equal(result.details.unavailable.length, 4);
});

test('default verification keeps screenshots local and applies the same scoring to current human ballots', async (t) => {
  await assert.rejects(reviewFirstlookImage(Buffer.alloc(0), 'en', 'opening'), /--firstlook-provider/);
  await withGame(t, 'clear', async (ctx) => {
    const capture = await firstlook(ctx);
    assert.equal(capture.status, 'NOT_RUN');
    const { buildDigest, contractSha256, rows } = capture.details;
    const ballot = { version: 1, buildDigest, contractSha256, reviewer: 'local-newcomer', screens: {} };
    for (const { lang, phase, screenshot, sha256 } of rows) {
      const fields = phase === 'opening' ? ['about', 'goal', 'firstAction'] : ['confirmed', 'nextAction'];
      const answers = Object.fromEntries(fields.map((field) => [field, manifest.firstlook[lang][field][0]]));
      (ballot.screens[lang] ??= {})[phase] = { screenshot, sha256, answers };
    }
    const finish = () => {
      writeFileSync(ctx.pkg.path('qa', 'firstlook.json'), JSON.stringify(ballot));
      return firstlook(ctx);
    };
    assert.equal((await finish()).status, 'PASS');
    ballot.screens.en.opening.answers.goal = '?';
    assert.match((await finish()).summary, /goal was/);
    ballot.screens.en.opening.sha256 = '0'.repeat(64);
    assert.match((await finish()).summary, /screenshot changed/);
    ballot.buildDigest = 'old';
    assert.match((await finish()).summary, /current build/);
  });
});

test('first-look reviewer asks for answers in the actual declared language', () => {
  assert.match(firstlookPrompt('fr', 'opening').prompt, /In French,/);
  assert.match(firstlookPrompt('ar', 'after').prompt, /In Arabic,/);
  assert.match(firstlookPrompt('en-GB', 'after').prompt, /In British English,/);
});

const weather = {
  en: {
    opening: { about: 'Forecast tomorrow’s weather', goal: 'Hoist tomorrow’s weather flag and keep the town’s trust',
      firstAction: 'Click the Warmer pennant' },
    after: { confirmed: 'Pennant clipped: Warmer.', nextAction: 'Click the Fair weather flag.' },
  },
  'zh-CN': {
    opening: { about: '预测明天的天气', goal: '升起明天的天气旗，让小镇的信任达到24', firstAction: '点击左侧橙色「升温」小旗' },
    after: { confirmed: '温度小旗已挂：升温', nextAction: '点击「晴」天气旗' },
  },
};
const weatherIntent = {
  en: { ...weather.en.opening, ...weather.en.after,
    about: 'Work out what conditions will be like the following day.',
    nextAction: 'Choose the control that marks clear skies.' },
  'zh-CN': { ...weather['zh-CN'].opening, ...weather['zh-CN'].after,
    about: '推断第二天的气象状况。', nextAction: '选表示无云的控件。' },
};
const weatherAnswers = (lang, phase) => weather[lang][phase];
const weatherJudge = async (inputs) => inputs.map(({ id, lang, field, answer }) => {
  const same = answer === (weather[lang]?.opening[field] ?? weather[lang]?.after[field]);
  return { id, same, reason: same ? 'Equivalent weather activity or control' : 'Different activity or control' };
});

test('sentence intents accept the Weather answers and call the semantic judge only for deterministic misses', async (t) => {
  const result = await run(t, 'clear', weatherAnswers, (inputs) => {
    assert.equal(inputs.length, 5, 'four misses plus one wrong-answer probe');
    assert.deepEqual(new Set(inputs.map(({ field }) => field)), new Set(['about', 'nextAction']));
    return weatherJudge(inputs);
  }, weatherIntent);
  assert.equal(result.status, 'PASS');
  assert.equal(result.details.rows.flatMap(({ scores }) => Object.values(scores))
    .filter(({ method, reason }) => method === 'semantic' && reason).length, 4);
});

test('firstlook rejects uncertainty, a wrong next control and an unrelated topic', async (t) => {
  const result = await run(t, 'clear', (lang, phase) => {
    const answers = { ...weatherAnswers(lang, phase) };
    if (phase === 'opening') {
      answers.goal = lang === 'en' ? "I don't know" : '不知道';
      answers.about = lang === 'en' ? 'Sort parcels in a warehouse' : '在仓库给包裹分类';
    } else {
      answers.nextAction = lang === 'en' ? 'Press Restart' : '按重新开始';
    }
    return answers;
  }, (inputs) => {
    assert.ok(inputs.every(({ field }) => field !== 'goal'));
    return weatherJudge(inputs);
  }, weatherIntent);
  assert.equal(result.status, 'FAIL');
  for (const { phase, scores } of result.details.rows) {
    const wrong = phase === 'opening' ? ['about', 'goal'] : ['nextAction'];
    assert.ok(wrong.every((field) => scores[field].correct === false));
  }
});

test('a judge that accepts the planted wrong answer leaves the semantic verdict pending', async (t) => {
  const result = await run(t, 'clear', weatherAnswers,
    async (inputs) => inputs.map(({ id }) => ({ id, same: true, reason: 'Everything matches' })), weatherIntent);
  assert.equal(result.status, 'NOT_RUN');
  assert.match(result.summary, /failed the wrong-answer probe/);
  assert.equal(result.details.rows[0].scores.about.correct, null);
});

test('the selected first-look host receives structured text-only judging cases', async (t) => {
  await withGame(t, 'clear', async (ctx) => {
    ctx.pkg.manifest.firstlook = weatherIntent;
    const adapter = ctx.pkg.path('judge-adapter.json');
    const script = ctx.pkg.path('judge-fixture.mjs');
    writeFileSync(script, `
      import { readFileSync, readdirSync } from 'node:fs';
      import path from 'node:path';
      import assert from 'node:assert/strict';
      let prompt = '';
      for await (const chunk of process.stdin) prompt += chunk;
      const schema = JSON.parse(readFileSync(process.env.GA_REVIEW_SCHEMA, 'utf8'));
      assert.equal(schema.properties.verdicts.items.properties.same.type, 'boolean');
      assert.deepEqual(readdirSync(path.join(process.env.GA_REVIEW_DIR, 'images')), []);
      const cases = JSON.parse(prompt.match(/^Cases: (.+)$/m)[1]);
      assert.equal(cases.length, 5);
      const verdicts = cases.map(({ id, answer }) => ({
        id, same: !answer.includes('restarts the game'), reason: 'Compared the provided written answers',
      }));
      process.stdout.write(JSON.stringify({ verdicts }));
    `);
    writeFileSync(adapter, JSON.stringify({ version: 1, command: [process.execPath, script] }));
    const previous = process.env.GA_HOST_ADAPTER;
    process.env.GA_HOST_ADAPTER = adapter;
    try {
      const result = await firstlook({ ...ctx, firstlookProvider: 'command' },
        (_image, lang, phase) => weatherAnswers(lang, phase));
      assert.equal(result.status, 'PASS', result.summary);
      assert.equal(result.details.rows[0].scores.about.reason, 'Compared the provided written answers');
    } finally {
      if (previous === undefined) delete process.env.GA_HOST_ADAPTER;
      else process.env.GA_HOST_ADAPTER = previous;
    }
  });
});

test('legacy aliases remain a fast path and also supply intent and alternatives to the judge', async (t) => {
  let calls = 0;
  const result = await run(t, 'clear', (lang, phase) => {
    const fields = phase === 'opening' ? ['about', 'goal', 'firstAction'] : ['confirmed', 'nextAction'];
    return Object.fromEntries(fields.map((field) => [field,
      lang === 'en' && field === 'about' ? 'Pilot a freighter along a waterway' : manifest.firstlook[lang][field][0]]));
  }, async (inputs) => {
    calls++;
    assert.equal(inputs.length, 2);
    const [intent, ...alternatives] = manifest.firstlook.en.about;
    assert.deepEqual(inputs[0].intent, intent);
    assert.deepEqual(inputs[0].alternatives ?? [], alternatives);
    return inputs.map(({ id, field }) => ({ id, same: field === 'about', reason: 'Compared the activity' }));
  });
  assert.equal(result.status, 'PASS');
  assert.equal(calls, 1);
});

test('command hosts score semantic answers, reject a permissive judge and leave garbage pending', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'ga-command-judge-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const program = path.join(root, 'fake judge.mjs');
  writeFileSync(program, `
    import fs from 'node:fs';
    const input = fs.readFileSync(0, 'utf8');
    const mode = process.argv[2];
    if (mode === 'broken') console.log('not JSON');
    else if (input.includes('Cases: ')) {
      const cases = JSON.parse(input.split('Cases: ')[1].split('\\n')[0]);
      const verdicts = cases.map(({ id, answer }) => ({ id,
        same: mode === 'permissive' || !answer.includes('restarts the game'), reason: 'Fixture verdict' }));
      console.log(JSON.stringify({ verdicts }));
    } else {
      const answers = ${JSON.stringify(weather)};
      const locale = input.includes('Chinese') ? 'zh-CN' : 'en';
      console.log(JSON.stringify(answers[locale][input.includes("first screen") ? 'opening' : 'after']));
    }
  `);
  for (const [mode, expected, message] of [
    ['calibrated', 'PASS', /independent screenshot reviews/],
    ['permissive', 'NOT_RUN', /wrong-answer probe/],
    ['broken', 'NOT_RUN', /answer|JSON|not run/i],
  ]) {
    await withGame(t, 'clear', async (ctx) => {
      ctx.pkg.manifest.firstlook = weatherIntent;
      ctx.firstlookProvider = 'command:' + JSON.stringify([process.execPath, program, mode]);
      const result = await firstlook(ctx);
      t.diagnostic(`${mode}: ${result.status} ${result.summary}`);
      assert.equal(result.status, expected, result.summary);
      assert.match(result.summary, message);
      if (mode === 'calibrated') assert.ok(result.details.rows.some(({ scores }) => Object.values(scores)
        .some(({ method, correct }) => correct && method === 'semantic')));
    });
  }
});
