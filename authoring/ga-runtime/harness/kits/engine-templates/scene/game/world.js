import { bays, groundDepth, HEIGHT, point, sectors, stations, WIDTH } from './layout.js';
import { hex, lit, shade } from './lookdev.js';

const up = [0, 0, 1];
const east = [1, 0, 0];
const south = [0, 1, 0];
const hash = (x, y) => 0.5 + 0.5 * Math.sin(x * 79.4 + y * 35.8);
const shadow = '#111111';

function polygon(g, points, fill, stroke, width = 1) {
  g.beginPath();
  points.forEach(({ x, y }, i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

function line(g, points, color, width = 1) {
  g.beginPath();
  points.forEach(({ x, y }, i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function ellipse(g, x, y, rx, ry, fill) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

function radial(g, x, y, rx, ry, color, opacity) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const pool = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  pool.addColorStop(0, color + Math.round(opacity * 255).toString(16).padStart(2, '0'));
  pool.addColorStop(1, color + '00');
  ellipse(g, 0, 0, 1, 1, pool);
  g.restore();
}

function texture(scene, key, width, height, draw) {
  if (!scene.textures.exists(key)) {
    const image = scene.textures.createCanvas(key, width, height);
    draw(image.context);
    image.refresh();
  }
  return key;
}

function painter(g, map, look, light, offsetX, offsetY) {
  const p = (u, v, z) => {
    const { x, y } = point(map, u, v, z);
    return { x: x + offsetX, y: y + offsetY };
  };
  const color = (material, normal = up, detail = 0) => lit(look, light, material, normal, detail);
  const quad = (u, v, w, h, z, fill, stroke, weight) => polygon(g,
    [p(u, v, z), p(u + w, v, z), p(u + w, v + h, z), p(u, v + h, z)], fill, stroke, weight);
  const box = (u, v, w, h, bottom, top, material, detail = 0) => {
    const a = p(u, v, top), b = p(u + w, v, top);
    const c = p(u + w, v + h, top), d = p(u, v + h, top);
    const stroke = look.ink, weight = look.outline;
    polygon(g, [b, p(u + w, v, bottom), p(u + w, v + h, bottom), c],
      color(material, east, detail), stroke, weight);
    polygon(g, [d, c, p(u + w, v + h, bottom), p(u, v + h, bottom)],
      color(material, south, detail - .12), stroke, weight);
    polygon(g, [a, b, c, d], color(material, up, detail), stroke, weight);
    line(g, [d, a, b], color(material, up, detail + .12), .8);
  };
  const stroke = (points, fill, width) => line(g, points.map(([u, v, z]) => p(u, v, z)), fill, width);
  return { p, color, quad, box, stroke };
}

function backdrop(g, width, height, look, light, room) {
  const sky = g.createLinearGradient(0, 0, 0, height);
  look.sky.forEach((color, i) => sky.addColorStop(i * .5, shade(color, light.sky)));
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  const horizon = height * .32;
  radial(g, width * .42, horizon, width * .53, 280, look.materials.enamel[4], .20 * light.sky);
  for (let layer = 0; layer < 4; layer++) {
    const ridge = Array.from({ length: 61 }, (_, i) => ({
      x: i * width / 60,
      y: horizon + layer * 70 - 83 * Math.sin(i * .175 + layer * 2 + room * .93)
        - 36 * Math.sin(i * .49 + room * .19 + layer) + 13 * Math.sin(i * 1.72 + layer * 2),
    }));
    polygon(g, [...ridge, { x: width, y: height }, { x: 0, y: height }],
      shade(look.sky[1], light.sky * (1.27 - layer * .12)));
    line(g, ridge, shade(look.sky[0], light.sky * (.90 - layer * .11)));
  }
  for (let ring = 0; ring < 37; ring++) {
    const curve = Array.from({ length: 82 }, (_, i) => {
      const theta = i * .078;
      const radius = 120 + ring * 29 + 22 * Math.cos(theta * 7 + room);
      return { x: width * .52 + Math.cos(theta) * radius * 1.65,
        y: height * .55 + Math.sin(theta) * radius * .56 };
    });
    g.globalAlpha = ring % 5 === 0 ? .37 : .21;
    line(g, curve, look.sky[0], ring % 5 === 0 ? 1.4 : .75);
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 1050; i++) {
    const x = hash(i, 4) * width, y = hash(i, 9) * height;
    g.globalAlpha = .09;
    ellipse(g, x, y, 1 + hash(i, 7) * 2, .65, i % 2 ? look.sky[0] : look.ink);
  }
  g.globalAlpha = 1;
}

function floor(g, art, map, look, light, room, count) {
  const { p, box, quad, color, stroke } = art;
  const center = p(7, 6, -135);
  radial(g, center.x + 55, center.y, map ? 790 : 870, map ? 480 : 345, shadow, .78);
  box(-.36, -.36, WIDTH + .72, HEIGHT + .72, -118, -86, 'ground');
  box(-.19, -.19, WIDTH + .38, HEIGHT + .38, -86, -51, 'concrete', -.10);
  box(0, 0, WIDTH, HEIGHT, -51, 0, 'concrete');
  for (let v = 0; v < HEIGHT; v++) {
    for (let u = 0; u < WIDTH; u++) {
      const shop = v < 5 && (u < 5 || u > 8);
      const apron = v >= 5 && u >= 3 && u <= 11;
      const material = shop ? 'enamel' : apron ? 'concrete' : 'ground';
      const variation = (hash(u, v) - .5) * .18 - (shop ? .16 + ((u + v) % 2) * .16 : .13);
      const joint = color(material, up, -.33);
      quad(u, v, 1, 1, 0, color(material, up, variation), joint, .8);
      if (u > 8 && v < 5) {
        stroke([[u, v + .31], [u + 1, v + .31]], joint, .8);
        stroke([[u, v + .67], [u + 1, v + .67]], joint, .8);
      }
      for (let i = 0; i < 3; i++) {
        const at = p(u + hash(u + i, v + 15) * .80, v + hash(u + 15, v + i) * .80);
        g.globalAlpha = .24;
        ellipse(g, at.x, at.y, 1.3 + hash(i, v) * 1.7, .7, look.ink);
        g.globalAlpha = 1;
      }
      if ((u + v) % 4 === 0) {
        const at = p(u + .09, v + .09);
        ellipse(g, at.x, at.y, 2.6, 1.4, color(material, up, -.33));
        ellipse(g, at.x - .5, at.y - .5, 1.3, .65, color(material, up, .18));
      }
    }
  }
  for (let u = 0; u < WIDTH; u++) {
    stroke([[u, HEIGHT, -6], [u, HEIGHT, -48]], color('concrete', south, -.28), 1);
    stroke([[u + .15, HEIGHT, -17], [u + .66, HEIGHT, -17]], color('concrete', south, .15), 1);
  }
  for (let v = 0; v < HEIGHT; v++) {
    stroke([[WIDTH, v, -5], [WIDTH, v, -47]], color('concrete', east, -.31), 1);
  }
  // Flight of service steps and contrasting nosings at the front cut.
  for (let i = 0; i < 6; i++) {
    const run = 11.96 + i * .35, rise = -i * 15;
    box(7.2, run, 2.6, .37, rise - 17, rise, 'concrete', -.08);
    stroke([[7.28, run + .33, rise], [9.73, run + .33, rise]], color('enamel'), 1.7);
  }
  for (let i = 0; i < 13; i++) {
    quad(2.7 + i * .26, 5.07, .15, .12, 1, color('enamel'));
    quad(10.62, 10.1 + i * .11, .13, .065, 1, color('enamel'));
  }

  for (let i = 0; i < 18; i++) {
    const u = 3.08 + i * .24;
    quad(u, 11.09, .12, .47, 1, color('enamel', up, i % 2 ? -.38 : -.11));
    if (i < 14) quad(12.82, 5.02 + i * .23, .34, .13, 1, color('enamel', up, i % 2 ? -.37 : -.07));
  }
  const route = bays.slice(0, count);
  stroke(route, color('metal', up, -.38), 21);
  stroke(route, color('metal', up, -.14), 15);
  stroke(route, color('enamel', up, -.12), 2.3);
  for (const [u, v] of route) {
    const other = stations([u, v]);
    const branch = [other.upper, [u, v], other.lower];
    stroke(branch, color('metal', up, -.35), 12);
    stroke(branch, color('enamel', up, -.1), 2);
    const mark = p(u, v);
    ellipse(g, mark.x, mark.y, 11, map ? 10 : 5, color('metal', up, -.41));
    ellipse(g, mark.x, mark.y, 7, map ? 6 : 3, color('enamel', up, -.18));
  }
  for (const [u, v] of sectors[room].lamps) {
    const pool = p(u + .45, v + .43);
    radial(g, pool.x, pool.y, 112, map ? 100 : 51, look.materials.live[4], light.pools);
  }
  for (const [u, v, radius] of [[1.6, 3.2, 170], [8.8, 3.2, 174], [12, 7.45, 120]]) {
    const pool = p(u + .6, v + .64);
    radial(g, pool.x, pool.y, radius, map ? radius * .64 : radius * .36, look.ink, .55);
  }
}

function wall(art, u, v, w, h, high, pane) {
  const { box, stroke, color } = art;
  box(u, v, w, h, 0, high, 'concrete', -.06);
  box(u - .015, v - .015, w + .03, h + .03, high, high + 6, 'enamel', -.02);
  if (high < 28) return;
  if (w > h) {
    stroke([[u + .08, v + h, 14], [u + w - .08, v + h, 14]], color('metal', south, .16), 4);
    if (pane) {
      box(u + .11, v + h, w - .22, .035, 35, high - 12, 'metal', -.32);
      stroke([[u + .16, v + h + .04, high - 16], [u + w - .16, v + h + .04, high - 16]],
        color('enamel'), 3);
    }
  } else {
    stroke([[u + w, v + .06, 15], [u + w, v + h - .04, 15]], color('metal', east, .13), 4);
  }
}

function prop(g, art, look, type, u, v) {
  const { p, box, stroke, color } = art;
  const foot = p(u + .55, v + .42);
  radial(g, foot.x + 17, foot.y + 10, 64, 28, shadow, .45);
  if (type === 'desk') {
    box(u, v, 1.34, .68, 0, 8, 'metal');
    box(u + .08, v + .08, 1.16, .49, 8, 45, 'concrete', -.1);
    box(u - .02, v - .02, 1.39, .7, 45, 51, 'enamel');
    box(u + .19, v + .05, .68, .23, 51, 77, 'metal');
    const at = p(u + .53, v + .29, 64);
    radial(g, at.x, at.y, 32, 16, look.materials.live[3], .28);
    stroke([[u + .26, v + .29, 66], [u + .39, v + .29, 66], [u + .43, v + .29, 71],
      [u + .50, v + .29, 57], [u + .57, v + .29, 65], [u + .76, v + .29, 65]], look.materials.live[3], 2);
    for (let i = 0; i < 6; i++) box(u + .14 + i * .15, v + .49, .085, .085, 51, 54, 'metal');
  } else if (type === 'crate') {
    box(u, v, .79, .68, 0, 27, 'metal', .13);
    box(u + .025, v + .035, .74, .62, 27, 32, 'concrete');
    for (const offset of [.10, .56]) {
      stroke([[u + offset, v + .68, 2], [u + offset, v + .68, 32], [u + offset, v, 32]],
        color('enamel', up, -.21), 3);
    }
  } else if (type === 'radiator') {
    box(u, v, .89, .83, 0, 8, 'metal');
    box(u + .08, v + .08, .74, .68, 8, 66, 'metal');
    for (let i = 0; i < 6; i++) {
      box(u + .085 + i * .12, v + .17, .055, .66, 12, 65, 'enamel', -.15);
    }
    box(u + .06, v + .08, .78, .70, 65, 72, 'concrete');
  } else if (type === 'lamp') {
    box(u, v, .29, .31, 0, 6, 'metal');
    box(u + .11, v + .11, .07, .07, 6, 89, 'metal', .08);
    box(u + .06, v + .08, .42, .28, 84, 91, 'metal');
    const lens = p(u + .27, v + .27, 83);
    radial(g, lens.x, lens.y, 34, 22, look.materials.live[4], .42);
    ellipse(g, lens.x, lens.y, 9, 3, look.materials.live[4]);
  } else {
    box(u, v, .73, .71, 0, 37, 'concrete');
    box(u + .11, v + .09, .51, .52, 37, 44, 'metal');
    for (let i = 0; i < 5; i++) {
      stroke([[u + .16, v + .17 + i * .1, 44], [u + .57, v + .17 + i * .1, 44]], color('enamel'), 1);
    }
  }
}

function gate(g, art, look, u, v, outcome) {
  const { p, box, stroke, color } = art;
  box(u, v, 1.0, 1.95, 0, 11, 'metal', -.12);
  const foot = p(u + .45, v + .95, 12);
  radial(g, foot.x, foot.y, 85, 55, look.materials.live[4], outcome === 'won' ? .48 : .14);
  for (const offset of [0, 1.62]) {
    box(u + .09, v + offset, .67, .28, 11, 118, 'metal');
    box(u + .05, v + offset - .04, .75, .36, 109, 120, 'enamel', -.03);
    stroke([[u + .58, v + offset + .28, 39], [u + .58, v + offset + .28, 95]], color('enamel'), 3);
  }
  box(u + .09, v, .67, 1.9, 117, 135, 'metal', .14);
  box(u + .04, v - .05, .77, 2, 135, 143, 'enamel', -.06);
  const signal = p(u + .53, v + .91, 133);
  radial(g, signal.x, signal.y, 29, 22, look.materials.live[4], .37);
  ellipse(g, signal.x, signal.y, 6.5, 4, look.materials.live[outcome === 'won' ? 4 : 2]);
  if (outcome === 'won') return;
  const dropped = outcome === 'lost';
  for (let i = 0; i < 8; i++) {
    const z = (dropped ? 15 : 77) + i * 5;
    stroke([[u + .32, v + .26, z], [u + .32, v + 1.62, z]], color('metal', east, -.04), 4);
  }
  stroke([[u + .32, v + .31, dropped ? 53 : 115], [u + .32, v + 1.58, dropped ? 17 : 79]],
    color('enamel', south, -.2), 3);
}

export const depth = (map, u, v) => 500 + (map ? point(true, u, v).y : groundDepth(u, v));

export function buildSite(scene, map, look, light, room, count, outcome) {
  const prefix = `site-${Number(map)}-${room}-${outcome}`;
  const objects = [], keys = [];
  const bake = (name, w, h, paint) => {
    const key = texture(scene, prefix + '-' + name, w, h, paint);
    keys.push(key);
    return key;
  };
  const scenery = scene.add.image(0, 0, bake('ridge', 1720, 1088,
    (g) => backdrop(g, 1720, 1088, look, light, room))).setDepth(-20).setScrollFactor(0);
  objects.push(scenery);
  objects.push(scene.add.image(0, 0, bake('floor', 1680, 1110,
    (g) => floor(g, painter(g, map, look, light, 840, 495), map, look, light, room, count)))
    .setOrigin(.5, 495 / 1110).setDepth(-10));

  function finish() {
    const cellWidth = 330, cellHeight = 290, columns = 7, rows = 6;
    const atlasKey = prefix + '-props';
    const atlas = scene.textures.createCanvas(atlasKey, cellWidth * columns, cellHeight * rows);
    keys.push(atlasKey);
    let cell = 0;
    function piece(name, u, v, sortU, sortV, draw) {
      const base = point(map, u, v);
      const left = cell % columns * cellWidth, top = Math.floor(cell / columns) * cellHeight;
      cell++;
      const g = atlas.context;
      g.save();
      g.translate(left, top);
      g.beginPath();
      g.rect(0, 0, cellWidth, cellHeight);
      g.clip();
      draw(g, painter(g, map, look, light, 140 - base.x, 215 - base.y));
      g.restore();
      atlas.add(name, 0, left, top, cellWidth, cellHeight);
      objects.push(scene.add.image(base.x, base.y, atlasKey, name).setOrigin(140 / cellWidth, 215 / cellHeight)
        .setDepth(depth(map, sortU, sortV)));
    }

    for (const [group, start, length] of [['dispatch', 1.15, 5], ['store', 8.25, 5]]) {
      for (let i = 0; i < length; i++) {
        const u = start + i, v = 2.28;
        piece(group + '-wall-' + i, u, v, u + 1, v + .20,
          (g, art) => wall(art, u, v, 1, .20, i === 4 ? 55 : 111, i === 1 || i === 2));
      }
      for (let i = 0; i < 3; i++) {
        const v = 2.48 + i * .91;
        piece(group + '-return-' + i, start, v, start + .23, v + .91,
          (g, art) => wall(art, start, v, .23, .91, [111, 55, 20][i]));
      }
      piece(group + '-sill', start, 5.04, start + 2.5, 5.26,
        (g, art) => wall(art, start, 5.04, 2.5, .22, 16));
    }

    const props = [
      ['desk', 1.77, 2.79], ['desk', 3.83, 2.93], ['radiator', 5.17, 2.7],
      ['crate', 2.02, 4.49], ['vent', 1.06, 7.44], ['vent', 2.08, 7.46],
      ['radiator', 8.73, 2.87], ['radiator', 10.09, 2.85], ['crate', 11.06, 3.22],
      ['crate', 12.00, 3.36], ['vent', 12.0, 4.17], ['crate', 12.4, 6.39],
      ['crate', 2.79, 9.28], ['desk', 10.85, 10.72], ['crate', 11.99, 10.45],
      ...sectors[room].lamps.map(([u, v]) => ['lamp', u, v]),
    ];
    props.forEach(([type, u, v], i) =>
      piece(type + i, u, v, u + .67, v + .61, (g, art) => prop(g, art, look, type, u, v)));
    const [u, v] = sectors[room].gate;
    piece('gate', u, v, u + .65, v + .94, (g, art) => gate(g, art, look, u, v, outcome));
    atlas.refresh();
  }

  return { scenery, finish, destroy() {
    objects.forEach((object) => object.destroy());
    keys.forEach((key) => scene.textures.remove(key));
  } };
}

export function relayTexture(scene, map, look, light, rig, orientation) {
  const key = texture(scene, `relay-${Number(map)}-${rig}-${orientation}`, 150, 136, (g) => {
    const p0 = point(map, 7, 6);
    const { p, box, stroke } = painter(g, map, look, light, 75 - p0.x, 101 - p0.y);
    radial(g, 86, 108, 58, 24, shadow, .68);
    if (rig !== 'idle') radial(g, 75, 89, 66, 32, look.materials.live[4], .25);
    if (rig === 'sealed') {
      box(6.55, 5.63, .9, .74, 0, 10, 'metal', -.14);
      box(6.61, 5.69, .78, .62, 10, 14, 'concrete', -.30);
      for (let i = 0; i < 3; i++) {
        stroke([[6.69, 5.84 + i * .14, 15], [7.27, 5.84 + i * .14, 15]], look.materials.metal[1], 2);
      }
      return;
    }
    box(6.39, 5.51, 1.22, .98, 0, 10, 'metal');
    box(6.50, 5.59, 1, .82, 10, 30, rig === 'idle' ? 'metal' : 'enamel', -.04);
    box(6.58, 5.66, .84, .68, 30, 34, 'metal', -.23);
    const axis = orientation ? [0, .31] : [.37, 0];
    const contacts = [-1, 1].map((sign) => [7 + sign * axis[0], 6 + sign * axis[1], 37]);
    stroke(contacts, look.ink, 10);
    stroke(contacts, look.materials.enamel[3], 5);
    const lens = p(7, 6, 39);
    ellipse(g, lens.x, lens.y, 8, 6, look.ink);
    ellipse(g, lens.x, lens.y - 1, 6, 4, look.materials.live[rig === 'idle' ? 2 : 4]);
    for (const contact of contacts) {
      const pt = p(...contact);
      ellipse(g, pt.x, pt.y, 6, 4, look.ink);
      ellipse(g, pt.x, pt.y - 1, 4.2, 3.1, look.materials.enamel[4]);
    }
    if (rig === 'active') {
      // Fixed cable sockets show the expected orientation. The bridge can be across them.
      for (const side of [-1, 1]) {
        const socket = p(7 + side * .65, 6, 8);
        ellipse(g, socket.x, socket.y, 6, 4, look.ink);
        ellipse(g, socket.x, socket.y, 3.4, 2.7, look.materials.live[4]);
      }
    }
  });
  return key;
}

export function clearRelays(scene) {
  scene.textures.getTextureKeys().filter((key) => key.startsWith('relay-'))
    .forEach((key) => scene.textures.remove(key));
}

export function softShadow(scene) {
  return texture(scene, 'soft-feet', 90, 48, (g) => radial(g, 45, 24, 45, 24, shadow, .72));
}

export function beaconTexture(scene, look) {
  return texture(scene, 'beacon', 86, 86, (g) => {
    radial(g, 43, 43, 42, 42, look.materials.live[4], .31);
    ellipse(g, 43, 43, 7, 7, look.materials.live[4]);
    ellipse(g, 41, 41, 3, 3, look.paper);
  });
}

export const pigment = hex;
