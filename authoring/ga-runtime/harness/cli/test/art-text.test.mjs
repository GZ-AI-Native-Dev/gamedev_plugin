import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frameMetrics } from '../lib/art.mjs';
import { openBrowser } from '../lib/runtime.mjs';

const fixture = readFileSync(new URL('./fixtures/text-occlusion.html', import.meta.url), 'utf8');
let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser?.close(); });

async function scan(t, markup, overlapRatio) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  t.after(() => page.close());
  await page.setContent(fixture.replace('<div class="stage"></div>', `<div class="stage">${markup}</div>`));
  if (overlapRatio !== undefined) await page.evaluate((ratio) => {
    const title = document.querySelector('#title');
    const range = document.createRange();
    range.selectNodeContents(title);
    const { width, right } = range.getBoundingClientRect();
    const plate = document.querySelector('#round');
    const stage = document.querySelector('.stage').getBoundingClientRect();
    plate.style.left = `${right - stage.left - width * ratio}px`;
  }, overlapRatio);
  return frameMetrics(page, { textOnly: true });
}

const title = '<h1 class="title" id="title">Flight desk</h1>';
const hud = '<div class="plate" id="round" style="top:12px;width:140px;height:38px;padding-left:68px">Round 2</div>';

test('a HUD plate covers a title whose center the old overlap check dropped', async (t) => {
  const { textOcclusions, textOverlaps } = await scan(t, title + hud, .6);
  assert.equal(textOcclusions.length, 1);
  const [{ subject, covering, share }] = textOcclusions;
  assert.equal(subject, '#title');
  assert.equal(covering, '#round');
  assert.ok(Math.abs(share - .6) < .01, `coverage ${share}`);
  assert.deepEqual(textOverlaps, ['“Flight desk” (#title) is 60% covered by #round']);
});

test('a click-through end card without text still covers a speech bubble', async (t) => {
  const { textOcclusions } = await scan(t, `
    <div class="speech" id="bubble">Hold here</div>
    <div class="end" id="result" aria-hidden="true" style="left:60px;top:80px;width:160px;height:50px"></div>`);
  assert.equal(textOcclusions.length, 1);
  assert.equal(textOcclusions[0].subject, '#bubble');
  assert.equal(textOcclusions[0].covering, '#result');
  assert.ok(textOcclusions[0].share > .5);
});

test('touching, adjacent, and below-threshold plates pass', async (t) => {
  for (const ratio of [0, -.01, .14]) {
    const { textOcclusions, textOverlaps } = await scan(t, title + hud, ratio);
    assert.deepEqual(textOcclusions, []);
    assert.deepEqual(textOverlaps, []);
  }
});

test('coverage just above 15% counts even when the text center is clear', async (t) => {
  const { textOcclusions } = await scan(t, title + hud, .151);
  assert.equal(textOcclusions.length, 1);
  assert.ok(textOcclusions[0].share >= .15);
});

test('text sits on its own decorative panel and a lower sibling paints behind it', async (t) => {
  const { textOcclusions, textOverlaps } = await scan(t,
    `<div class="paper" id="panel" style="z-index:2">${title}</div>
    <div class="plate" id="round" style="top:12px;width:140px;height:38px"></div>`, .8);
  assert.deepEqual(textOcclusions, []);
  assert.deepEqual(textOverlaps, []);
});

test('transparent hitboxes and paint hidden by ancestor opacity pass', async (t) => {
  const { textOcclusions, textOverlaps } = await scan(t, `${title}
    <div class="hitbox" style="inset:0"></div>
    <div class="hitbox" style="inset:0;background:linear-gradient(transparent, rgba(20, 30, 40, 0))"></div>
    <div style="opacity:0"><div class="hitbox" style="inset:0;background:red"></div></div>`);
  assert.deepEqual(textOcclusions, []);
  assert.deepEqual(textOverlaps, []);
});

test('a translucent viewport tint passes while a painted card inside it still covers text', async (t) => {
  const backdrop = '<div id="backdrop" style="position:fixed;inset:0;z-index:1;background:radial-gradient(rgba(60,40,20,.15),rgba(60,40,20,.55))">';
  const clear = await scan(t, `${title}${backdrop}</div>`);
  assert.deepEqual(clear.textOcclusions, []);
  const card = await scan(t, `${title}${backdrop}
    <div class="end" id="card" style="left:70px;top:18px;width:150px;height:45px"></div></div>`);
  assert.equal(card.textOcclusions.length, 1);
  assert.equal(card.textOcclusions[0].covering, '#card');
});

