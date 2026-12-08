import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import vm from 'node:vm';
import { openBrowser, serve } from '../lib/runtime.mjs';

const starter = new URL('../../kits/engine-templates/realtime/', import.meta.url);
const scripts = ['game/ga-kernel.js', 'game/clock.js', 'game/action-feel.js', 'feel-gallery/rules.js']
  .map((file) => new vm.Script(readFileSync(new URL(file, starter), 'utf8'), { filename: file }));
const plain = (value) => JSON.parse(JSON.stringify(value));

function setup() {
  const window = {};
  const context = vm.createContext({ window });
  for (const script of scripts) script.runInContext(context);
  const kernel = window.GAKernel(window.BellRelayRules);
  kernel.api.reset(1);
  return { kernel, clock: window.SwitchyardClock, feel: window.createActionFeel() };
}

function to(kernel, tick, finalAction = 'wait') {
  while (kernel.S.turn < tick) {
    assert.equal(kernel.api.step(kernel.S.turn === tick - 1 ? finalAction : 'wait'), true);
  }
}

test('only named actor clocks stop, including overlapping contacts and exact release boundaries', () => {
  const { feel } = setup();
  const impact = (owners, at, hitStopMs) => feel.contact({ owners, hitStopMs }, at);
  impact(['ringer', 'bell'], 100, 80);
  assert.deepEqual(plain(feel.actor('ringer', 100)), { time: 100, held: true });
  assert.deepEqual(plain(feel.actor('bell', 130)), { time: 100, held: true });
  assert.deepEqual(plain(feel.actor('loader', 130)), { time: 130, held: false });
  assert.deepEqual(plain(feel.actor('other-bell', 130)), { time: 130, held: false });
  impact(['bell', 'ringer'], 140, 30); // Retains the longer original hold.
  impact(['bell'], 160, 40); // Extends only one participant.
  assert.deepEqual(plain(feel.actor('ringer', 180)), { time: 100, held: false });
  assert.deepEqual(plain(feel.actor('bell', 180)), { time: 100, held: true });
  assert.deepEqual(plain(feel.actor('loader', 180)), { time: 180, held: false });
  assert.deepEqual(plain(feel.actor('bell', 180, true)), { time: 180, held: false });
  assert.deepEqual(plain(feel.actor('bell', 201)), { time: 101, held: false });
  impact(['bell'], 220, 10);
  assert.deepEqual(plain(feel.actor('bell', 240)), { time: 130, held: false });
  feel.reset();
  assert.deepEqual(plain(feel.actor('bell', 240)), { time: 240, held: false });
});

test('camera hands back exactly at the end and can release on an interruption', () => {
  const { feel } = setup();
  feel.focus({ pixels: 4, zoom: 1.05, duration: 100 }, 100);
  assert.deepEqual(plain(feel.camera(99)), { x: 0, zoom: 1 });
  assert.deepEqual(plain(feel.camera(100)), { x: 4, zoom: 1.05 });
  assert.notEqual(feel.camera(199).zoom, 1);
  assert.deepEqual(plain(feel.camera(199, true)), { x: 0, zoom: 1 });
  assert.deepEqual(plain(feel.camera(200)), { x: 0, zoom: 1 });
  feel.focus({ pixels: 4, duration: 100 }, 240);
  feel.releaseCamera();
  assert.deepEqual(plain(feel.camera(242)), { x: 0, zoom: 1 });
  feel.focus({ pixels: 4, duration: 100 }, 250);
  feel.reset();
  assert.deepEqual(plain(feel.camera(251)), { x: 0, zoom: 1 });
});

test('the loader delivers while the ringer, keeper and bell are frozen, including after a legal echo', () => {
  const { kernel } = setup();
  to(kernel, 35, 'strike');
  assert.equal(kernel.S.points, 1);
  assert.deepEqual(plain(kernel.S.events[0].owners), ['ringer', 'keeper', 'bell']);
  to(kernel, 36, 'echo');
  assert.deepEqual(plain(kernel.S.buffer), { id: 'echo', expires: 40 });
  to(kernel, 39);
  assert.deepEqual(plain(kernel.S.ticks), { ringer: 35, keeper: 35, bell: 35, loader: 39 });
  to(kernel, 42);
  assert.equal(kernel.S.points, 1);
  assert.equal(kernel.S.buffer.id, 'echo');
  to(kernel, 43);
  assert.equal(kernel.S.points, 2);
  assert.equal(kernel.S.events[0].move, 'echo');
  assert.equal(kernel.S.buffer, null);
  to(kernel, 46);
  assert.deepEqual(plain(kernel.S.ticks), { ringer: 39, keeper: 39, bell: 39, loader: 46 });
  assert.deepEqual(plain(kernel.S.events), [{ kind: 'loaded', actor: 'loader', tick: 46 }]);
  assert.equal(kernel.S.blanks, 1);
  to(kernel, 52);
  assert.equal(kernel.S.move.id, 'echo');
  to(kernel, 53);
  assert.equal(kernel.S.move, null);
  assert.deepEqual(plain(kernel.S.events), [{ kind: 'handback', actor: 'ringer', tick: 53 }]);
});

