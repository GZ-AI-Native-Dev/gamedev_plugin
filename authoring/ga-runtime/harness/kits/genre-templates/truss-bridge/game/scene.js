// The renderer uses only authored art slots, current geometry and resolved forces.
const tau = 2 * Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const { BAY, positions, forcesAt } = window.GAME_RULES.lib;

export function geometry({ w, h, phone }, site) {
  const gap = phone ? w - (site.bays > 3 ? 74 : 98) : Math.min(w * .74, 970, (420 + site.bays * 86));
  const left = (w - gap) / 2 + (phone ? 10 : 0);
  const right = left + gap;
  const deck = Math.round(h * (phone ? .60 : .64));
  const rise = Math.min(h * .28, phone ? 118 + site.h * 9 : 98 + site.h * 30);
  const scale = gap / (site.bays * BAY);
  const at = (x) => left + x * scale;
  const points = site.nodes.map((n) => ({ x: at(n.x), y: deck - n.y / site.h * rise }));
  const markers = site.slots.map((s) => {
    const a = points[s.a], b = points[s.b];
    const fraction = s.kind === 'diag' ? (a.x < b.x ? .32 : .68) : .5;
    return { x: mix(a.x, b.x, fraction), y: mix(a.y, b.y, fraction) };
  });
  return { w, h, phone, left, right, deck, rise, at, points, markers };
}

function line(ctx, a, b, color, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}
function stroke(ctx, coords, color, width = 1) {
  const points = coords.map(([x, y]) => ({ x, y }));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
}
function polygon(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}
function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  ctx.fill();
}
function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function arch(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h + w / 2);
  ctx.arc(x + w / 2, y - h + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(x + w, y);
  ctx.fill();
}
function hill(ctx, w, horizon, height, phase, color) {
  const points = [[0, horizon + 14]];
  for (let x = 0; x <= w + 18; x += 18) {
    const y = horizon - height * (.5 + Math.sin(x / w * 13 + phase) * .16 + Math.cos(x / w * 24) * .12);
    points.push([x, y]);
  }
  points.push([w, horizon + 14]);
  polygon(ctx, points, color);
}

function kiln(ctx, x, y, s, p, art, vent = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ellipse(ctx, 35, 3, 61, 11, p.mid);
  polygon(ctx, [[-13, 0], [0, -69], [96, -69], [104, 0]], p.ground);
  polygon(ctx, [[-10, 0], [5, -69], [65, -69], [75, 0]], art.roof);
  rect(ctx, 68, -119, 16, 51, art.highlight);
  rect(ctx, 65, -122, 22, 8, p.ink);
  arch(ctx, 9, -2, 45, 52, p.ink);
  arch(ctx, 18, -2, 26, 35, art.heat);
  rect(ctx, 15, -5, 34, 5, art.highlight);
  polygon(ctx, [[-4, -69], [19, -87], [84, -87], [99, -69]], p.ink);
  for (let i = 0; i < 6; i++) {
    const b = i % 2 ? 75 : 82;
    rect(ctx, b, -10 - i * 9, 16, 2, p.surface);
  }
  if (vent) rect(ctx, 76, -52, 14, 11, p.ink);
  ctx.restore();
}
function nursery(ctx, x, y, s, p, art) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  arch(ctx, 0, 0, 135, 96, p.ink);
  arch(ctx, 5, -3, 125, 88, art.roof);
  arch(ctx, 33, -1, 65, 78, p.ink);
  arch(ctx, 38, -1, 55, 71, p.surface);
  for (let i = 0; i < 5; i++) {
    const cx = 13 + 26 * i;
    rect(ctx, cx, -25, 20, 25, p.ink);
    rect(ctx, cx + 3, -21, 14, 18, p.ground);
    ellipse(ctx, cx + 10, -31, 8, 14, art.load);
    ellipse(ctx, cx + 2, -28, 9, 5, art.load);
  }
  rect(ctx, -7, -1, 151, 7, p.ink);
  ctx.restore();
}
function relay(ctx, x, y, s, p, art) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  stroke(ctx, [[-15, 0], [8, -105], [48, -105], [72, 0]], p.ground, 3);
  stroke(ctx, [[-3, -20], [60, -20], [1, -48], [54, -48], [5, -72], [48, -72]], p.mid, 2);
  stroke(ctx, [[28, -105], [28, -147], [47, -147]], p.ground, 3);
  rect(ctx, 43, -149, 7, 5, art.highlight);
  rect(ctx, 59, -53, 62, 53, p.mid);
  rect(ctx, 63, -49, 54, 48, art.roof);
  for (let i = 0; i < 3; i++) rect(ctx, 73 + i * 14, -38, 8, 13, p.surface);
  ctx.restore();
}

