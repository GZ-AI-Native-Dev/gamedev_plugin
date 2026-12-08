export const width = 7;
export const height = 6;
export const vectors = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
export const column = (cell) => cell % width;
export const row = (cell) => Math.floor(cell / width);
export const index = (x, y) => y * width + x;

export function parseBoard(lines, flipX = false, flipY = false) {
  const cells = (flipY ? [...lines].reverse() : lines)
    .flatMap((line) => flipX ? [...line].reverse() : [...line]);
  const heights = { '^': 1, ':': 2, '#': 3 };
  return {
    terrain: cells.map((glyph) => heights[glyph] ?? 0),
    start: ['A', 'B'].map((unit) => cells.indexOf(unit)),
    marker: cells.indexOf('*'),
    sweep: ['?', '!'].map((glyph) => cells.indexOf(glyph)),
  };
}

export function destinations(board, team, unit) {
  const current = team[unit];
  const options = { wait: current };
  for (const [id, [dx, dy]] of Object.entries(vectors)) {
    const x = column(current) + dx, y = row(current) + dy;
    if (x < 0 || x >= width || y < 0 || y >= height) continue;
    const cell = index(x, y);
    if (cell !== team[1 - unit] && cell !== board.marker && cell !== board.sweep[0] &&
        cell !== board.sweep[1] && board.terrain[cell] < 2) options[id] = cell;
  }
  return options;
}

// Cell footprints are closed squares. Test the lowest point of the sightline
// within the square, so a grazing corner or a ray at roof height is blocked.
function traceRay(board, from, clearance) {
  const { marker, terrain, sweep } = board;
  const x = column(from), y = row(from);
  const dx = column(marker) - x, dy = row(marker) - y;
  const source = terrain[from] === 1 ? 4 : 1;
  const target = 1;
  let first = { cell: -1, at: 1 };
  for (let cell = 0; cell < terrain.length; cell++) {
    if (cell === from || cell === marker) continue;
    const top = cell === sweep[1] || terrain[cell] === 3 ? 5 : terrain[cell] === 2 ? clearance : 0;
    if (!top) continue;
    const cx = column(cell) - x, cy = row(cell) - y;
    if ((!dx && cx) || (!dy && cy)) continue;
    const [ax, bx] = dx ? [(cx - .5) / dx, (cx + .5) / dx] : [0, 1];
    const [ay, by] = dy ? [(cy - .5) / dy, (cy + .5) / dy] : [0, 1];
    const enter = Math.max(0, Math.min(ax, bx), Math.min(ay, by));
    const exit = Math.min(1, Math.max(ax, bx), Math.max(ay, by));
    if (enter > exit || exit <= 0 || enter >= first.at) continue;
    const slope = target - source;
    if (source + slope * exit <= top) {
      first = { cell, at: source + slope * enter <= top ? enter : (top - source) / slope };
    }
  }
  return Object.freeze(first);
}

const rayCache = new Map();
function raysFor(board, clearance) {
  // Snapshot restore clones board objects. Key by the public geometry so replays
  // can reuse ray work without needing a shared mutable board reference.
  const key = board.terrain.join('') + ':' + board.marker + ':' + board.sweep[1] + ':' + clearance;
  if (!rayCache.has(key)) {
    if (rayCache.size >= 192) rayCache.delete(rayCache.keys().next().value);
    rayCache.set(key, []);
  }
  const rays = rayCache.get(key);
  return (from) => rays[from] ??= traceRay(board, from, clearance);
}
export function firstObstruction(board, from, clearance) {
  return raysFor(board, clearance)(from);
}

export function spread(team, marker) {
  const ax = column(team[0]) - column(marker), ay = row(team[0]) - row(marker);
  const bx = column(team[1]) - column(marker), by = row(team[1]) - row(marker);
  const cross = Math.abs(ax * by - ay * bx);
  return Math.atan2(cross, Math.abs(ax * bx + ay * by)) * 180 / Math.PI;
}

function gradePair(board, team, minimum, ray) {
  const [a, b] = team.map((cell) => ray(cell).cell);
  if (a === board.sweep[1] || b === board.sweep[1]) return 'swept';
  if (a >= 0 || b >= 0) return 'occluded';
  return spread(team, board.marker) < minimum ? 'narrow' : 'recorded';
}
export function grade(board, team, clearance, minimum) {
  return gradePair(board, team, minimum, raysFor(board, clearance));
}

export function arrangements(board, team, part, clearance, minimum) {
  const ray = raysFor(board, clearance);
  const left = part > 0 ? { wait: team[0] } : destinations(board, team, 0);
  return Object.entries(left).flatMap(([a, first]) => {
    const positioned = [first, team[1]];
    const right = part > 1 ? { wait: team[1] } : destinations(board, positioned, 1);
    return Object.entries(right).map(([b, second]) => ({
      a, b, result: gradePair(board, [first, second], minimum, ray),
      angle: spread([first, second], board.marker),
    }));
  });
}
