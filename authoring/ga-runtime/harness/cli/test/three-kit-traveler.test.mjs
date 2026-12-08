import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../kits/engine-templates/3d/game/assets/three/three.module.js';
import { boxEntry, makeCameraRig, terrainEntry } from '../../skills/ga-build/kit/three/camera.js';
import { advanceBody, gaitWeights, groundAt, MOTION, moveCommand, startBody } from '../../skills/ga-build/kit/three/controller.js';
import { COURSES, createCourse, stepCourse } from '../../skills/ga-build/kit/three/course-layouts.js';
import { openBrowser, serve } from '../lib/runtime.mjs';
import { ownedResources } from './owned-resources.mjs';

const starter = fileURLToPath(new URL('../../kits/engine-templates/3d/', import.meta.url));
const run = (world, state, count, command) => {
  for (let tick = 0; tick < count; tick++) state = advanceBody(world, state, command);
  return state;
};

test('traveler advances steps in both directions and does not climb an over-height edge', () => {
  const room = COURSES.room;
  let body = startBody(room);
  const climbed = new Set();
  for (let tick = 0; tick < 330; tick++) {
    body = advanceBody(room, body, { z: 1, run: true });
    assert.equal(body.grounded, true);
    climbed.add(body.y);
  }
  assert.deepEqual([...climbed], [0, 0.2, 0.4, 0.6, 0.8]);
  body = run(room, body, 450, { z: -1, run: true });
  assert.equal(body.y, 0);
  assert.equal(body.grounded, true);

  const ledge = { spawn: { x: 0, z: 1.5 }, walls: [], surfaces: [
    { id: 'ground', x: 0, z: 0, w: 5, d: 10, y: 0 },
    { id: 'high', x: 0, z: -1, w: 5, d: 2, y: MOTION.step + 0.04 },
  ] };
  body = run(ledge, startBody(ledge), 120, { z: 1, run: true });
  assert.ok(body.z >= 0);
  assert.equal(body.y, 0);
  const diagonal = moveCommand({ x: 1, z: 1, yaw: Infinity });
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-12);
  assert.equal(diagonal.yaw, 0);
});

test('traveler speed blends continuously, clears a gap with a full jump and fails on a walk-off', () => {
  const slope = COURSES.slope;
  const start = startBody(slope);
  const walk = run(slope, start, 36, { z: 1 });
  const mid = run(slope, walk, 4, { z: 1, run: true });
  const weight = gaitWeights(mid);
  assert.ok(weight.walk > 0 && weight.run > 0);
  assert.equal(weight.walk + weight.run, 1);
  const full = run(slope, mid, 60, { z: 1, run: true });
  assert.ok(Math.abs(full.speed - MOTION.run) < 1e-10);
  assert.equal(gaitWeights(full).run > 0.999, true);
  assert.deepEqual(groundAt(slope, full.x, full.z), { id: 'ascent', y: full.y, grade: -0.32 });
  assert.equal(run(slope, full, 14, {}).speed, 0);

  let state = createCourse(slope);
  while (state.body.z > -5.22 && state.body.tick < 300) state = stepCourse(slope, state, { z: 1, run: true });
  assert.equal(state.body.surface, 'shelf');
  let success = state;
  let failure = state;
  const events = [];
  while (success.status === 'playing' && success.body.tick < 350) {
    success = stepCourse(slope, success, { z: 1, run: true, jump: true });
    if (success.body.event) events.push(success.body.event);
  }
  for (let tick = 0; tick < 120; tick++) failure = stepCourse(slope, failure, { z: 1, run: true });
  assert.deepEqual(events, ['jump', 'land']);
  assert.equal(success.status, 'won');
  assert.equal(failure.status, 'lost');

  const level = COURSES.room;
  const pulse = advanceBody(level, startBody(level), { jump: true });
  const short = run(level, pulse, 16, {});
  const tall = run(level, pulse, 16, { jump: true });
  assert.ok(short.y > 0.2 && tall.y > short.y + 0.18);
  assert.equal(tall.grounded, false);
});

