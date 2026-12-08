import assert from 'node:assert/strict';
import test from 'node:test';
import { REVISION } from '../../../../kits/engine-templates/3d/game/assets/three/three.module.js';
import { createKilnStage } from './low3d.mjs';
import {
  FEET, MODES, PALETTES, STATIONS, WORLD, backingSize, fitStage, hitStation,
  operateKiln, paintRaster, resetKiln, visualFrame, worldPoint,
} from './recipe.mjs';

test('the kiln starts, blocks out-of-order input, catches the ember, and resets', () => {
  const initial = resetKiln();
  assert.deepEqual(operateKiln(initial, 'latch'), { step: 0, feedback: 'blocked', target: 'latch' });
  assert.equal(operateKiln(initial, 'sky'), initial);
  const steps = STATIONS.reduce((path, { id }) => [...path, operateKiln(path.at(-1), id)], [initial]);
  assert.deepEqual(steps.map(({ step }) => step), [0, 1, 2, 3]);
  assert.deepEqual(steps.map((state) => visualFrame(state, 0, false, 0).foot.x), FEET);
  assert.equal(operateKiln(steps.at(-1), 'cup'), steps.at(-1));
  assert.deepEqual(resetKiln(), initial);
});

test('desktop, phone and narrow layouts preserve the same input map for both backing stores', (t) => {
  const viewports = [
    ['desktop', 1152, 1, 64, 112], ['phone', 358, 3, 16, 185],
    ['narrow', 288, 3, 16, 230], ['fractional', 358, 2.625, 16.11, 185.47],
  ];
  for (const [device, width, dpr, left, top] of viewports) {
    const rect = { left, top, right: left + width, bottom: top + width * 9 / 16 };
    const rows = {};
    for (const mode of Object.keys(MODES)) {
      const frame = fitStage(rect, dpr, mode);
      assert.equal(frame.scale, Math.floor(frame.scale));
      assert.ok(Math.abs(frame.left * dpr - Math.round(frame.left * dpr)) < 1e-9);
      assert.ok(Math.abs(frame.top * dpr - Math.round(frame.top * dpr)) < 1e-9);
      assert.deepEqual(backingSize(frame, mode, false), [frame.width, frame.height]);
      const [badWidth, badHeight] = backingSize(frame, mode, true);
      assert.ok(badWidth / frame.width <= 0.75 && badHeight / frame.height <= 0.75);
      const bounds = { ...frame, width: frame.width / dpr, height: frame.height / dpr };
      for (const { id, x } of STATIONS) {
        assert.equal(hitStation(worldPoint(bounds, bounds.left + x / WORLD.width * bounds.width,
          bounds.top + 60 / WORLD.height * bounds.height)), id);
      }
      assert.equal(hitStation(worldPoint(bounds, bounds.left - 1, bounds.top)), null);
      assert.equal(hitStation(worldPoint(bounds, bounds.left + bounds.width, bounds.top)), null);
      rows[mode] = [frame.scale, frame.width, frame.height, badWidth, badHeight];
    }
    t.diagnostic(`${device} [scale, visible W/H, bad W/H] ${JSON.stringify(rows)}`);
  }
  const small = fitStage({ left: 0, top: 0, right: 288, bottom: 162 }, 1, 'hi-bit');
  assert.deepEqual([small.scale, small.width, small.height], [0.45, 288, 162]);
  assert.equal(fitStage({ left: 0, top: 0, right: 0, bottom: 0 }, 1, '8-bit'), null);
  t.diagnostic('low-DPR narrow hi-bit [scale, visible W/H] [0.45,288,162]');
});

function rasterize(mode, frame) {
  const { width, height } = MODES[mode];
  const pixels = new Array(width * height);
  paintRaster(mode, frame, (x, y, w, h, colour) => {
    assert.ok([x, y, w, h].every(Number.isInteger), `${mode}: non-integer draw rectangle`);
    for (let row = Math.max(0, y); row < Math.min(y + h, height); row++) {
      pixels.fill(colour, row * width + Math.max(0, x), row * width + Math.min(x + w, width));
    }
  });
  return pixels;
}

test('raster modes emit integer clusters, discrete swatches, and a real still frame', (t) => {
  for (const mode of ['8-bit', '16-bit', 'hi-bit', 'crt']) {
    const state = resetKiln();
    const { width, height, density } = MODES[mode];
    const palette = PALETTES[mode];
    const first = rasterize(mode, visualFrame(state, 0, false, Infinity));
    const later = rasterize(mode, visualFrame(state, 500, false, Infinity));
    const still = rasterize(mode, visualFrame(state, 500, true, 0));
    const at = (pixels, x, y) => pixels[Math.floor(y * density) * width + Math.floor(x * density)];
    assert.deepEqual(still, first);
    const edge = [142.25, 143.25].map((x) => at(first, x, 81.25));
    assert.deepEqual(edge, [palette.ink, palette.lamp]);
    const checker = [86.25, 87.25].map((x) => at(first, x, 36.25));
    const scan = [10.25, 11.25].map((y) => at(first, 15.25, y));
    assert.deepEqual(checker, [palette.rim, palette.face]);
    assert.deepEqual(scan, mode === 'crt' ? [palette.sky, palette.ridge] : [palette.sky, palette.sky]);
    if (mode === 'crt') {
      assert.deepEqual([37.25, 37.25].map((y, i) => at(first, 86.25 + i, y)), [palette.ridge, palette.ridge]);
    }
    const paletteSize = new Set(first).size;
    const changed = first.reduce((count, pixel, index) => count + Number(pixel !== later[index]), 0);
    assert.ok(changed > 0 && changed < width * height / 20);
    const result = STATIONS.reduce((current, { id }) => operateKiln(current, id), state);
    const settled = rasterize(mode, visualFrame(result, 500, true, 0));
    assert.equal(at(settled, 129.25, 46.25), palette.lamp);
    assert.equal(at(first, FEET[0] - 3, WORLD.ground - 1), palette.ink);
    t.diagnostic(`${mode} ${width}x${height} colours=${paletteSize} edge=${edge.join('/')} checker=${checker.join('/')} scan=${scan.join('/')} changed@500ms=${changed}/${width * height}`);
  }
});

test('the installed three scene projects every planted point and station into the shared grid', (t) => {
  assert.equal(REVISION, '187');
  const { pose, actor, project, stations } = createKilnStage();
  const actual = FEET.map((x, step) => {
    pose(visualFrame({ step, target: null }, 0, true, Infinity));
    assert.equal(actor.position.y, 0);
    const point = project(actor.position);
    assert.ok(Math.abs(point.x - x) < 1e-10 && Math.abs(point.y - WORLD.ground) < 1e-10);
    return [Number(point.x.toFixed(4)), Number(point.y.toFixed(4))];
  });
  for (const [index, root] of stations.entries()) {
    const { id, x } = STATIONS[index];
    const point = project(root.position);
    assert.ok(Math.abs(point.x - x) < 1e-10 && Math.abs(point.y - WORLD.ground) < 1e-10);
    assert.equal(hitStation({ ...point, y: 60 }), id);
  }
  t.diagnostic(`three r${REVISION} feet=${JSON.stringify(actual)}; GPU pixels pending`);
});
