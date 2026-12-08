import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choreography, theatre } from './scene.mjs';

const { feet, bench, stand, lanternHeight, hinge, lift, delivery } = theatre;

test('the lantern stays on the bench until the hand meets its handle', () => {
  const opening = choreography(0, 0);
  const reaching = choreography(1, lift.contact - 10);
  const contact = choreography(1, lift.contact);
  assert.deepEqual(opening.foot, feet.start);
  assert.deepEqual(reaching.lantern, bench.grip);
  assert.notDeepEqual(reaching.hand, reaching.lantern);
  assert.deepEqual(contact.hand, contact.lantern);
  assert.equal(contact.lantern[1] + lanternHeight, bench.surface);
});

test('the carried lantern stays in the hand from lift through travel', () => {
  const held = choreography(1, lift.settle);
  assert.deepEqual(held.lantern, choreography(2, 0).lantern);
  for (let t = 0; t < delivery.contact; t += 5) {
    const pose = choreography(2, t);
    assert.deepEqual(pose.lantern, pose.hand);
    assert.equal(pose.fold, 0);
  }
  const mid = choreography(2, delivery.walk / 2);
  assert.ok(mid.foot[0] > feet.start[0] && mid.foot[0] < feet.end[0]);
  assert.ok(mid.foot[1] < feet.start[1] && mid.foot[1] > feet.end[1]);
});

test('the foot lands before the lantern seats and both seat and lantern compress together', () => {
  const contact = choreography(2, delivery.contact);
  assert.deepEqual(contact.foot, feet.end);
  assert.equal(contact.swing, 0);
  assert.deepEqual(contact.hand, stand.grip);
  assert.deepEqual(contact.lantern, stand.grip);
  assert.equal(contact.fold, 0);
  for (const t of [delivery.contact, 760, delivery.settle, delivery.settle + 100]) {
    const pose = choreography(2, t);
    assert.deepEqual(pose.foot, feet.end);
    assert.equal(pose.lantern[1] + lanternHeight, stand.surface + pose.fold * hinge.travel);
  }
  const end = choreography(2, delivery.settle);
  assert.equal(end.fold, 1);
  assert.notDeepEqual(end.hand, end.lantern);
});

test('reduced motion shows the same held and open poses without waiting', () => {
  for (const [action, settle] of [[1, lift.settle], [2, delivery.settle]]) {
    const reduced = choreography(action, 0, { still: true, clock: 17 });
    assert.deepEqual(reduced, choreography(action, settle));
  }
  const idle = choreography(0, 0, { clock: .8 });
  assert.deepEqual(idle.foot, feet.start);
  assert.deepEqual(idle.lantern, bench.grip);
  assert.notEqual(idle.idle, 0);
});

test('the main contact path remains inside the narrowest portrait crop', () => {
  const halfVisible = 960 / 1.7 / 2;
  const left = 480 - halfVisible;
  const right = 480 + halfVisible;
  for (let t = 0; t <= delivery.settle; t += 5) {
    const { foot, hand, lantern, scale } = choreography(2, t);
    assert.ok(foot[0] - 35 * scale > left && foot[0] + 35 * scale < right);
    assert.ok(hand[0] - 9 > left && hand[0] + 9 < right);
    assert.ok(lantern[0] - 23 > left && lantern[0] + 23 < right);
  }
});