test('combo endpoints, buffered strike, and out-of-window presses have both outcomes', () => {
  for (const [echoAt, expected] of [[43, 2], [46, 2], [47, 1]]) {
    const { kernel } = setup();
    to(kernel, 29, 'strike'); // Buffered into the opening at tick 33.
    to(kernel, 32);
    assert.equal(kernel.S.points, 0);
    to(kernel, 33);
    assert.equal(kernel.S.points, 1);
    const shifted = echoAt - 2;
    to(kernel, shifted, 'echo');
    assert.equal(kernel.S.points, expected, `echo sampled at ${shifted}`);
    to(kernel, 102, 'strike');
    assert.equal(kernel.S.points, expected + 1, 'the next strike has control again');
  }
  for (const earlyOrLate of [27, 39]) {
    const { kernel } = setup();
    to(kernel, earlyOrLate, 'strike');
    to(kernel, 46);
    assert.equal(kernel.S.points, 0);
    assert.equal(kernel.S.beat, 1);
  }
});

function replay(fps) {
  const { kernel, clock, feel } = setup();
  const ticks = [];
  const inputs = [[690, 'strike'], [719, 'echo'], [2021, 'strike'], [2070, 'echo']];
  const fixed = clock(20, (action, at) => {
    kernel.api.step(action);
    for (const event of kernel.S.events) if (event.kind === 'hit') feel.contact(event, at);
    ticks.push({ action, state: kernel.api.state(),
      actors: ['ringer', 'keeper', 'bell', 'loader'].map((id) => feel.actor(id, at)) });
    return true;
  });
  let next = 0;
  for (let frame = 0; frame <= fps * 3; frame += 1) {
    const now = frame * 1000 / fps;
    while (next < inputs.length && inputs[next][0] <= now) {
      const [at, action] = inputs[next++];
      fixed.press(at, null, action);
    }
    fixed.advance(now);
  }
  return plain(ticks);
}

test('bell relay uses the same timestamped clock at 30, 60 and 144 FPS', () => {
  const baseline = replay(60);
  assert.equal(baseline.length, 150);
  assert.equal(baseline[34].state.events[0].move, 'strike');
  assert.equal(baseline[42].state.events[0].move, 'echo');
  assert.equal(baseline[109].state.events[0].move, 'echo');
  for (const fps of [30, 144]) assert.deepEqual(replay(fps), baseline);
});

test('The verification browser comparison follows the same round and restores camera and player control', async (t) => {
  const server = await serve(fileURLToPath(starter));
  t.after(server.close);
  const browser = await openBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const start = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 60000);
  await page.goto(`${server.base}/feel-gallery/?lang=en`);
  await page.waitForFunction(() => window.__GA__?.version === 1, null, { polling: 100 });
  await page.evaluate(() => {
    const draw = window.drawBellRelay;
    window.witness = {};
    window.drawBellRelay = (canvas, scene) => {
      window.witness[canvas.parentElement.id] = structuredClone(scene);
      draw(canvas, scene);
    };
  });
  const read = () => page.evaluate(() => window.witness);
  await page.locator('#play').tap();
  await page.clock.runFor(688);
  await page.keyboard.press('Space');
  await page.clock.runFor(44);
  const contact = await read();
  assert.equal(contact.enhanced.round.points, 1);
  assert.deepEqual(contact.enhanced.round, contact.plain.round);
  assert.ok(contact.enhanced.camera.zoom > 1);
  assert.deepEqual(contact.plain.camera, { x: 0, zoom: 1 });

  await page.keyboard.press('e');
  await page.clock.runFor(24);
  const stop = await read();
  assert.equal(stop.enhanced.ringerTime, contact.enhanced.ringerTime);
  assert.equal(stop.enhanced.keeperTime, contact.enhanced.keeperTime);
  assert.equal(stop.enhanced.bellTime, contact.enhanced.bellTime);
  assert.ok(stop.enhanced.loaderTime > contact.enhanced.loaderTime);
  assert.ok(stop.plain.ringerTime > contact.plain.ringerTime);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(16);
  const reduced = await read();
  assert.deepEqual(reduced.enhanced.camera, { x: 0, zoom: 1 });
  assert.equal(reduced.enhanced.ringerTime, reduced.plain.ringerTime);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.runFor(340);
  const released = await read();
  assert.equal(released.enhanced.round.points, 2);
  assert.equal(released.enhanced.round.move, null);
  assert.deepEqual(released.enhanced.camera, { x: 0, zoom: 1 });

  await page.clock.runFor(912);
  await page.locator('[data-ga-action="strike"]').tap();
  await page.clock.runFor(40);
  assert.equal((await read()).enhanced.round.points, 3);

  await page.locator('#replay').click();
  await page.clock.runFor(4000);
  assert.match(await page.locator('#round-status').textContent(), /6 rings/);
  const final = await read();
  assert.equal(final.enhanced.round.status, 'won');
  assert.deepEqual(final.enhanced.round, final.plain.round);
  assert.deepEqual(errors, []);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${server.base}/game/index.html?fast=1`);
  await page.waitForFunction(() => window.__GA__?.version === 1, null, { polling: 100 });
  const left = page.locator('[data-ga-action="left"]');
  await left.tap();
  assert.deepEqual(await left.evaluate((button) => ({
    acknowledged: button.classList.contains('acknowledged'),
    transform: getComputedStyle(button).transform,
  })), { acknowledged: true, transform: 'none' });
  assert.deepEqual(errors, []);
});