test('orbit camera avoids padded cover and slopes, then extends when cover clears', () => {
  const rig = makeCameraRig(THREE, 'follow', { orbit: true });
  const wall = { id: 'screen', x: 0, z: 2, w: 2, d: 0.4, h: 3 };
  const pose = { x: 0, y: 0, z: 0, yaw: 0, aspect: 1.6, dt: 1 / 60, obstacles: [wall] };
  rig.update({ ...pose, snap: true });
  const pivot = new THREE.Vector3(0, 1.48, 0);
  assert.equal(rig.blocker, 'screen');
  assert.equal(boxEntry(pivot, rig.camera.position, wall), Infinity);
  const clipped = rig.camera.position.z;
  rig.update({ ...pose, obstacles: [] });
  assert.ok(clipped < rig.camera.position.z && rig.camera.position.z < 4);
  const slope = { id: 'ramp', x: 0, z: 2, w: 5, d: 4, y: 1.2, grade: 0.6 };
  const sample = (a, b, padding) => terrainEntry(a, b, [slope], padding);
  rig.update({ ...pose, pitch: 0.04, obstacles: [], terrainHit: sample, snap: true });
  assert.equal(rig.blocker, 'ramp');
  assert.equal(sample(pivot, rig.camera.position, 0), null);
});

