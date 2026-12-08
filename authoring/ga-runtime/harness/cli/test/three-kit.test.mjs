import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as THREE from '../../kits/engine-templates/3d/game/assets/three/three.module.js';
import { boxEntry, makeCameraRig } from '../../skills/ga-build/kit/three/camera.js';
import { loadEnv } from '../lib/env.mjs';
import { AGENT_SCRIPT, openBrowser, serve } from '../lib/runtime.mjs';

const kit = new URL('../../skills/ga-build/kit/three/', import.meta.url);
const starter = fileURLToPath(new URL('../../kits/engine-templates/3d/', import.meta.url));
const spread = (id, count) => Array(count).fill(id);

test('3D starter ships the synchronized kit and fixed-step controller resolves a hatch and ramp', async () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('sync.mjs', kit)), '--check']);
  const source = await readFile(new URL('room-rules.js', kit), 'utf8');
  const layout = vm.runInNewContext(source + '\nRoom3D');
  const hatchStart = { x: layout.door.x, z: 0.9 };
  assert.ok(layout.move(hatchStart, 0, -3).z > layout.door.z);
  assert.ok(layout.move(hatchStart, 0, -3, { open: true }).z < layout.door.z);
  const rise = layout.move({ x: layout.ramp.x, z: 0.8 }, 0, -4.6);
  assert.equal(rise.y, layout.ramp.rise);
  assert.ok(layout.move(rise, 3, 0).x <= layout.ramp.x + layout.ramp.w / 2);
  assert.ok(layout.move(rise, 0, 4.6).y < 0.01);
});

test('camera retracts in front of solid cover and eases across both orthographic presets', () => {
  const wall = { id: 'wall', x: 0, z: 2, w: 2, d: 0.5, h: 4 };
  const pose = { x: 0, y: 0, z: 0, yaw: 0, aspect: 16 / 9, dt: 1 / 60, obstacles: [wall] };
  const rig = makeCameraRig(THREE);
  rig.update({ ...pose, snap: true });
  assert.equal(rig.blocker, 'wall');
  const origin = new THREE.Vector3(0, 1.48, 0);
  assert.equal(boxEntry(origin, rig.camera.position, wall), Infinity);
  const clipped = rig.camera.position.z;
  rig.update({ ...pose, obstacles: [] });
  assert.ok(rig.camera.position.z > clipped && rig.camera.position.z < 4.2);
  for (const preset of ['diorama', 'isometric', 'follow']) {
    const initial = rig.camera.position.clone();
    rig.select(preset);
    rig.update({ ...pose, obstacles: [] });
    assert.ok(rig.camera.position.distanceTo(initial) > 0);
    if (preset !== 'isometric') assert.ok(rig.blend > 0 && rig.blend < 1);
    const focus = new THREE.Vector3(0, 1.4, 0);
    const restored = focus.clone().project(rig.camera).unproject(rig.camera);
    assert.ok(restored.distanceTo(focus) < 1e-9);
    for (let i = 0; i < 100; i++) rig.update({ ...pose, obstacles: [] });
    assert.equal(rig.camera.isOrthographicCamera, preset !== 'follow');
    assert.ok(rig.settled);
  }
});