function buildBackground(ctx, g, p, art) {
  const { w, h, deck, left, right, phone } = g;
  const mono = art.backdrop === 'relay';
  rect(ctx, 0, 0, w, h, p.sky);
  ellipse(ctx, w * .76, deck * .45, phone ? 41 : 74, phone ? 41 : 74, mono ? p.mid : p.surface);
  ctx.globalAlpha = mono ? .16 : .48;
  hill(ctx, w, deck - 46, h * .18, 0, p.mid);
  hill(ctx, w, deck - 15, h * .10, 2, p.mid);
  ctx.globalAlpha = 1;

  const paintProp = { kiln, canopy: nursery, relay }[art.backdrop];
  const scale = phone ? .55 : 1.11;
  paintProp(ctx, left - (phone ? 74 : 210), deck - 20, scale * .85, p, art.swatches);
  paintProp(ctx, right - (phone ? 13 : 55), deck - 27, scale, p, art.swatches, true);
  if (!phone) paintProp(ctx, right + 81, deck - 17, scale * .72, p, art.swatches);

  // Revealed earth and two approach decks frame the cut and the load path.
  rect(ctx, 0, deck + 7, w, h - deck, mono ? p.night : p.mid);
  polygon(ctx, [[0, deck], [left, deck], [left - 10, deck + 75], [left - 57, h], [0, h]], p.ground);
  polygon(ctx, [[right, deck], [w, deck], [w, h], [right + 62, h], [right + 15, deck + 74]], p.ground);
  polygon(ctx, [[left, deck + 9], [left + 18, deck + 33], [left + 12, deck + 94], [left - 30, h], [left - 57, h], [left - 10, deck + 75]], p.ink);
  polygon(ctx, [[right, deck + 9], [right - 18, deck + 33], [right - 11, deck + 99], [right + 41, h], [right + 64, h], [right + 15, deck + 74]], p.ink);
  const floor = deck + (h - deck) * .66;
  ctx.globalAlpha = mono ? .35 : .72;
  polygon(ctx, [[left - 26, floor], [w * .35, floor - 27], [w * .61, floor - 21], [right + 22, floor + 15], [right + 50, h], [left - 42, h]], art.swatches.heat);
  ctx.globalAlpha = 1;
  for (let y = deck + 29; y < h; y += mono ? 10 : 27) {
    const n = (y - deck) / (h - deck);
    const edge = left - 44 * n;
    const far = right + 45 * n;
    ctx.globalAlpha = mono ? .33 : .27;
    stroke(ctx, [[0, y + 8], [edge - 12, y], [edge, y + 4]], p.night, 2);
    stroke(ctx, [[far, y + 4], [far + 19, y], [w, y + 9]], p.night, 2);
    if (mono) for (let x = edge + 15; x < far - 15; x += 12) {
      rect(ctx, x + (Math.floor(y / 10) % 2) * 4, y, 2, 2, p.ground);
    }
    ctx.globalAlpha = 1;
  }
  rect(ctx, 0, deck - 3, left + 5, 12, p.ink);
  rect(ctx, right - 5, deck - 3, w - right + 5, 12, p.ink);
  rect(ctx, 0, deck - 8, left + 2, 7, mono ? p.ground : p.accent);
  rect(ctx, right - 2, deck - 8, w - right + 2, 7, mono ? p.ground : p.accent);
  for (const x of [left - 17, right + 8]) {
    rect(ctx, x, deck + 8, 9, 23, art.swatches.highlight);
    stroke(ctx, [[x - 2, deck + 25], [x + 10, deck + 17]], p.ink, 3);
  }
}