test('both traveler scenes replay actual keyboard, mouse and touch commands in Node', { timeout: 180000 }, async (t) => {
  const evidence = process.env.GA_TRAVELER_EVIDENCE;
  const own = ownedResources(t);
  if (evidence) await mkdir(evidence, { recursive: true });
  const server = await own(() => serve(starter), (server) => server.close());
  const browser = await own(openBrowser, (browser) => browser.close());
  const shots = new Map();
  const summary = {};
  const traces = {};
  const base = `${server.base}/game/traverse/index.html`;
  const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
  const read = (page, trace = false) => page.evaluate((trace) => window.__TRAVELER__(trace), trace);
  const ticks = (page, count) => page.evaluate((n) => window.__TRAVELER_TICK__(n), count);
  const capture = async (page, name) => {
    if (evidence) {
      const screenshot = path.join(evidence, `${name}.png`);
      await page.screenshot({ path: screenshot });
      shots.set(name, screenshot);
    }
  };

  async function open(scene, device, lang, mode = 'replay') {
    const mobile = device === 'phone';
    const page = await browser.newPage({ viewport: sizes[device], hasTouch: mobile, isMobile: mobile,
      reducedMotion: lang === 'zh-CN' ? 'reduce' : 'no-preference' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const response = await page.goto(`${base}?scene=${scene}&lang=${lang}&inspect=${mode}`);
    assert.equal(response.status(), 200);
    try {
      await page.waitForFunction(() => window.__TRAVELER__?.()?.frame, null, { timeout: 20000, polling: 100 });
    } catch (error) {
      throw new Error(`${scene}/${device}/${lang}: ${errors.join('; ') || error.message}`, { cause: error });
    }
    assert.equal(await page.locator('html').getAttribute('lang'), lang);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), sizes[device].width);
    assert.equal(await page.locator('#touch').isVisible(), mobile);
    assert.deepEqual(errors, []);
    return { page, errors };
  }

  function replay(scene, sample, traceID = scene) {
    const layout = COURSES[scene];
    let state = createCourse(layout);
    for (const command of sample.commands) state = stepCourse(layout, state, command);
    assert.deepEqual(sample.state, state);
    traces[traceID] = { initial: createCourse(layout), commands: sample.commands, final: state };
    return { ticks: sample.commands.length, result: state.status };
  }

  const room = await open('room', 'desktop', 'en');
  const keyboard = room.page.keyboard;
  await capture(room.page, 'room-first-desktop-en');
  await keyboard.down('KeyW');
  await ticks(room.page, 200);
  await keyboard.up('KeyW');
  await keyboard.down('KeyA');
  await ticks(room.page, 65);
  await keyboard.up('KeyA');
  await ticks(room.page, 8);
  let frame = (await read(room.page)).frame;
  assert.equal(frame.blocker, 'screen');
  const { x, y, z } = frame.body;
  const cover = COURSES.room.walls[0];
  assert.equal(boxEntry(new THREE.Vector3(x, y + 1.48, z), new THREE.Vector3(...frame.camera), cover), Infinity);
  await capture(room.page, 'room-cover');
  await keyboard.down('KeyD');
  await ticks(room.page, 65);
  await keyboard.up('KeyD');
  await ticks(room.page, 8);

  await room.page.mouse.move(700, 400);
  await room.page.mouse.down();
  await room.page.mouse.move(730, 393);
  await ticks(room.page, 1);
  let sample = await read(room.page);
  assert.ok(sample.state.body.yaw > 0.15 && sample.state.body.pitch > 0.32);
  await room.page.mouse.move(700, 400);
  await ticks(room.page, 1);
  await room.page.mouse.up();
  frame = (await read(room.page)).frame;
  assert.ok(Math.abs(frame.body.yaw) < 1e-10);

  await keyboard.down('KeyW');
  await ticks(room.page, 105);
  const stairSurfaces = new Set();
  let separated = null;
  const plantedErrors = [];
  const contactErrors = [];
  for (let i = 0; i < 44; i++) {
    await ticks(room.page, 4);
    frame = (await read(room.page)).frame;
    contactErrors.push(...frame.contacts.filter((foot) => foot.planted && foot.error !== null).map((foot) => Math.abs(foot.error)));
    const planted = frame.contacts.filter((foot) => foot.planted && foot.surface && Math.abs(foot.error) <= 0.025);
    for (const foot of planted) {
      stairSurfaces.add(foot.surface);
      plantedErrors.push(Math.abs(foot.error));
    }
    if (!separated && planted.length === 2 && Math.abs(planted[0].sole[1] - planted[1].sole[1]) > 0.16
        && planted[0].surface !== planted[1].surface) {
      separated = planted;
      await capture(room.page, 'room-mid-play');
    }
  }
  assert.ok(separated, `split treads not observed; measured contacts on ${[...stairSurfaces]} (max ${Math.max(...contactErrors)})`);
  assert.equal(stairSurfaces.has('tread-1') && stairSurfaces.has('tread-2') && stairSurfaces.has('tread-3'), true);
  await ticks(room.page, 100);
  await keyboard.up('KeyW');
  sample = await read(room.page, true);
  assert.equal(sample.state.status, 'won');
  assert.equal(sample.frame.clips.win, 1);
  summary.room = { ...replay('room', sample), surfaces: [...stairSurfaces],
    splitSoles: separated, plantsWithin25mm: plantedErrors.length, plantAttempts: contactErrors.length,
    worstPlantError: Math.max(...contactErrors), drawCalls: sample.frame.drawCalls };
  assert.deepEqual(room.errors, []);
  await capture(room.page, 'room-result');
  await room.page.locator('#locale').click();
  await room.page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  assert.equal(await room.page.locator('#result').textContent(), '灯已点亮');
  assert.deepEqual((await read(room.page)).state, sample.state);
  await room.page.locator('#reset').click();
  assert.deepEqual((await read(room.page)).state, createCourse(COURSES.room));
  await room.page.close();

  const slope = await open('slope', 'phone', 'en');
  await capture(slope.page, 'slope-first-phone-en');
  const client = await slope.page.context().newCDPSession(slope.page);
  const touch = (type, points) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
  });
  await slope.page.evaluate(() => {
    const view = document.querySelector('#view');
    const look = window.deliveredLook = {};
    for (const type of ['pointerdown', 'pointermove']) {
      view.addEventListener(type, (event) => {
        if (!event.isTrusted || event.pointerType !== 'touch') return;
        if (type === 'pointerdown') look.pointerId = event.pointerId;
        if (event.pointerId === look.pointerId) look[type] = [event.clientX, event.clientY];
      }, { passive: true });
    }
  });
  const waitForLook = (type, x, y) => slope.page.waitForFunction(([type, x, y]) => {
    const point = window.deliveredLook[type];
    return point?.[0] === x && point[1] === y;
  }, [type, x, y]);
  async function lookTouch(x, y) {
    await touch('touchMove', [[x, y, 0]]);
    await waitForLook('pointermove', x, y);
    await ticks(slope.page, 1);
  }
  const center = async (selector) => {
    const rect = await slope.page.locator(selector).boundingBox();
    return [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)];
  };
  await touch('touchStart', [[205, 320, 0]]);
  await waitForLook('pointerdown', 205, 320);
  await lookTouch(233, 306);
  assert.ok((await read(slope.page)).state.body.yaw > 0.12);
  // A half-pixel short of the starting point still leaves a yaw delta.
  await lookTouch(205.5, 320);
  assert.ok(Math.abs((await read(slope.page)).state.body.yaw - 0.003) < 1e-10);
  await lookTouch(205, 320);
  await touch('touchEnd', []);
  assert.ok(Math.abs((await read(slope.page)).state.body.yaw) < 1e-10);

  const [cx, cy] = await center('#stick');
  const stick = [cx, cy - 44, 1];
  const sprint = [...await center('#run'), 2];
  const jump = [...await center('#jump'), 3];
  await touch('touchStart', [stick]);
  await ticks(slope.page, 45);
  assert.ok((await read(slope.page)).frame.clips.walk > 0.99);
  await touch('touchStart', [stick, sprint]);
  await ticks(slope.page, 5);
  frame = (await read(slope.page)).frame;
  assert.ok(frame.clips.walk > 0 && frame.clips.run > 0);
  await ticks(slope.page, 46);
  let slopeFoot = null;
  let mixed = false;
  for (let i = 0; i < 30; i++) {
    await ticks(slope.page, 3);
    frame = (await read(slope.page)).frame;
    mixed ||= frame.clips.run > 0.99;
    const planted = frame.contacts.find((foot) => foot.planted && foot.surface === 'ascent'
      && Math.abs(foot.error) < 0.025 && foot.normal[2] > 0.25);
    if (!slopeFoot && planted) {
      slopeFoot = planted;
      await capture(slope.page, 'slope-planted');
    }
  }
  assert.ok(slopeFoot && mixed, 'imported run clip and slope-aligned sole are both visible');
  for (let i = 0; i < 110 && (await read(slope.page)).state.body.z > -5.22; i++) await ticks(slope.page, 1);
  sample = await read(slope.page);
  assert.equal(sample.state.body.surface, 'shelf');
  await touch('touchStart', [stick, sprint, jump]);
  await ticks(slope.page, 1);
  assert.equal((await read(slope.page)).state.body.event, 'jump');
  await ticks(slope.page, 14);
  frame = (await read(slope.page)).frame;
  assert.equal(frame.clips.air, 1);
  assert.ok(frame.contacts.every((foot) => !foot.planted));
  await capture(slope.page, 'slope-mid-play');
  let landed;
  for (let i = 0; i < 30; i++) {
    await ticks(slope.page, 1);
    const state = (await read(slope.page)).state;
    if (state.body.event === 'land') {
      landed = state.body;
      break;
    }
  }
  assert.equal(landed?.surface, 'far-bank');
  assert.ok((await read(slope.page)).frame.clips.land > 0.8);
  await ticks(slope.page, 40);
  await touch('touchEnd', []);
  sample = await read(slope.page, true);
  assert.equal(sample.state.status, 'won');
  summary.slope = { ...replay('slope', sample), slopeFoot, landedAt: landed.tick, drawCalls: sample.frame.drawCalls };
  assert.deepEqual(slope.errors, []);
  await capture(slope.page, 'slope-result');
  await slope.page.close();

  const live = await open('room', 'desktop', 'zh-CN', '1');
  await live.page.keyboard.down('KeyW');
  await live.page.waitForFunction(() => window.__TRAVELER__().state.body.z < 5.8);
  await live.page.keyboard.up('KeyW');
  const liveState = await read(live.page, true);
  assert.equal(liveState.reducedMotion, true);
  summary.live = replay('room', liveState, 'live');
  assert.deepEqual(live.errors, []);
  await live.page.close();

  const shown = { room: ['desktop', 'en'], slope: ['phone', 'en'] };
  for (const [scene, active] of Object.entries(shown)) {
    if (!evidence) continue;
    for (const device of Object.keys(sizes)) {
      for (const lang of ['en', 'zh-CN']) {
        if (lang === active[1] && device === active[0]) continue;
        const { page } = await open(scene, device, lang);
        await capture(page, `${scene}-first-${device}-${lang}`);
        await page.close();
      }
    }
  }

  t.diagnostic(JSON.stringify(summary));
  if (evidence) await writeFile(path.join(evidence, 'replays.json'), JSON.stringify({ summary, traces, shots: Object.fromEntries(shots) }, null, 2));
});
