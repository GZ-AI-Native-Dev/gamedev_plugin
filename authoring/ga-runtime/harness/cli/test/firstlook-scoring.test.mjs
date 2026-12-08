import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scoreFirstlook } from '../lib/firstlook.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/firstlook-labels.json', import.meta.url)));
const cases = Object.entries(fixture).flatMap(([game, locales]) =>
  Object.entries(locales).flatMap(([lang, fields]) =>
    Object.entries(fields).flatMap(([field, examples]) => {
      const aliases = examples.filter(({ source }) => source === 'alias').map(({ answer }) => answer);
      const phase = ['confirmed', 'nextAction'].includes(field) ? 'after' : 'opening';
      return examples.map((example) => ({ game, lang, field, phase, aliases, ...example }));
    })));

function score({ answer, aliases, lang, field, phase }) {
  return scoreFirstlook({ [field]: answer }, { [field]: aliases }, lang, phase)[field].correct;
}

function mismatches(expected, scorer) {
  return cases.filter((example) => example.correct === expected && scorer(example) !== expected)
    .map(({ game, lang, field, source, answer, reason }) => ({ game, lang, field, source, answer, reason }));
}

test('firstlook scores all labelled aliases', (t) => {
  assert.deepEqual(mismatches(true, score), []);
  t.diagnostic(`${cases.filter(({ correct }) => correct).length} correct answers accepted`);
});

test('firstlook rejects all labelled wrong and vague answers', (t) => {
  assert.deepEqual(mismatches(false, score), []);
  t.diagnostic(`${cases.filter(({ correct }) => !correct).length} incorrect answers rejected`);
});

// The previous matcher used normalized equality, including its special
// handling of click wrappers. Run it as a mutation against the same labels.
function exactMatchOnly({ answer, aliases, lang, field }) {
  const normalized = (value) => {
    const text = value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const compact = lang === 'zh-CN' ? text.replaceAll(' ', '') : text;
    if (field !== 'firstAction' && field !== 'nextAction') return compact;
    return lang === 'zh-CN'
      ? compact.replace(/^(?:请)?(?:先)?(?:点击|点按|轻触)/u, '').replace(/(?:按钮|控件)$/u, '')
      : compact.replace(/^(?:click|tap|press)(?: on)? /u, '').replace(/^the /u, '').replace(/ (?:button|control)$/u, '');
  };
  const candidate = normalized(answer);
  return candidate.length >= 2 && aliases.some((alias) => normalized(alias) === candidate);
}

test('firstlook recognizes authored paraphrases that exact equality misses', () => {
  const examples = [
    { lang: 'zh-CN', field: 'about', phase: 'opening',
      aliases: ['修理村里的水泵'], positive: '修理村里的旧水泵', negative: '修理镇里的发电机' },
    { lang: 'zh-CN', field: 'nextAction', phase: 'after',
      aliases: ['铜阀'], positive: '请先点按「铜阀」打开水路。', negative: '请先点按「铁阀」打开水路。' },
    { lang: 'en', field: 'goal', phase: 'opening',
      aliases: ['repair every pump'], positive: 'Repair every broken pump before dark.', negative: 'Never repair every pump.' },
  ];
  for (const { positive, negative, ...context } of examples) {
    assert.equal(exactMatchOnly({ ...context, answer: positive }), false, positive);
    assert.equal(score({ ...context, answer: positive }), true, positive);
    assert.equal(score({ ...context, answer: negative }), false, negative);
  }
});

test('firstlook requires complete nearby evidence and preserves polarity', () => {
  const expected = { goal: ['light every shop'] };
  for (const goal of ['Light the signs down the street near every shop', 'Light every workshop', 'Light some shops', 'Do not light every shop', 'Don’t light every shop']) {
    assert.equal(scoreFirstlook({ goal }, expected, 'en', 'opening').goal.correct, false, goal);
  }
  assert.equal(scoreFirstlook({ goal: 'Light every little shop by midnight' }, expected, 'en', 'opening').goal.correct, true);
  assert.equal(scoreFirstlook({ goal: 'Light every shop by midnight' }, expected, 'fr', 'opening').goal.correct, false);
  const lights = { goal: ['turn on every light'] };
  assert.equal(scoreFirstlook({ goal: 'Turn on every street light' }, lights, 'en', 'opening').goal.correct, true);
  assert.equal(scoreFirstlook({ goal: 'Turn off every light' }, lights, 'en', 'opening').goal.correct, false);
});

test('firstlook recognizes weather paraphrases in English and Chinese', () => {
  const enAliases = ["forecasting tomorrow's weather"];
  for (const answer of ['Forecast tomorrow’s weather', 'Forecast tomorrowʼs weather', 'Forecasts tomorrow’s weather']) {
    assert.equal(score({ answer, aliases: enAliases, lang: 'en', field: 'about', phase: 'opening' }), true, answer);
  }
  for (const answer of ["I don't know", 'I donʼt know', 'Forecast tomorrow’s stock prices', 'Forecast yesterday’s weather',
    'Donʼt forecast tomorrowʼs weather', 'Weather tomorrow’s forecast']) {
    assert.equal(score({ answer, aliases: enAliases, lang: 'en', field: 'about', phase: 'opening' }), false, answer);
  }
  const zhAliases = ['预报明天的天气'];
  assert.equal(score({ answer: '预测明天的天气', aliases: zhAliases, lang: 'zh-CN', field: 'about', phase: 'opening' }), true);
  for (const answer of ['不知道', '预测明天的股价', '不是预测明天的天气']) {
    assert.equal(score({ answer, aliases: zhAliases, lang: 'zh-CN', field: 'about', phase: 'opening' }), false, answer);
  }
});

test('firstlook checks a quoted next control against the accepted labels', () => {
  const zh = { aliases: ['升天气旗', '晴', '阴', '雨', '雷雨', '雾'], lang: 'zh-CN', field: 'nextAction', phase: 'after' };
  for (const answer of ['点击「晴」天气旗。', '请先点击『阴』天气旗。', '点按“雨”天气旗。', '点击「雷雨」天气旗。', '轻触「雾」天气旗。']) {
    assert.equal(score({ ...zh, answer }), true, answer);
  }
  for (const answer of ['不知道', '点击「升温」天气旗。', '点击「暴雨」天气旗。', '不要点击「晴」天气旗。']) {
    assert.equal(score({ ...zh, answer }), false, answer);
  }
  const en = { aliases: ['click a weather flag', 'fog', 'rain', 'go to work'], lang: 'en', field: 'nextAction', phase: 'after' };
  for (const answer of ['Click the left-hand “Fog” weather flag.', 'Tap the ‘Rain’ weather flag.', "Click 'Fog' weather flag.",
    'Press the “Go to Work” control.']) {
    assert.equal(score({ ...en, answer }), true, answer);
  }
  for (const answer of ['Click “Warmer” weather flag.', 'Click “Warmer weather” flag.', 'Click Warmer to see the “Fog” flag.',
    'Don’t click “Fog” weather flag.']) {
    assert.equal(score({ ...en, answer }), false, answer);
  }
});