test('real 3D keyboard and touch replay in Node while camera modes and occlusion stay in the view',
  { timeout: 180000 }, async (t) => {
    const evidence = process.env.GA_THREE_EVIDENCE_DIR;
    if (evidence) await mkdir(evidence, { recursive: true });
    const server = await serve(starter);
    t.after(server.close);
    const env = await loadEnv(starter);
    t.after(() => env.close());
    const browser = await openBrowser();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, hasTouch: true });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const url = `${server.base}/game/index.html?seed=7&quality=low&inspect=1`;
    await page.goto(url);
    await page.addScriptTag({ content: AGENT_SCRIPT });
    const read = () => page.evaluate(() => window.__GA_THREE__());
    const state = () => page.evaluate(() => window.__GA__.state());
    const capture = async (name) => {
      if (evidence) await page.screenshot({ path: path.join(evidence, name) });
    };
    const ready = () => page.waitForFunction(() => window.__GA_THREE__?.(), null, { polling: 50 });
    await ready();
    env.reset({ seed: 7 });
    const parity = async () => assert.deepEqual(await state(), env.snapshot().state);
    // A touch tap reaches the button as a synthesized click after tap() returns, so wait for the page to
    // catch up with the headless step before reading its state. A tap that never lands still fails parity.
    const settled = () => page.waitForFunction((expected) => JSON.stringify(window.__GA__.state()) === expected,
      JSON.stringify(env.snapshot().state), { polling: 30, timeout: 5000 }).catch(() => {});
    await parity();
    await capture('01-follow.png');

    async function walk(commands) {
      await page.evaluate((commands) => commands.forEach((id) => {
        if (!window.__GA__.step(id)) throw new Error(`Cannot apply ${id}`);
      }), commands);
      for (const action of commands) env.step({ action });
      await parity();
    }

    await page.evaluate(() => {
      function sample() {
        const actor = window.__GA_LIFE__()?.actors.find(
          (actor) => actor.id === 'runner' && actor.action === 'fire' && actor.state === 'work');
        if (actor) window.r3d1BoltPose = actor;
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    await page.keyboard.press('Space');
    env.step({ action: 'fire' });
    await parity();
    await page.waitForFunction(() => window.r3d1BoltPose, null, { polling: 30 });
    const boltPose = await page.evaluate(() => window.r3d1BoltPose);
    await capture('02-bolt.png');
    await walk([...spread('fire', 2), ...spread('wait', 13), ...spread('forward', 6), ...spread('strafe-right', 10)]);
    await page.waitForFunction(() => window.__GA_THREE__().blocker === 'baffle', null, { polling: 50 });
    const clipped = await read();
    assert.ok(clipped.camera[2] < 3.81);
    await capture('03-boom-retracted.png');

    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => {
      const frame = window.__GA_THREE__();
      return frame.preset === 'diorama' && frame.blend > 0 && frame.blend < 1;
    }, null, { polling: 20 });
    const blend = (await read()).blend;
    await page.waitForFunction(() => {
      const frame = window.__GA_THREE__();
      return frame.blend === 1 && frame.baffleOpacity < 0.25;
    }, null, { polling: 50 });
    const cutaway = await read();
    await parity();
    await capture('04-diorama-faded.png');
    await page.locator('#camera').tap();
    await page.waitForFunction(() => window.__GA_THREE__().preset === 'isometric', null, { polling: 30 });
    await page.waitForFunction(() => window.__GA_THREE__().camera[0] > 15.8, null, { polling: 50 });
    assert.equal(await page.evaluate(() => window.__GA_LIFE__().depth.mode), 'orthographic');
    await parity();
    await capture('05-isometric.png');

    await walk(spread('forward', 6));
    const threshold = await state();
    await page.locator('[data-ga-action="forward"]').tap();
    env.step({ action: 'forward' });
    await settled();
    assert.equal((await state()).z, threshold.z, 'the closed door blocks a real touch movement');
    await parity();
    const hatch = page.locator('[data-ga-action="hatch"]');
    await hatch.tap();
    env.step({ action: 'hatch' });
    await settled();
    const opened = await state();
    assert.equal(opened.doorOpen, true);
    await parity();
    await page.waitForFunction(() => window.__GA_THREE__().doorOpen, null, { polling: 50 });
    await capture('06-touch-hatch.png');
    await page.keyboard.press('KeyW');
    env.step({ action: 'forward' });
    assert.ok((await state()).z < 0, 'opening the hatch clears the threshold');
    await parity();

    await page.evaluate(() => window.__GA__.reset(7));
    env.reset({ seed: 7 });
    const start = await state();
    await walk([...spread('fire', 3), ...spread('wait', 13), ...spread('strafe-left', 10), ...spread('forward', 12)]);
    const incline = await state();
    assert.ok(incline.y > 0 && incline.y < 1.25);
    assert.notDeepEqual(incline.tech, start.tech, 'NPC patrol is rule-owned');
    await walk(spread('forward', 6));
    assert.equal((await state()).y, 1.25);
    await page.waitForFunction(() => window.__GA_THREE__().actor[1] === 1.25, null, { polling: 50 });
    await capture('07-ramp.png');
    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => window.__GA_THREE__().blend === 0, null, { polling: 50 });
    await parity();
    assert.deepEqual(errors, []);
    t.diagnostic(`animated blend ${blend.toFixed(3)}, baffle opacity ${cutaway.baffleOpacity.toFixed(2)}, clipped camera z=${clipped.camera[2].toFixed(2)}`);

    if (!evidence) return;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      delete window.__GA_AGENTS__;
      window.__GA__.reset(7);
    });
    await page.waitForFunction(() => window.__GA_THREE__().buffer[0] === 292, null, { polling: 50 });
    await page.locator('[data-ga-action="fire"]').tap();
    await page.waitForFunction(() => window.__GA__.state().turn >= 2, null, { polling: 50 });
    const timing = await page.evaluate(() => new Promise((resolve) => {
      const frames = [];
      let last = window.__GA_THREE__().now;
      function sample() {
        const frame = window.__GA_THREE__();
        if (frame.now !== last) {
          frames.push({ frameMs: frame.now - last, drawMs: frame.drawMs, calls: frame.calls });
          last = frame.now;
        }
        if (frames.length >= 45) {
          const gl = document.querySelector('#arena').getContext('webgl2');
          const debug = gl.getExtension('WEBGL_debug_renderer_info');
          resolve({ frames, buffer: frame.buffer,
            renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) });
        } else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }));
    await capture('08-low-tier-touch.png');
    await writeFile(path.join(evidence, 'measurements.json'),
      JSON.stringify({ boltPose, clipped, blend, cutaway, hatch: opened.event, timing }, null, 2));
    assert.deepEqual(errors, []);
  });
