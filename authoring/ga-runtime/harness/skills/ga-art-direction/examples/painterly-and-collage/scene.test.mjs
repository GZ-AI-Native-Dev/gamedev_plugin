import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyAction, bounds, cameraFor, contrast, controlGeometry, freshProof, PALETTES,
  photoCrop, SEAM_Y, SWATCHES, TARGETS,
} from './scene.mjs';

test('both marks can be tried, while the seam decides the press outcome', () => {
  const opening = freshProof();
  assert.equal(applyAction(opening, 'press'), opening);
  assert.equal(applyAction(opening, 'toString'), opening);

  const first = applyAction(opening, 'lower');
  assert.deepEqual(first, { phase: 'check', swatch: 'lower', outcome: null });
  assert.equal(SWATCHES.lower.joinY - SEAM_Y, 25);
  assert.equal(applyAction(first, 'press').outcome, 'offset');

  const changed = applyAction(first, 'upper');
  const result = applyAction(changed, 'press');
  assert.equal(result.phase, 'result');
  assert.equal(result.outcome, 'aligned');
  assert.equal(applyAction(result, 'lower'), result);
  assert.equal(applyAction(result, 'press'), result);
  assert.deepEqual(applyAction(result, 'retry'), opening);
});

test('the published touch bounds and silhouettes fit all three review viewports', () => {
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]]) {
    const camera = cameraFor(width, height);
    let right = 0;
    for (const [id, points] of Object.entries(TARGETS)) {
      const geometry = controlGeometry(id, camera);
      const shapeBounds = bounds(points);
      assert.equal(geometry.x, camera.x + shapeBounds.left * camera.scale);
      assert.equal(geometry.y, camera.y + shapeBounds.top * camera.scale);
      assert.ok(geometry.width >= 44 && geometry.height >= 44, id);
      assert.ok(geometry.x >= right && geometry.x + geometry.width <= width, id);
      assert.ok(geometry.y >= 0 && geometry.y + geometry.height < height, id);
      assert.equal(geometry.clip.split(',').length, points.length, id);
      right = geometry.x + geometry.width;
    }
  }
});

test('portrait and landscape replacements crop to the same fixed destination', () => {
  for (const [width, height, crop] of [
    [1200, 600, [0, 0, 1200, 600]],
    [600, 1200, [0, 450, 600, 300]],
    [1024, 1024, [0, 256, 1024, 512]],
  ]) {
    assert.deepEqual(photoCrop(width, height, 640, 320), crop);
  }
});

test('all media reserve contrast for essential marks and both focus ring colors', () => {
  for (const [name, palette] of Object.entries(PALETTES)) {
    for (const proofPaper of [palette.paper, palette.pale]) {
      assert.ok(contrast(palette.mark, proofPaper) >= 4.5, name);
      assert.ok(contrast(palette.error, proofPaper) >= 4.5, name);
    }
    assert.ok(contrast(palette.dark, palette.pale) >= 3, name);
  }
});
