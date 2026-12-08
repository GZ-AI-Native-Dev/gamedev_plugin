import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  cameraX, fitOrchard, orchardAction, orchardPoint, orchardPose, orchardTarget, paintOrchard, resetOrchard,
} from './scene.mjs';

function repeat(state, action, count) {
  for (let i = 0; i < count; i++) state = orchardAction(state, action);
  return state;
}

test('walk into the closed gate, pick both fruits, deliver, and retry', () => {
  const start = resetOrchard();
  assert.equal(start.tile, 3);
  const approach = repeat(start, 'right', 8);
  const blocked = orchardAction(approach, 'right');
  assert.deepEqual([blocked.tile, blocked.object, blocked.event, blocked.cropMask], [11, 12, 'blocked', 0]);

  const first = orchardAction(repeat(blocked, 'left', 4), 'pick');
  assert.deepEqual([first.tile, first.event, first.cropMask], [7, 'gate-open', 1]);
  const revisit = orchardAction(first, 'pick');
  assert.deepEqual([revisit.event, revisit.cropMask], ['empty', 1]);
  const secondApproach = repeat(first, 'right', 15);
  assert.equal(secondApproach.tile, 22);
  const relayClosed = repeat(secondApproach, 'right', 10);
  assert.deepEqual([relayClosed.tile, relayClosed.won, relayClosed.event], [31, false, 'relay-closed']);

  const second = orchardAction(repeat(relayClosed, 'left', 9), 'pick');
  const won = repeat(second, 'right', 10);
  assert.deepEqual([won.tile, won.event, won.cropMask, won.won], [32, 'delivered', 3, true]);
  assert.strictEqual(orchardAction(won, 'right'), won);
  assert.deepEqual(orchardAction(won, 'retry'), start);
});

test('world boundary leaves the feet on the last allowed tile', () => {
  const edge = repeat(resetOrchard(), 'left', 4);
  assert.deepEqual([edge.tile, edge.event, edge.object], [0, 'edge', 0]);
  assert.equal(orchardPose(edge).foot, 4);
});

test('standard and narrow device rectangles use whole backing pixels and whole source tiles', () => {
  // Stage rectangles for the sizing recipe. Browser layout supplies the actual rectangles.
  const cases = [
    { name: 'desktop at DPR 1', rect: [76, 54, 1204, 736], dpr: 1, expect: [160, 7, 1120, 672] },
    { name: 'phone at DPR 3', rect: [12, 48, 378, 728], dpr: 3, expect: [160, 6, 960, 576] },
    { name: '320px phone at DPR 3', rect: [12, 48, 308, 464], dpr: 3, expect: [160, 5, 800, 480] },
    { name: '320px phone at DPR 1', rect: [12, 48, 308, 464], dpr: 1, expect: [144, 2, 288, 192] },
    { name: 'fractional origin and DPR', rect: [12.3, 48.7, 308.4, 464.3], dpr: 1.25, expect: [160, 2, 320, 192] },
  ];
  for (const { name, rect: [left, top, right, bottom], dpr, expect } of cases) {
    const out = fitOrchard({ left, top, right, bottom }, dpr);
    const { width, height, sourceWidth, scale } = out;
    assert.deepEqual([sourceWidth, scale, width, height], expect, name);
    assert.ok([out.left, out.top, width, height].every(Number.isInteger), name);
    assert.ok(out.left / dpr >= left && out.top / dpr >= top, name);
    assert.ok((out.left + width) / dpr <= right && (out.top + height) / dpr <= bottom, name);
    assert.equal(width / ((width / dpr) * dpr), 1, name);
    assert.equal(height / ((height / dpr) * dpr), 1, name);
  }
  assert.equal(fitOrchard({ left: 0, top: 0, right: 80, bottom: 60 }, 1), null);
});

test('pointer inverts the drawn camera at both sides of an 8px tile seam', () => {
  const rect = { left: 21.5, top: 127.25, width: 320, height: 192 };
  const view = { width: 160, camera: 100 };
  const click = (x, y) => orchardPoint(rect, rect.left + (x - view.camera) * 2, rect.top + y * 2, view);
  let first = repeat(resetOrchard(), 'right', 4);
  first = orchardAction(first, 'pick');
  assert.deepEqual(orchardTarget(click(175.99, 72), first), { tile: 21, pick: false });
  assert.deepEqual(orchardTarget(click(176, 72), first), { tile: 22, pick: false });
  assert.deepEqual(orchardTarget(click(180, 47), first), { tile: 22, pick: true });
  assert.equal(click(260, 72), null);
  assert.equal(click(100, 96), null);
});

test('normal and reduced poses use the same endpoint and integer camera bounds', () => {
  const first = orchardAction(repeat(resetOrchard(), 'right', 4), 'pick');
  const from = repeat(first, 'right', 10);
  const to = orchardAction(from, 'right');
  const origin = orchardPose(from).foot;
  const destination = orchardPose(to).foot;
  const moving = orchardPose(to, { from: origin, actionMs: 48, beat: 7 });
  const reduced = orchardPose(to, { from: origin, actionMs: 48, beat: 7, reduced: true });
  assert.ok(moving.foot > origin && moving.foot < destination);
  assert.notEqual(moving.cel, reduced.cel);
  assert.equal(reduced.foot, destination);
  assert.equal(reduced.beat, 0);
  assert.equal(orchardPose(to, { from: origin, actionMs: 112 }).foot, destination);
  assert.ok(Number.isInteger(cameraX(moving.foot, 160)));
  assert.equal(cameraX(28, 160), 0);
  assert.equal(cameraX(260, 160), 128);
  assert.equal(cameraX(260, 144), 144);
});

test('all drawing stays integer and blocked, harvest, and delivery have world marks in reduced motion', () => {
  const palette = JSON.parse(readFileSync(new URL('pack.json', import.meta.url))).tokens.palette;
  assert.equal(new Set(Object.values(palette)).size, 10);
  const blocked = repeat(resetOrchard(), 'right', 9);
  const first = orchardAction(repeat(blocked, 'left', 4), 'pick');
  const second = orchardAction(repeat(first, 'right', 15), 'pick');
  const end = repeat(second, 'right', 10);
  const sample = (state, reduced, beat) => {
    const pose = orchardPose(state, { reduced, beat });
    const camera = cameraX(pose.foot, 160);
    const commands = [];
    paintOrchard({
      box(x, y, w, h, role) {
        assert.ok([x, y, w, h].every(Number.isInteger));
        assert.ok(Object.hasOwn(palette, role));
        commands.push(['box', x + camera, y, w, h, role]);
      },
      glyph(tile, x, y, role) {
        assert.ok([tile, x, y].every(Number.isInteger) && tile >= 0 && tile < 400);
        assert.ok(Object.hasOwn(palette, role));
        commands.push(['glyph', tile, x + camera, y, role]);
      },
    }, state, { width: 160, camera }, pose);
    return commands;
  };
  assert.ok(sample(blocked, true, 0).some((cmd) => cmd.join('/') === 'box/87/54/3/2/danger'));
  assert.ok(sample(first, true, 0).some((cmd) => cmd.join('/') === 'box/89/35/22/4/success'));
  assert.ok(sample(second, true, 0).some((cmd) => cmd.join('/') === 'box/180/42/2/2/on-accent'));
  assert.ok(sample(end, true, 0).some((cmd) => cmd.join('/') === 'box/259/14/2/22/success'));
  assert.deepEqual(sample(blocked, true, 0), sample(blocked, true, 7));
  assert.notDeepEqual(sample(blocked, false, 0), sample(blocked, false, 7));
});
