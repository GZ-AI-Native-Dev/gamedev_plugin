export function rng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function shape(g, points, fill, stroke, width = 1) {
  g.beginPath();
  for (const [i, [x, y]] of points.entries()) (i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

export function line(g, points, color, width = 1) {
  g.beginPath();
  for (const [i, [x, y]] of points.entries()) (i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

export function oval(g, x, y, rx, ry, fill, stroke, width = 1, rotate = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rotate, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

export function rect(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (t, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, t));
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;

export function layer(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  return canvas;
}

export function pointsOnCurve(from, control, to, n = 32) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [lerp(lerp(from[0], control[0], t), lerp(control[0], to[0], t), t),
      lerp(lerp(from[1], control[1], t), lerp(control[1], to[1], t), t)];
  });
}
