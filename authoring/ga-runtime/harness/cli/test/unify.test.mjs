import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openBrowser, serve } from '../lib/runtime.mjs';

const root = fileURLToPath(new URL('../../skills/ga-art-direction/kit/', import.meta.url));
const style = {
  ramps: { cloth: ['#152030', '#406082', '#78a4bd'], leather: ['#432825', '#976c45', '#f1ca89'] },
  defaultRamp: 'cloth',
  outline: { width: 2, color: '#110e18' },
  light: { direction: [-1, 0, 0], ambient: 0.55, key: 2 },
  shadow: { color: '#221b2c', opacity: 0.55, radiusX: 10, radiusY: 4 },
};

async function inBrowser(t, run) {
  const server = await serve(root);
  t.after(() => server.close());
  const browser = await openBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`${server.base}/unify.js`);
  return page.evaluate(run, { url: `${server.base}/unify.js`, style });
}

test('mixed sprite sheets use the same ramps and outline without changing source pixels', async (t) => {
  const pixels = await inBrowser(t, async ({ url, style }) => {
    const { createArtPass } = await import(url);
    const source = new OffscreenCanvas(24, 12);
    const ctx = source.getContext('2d');
    ctx.fillStyle = '#d078a0';
    ctx.fillRect(2, 2, 8, 8);
    ctx.fillStyle = '#648c64';
    ctx.fillRect(14, 2, 8, 8);
    ctx.fillStyle = '#f4b04e';
    ctx.fillRect(5, 5, 2, 2);

    const pass = createArtPass({
      ...style, light: { direction: [0, 0, 1], ambient: 1, key: 0 },
    });
    const a = pass.prepare(source, {
      region: [0, 0, 12, 12], swatches: { '#d078a0': 'cloth', '#f4b04e': 'leather' },
    });
    const b = pass.prepare(source, {
      region: [12, 0, 12, 12], width: 24, height: 24, swatches: { '#648c64': 'cloth' },
    });
    const pixel = (canvas, x, y) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data);
    return {
      sourceA: pixel(source, 2, 6), sourceB: pixel(source, 14, 6), sourceEdge: pixel(source, 1, 6),
      aFill: pixel(a.canvas, 4, 8), bFill: pixel(b.canvas, 6, 14), trim: pixel(a.canvas, 7, 7),
      aEdge: [1, 2, 3].map((x) => pixel(a.canvas, x, 8)),
      bEdge: [3, 4, 5].map((x) => pixel(b.canvas, x, 14)),
    };
  });
  assert.deepEqual(pixels.sourceA, [208, 120, 160, 255]);
  assert.deepEqual(pixels.sourceB, [100, 140, 100, 255]);
  assert.deepEqual(pixels.sourceEdge, [0, 0, 0, 0]);
  assert.deepEqual(pixels.aFill, [64, 96, 130, 255]);
  assert.deepEqual(pixels.bFill, pixels.aFill);
  assert.deepEqual(pixels.trim, [151, 108, 69, 255]);
  assert.deepEqual(pixels.aEdge, [[0, 0, 0, 0], [17, 14, 24, 255], [17, 14, 24, 255]]);
  assert.deepEqual(pixels.bEdge, pixels.aEdge);
});

test('changing key direction flips the lit side and the contact shadow grounds the frame', async (t) => {
  const pixels = await inBrowser(t, async ({ url, style }) => {
    const { createArtPass } = await import(url);
    const source = new OffscreenCanvas(20, 20);
    const src = source.getContext('2d');
    src.fillStyle = '#888888';
    src.fillRect(1, 1, 18, 18);
    const pixel = (ctx, x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    const [left, right, ambientOnly] = [
      style.light, { ...style.light, direction: [1, 0, 0] }, { ...style.light, key: 0 },
    ].map((light) => {
      const pass = createArtPass({ ...style, light });
      const frame = pass.prepare(source, { anchor: [10, 18] });
      const ctx = frame.canvas.getContext('2d');
      return [pixel(ctx, 4, 12), pixel(ctx, 19, 12)];
    });
    const pass = createArtPass(style);
    const frame = pass.prepare(source, { anchor: [10, 18] });
    const scene = new OffscreenCanvas(64, 48);
    const ctx = scene.getContext('2d');
    ctx.fillStyle = '#d8c9ae';
    ctx.fillRect(0, 0, 64, 48);
    const before = pixel(ctx, 38, 34);
    pass.drawShadow(ctx, 32, 34);
    const shadow = pixel(ctx, 38, 34);
    const center = pixel(ctx, 32, 34);
    const far = pixel(ctx, 44, 34);
    pass.draw(ctx, frame, 32, 34);
    return { left, right, ambientOnly, before, shadow, center, far, painted: pixel(ctx, 32, 34) };
  });
  const mid = [64, 96, 130, 255];
  const bright = [120, 164, 189, 255];
  assert.deepEqual(pixels.left, [bright, mid]);
  assert.deepEqual(pixels.right, [mid, bright]);
  assert.deepEqual(pixels.ambientOnly, [mid, mid]);
  assert.ok(pixels.center[0] < pixels.shadow[0] && pixels.shadow[0] < pixels.before[0]);
  assert.deepEqual(pixels.far, pixels.before);
  assert.deepEqual(pixels.painted, [64, 96, 130, 255]);
});
