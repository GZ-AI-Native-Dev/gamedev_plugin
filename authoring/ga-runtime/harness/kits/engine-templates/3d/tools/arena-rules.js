// Arena coordinates: +X right, +Z toward spawn, yaw 0 faces -Z.
// Each command advances exactly one 125 ms tick. State and rules have no browser dependencies.
const TICK_MS = 125;
const LIVE_AT = 16;
const RELAY_AT = 40;
const END_AT = 104;
const ARMOR = 6;
const HOLD_TICKS = 7;
const RELAY = { x: 0, z: -2.4, radius: 1.75 };
const SHIELD = { x: 0, z: -4.65, radius: 0.82 };
const PULSE_RANGE = 4.1;
const BOUNDS = Room3D.bounds;
const COVER = [
  { x: -4.3, z: 1.5, w: 1.8, d: 1.25 },
  { x: 4.3, z: 1.5, w: 1.8, d: 1.25 },
  { x: -3.85, z: -4.2, w: 1.3, d: 2 },
  { x: 3.85, z: -4.2, w: 1.3, d: 2 },
];

const MOVE = 0.59;
const PLAYER_RADIUS = 0.34;
const FIRE_RANGE = 13;
const SCOUT_HP = 3;
const ANGLES = 24;
const YAW_STEP = 2 * Math.PI / ANGLES;
const headings = Array.from({ length: ANGLES }, (_, i) => {
  const theta = i * YAW_STEP;
  return [Math.sin(theta), -Math.cos(theta)];
});
const moves = {
  forward: [1, 0],
  back: [-1, 0],
  'strafe-left': [0, -1],
  'strafe-right': [0, 1],
};
const wait = { id: 'wait', idle: true };
const opening = [
  { id: 'forward', type: 'move' },
  { id: 'back', type: 'move' },
  { id: 'fire' },
  wait,
];
const live = [
  ...opening,
  { id: 'strafe-left', type: 'strafe' },
  { id: 'strafe-right', type: 'strafe' },
  { id: 'turn-left', type: 'turn' },
  { id: 'turn-right', type: 'turn' },
];
const pulse = { id: 'pulse', type: 'ability' };
const liveWithPulse = [...live, pulse];
const hatch = { id: 'hatch', type: 'interact' };

const distanceSq = (x, z, target) => (x - target.x) ** 2 + (z - target.z) ** 2;
const shieldOpen = (turn) => turn % 12 >= 7;
const inPulseRange = (s) => distanceSq(s.x, s.z, SHIELD) <= PULSE_RANGE ** 2;
const canPulse = (s) => s.charge && s.keeper && inPulseRange(s);

function move(s, forward, strafe) {
  const [dx, dz] = headings[s.yaw];
  const position = Room3D.move(s, MOVE * (forward * dx - strafe * dz), MOVE * (forward * dz + strafe * dx), {
    open: s.doorOpen, blocks: COVER,
    allows: (x, z) => !s.keeper || distanceSq(x, z, SHIELD) >= (PLAYER_RADIUS + SHIELD.radius) ** 2,
  });
  Object.assign(s, position);
}

function armature(s) {
  return [...COVER, ...Room3D.obstacles(s.doorOpen)];
}

// Returns the first distance along the arena-plane ray at which it enters a cover box.
function coverDistance(x, z, dx, dz, box) {
  const hx = box.w / 2;
  const hz = box.d / 2;
  const ox = box.x - x;
  const oz = box.z - z;
  if ((Math.abs(dx) < 1e-9 && Math.abs(ox) > hx) ||
      (Math.abs(dz) < 1e-9 && Math.abs(oz) > hz)) return Infinity;
  const tx = Math.abs(dx) < 1e-9 ? -Infinity : ox / dx - Math.abs(hx / dx);
  const tz = Math.abs(dz) < 1e-9 ? -Infinity : oz / dz - Math.abs(hz / dz);
  const ex = Math.abs(dx) < 1e-9 ? Infinity : ox / dx + Math.abs(hx / dx);
  const ez = Math.abs(dz) < 1e-9 ? Infinity : oz / dz + Math.abs(hz / dz);
  const entry = Math.max(0, tx, tz);
  return entry <= Math.min(ex, ez) ? entry : Infinity;
}

function hitDistance(s, dx, dz, target, radius) {
  const x = target.x - s.x;
  const z = target.z - s.z;
  const along = x * dx + z * dz;
  const across = x * dz - z * dx;
  if (along < 0 || Math.abs(across) > radius) return Infinity;
  return Math.max(0, along - Math.sqrt(radius ** 2 - across ** 2));
}

