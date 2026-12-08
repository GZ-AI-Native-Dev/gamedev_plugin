import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from '../../../kits/engine-templates/3d/game/assets/three/three.module.js';
import {
  CELL, ORDER, STOCK, PRESS, KILN, RACK, SCRAP, PHASE_MS,
  startShift, placeClay, flightAt, furniture, movingParts, makeCamera,
  orderSign, pressHotspot, batchMaterials, materialBatches,
} from './scene.mjs';

const manifest = JSON.parse(readFileSync(new URL('./pack.json', import.meta.url)));
function play(actions) {
  return actions.reduce((shift, shape) => placeClay(shift, shape), startShift());
}

test('the three-piece order has both endings, and the supplied clay allows one reject', () => {
  const opening = startShift();
  const firstReject = placeClay(opening, 'step');
  const clean = play(ORDER);
  const recovered = play(['step', ...ORDER]);
  const failed = play(['step', 'step']);

  assert.deepEqual(opening, { trays: [], scraps: [], stock: STOCK, status: 'playing' });
  assert.deepEqual(firstReject, { trays: [], scraps: ['step'], stock: 3, status: 'playing' });
  assert.deepEqual(clean, { trays: ORDER, scraps: [], stock: 1, status: 'won' });
  assert.deepEqual(recovered, { trays: ORDER, scraps: ['step'], stock: 0, status: 'won' });
  assert.deepEqual(failed, { trays: [], scraps: ['step', 'step'], stock: 2, status: 'lost' });
  for (const ending of [clean, recovered, failed]) assert.equal(placeClay(ending, 'tile'), null);
  assert.equal(placeClay(opening, 'not-a-press'), null);
});

test('contact anchors are on the grid and flight seats continuously at each phase boundary', () => {
  const anchors = [...Object.values(PRESS), KILN, ...RACK, SCRAP];
  for (const point of anchors) assert.ok(point.every((v) => Number.isInteger(v / CELL)));
  const opening = startShift();
  assert.deepEqual(flightAt(opening, 'tile', PHASE_MS.seat).at, PRESS.tile);
  assert.deepEqual(flightAt(opening, 'tile', PHASE_MS.load).at, KILN);
  assert.deepEqual(flightAt(opening, 'tile', PHASE_MS.fire).at, KILN);
  assert.deepEqual(flightAt(opening, 'tile', PHASE_MS.land).at, RACK[0]);
  assert.deepEqual(flightAt(opening, 'step', PHASE_MS.land).at, SCRAP);
  const firstReject = placeClay(opening, 'step');
  assert.deepEqual(flightAt(firstReject, 'step', PHASE_MS.land).at, [SCRAP[0], SCRAP[1], SCRAP[2] + .56]);
  assert.ok(flightAt(opening, 'tile', 355).at.some((v) => !Number.isInteger(v / CELL)));
  for (const time of Object.values(PHASE_MS)) {
    const before = new THREE.Vector3(...flightAt(opening, 'tile', time - .001).at);
    const after = new THREE.Vector3(...flightAt(opening, 'tile', time + .001).at);
    assert.ok(before.distanceTo(after) < .0001);
  }
});

function bounds({ x, y, z, w, h, d }) {
  return new THREE.Box3(
    new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
    new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2),
  );
}

test('desktop and phone viewports keep press hot zones, order signs and the moving part clear in geometric projection', (t) => {
  const fixed = furniture();
  const inFlight = [];
  for (const [actions, shape] of [[[], 'tile'], [['tile'], 'step'], [['tile', 'step'], 'tile'], [[], 'step']]) {
    const shift = play(actions);
    for (const age of [0, 210, 350, 510, 690, 850, 980, 1080]) {
      const frame = flightAt(shift, shape, age);
      inFlight.push({ name: `${actions.length}:${shape}:${age}`, point: [frame.at[0], frame.at[1] + (shape === 'tile' ? .255 : .76), frame.at[2]] });
    }
  }
  const hotspots = Object.keys(PRESS).map((shape) => ({ name: shape, point: pressHotspot(shape) }));
  const targets = [
    ...hotspots,
    ...RACK.map((anchor, index) => {
      const [x, y, z] = orderSign(anchor);
      return { name: `order-${index}`, point: [x - (index === 1 ? .23 : 0), y + (index === 1 ? .71 : .24), z] };
    }),
    ...inFlight,
  ];
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]]) {
    const camera = makeCamera(THREE, width, height);
    const boxes = fixed.map(bounds);
    const ray = new THREE.Raycaster();
    const locations = [];
    for (const { name, point } of targets) {
      const anchor = new THREE.Vector3(...point);
      const projected = anchor.clone().project(camera);
      const cx = (projected.x + 1) * width / 2;
      const cy = (1 - projected.y) * height / 2;
      assert.ok(cx > 22 && cx < width - 22, `${name} crosses horizontal safe edge at ${width}x${height}: ${cx}`);
      assert.ok(cy > height * .14 && cy < height * .82, `${name} crosses vertical safe edge at ${width}x${height}: ${cy}`);
      ray.setFromCamera(projected, camera);
      const depth = anchor.distanceTo(ray.ray.origin);
      const hit = new THREE.Vector3();
      const blocker = boxes.find((box) => ray.ray.intersectBox(box, hit) && hit.distanceTo(ray.ray.origin) < depth - .025);
      assert.ok(!blocker, `${name} behind geometry at ${width}x${height}: ${blocker && JSON.stringify(fixed[boxes.indexOf(blocker)])}`);
      if (hotspots.some((entry) => entry.name === name)) locations.push([cx.toFixed(1), cy.toFixed(1)]);
    }
    const separation = Number(locations[1][0]) - Number(locations[0][0]);
    assert.ok(separation > Math.max(44, width * 85 / 960));
    t.diagnostic(`${width}×${height} · ${targets.length}/${targets.length} clear rays · press centers ${locations.map((xy) => xy.join(',')).join(' and ')} CSS px · separation ${separation.toFixed(1)} px`);
  }
});