let background;
function landscape(ctx, g, p, art, time) {
  const { w, h, deck, right, phone } = g;
  const key = [w, h, g.left, right, deck, art.backdrop].join('/');
  if (background?.key !== key) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    buildBackground(canvas.getContext('2d', { alpha: false }), g, p, art);
    background = { key, canvas };
  }
  ctx.drawImage(background.canvas, 0, 0);
  ctx.save();
  if (art.backdrop === 'kiln') {
    const s = phone ? .55 : 1.11;
    const x = right - (phone ? 13 : 55) + 76 * s;
    const y = deck - 27 - 124 * s;
    for (let j = 0; j < 5; j++) {
      const slip = (time * 12 + j * 12) % 60;
      ctx.globalAlpha = .33 * (1 - slip / 65);
      ellipse(ctx, x - slip * .58, y - slip * .72, 4 + slip * .24, 3 + slip * .13, p.mid);
    }
  } else if (art.backdrop === 'canopy') {
    for (let j = 0; j < 6; j++) {
      const x = (w * (.67 + j * .07) + Math.sin(time * 1.6 + j) * 16) % w;
      const y = deck - 38 - (j * 13 + time * 10) % 88;
      ellipse(ctx, x, y, 4, 2, art.swatches.load);
    }
  } else {
    ctx.globalAlpha = .65 + .35 * Math.cos(time * 3);
    rect(ctx, right + (phone ? 11 : -7), deck - 32 - (phone ? 76 : 156), 6, 4, p.surface);
  }
  ctx.restore();
}

function support(ctx, x, y, p, pier) {
  if (pier) {
    polygon(ctx, [[x - 9, y], [x + 9, y], [x + 24, y + 280], [x - 24, y + 280]], p.night);
    rect(ctx, x - 9, y + 20, 6, 210, p.mid);
  }
  polygon(ctx, [[x, y], [x + 13, y + 18], [x - 13, y + 18]], p.ink);
  rect(ctx, x - 13, y + 19, 26, 3, p.surface);
}

function arrows(ctx, a, b, f, color) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(Math.sign(f), 1);
  polygon(ctx, [[-14, 0], [-8, -4], [-8, 4]], color);
  polygon(ctx, [[14, 0], [8, -4], [8, 4]], color);
  ctx.restore();
}

function truss(ctx, g, site, mats, marks, p, art, testing, broken, drop, edit) {
  for (let i = 0; i < g.points.length; i++) {
    const { x, y } = g.points[i];
    if (site.nodes[i].fix) support(ctx, x, y, p, i > 0 && i < site.bays);
  }
  for (const [k, s] of site.slots.entries()) {
    const mat = mats[k], bad = broken.includes(k), f = marks[k];
    let a = g.points[s.a], b = g.points[s.b];
    if (drop > 0 && (bad || broken.length === 0)) {
      a = { ...a, y: a.y + drop * (20 + k % 3 * 4) };
      b = { ...b, y: b.y + drop * (27 + k % 3 * 4) };
    }
    if (!mat) {
      if (testing) continue;
      ctx.save();
      ctx.globalAlpha = .7;
      const ghost = art.backdrop === 'relay' ? p.ground : p.ink;
      line(ctx, a, b, p.surface, 3);
      ctx.setLineDash([4, 7]);
      line(ctx, a, b, ghost, 1.3);
      ctx.restore();
      continue;
    }
    const flashed = edit?.slot === k && edit.age < .32;
    const forceColor = f > 0 ? p.success : p.danger;
    const color = bad ? p.danger : Math.abs(f || 0) >= .5 && testing ? forceColor :
      mat === 'timber' ? art.swatches.highlight : mat === 'steel' ? p.ink : p.accent;
    const width = mat === 'steel' ? 8 : mat === 'timber' ? 6 : 3;
    ctx.save();
    ctx.lineCap = mat === 'cable' ? 'round' : 'butt';
    if (flashed) {
      ctx.globalAlpha = 1 - edit.age / .32;
      line(ctx, a, b, p.surface, width + 10);
      ctx.globalAlpha = 1;
    }
    if (mat !== 'cable') line(ctx, a, b, art.backdrop === 'relay' ? p.ground : p.ink, width + 3);
    else {
      line(ctx, a, b, p.surface, width + 1);
      ctx.setLineDash([5, 3]);
    }
    line(ctx, a, b, color, width);
    ctx.setLineDash([]);
    if (Math.abs(f || 0) >= .5) arrows(ctx, a, b, f, testing ? p.surface : forceColor);
    ctx.restore();
  }
  for (const { x, y } of g.points) {
    ellipse(ctx, x, y, 5.8, 5.8, p.ink);
    ellipse(ctx, x, y, 3, 3, p.surface);
  }
}

