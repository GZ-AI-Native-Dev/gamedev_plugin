import { advanceBody, startBody } from './controller.js';

// Measurements are metres. Every walkable deck and every camera blocker is rendered by the demo.
export const COURSES = {
  room: {
    spawn: { x: 0, z: 6.15 },
    goal: { x: 0, y: 0.80, z: -7.9 },
    surfaces: [
      { id: 'hall', x: 0, y: 0, z: 0.42, w: 14, d: 21.16 },
      { id: 'tread-1', x: 0, y: 0.20, z: -3.02, w: 3.8, d: 0.84 },
      { id: 'tread-2', x: 0, y: 0.40, z: -3.86, w: 3.8, d: 0.84 },
      { id: 'tread-3', x: 0, y: 0.60, z: -4.70, w: 3.8, d: 0.84 },
      { id: 'gallery', x: 0, y: 0.80, z: -7.56, w: 6.2, d: 4.88 },
    ],
    walls: [
      { id: 'screen', x: -1.68, z: 1.70, w: 1.04, d: 0.42, h: 2.75 },
      { id: 'east', x: 7.12, z: 0, w: 0.24, d: 21.8, h: 5.2 },
      { id: 'west', x: -7.12, z: 0, w: 0.24, d: 21.8, h: 5.2 },
      { id: 'back', x: 0, z: -9.92, w: 14.2, d: .24, h: 6.0 },
      { id: 'entry', x: 0, z: 10.9, w: 14.2, d: .22, h: 4.2 },
    ],
  },
  slope: {
    spawn: { x: 0, z: 7.4 },
    goal: { x: 0, y: 2.08, z: -10.5 },
    surfaces: [
      { id: 'meadow', x: 0, y: 0, z: 7.15, w: 16, d: 8.3 },
      { id: 'ascent', x: 0, y: 0.96, z: 0, w: 7.8, d: 6, grade: -0.32 },
      { id: 'shelf', x: 0, y: 1.92, z: -4.25, w: 7.8, d: 2.50 },
      { id: 'far-bank', x: 0, y: 1.92, z: -7.60, w: 7, d: 1.5 },
      { id: 'ridge', x: 0, y: 2.08, z: -10.51, w: 8.8, d: 4.32 },
    ],
    walls: [
      { id: 'trailstone', x: -1.58, z: 4.64, w: 1.10, d: 0.78, h: 2.20 },
    ],
  },
};

export function createCourse(layout) {
  return { body: startBody(layout), status: 'playing' };
}

export function stepCourse(layout, state, input) {
  if (state.status !== 'playing') return state;
  const body = advanceBody(layout, state.body, input);
  const { x, y, z } = layout.goal;
  const arrived = body.grounded && Math.abs(body.y - y) < 0.12 && Math.hypot(body.x - x, body.z - z) < 0.92;
  return { body, status: arrived ? 'won' : body.y < -3.5 ? 'lost' : 'playing' };
}
