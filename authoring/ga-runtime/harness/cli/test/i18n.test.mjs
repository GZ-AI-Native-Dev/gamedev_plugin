// Two-sided tests for the i18n gate: a complete zh-CN/en game passes; stray Chinese on the English
// screen, a missing key, and a game with no locale tables each fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { i18n } from './i18n-fixture.mjs';

test('i18n: complete zh-CN + en with ?lang switching passes', (t) => assert.equal(i18n(t, 'i18n-good').status, 'PASS'));
test('i18n: a painted HUD plate hides part of a phone title without blocking an action', (t) => {
  const result = i18n(t, 'i18n-good', (root) => {
    const html = path.join(root, 'game/index.html');
    const code = readFileSync(html, 'utf8').replace('</style>', `
      #title, #round { display: none; }
      @media (max-width: 400px) {
        #title, #round { display: block; position: fixed; top: 90px; font: 20px monospace; }
        #title { left: 22px; }
        #round { left: 70px; width: 200px; padding-left: 100px; background: tan; pointer-events: none; }
      }
      </style>`).replace('<div id="acts"></div>', '<div id="acts"></div><div id="title">Flight desk</div><div id="round">Round 2</div>');
    writeFileSync(html, code);
  });
  assert.equal(result.status, 'FAIL', result.summary);
  assert.match(result.details.problems.join('\n'), /phone\/en.*#title.*covered by #round/);
  const opening = result.details.samples['1001/informed/phone/en'].shots[0];
  assert.deepEqual(opening.blocked, []);
  assert.equal(opening.occlusions[0].covering, '#round');
  assert.deepEqual(result.details.samples['1001/informed/desktop/en'].shots[0].occlusions, []);
});
test('i18n: Chinese left on the English screen fails', (t) => {
  const report = i18n(t, 'i18n-stray', (root) => {
    const file = path.join(root, 'game/index.html');
    const html = readFileSync(file, 'utf8').replace(/^const LANG = .*;$/m, '$&\ndocument.documentElement.lang = LANG;');
    writeFileSync(file, html);
  });
  assert.equal(report.status, 'FAIL');
  assert.match(report.details.problems.join('\n'), /still shows Chinese text/);
});
const quote = (span) => (root) => {
  const file = path.join(root, 'game/index.html');
  writeFileSync(file, readFileSync(file, 'utf8').replace('<div id="hud"></div>', `<div id="hud"></div><div style="position:fixed;left:16px;bottom:96px;font:16px system-ui">${span}</div>`));
};
test('i18n: a short span marked lang="zh-CN" on the English screen is quoted subject matter and passes', (t) =>
  assert.equal(i18n(t, 'i18n-good', quote('<span lang="zh-CN">日</span> + <span lang="zh-CN">月</span> = <span lang="zh-CN">明</span>')).status, 'PASS'));
test('i18n: a long Chinese sentence still fails even when marked lang="zh-CN"', (t) => {
  const report = i18n(t, 'i18n-good', quote('<span lang="zh-CN">把偏旁拼成正确的汉字</span>'));
  assert.equal(report.status, 'FAIL');
  assert.match(report.details.problems.join('\n'), /still shows Chinese text/);
});
test('i18n: a key missing from the English table fails', (t) => assert.equal(i18n(t, 'i18n-missing').status, 'FAIL'));
test('i18n: a game without locale tables fails', (t) => assert.equal(i18n(t, 'toy').status, 'FAIL'));
