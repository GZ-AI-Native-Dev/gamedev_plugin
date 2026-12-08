import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const game = new URL('../../kits/engine-templates/realtime/game/', import.meta.url);
const sources = ['ga-kernel.js', 'rules.js', 'clock.js'].map((file) =>
  new vm.Script(readFileSync(new URL(file, game), 'utf8'), { filename: file }));

function gameAtStart() {
  const window = {};
  const context = vm.createContext({ window });
  for (const source of sources) source.runInContext(context);
  const kernel = window.GAKernel(window.Switchyard);
  kernel.api.reset(1);
  return { kernel, createClock: window.SwitchyardClock };
}

function playUntil(kernel, tick) {
  while (kernel.S.turn < tick) assert.equal(kernel.api.step('wait'), true);
}

function snapshot(kernel) {
  return JSON.parse(JSON.stringify(kernel.api.state()));
}

const events = (kernel) => snapshot(kernel).events;

test('a late steer misses the crossing, and a command expires during stagger', () => {
  const { kernel } = gameAtStart();
  const { api } = kernel;
  playUntil(kernel, 18);
  assert.equal(kernel.S.sparks, 0);
  api.step('right');
  assert.equal(kernel.S.sparks, 0, 'steering after contact cannot collect that spark');

  api.reset(1);
  const lane = kernel.S.waves[0].blocked[0];
  if (lane !== 1) api.step(lane === 0 ? 'left' : 'right');
  playUntil(kernel, 18);
  assert.deepEqual(events(kernel).map(({ kind }) => kind), ['hit', 'stagger']);
  assert.equal(kernel.S.status, 'playing');
  assert.equal(kernel.S.events[0].hitStopMs, 70);
  const direction = lane === 0 ? 'right' : 'left';

  api.step(direction);
  const buffered = snapshot(kernel);
  assert.deepEqual(buffered.buffer, { id: direction, expires: 20 });
  playUntil(kernel, 21);
  assert.equal(kernel.S.lane, lane);
  assert.deepEqual(events(kernel), [{ tick: 21, kind: 'missed-window', action: direction }]);

  api.restore(buffered);
  api.step(direction); // Refresh on the final stagger tick. It remains legal on the inclusive expiry tick.
  api.step('wait');
  assert.equal(kernel.S.lane, lane + (direction === 'right' ? 1 : -1));
  assert.equal(kernel.S.buffer, null);
  assert.equal(events(kernel)[0].kind, 'steer');
});

test('the warning precedes a normal hit and rules tags use the committed crossing lane', () => {
  const { kernel } = gameAtStart();
  assert.equal(kernel.S.waves[0].spark, 2);
  playUntil(kernel, 15);
  assert.deepEqual(events(kernel), [{ tick: 15, kind: 'telegraph', wave: 0, crossing: 18,
    lanes: [...kernel.S.waves[0].blocked] }]);
  playUntil(kernel, 17);
  assert.deepEqual([...kernel.api.actionTags('right')], ['K1:follow']);
  kernel.api.step('right');
  assert.equal(kernel.S.sparks, 1);
  assert.deepEqual(events(kernel).at(-1), {
    tick: 18, kind: 'hit', id: '0:spark:2', target: 'spark', lane: 2,
    owners: ['cart', '0:spark:2'], hitStopMs: 0,
  });
  kernel.api.step('wait');
  assert.deepEqual(events(kernel), []);
  assert.equal(kernel.S.sparks, 1);
});

test('the reverse steer cancels on the authored tick, then the window closes', () => {
  const { kernel } = gameAtStart();
  kernel.api.step('left');
  const recovery = kernel.api.snapshot();
  kernel.api.step('right');
  assert.equal(kernel.S.lane, 1);
  assert.deepEqual(events(kernel), [{ tick: 2, kind: 'cancel', action: 'right', lane: 1 }]);
  assert.equal(kernel.S.motion, null);
  kernel.api.step('right');
  assert.equal(kernel.S.lane, 2);

  kernel.api.restore(recovery);
  kernel.api.step('wait');
  kernel.api.step('right');
  assert.equal(kernel.S.lane, 1);
  assert.equal(events(kernel)[0].kind, 'steer');

  kernel.api.reset(1);
  kernel.api.step('left');
  kernel.api.step('wait');
  kernel.api.step('right');
  kernel.api.step('right'); // Same direction during recovery queues the second move.
  assert.equal(kernel.S.lane, 1);
  assert.deepEqual(snapshot(kernel).buffer, { id: 'right', expires: 5 });
  kernel.api.step('wait');
  assert.equal(kernel.S.lane, 2);
});

function replay(fps, reverse) {
  const { kernel, createClock } = gameAtStart();
  // Three contacts contend at tick 32, including a same-priority pair with different IDs.
  Object.assign(kernel.S.waves[1], { blocked: [], spark: 2 });
  Object.assign(kernel.S.waves[2], { tick: 32, blocked: [2], fatal: false });
  Object.assign(kernel.S.waves[3], { tick: 32, blocked: [2], fatal: false });
  if (reverse) {
    // Change enumeration order while keeping the authored wave schedule and serialized state.
    kernel.S.waves[Symbol.iterator] = function* () {
      for (let i = this.length - 1; i >= 0; i -= 1) yield this[i];
    };
  }
  const actions = [];
  const states = [];
  const clock = createClock(kernel.def.actionContract.tickMs, (action) => {
    actions.push(action);
    assert.equal(kernel.api.step(action), true);
    states.push(snapshot(kernel));
    return true;
  });
  const inputs = [
    [98, 'press', 'left', 'left'], [99, 'release', 'left'],
    [194, 'press', 'right', 'right'], [201, 'release', 'right'],
    [299, 'press', 'right', 'right'], [300, 'release', 'right'],
    [3210, 'press', 'left', 'left'], [3211, 'release', 'left'],
  ];
  let next = 0;
  for (let frame = 0; frame <= fps * 4; frame += 1) {
    const now = frame * 1000 / fps;
    while (next < inputs.length && inputs[next][0] <= now) {
      const [time, kind, ...args] = inputs[next++];
      clock[kind](time, ...args);
    }
    clock.advance(now);
  }
  return { actions, states };
}

test('30, 60 and 144 fps and reversed contact enumeration give identical inputs and states', () => {
  const baseline = replay(60, false);
  assert.equal(baseline.states.length, 40);
  assert.deepEqual(baseline.actions.slice(0, 3), ['left', 'right', 'right']);
  assert.equal(baseline.states[1].events[0].kind, 'cancel');
  assert.equal(baseline.states[17].events[0].id, '0:spark:2');
  assert.equal(baseline.states[31].events[0].id, '2:barrier:2');
  assert.equal(baseline.states[31].events[1].kind, 'stagger');
  assert.equal(baseline.states[34].events[0].kind, 'missed-window');
  for (const fps of [30, 60, 144]) {
    for (const reverse of [false, true]) assert.deepEqual(replay(fps, reverse), baseline);
  }
});