function cart(ctx, x, y, scale, tilt, phase, p, art, axleGap = 42 * scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  const mono = art.backdrop === 'relay';
  const edge = mono ? p.ground : p.ink;
  const rear = -axleGap / scale;
  ellipse(ctx, rear / 2, 6, (16 - rear) / 2, 6, mono ? p.mid : p.night);
  polygon(ctx, [[rear - 13, -14], [14, -14], [21, -5], [rear - 13, -5]], edge);
  rect(ctx, rear - 12, -18, 19 - rear, 7, art.swatches.load);
  rect(ctx, 10, -22, 18, 5, edge);
  for (const offset of [0, rear]) {
    ellipse(ctx, offset, 0, 10, 10, edge);
    ellipse(ctx, offset, 0, 5, 5, p.surface);
    const angle = phase * .8;
    line(ctx, { x: offset, y: 0 }, { x: offset + Math.cos(angle) * 4, y: Math.sin(angle) * 4 }, p.ink, 1.5);
  }
  for (let i = 0; i < 3; i++) {
    const cx = rear - 1 + i * (1 - rear) / 2;
    const height = 23 + (i % 2) * 8;
    if (art.cargo === 'pots') {
      polygon(ctx, [[cx - 10, -height], [cx + 10, -height], [cx + 7, -18], [cx - 7, -18]], art.swatches.roof);
      ellipse(ctx, cx, -height, 10, 3, edge);
      ellipse(ctx, cx, -height - 1, 7, 1.6, art.swatches.heat);
      rect(ctx, cx - 6, -height + 5, 5, 5, art.swatches.highlight);
    } else if (art.cargo === 'seedlings') {
      rect(ctx, cx - 7, -27, 15, 9, art.swatches.highlight);
      ellipse(ctx, cx, -34, 4, 12, art.swatches.roof);
      ellipse(ctx, cx - 5, -30, 7, 3, art.swatches.load);
      ellipse(ctx, cx + 6, -34, 7, 3, art.swatches.load);
    } else {
      rect(ctx, cx - 8, -height - 4, 17, height - 14, p.ground);
      rect(ctx, cx - 4, -height - 7, 9, 3, p.ground);
      rect(ctx, cx - 4, -height + 1, 9, 2, p.ink);
      rect(ctx, cx - 4, -height + 6, 6, 2, p.ink);
    }
  }
  ctx.restore();
}

function worker(ctx, x, y, scale, time, responsive, p, art) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const mono = art.backdrop === 'relay';
  const edge = mono ? p.ground : p.ink;
  ellipse(ctx, -1, 2, 16, 4, p.night);
  stroke(ctx, [[-5, -13], [-8, 0], [-13, 0]], edge, 5);
  stroke(ctx, [[4, -13], [6, 0], [11, 0]], edge, 5);
  polygon(ctx, [[-10, -29], [8, -29], [11, -12], [-9, -12]], art.swatches.roof);
  rect(ctx, -5, -25, 9, 11, mono ? p.mid : p.surface);
  ellipse(ctx, 0, -35, 9, 10, p.ink);
  ellipse(ctx, 2, -35, 7, 8, p.surface);
  ellipse(ctx, -1, -42, 11, 5, art.swatches.highlight);
  rect(ctx, -12, -42, 24, 2, edge);
  const wave = responsive ? -6 + Math.sin(time * 16) * 4 : Math.sin(time * 2.5) * 2;
  stroke(ctx, [[7, -25], [13, -19], [19, -22 + wave]], edge, 4);
  ellipse(ctx, 19, -22 + wave, 2.5, 2.5, p.surface);
  ctx.restore();
}

