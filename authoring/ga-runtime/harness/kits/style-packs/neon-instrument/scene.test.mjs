import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { nextPort, operateRelay } from './scene.mjs';

const initial = { connected: false, stored: 0, sent: false };

test('the active port advances from intake through two storage cells to the beacon', () => {
  let state = initial;
  for (const [port, stored] of [['intake', 0], ['store', 1], ['store', 2], ['vent', 0]]) {
    assert.equal(nextPort(state), port);
    const moved = operateRelay(state, port);
    assert.equal(moved.warning, undefined);
    assert.equal(moved.signal, port);
    assert.equal(moved.state.stored, stored);
    state = moved.state;
  }
  assert.deepEqual(state, { connected: true, stored: 0, sent: true });
  assert.equal(nextPort(state), null);
  assert.strictEqual(operateRelay(state, 'store').state, state);
  assert.deepEqual(initial, { connected: false, stored: 0, sent: false });
});

test('a premature vent spills the partial charge and the relay can recover', () => {
  for (const port of ['store', 'vent']) {
    assert.deepEqual(operateRelay(initial, port), { state: initial, warning: 'disconnected' });
  }
  const open = operateRelay(initial, 'intake').state;
  assert.deepEqual(operateRelay(open, 'vent'), { state: open, warning: 'empty' });
  assert.deepEqual(operateRelay(open, 'intake'), { state: open, warning: 'alreadyOpen' });
  const partial = operateRelay(open, 'store').state;
  const spill = operateRelay(partial, 'vent');
  assert.deepEqual(spill, { state: open, signal: 'vent', warning: 'spill' });
  assert.equal(nextPort(spill.state), 'store');
  const one = operateRelay(spill.state, 'store').state;
  const full = operateRelay(one, 'store').state;
  assert.deepEqual(operateRelay(full, 'store'), { state: full, warning: 'full' });
  assert.equal(operateRelay(full, 'vent').state.sent, true);
});

test('solid colour pairs retain luminance contrast without hue', () => {
  const { tokens: { palette } } = JSON.parse(readFileSync(new URL('./pack.json', import.meta.url), 'utf8'));
  const luminance = (role) => {
    const channels = palette[role].slice(1).match(/../g).map((hex) => {
      const s = Number.parseInt(hex, 16) / 255;
      return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };

  for (const [foreground, background, target] of [
    ['ink', 'night', 4.5], ['ink', 'surface', 4.5], ['on-accent', 'accent', 4.5],
    ['mid', 'surface', 3], ['accent', 'surface', 3], ['danger', 'surface', 3], ['success', 'night', 3],
  ]) {
    const [dark, bright] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
    const ratio = (bright + .05) / (dark + .05);
    assert.ok(ratio >= target, `${foreground} / ${background}: ${ratio.toFixed(2)} vs ${target}`);
  }
});