test('text fully hidden behind an opaque cover is off screen for the player and passes', async (t) => {
  const { textOcclusions } = await scan(t, `${title}
    <div id="cover" style="position:fixed;inset:0;z-index:1;background:tan"></div>`);
  assert.deepEqual(textOcclusions, []);
});

test('a result card that hides only part of a line still fails', async (t) => {
  const { textOcclusions } = await scan(t, `${title}
    <div class="end" id="card" style="left:70px;top:0;width:400px;height:120px"></div>`);
  assert.equal(textOcclusions.length, 1);
  assert.equal(textOcclusions[0].covering, '#card');
  assert.ok(textOcclusions[0].share >= .15 && textOcclusions[0].share < .99);
});

test('a local card under half opacity tints the text without covering it', async (t) => {
  const { textOcclusions } = await scan(t, `${title}
    <div id="tint" style="position:absolute;left:70px;top:0;width:150px;height:60px;z-index:2;background:rgba(40,20,10,.35)"></div>`);
  assert.deepEqual(textOcclusions, []);
});

const modalBackdrop = '<section style="position:fixed;inset:0;z-index:2;background:rgba(0,0,0,.55)">';
const modalCard = (aria, body = '') =>
  `<div class="end" id="modal" role="dialog" ${aria} style="left:70px;top:0;width:150px;height:120px">${body}</div>`;

test('only a viewport modal backdrop exempts the HUD from the covered-text check', async (t) => {
  const modal = modalCard('aria-modal="true"');
  const nonModal = modalCard('');
  for (const [markup, covered] of [
    [modalBackdrop + modal + '</section>', false],
    [modalBackdrop + nonModal + '</section>', true],
    [modal, true],
    [modalBackdrop.replace('inset:0', 'inset:0 50% 0 0') + modal + '</section>', true],
  ]) {
    const { textOcclusions } = await scan(t, title + markup);
    assert.equal(textOcclusions.some(({ subject }) => subject === '#title'), covered, JSON.stringify(textOcclusions));
  }
});

test('the modal’s own text still fails when a front layer covers it', async (t) => {
  const contents = '<span id="modal-copy" style="position:absolute;top:65px;left:10px">Choose again</span>';
  const cover = '<div id="cover-copy" style="position:absolute;inset:60px 0 0;background:tan"></div>';
  const wrap = (body) => title + modalBackdrop + modalCard('aria-modal="true"', body) + '</section>';
  assert.deepEqual((await scan(t, wrap(contents))).textOcclusions, []);
  const { textOcclusions } = await scan(t, wrap(contents + cover));
  assert.deepEqual(textOcclusions.map(({ subject, covering }) => [subject, covering]), [['#modal-copy', '#cover-copy']]);
});

test('a painted full-viewport pseudo-element backdrop also exempts the HUD', async (t) => {
  const markup = `<style>#overlay::before { content: ""; position: absolute; inset: 0; background: #23180d; opacity: .86 }</style>
    <section id="overlay" style="position:fixed;inset:0;z-index:2">${modalCard('aria-modal="true"')}</section>`;
  assert.deepEqual((await scan(t, title + markup)).textOcclusions, []);
  const partial = await scan(t, title + markup.replace('inset: 0;', 'inset: 0; width: 50%;'));
  assert.equal(partial.textOcclusions[0]?.subject, '#title');
});

test('a native dialog exempts background text only when opened with a viewport backdrop', async (t) => {
  const markup = `<dialog id="native" aria-modal="true"><p>Choose again</p></dialog>
    <div class="end" id="card" style="left:70px;top:0;width:150px;height:120px"></div>`;
  const closed = await scan(t, title + markup);
  assert.equal(closed.textOcclusions[0]?.subject, '#title');
  const active = await scan(t, title + markup + '<script>document.querySelector("#native").showModal()</script>');
  assert.deepEqual(active.textOcclusions, []);
});