function hit(s, kind, x, z) {
  s.event = { turn: s.turn + 1, kind, x, z };
}

function fire(s) {
  const [dx, dz] = headings[s.yaw];
  let distance = FIRE_RANGE;
  for (const box of armature(s)) distance = Math.min(distance, coverDistance(s.x, s.z, dx, dz, box));
  const keeper = s.keeper ? hitDistance(s, dx, dz, SHIELD, SHIELD.radius) : Infinity;
  const scout = s.scout.hp ? hitDistance(s, dx, dz, s.scout, 0.9) : Infinity;
  if (scout <= distance && scout < keeper) {
    s.scout.hp--;
    hit(s, s.scout.hp ? 'scout-hit' : 'scout-down', s.scout.x, s.scout.z);
  } else if (keeper <= distance) {
    hit(s, 'shield-hit', SHIELD.x, SHIELD.z);
  } else {
    hit(s, 'bolt', s.x + dx * distance, s.z + dz * distance);
  }
}

function scoutTick(s, tick) {
  if (!s.scout.hp) return;
  const scout = s.scout;
  // Seeded patrol on the central strip. The first approach stays in the opening firing lane.
  const sweep = (tick + scout.offset) % 24;
  scout.x = (sweep <= 12 ? sweep - 6 : 18 - sweep) * (tick < LIVE_AT ? 0.09 : 0.18);
  scout.z = Math.min(2.8, -0.35 + tick * 0.105);
  if (tick < LIVE_AT || tick % 4 !== scout.offset % 4 || distanceSq(s.x, s.z, scout) > 4.8 ** 2) return;

  const distance = Math.hypot(s.x - scout.x, s.z - scout.z);
  if (distance && armature(s).some((box) =>
    coverDistance(scout.x, scout.z, (s.x - scout.x) / distance, (s.z - scout.z) / distance, box) < distance)) return;
  s.armor--;
  if (s.event?.turn !== tick) hit(s, 'damage', s.x, s.z);
}

function visibleScout(s) {
  if (!s.scout.hp) return null;
  const [dx, dz] = headings[s.yaw];
  const x = s.scout.x - s.x;
  const z = s.scout.z - s.z;
  const distance = Math.hypot(x, z);
  if (x * dx + z * dz < distance * 0.7) return null;
  if (distance && armature(s).some((box) => coverDistance(s.x, s.z, x / distance, z / distance, box) < distance)) return null;
  return { x: s.scout.x, z: s.scout.z };
}

