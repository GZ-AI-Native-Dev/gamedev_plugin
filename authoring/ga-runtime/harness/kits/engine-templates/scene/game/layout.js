import { diorama } from './life/stage.js';

// Facilities are authored in ground coordinates. Elevation only changes the drawing.
export const WIDTH = 14;
export const HEIGHT = 12;
export const bays = [
  [6.4, 5.5], [8.5, 5.5], [10.8, 5.5], [10.8, 7.9], [8.5, 7.9],
  [6.4, 7.9], [4.1, 7.9], [4.1, 10], [6.4, 10],
];
export const sectors = [
  { gate: [12.45, 8.05], lamps: [[4.7, 5.4], [8.4, 4.4], [11.5, 8.95]] },
  { gate: [12.6, 8.9], lamps: [[4.7, 6.2], [9.45, 4.3], [11.4, 10.3]] },
  { gate: [12.5, 9.65], lamps: [[4.7, 5.6], [8.2, 4.25], [12.1, 7.2]] },
];

const yard = diorama({ center: [7, 6] });
export const groundDepth = (u, v) => yard.depth(u, v);
export function point(map, u, v, z = 0) {
  return map ? { x: (u - 7) * 75, y: (v - 6) * 66 - z * .27 } : yard.point(u, v, z);
}

export function activeBay(S) {
  const index = Math.min(S.done, S.bays.length - 1);
  const room = S.bays[index].room;
  const first = S.bays.findIndex((bay) => bay.room === room);
  return { index, room, first, at: bays[index - first] };
}

export function stations(at) {
  const [u, v] = at;
  return {
    upper: [u + .28, v - .78], lower: [u - .28, v + .78],
    keeper: [u - 1.3, v - .54], player: [u + .40, v + .44],
  };
}

// Crew use the clear apron around the relay lane. Elbows keep screen-space motion on the floor.
export function route(from, to, lane = 'apron') {
  const aisle = lane === 'apron' ? 6.65 : 4.55;
  if (Math.abs(from[1] - to[1]) < .4) return [from, to];
  return [from, [from[0], aisle], [to[0], aisle], to];
}