test('active material batches account for the opening, fire, win and loss scene cost', (t) => {
  const world = new THREE.Scene();
  const fixed = furniture();
  const materials = batchMaterials(THREE, manifest.tokens.palette);
  const draw = materialBatches(THREE, world, materials, fixed);
  const opening = startShift();
  const beforeFire = play(['tile']);
  const age = 620;
  const flame = { age, shape: 'step', accepted: true, frame: flightAt(beforeFire, 'step', age) };
  const lamp = manifest.assets.find(({ path }) => path === 'lantern.glb');
  const data = readFileSync(new URL(`../_pinned/${lamp.sha256}`, import.meta.url));
  const model = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
  assert.deepEqual(model.images.map(({ uri }) => uri), ['Textures/colormap.png']);
  assert.equal(model.buffers.some(({ uri }) => uri), false);
  assert.equal(model.meshes.length, 1);
  assert.equal(model.meshes[0].primitives.length, 1);
  const indices = model.meshes[0].primitives[0].indices;
  const lampFaces = model.accessors[indices].count / 3;

  function account(shift, shot, still) {
    const moving = movingParts(shift, shot, age / 1000, still);
    draw(moving);
    const active = world.children.filter((mesh) => mesh.visible);
    const parts = [...fixed, ...moving];
    assert.equal(active.length, new Set(parts.map(({ material }) => material)).size);
    assert.equal(active.reduce((sum, mesh) => sum + mesh.count, 0), parts.length);
    assert.ok(active.every((mesh) => mesh.isInstancedMesh && !Array.isArray(mesh.material) && mesh.count <= mesh.instanceMatrix.count));
    return {
      parts: parts.length,
      batches: active.length,
      triangles: active.reduce((total, mesh) => total + mesh.geometry.index.count * mesh.count / 3, lampFaces),
    };
  }

  for (const [name, shift, shot, still] of [
    ['opening', opening, null, false],
    ['fire', beforeFire, flame, false],
    ['win', play(ORDER), null, false],
    ['loss', play(['step', 'step']), null, false],
    ['win/reduced', play(ORDER), null, true],
  ]) {
    const { parts, batches, triangles } = account(shift, shot, still);
    t.diagnostic(`${name} · ${parts} box instances · ${batches} material batches · +1 lamp, ${batches + 1} submissions / ${triangles} triangles (CPU inventory)`);
  }

  let peakBatches = 0;
  let peakTriangles = 0;
  let probes = 0;
  function samplePath(shift) {
    const samples = [account(shift, null, false)];
    for (const shape of Object.keys(PRESS)) {
      const next = placeClay(shift, shape);
      if (!next) continue;
      const accepted = next.trays.length > shift.trays.length;
      for (const time of [105, 350, 620, 905]) {
        samples.push(account(shift, { age: time, shape, accepted, frame: flightAt(shift, shape, time) }, false));
      }
      samplePath(next);
    }
    for (const { batches, triangles } of samples) {
      peakBatches = Math.max(peakBatches, batches);
      peakTriangles = Math.max(peakTriangles, triangles);
      probes++;
    }
  }
  samplePath(opening);
  t.diagnostic(`${probes} samples · highest totals with lamp: ${peakBatches + 1} submissions and ${peakTriangles} triangles (CPU inventory)`);
});
