import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { actorStates, createPartsAnimator, createSpriteAnimator, kayKitClips } from '../../skills/ga-animation/kit/actors.js';
import { createFeelCamera, frameBetween } from '../../skills/ga-animation/kit/camera.js';
import { feelPresets, impactAt, numberPopAt } from '../../skills/ga-animation/kit/feel.js';
import { createUiMotion } from '../../skills/ga-animation/kit/ui.js';

test('feel presets separate local hit-stop from elapsed time and keep static feedback reduced', () => {
  for (const [style, preset] of Object.entries(feelPresets)) {
    assert.equal(impactAt(preset, -1).phase, 'ready', style);
    assert.ok(impactAt(preset, preset.windup).reach < 0, style);
    const impact = impactAt(preset, preset.contact);
    assert.equal(impact.phase, 'impact', style);
    assert.equal(impact.contacted, true, style);
    assert.ok(impact.sx > 1 && impact.sy < 1, style);
    assert.equal(impactAt(preset, preset.contact + preset.stop / 2).poseMs, impact.poseMs, style);
    assert.equal(impactAt(preset, preset.settle).reach, 0, style);
    assert.deepEqual(impactAt(preset, 0, true), impactAt(preset, 1008, true), style);
    assert.equal(impactAt(preset, 0, true).contacted, true, style);
    assert.ok(numberPopAt(preset, 250).y < 0, style);
    assert.deepEqual(numberPopAt(preset, 32, true), numberPopAt(preset, 1008, true), style);
  }
});

test('camera follows across frame partitions and clears cutaway and shake on reduction', () => {
  const origin = { x: 0, y: 0 };
  const target = frameBetween(origin, { x: 40, y: 15 }, .6);
  const one = createFeelCamera(origin);
  const many = createFeelCamera(origin);
  for (let i = 0; i < 10; i++) many.update(10, target);
  assert.ok(Math.abs(one.update(100, target).x - many.update(0, target).x) < 1e-10);
  one.cutaway({ focus: target, zoom: 1.1, enter: 40, hold: 0, exit: 60 });
  one.bump(600);
  const camera = one.update(40, origin);
  assert.equal(camera.zoom, 1.1);
  assert.ok(Math.hypot(camera.dx, camera.dy) <= 8);
  assert.deepEqual(one.update(0, target, true), { ...target, zoom: 1, dx: 0, dy: 0 });
  assert.deepEqual(one.update(0, target), { ...target, zoom: 1, dx: 0, dy: 0 });
});

const clip = (x, angle = 0) => ({ duration: 1000, still: 0, bones: { hand: { x: [[0, x]], angle: [[0, angle]] } } });

test('parts blend from the displayed pose during interruption and preserve the reduced pose', () => {
  const actor = createPartsAnimator({ idle: clip(0, 3), work: clip(10, -3), react: clip(-2) }, { blend: 100 });
  actor.set('work', 1);
  const half = actor.advance(50);
  assert.equal(half.hand.x, 5);
  assert.ok(Math.abs(half.hand.angle - Math.PI) < 1e-9);
  actor.set('react', 2);
  assert.deepEqual(actor.advance(0), half);
  assert.equal(actor.advance(50).hand.x, 1.5);
  assert.equal(actor.advance(0, true).hand.x, -2);
});

test('pixel sprites change state on the next exposure and take the explicit reduced frame immediately', () => {
  const still = [0, 0, 8, 8, 4, 8];
  const hand = [8, 0, 8, 8, 4, 8];
  const result = [16, 0, 8, 8, 4, 8];
  const actor = createSpriteAnimator({
    idle: { duration: 50, frames: [[50, still]], still },
    work: { duration: 100, frames: [[50, hand], [100, result]], still: result },
  }, { exposure: 50 });
  actor.set('work', 1);
  assert.deepEqual(actor.advance(49), still);
  assert.deepEqual(actor.advance(1), hand);
  assert.deepEqual(actor.advance(50), result);
  actor.set('work', 2);
  assert.deepEqual(actor.advance(0, true), result);
});

test('UI motion settle completes a pending exit and unavailable animation falls back to visible state', () => {
  let cancelled = 0;
  const element = { hidden: false, animate() { return { cancel: () => cancelled++ }; } };
  const animated = createUiMotion('paper');
  animated.exit(element);
  assert.equal(element.inert, true);
  assert.equal(element.hidden, false);
  animated.settle();
  assert.equal(element.hidden, true);
  assert.equal(cancelled, 1);
  const reduced = createUiMotion('paper', () => true);
  reduced.reveal(element);
  assert.deepEqual({ hidden: element.hidden, inert: element.inert }, { hidden: false, inert: false });
  const fallback = { hidden: false };
  animated.exit(fallback);
  assert.equal(fallback.hidden, true);
});

test('both shipped character GLBs have native clips, a skin and valid reduced sample times', async () => {
  const io = new NodeIO();
  for (const file of ['Knight', 'Skeleton_Warrior']) {
    const url = new URL(`../../skills/ga-animation/kit/families/${file}.glb`, import.meta.url);
    const root = (await io.read(fileURLToPath(url))).getRoot();
    const animations = root.listAnimations();
    assert.equal(root.listSkins().length, 1, file);
    assert.equal(animations.length, actorStates.length, file);
    for (const state of actorStates) {
      const { name, still } = kayKitClips[state];
      const clip = animations.find((asset) => asset.getName() === name);
      assert.ok(clip?.listChannels().length, name);
      const duration = Math.max(...clip.listSamplers().map((sampler) => sampler.getInput().getMax([])[0]));
      assert.ok(still >= 0 && still < duration, name);
    }
  }
});