const rules = {
  init(_seed, rng) {
    const offset = rng.int(0, 23);
    return {
      x: 0, y: 0, z: 6.6, yaw: 0, doorOpen: false, tech: Room3D.patrol(0), armor: ARMOR, maxArmor: ARMOR, endAt: END_AT, charge: true, keeper: true,
      scout: { x: 0, z: -0.35, hp: SCOUT_HP, offset },
      hold: 0, status: 'playing', reason: '', event: null,
    };
  },

  actions(s) {
    if (s.turn < LIVE_AT) return opening;
    const actions = canPulse(s) ? liveWithPulse : live;
    return Room3D.canDoor(s) ? [...actions, hatch] : actions;
  },

  apply(s, action) {
    const tick = s.turn + 1;
    const id = action.id;
    if (Object.hasOwn(moves, id)) move(s, ...moves[id]);
    else if (id === 'turn-left') s.yaw = (s.yaw + ANGLES - 1) % ANGLES;
    else if (id === 'turn-right') s.yaw = (s.yaw + 1) % ANGLES;
    else if (id === 'fire') fire(s);
    else if (id === 'hatch') {
      s.doorOpen = !s.doorOpen;
      hit(s, s.doorOpen ? 'hatch-open' : 'hatch-closed', Room3D.door.x, Room3D.door.z);
    } else if (id === 'pulse') {
      s.charge = false;
      // Resolve against the same shield pose the player sees when choosing the command.
      if (shieldOpen(s.turn)) {
        s.keeper = false;
        hit(s, 'keeper-down', SHIELD.x, SHIELD.z);
      } else {
        hit(s, 'grounded', SHIELD.x, SHIELD.z);
      }
    }

    s.tech = Room3D.patrol(tick);
    scoutTick(s, tick);
    if (s.keeper && tick >= LIVE_AT && tick % 6 === 0 &&
        !shieldOpen(s.turn) && distanceSq(s.x, s.z, SHIELD) <= 3.5 ** 2) {
      s.armor--;
      if (s.event?.turn !== tick) hit(s, 'damage', s.x, s.z);
    }

    const holding = tick >= (s.relayAt ?? RELAY_AT) && (s.relayTrial || (!s.keeper && !s.scout.hp)) &&
      distanceSq(s.x, s.z, RELAY) <= RELAY.radius ** 2;
    s.hold = holding ? s.hold + 1 : 0;
    if (s.armor <= 0) {
      s.armor = 0;
      s.status = 'lost';
      s.reason = 'ending.armor';
    } else if (s.hold >= (s.relayTrial ? 2 : HOLD_TICKS)) {
      s.status = 'won';
      s.reason = 'ending.won';
      hit(s, 'capture', RELAY.x, RELAY.z);
    } else if (tick >= s.endAt) {
      s.status = 'lost';
      s.reason = 'ending.closed';
    }
  },

  status: (s) => s.status,
  phase: (s) => s.turn >= (s.relayAt ?? RELAY_AT) ? 'relay' : s.turn < LIVE_AT ? 'entry' : 'breach',
  tags(s, action) {
    if (action.id !== 'pulse') return [];
    return [shieldOpen(s.turn) ? 'K1:follow' : 'K1:violate'];
  },

  progress(s) {
    if (s.status === 'won') return 1;
    if (s.status === 'lost') return 0;
    const distance = Math.sqrt(distanceSq(s.x, s.z, RELAY));
    const proximity = 1 - Math.min(distance / 14, 1);
    const [dx, dz] = headings[s.yaw];
    const sx = s.scout.x - s.x;
    const sz = s.scout.z - s.z;
    const facingScout = s.scout.hp ? (1 + (sx * dx + sz * dz) / (Math.hypot(sx, sz) || 1)) / 2 : 1;
    return 0.19 * proximity + 0.03 * facingScout + 0.22 * (1 - s.scout.hp / SCOUT_HP) +
      0.25 * Number(!s.keeper) + 0.05 * Number(s.charge) + 0.13 * s.armor / s.maxArmor + 0.13 * s.hold / HOLD_TICKS;
  },
  env: {
    observe(s) {
      const scout = visibleScout(s);
      return {
        x: s.x, y: s.y ?? Room3D.floor(s.x, s.z), z: s.z, yaw: s.yaw, turn: s.turn,
        ...(Math.hypot(s.x - Room3D.door.x, s.z - Room3D.door.z) <= 1.85 ? { doorOpen: Boolean(s.doorOpen) } : {}), armor: s.armor, maxArmor: s.maxArmor,
        ticksLeft: s.endAt - s.turn, charge: s.charge, keeper: s.keeper,
        shieldOpen: s.keeper && shieldOpen(s.turn), scoutActive: s.scout.hp > 0,
        relayActive: s.turn >= (s.relayAt ?? RELAY_AT), hold: s.hold, ...(scout ? { scout } : {}),
      };
    },
    task({ difficulty }, random) {
      return {
        maxArmor: [8, ARMOR, 3][difficulty - 1],
        endAt: [25, 84, 64][difficulty - 1] - Math.floor(random() * 5),
      };
    },
    setup(s, { difficulty, spec }) {
      s.maxArmor = spec.maxArmor;
      s.armor = spec.maxArmor;
      s.endAt = spec.endAt;
      if (difficulty === 1) {
        // A forward deployment can secure the relay while defenses are still up.
        s.z = 0;
        s.relayAt = 1;
        s.relayTrial = true;
      }
    },
    verify(s) {
      return { success: s.status === 'won', outcome: s.status, score: s.hold,
        metrics: { armor: s.armor, ticks: s.turn } };
    },
    counterfactual(s) {
      const variants = [{ ...s, seed: (s.seed ^ 1) >>> 0 }, { ...s, _rng: (s._rng ^ 1) >>> 0 }];
      // The patrol phase is not yet reflected in the scout's pose at spawn.
      if (s.turn === 0) variants.push({ ...s, scout: { ...s.scout, offset: (s.scout.offset + 1) % 24 } });
      return variants;
    },
  },
};
window.GAME_RULES = rules;
window.RelayArena = {
  ANGLES, BOUNDS, COVER, HOLD_TICKS, LIVE_AT, PULSE_RANGE, RELAY, RELAY_AT, SHIELD,
  TICK_MS, YAW_STEP, inPulseRange, shieldOpen, layout: Room3D,
};