export function beginTest(site, result, started) {
  const stops = positions(site.bays, site.truck).slice(0, result.at + 1);
  return { site, result, stops, started, duration: 1.6 + Math.min(1.3, result.x * .045), samples: new Map() };
}

function runFrame(ctx, g, effect, p, art, time) {
  const { site, result, stops, duration, samples } = effect;
  worker(ctx, g.left - (g.phone ? 42 : 111), g.deck - 8, g.phone ? .59 : .9, time, true, p, art);
  const elapsed = time - effect.started;
  const phase = clamp(elapsed / duration, 0, 1);
  const arrive = phase >= 1;
  const drop = result.pass ? 0 : clamp((elapsed - duration) * 2, 0, 1);
  const position = clamp((phase - .14) / .86, 0, 1) * (stops.length - 1);
  const sample = Math.floor(position);
  const cartAt = mix(stops[sample], stops[sample + 1] ?? stops[sample], position - sample);
  const x = phase < .14 ? mix(g.left - 30, g.left, phase / .14) : g.at(cartAt);
  if (!samples.has(sample)) samples.set(sample, forcesAt(site, result.mats, stops[sample]).force);
  const marks = arrive ? result.peak : samples.get(sample);
  const broken = arrive ? result.broken : [];
  truss(ctx, g, site, result.mats, marks, p, art, true, broken, drop, null);
  if (!arrive && phase >= .14) {
    const front = cartAt;
    for (const offset of [0, site.truck.spacing]) {
      const axle = front - offset;
      if (axle < 0 || axle > site.bays * BAY) continue;
      const spot = g.at(axle);
      polygon(ctx, [[spot - 5, g.deck + 17], [spot + 5, g.deck + 17], [spot, g.deck + 7]], p.danger);
    }
  }
  const axleGap = g.at(site.truck.spacing) - g.left;
  cart(ctx, x, g.deck - 11 + 112 * drop * drop, g.phone ? .68 : 1.05, drop * .77, elapsed * 18, p, art, axleGap);
  if (arrive && !result.pass) {
    for (let i = 0; i < 11; i++) {
      ctx.globalAlpha = 1 - drop;
      rect(ctx, x + Math.cos(i * tau / 11) * (15 + drop * 50),
        g.deck - 9 + Math.sin(i * tau / 11) * (15 + drop * 50), 4, 4, p.surface);
    }
    ctx.globalAlpha = 1;
  }
}

export function paint(ctx, { g, S, p, art, time, effect, edit }) {
  landscape(ctx, g, p, art, time);
  if (effect) {
    runFrame(ctx, g, effect, p, art, time);
    return;
  }
  truss(ctx, g, S.site, S.site.mats, S.marks, p, art, false, [], 0,
    edit && { slot: edit.slot, age: time - edit.started });
  const success = S.outcome === 'won';
  worker(ctx, g.left - (g.phone ? 42 : 111), g.deck - 8, g.phone ? .59 : .9, time,
    success || !!(edit && time - edit.started < .32), p, art);
  const x = success ? Math.min(g.w - 24, g.right + 44) : g.left - (g.phone ? 17 : 20);
  const scale = g.phone ? .65 : 1.05;
  cart(ctx, x, g.deck - 12, scale, 0, time * .2, p, art);
  const pole = success ? g.right + 12 : g.left - 11;
  stroke(ctx, [[pole, g.deck - 3], [pole, g.deck - 43]], p.ink, 2);
  polygon(ctx, [[pole, g.deck - 43], [pole + 19, g.deck - 38 + Math.sin(time * 2)], [pole, g.deck - 32]],
    success ? p.success : art.swatches.highlight);
}
