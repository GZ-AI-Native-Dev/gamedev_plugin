// Classic script, bundled ahead of the game's rules for the browser and Node VM.
const Room3D = (() => {
  const radius = 0.34;
  const wall = { id: 'baffle', x: 5.4, z: 4.05, w: 2.6, d: 0.48, h: 3.25 };
  const door = { id: 'hatch', x: 5.55, z: -0.08, w: 1.66, d: 0.30, h: 2.55 };
  const walls = [wall,
    { id: 'jamb', x: 4.53, z: door.z, w: 0.38, d: door.d, h: 2.85 },
    { id: 'partition', x: 6.77, z: door.z, w: 0.78, d: door.d, h: 2.85 },
  ];
  const ramp = { x: -5.6, w: 1.95, near: 0.35, top: -3.55, far: -6.55, rise: 1.25 };
  const bounds = { x: 7.2, near: 8.2, far: -8.4 };
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const overlaps = (x, z, box, padding = 0) =>
    Math.abs(x - box.x) < box.w / 2 + padding && Math.abs(z - box.z) < box.d / 2 + padding;

  function floor(x, z) {
    if (Math.abs(x - ramp.x) > ramp.w / 2 || z < ramp.far || z > ramp.near) return 0;
    return ramp.rise * clamp((ramp.near - z) / (ramp.near - ramp.top), 0, 1);
  }

  function obstacles(open) {
    return open ? walls : [...walls, door];
  }

  function move(body, dx, dz, { open, blocks = [], allows = () => true } = {}) {
    const solid = [...obstacles(open), ...blocks];
    // Substeps stop even a large displacement from tunnelling through the hatch or a deck edge.
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.25));
    let { x, z } = body;
    let y = floor(x, z);
    function clear(nx, nz) {
      return allows(nx, nz) && !solid.some((box) => overlaps(nx, nz, box, radius))
        && Math.abs(floor(nx, nz) - y) <= 0.30;
    }
    for (let step = 0; step < steps; step++) {
      const nx = clamp(x + dx / steps, -bounds.x, bounds.x);
      if (clear(nx, z)) {
        x = nx;
        y = floor(x, z);
      }
      const nz = clamp(z + dz / steps, bounds.far, bounds.near);
      if (clear(x, nz)) {
        z = nz;
        y = floor(x, z);
      }
    }
    return { x, y, z };
  }

  function canDoor(body) {
    return Math.hypot(body.x - door.x, body.z - door.z) <= 1.85
      && (!body.doorOpen || !overlaps(body.x, body.z, door, radius));
  }

  function patrol(tick) {
    const route = tick % 44;
    const stride = route < 22 ? route : 44 - route;
    const x = -2.2;
    const z = 1.1 - stride * 0.13;
    return { x, y: floor(x, z), z, heading: route < 22 ? 0 : Math.PI };
  }

  return { bounds, canDoor, door, floor, move, obstacles, patrol, ramp, walls };
})();
