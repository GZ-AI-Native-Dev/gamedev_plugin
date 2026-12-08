const W = 760;
const H = 380;
const pixels = document.createElement('canvas');
pixels.width = W / 4;
pixels.height = H / 4;
const pixelContext = pixels.getContext('2d', { alpha: false });
const TAU = Math.PI * 2;
const channel = (color, i) => Number.parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
const blend = (a, b, fraction) => '#' + [0, 1, 2].map((i) =>
  Math.round(channel(a, i) * (1 - fraction) + channel(b, i) * fraction).toString(16).padStart(2, '0')).join('');

function box(c, x, y, w, h, fill, stroke, line = 2) {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.strokeRect(x, y, w, h); }
}
function path(c, points, fill, stroke, line = 2) {
  c.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  if (fill) { c.closePath(); c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
}
function disc(c, x, y, radius, fill, stroke, line = 2) {
  c.beginPath();
  c.arc(x, y, radius, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
}
function ellipse(c, x, y, rx, ry, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

function orchard(c, p, heat, time) {
  box(c, 0, 0, W, H, p.sky);
  disc(c, 592, 106, 52, blend(p.sky, p.danger, 0.24 + heat * 0.24));
  path(c, [[0, 182], [88, 118], [162, 143], [215, 108], [322, 167], [401, 137], [500, 180],
    [600, 144], [703, 122], [760, 162], [760, 300], [0, 300]], blend(p.sky, p.mid, 0.43));
  path(c, [[0, 223], [112, 174], [221, 192], [299, 163], [419, 214], [515, 167], [602, 188], [760, 151], [760, 320], [0, 320]], p.ground);
  path(c, [[0, 265], [171, 214], [343, 225], [504, 199], [760, 228], [760, 380], [0, 380]], blend(p.ground, p.accent, 0.35));
  for (let i = 0; i < 9; i++) {
    const x = i * 87 - 11;
    path(c, [[x, 238], [x + 42, 225], [x + 117, 261], [x + 90, 283]], blend(p.ground, p.sky, 0.33));
  }

  // Glazed roof and beds in section.
  const frame = [[299, 199], [358, 123], [593, 113], [683, 191], [683, 268], [299, 289]];
  path(c, frame, blend(p.sky, p.mid, 0.24), p.ink, 4);
  path(c, [[301, 200], [359, 124], [592, 113], [683, 192], [577, 164], [369, 173]], blend(p.surface, p.mid, 0.29), p.ink, 3);
  path(c, [[361, 126], [369, 174], [368, 285]], null, p.ink, 2);
  path(c, [[592, 115], [577, 166], [577, 273]], null, p.ink, 2);
  for (let i = 0; i < 5; i++) {
    const x = 400 + i * 36;
    path(c, [[x, 125], [x + 7, 173], [x + 7, 250]], null, blend(p.ink, p.mid, 0.5));
  }
  path(c, [[301, 267], [638, 243], [683, 264], [683, 292], [302, 312]], p.accent, p.ink, 3);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 10; i++) {
      const x = 329 + i * 33 + row * 17;
      const y = 251 - i * 2 + row * 15;
      const sway = Math.sin(time * 1.8 + i + row) * 2;
      ellipse(c, x + 1, y + 5, 7, 4, p.ink);
      path(c, [[x, y + 5], [x + sway, y - 12]], null, p.accent, 2);
      ellipse(c, x - 5 + sway, y - 2, 7, 4, row === 2 ? p.ground : p.success);
      ellipse(c, x + 5 + sway, y - 8, 6, 4, blend(p.ground, p.success, .26 + heat * 0.35));
    }
  }
  path(c, [[303, 306], [644, 288], [682, 301], [343, 322]], blend(p.accent, p.night, .4), p.ink, 2);
  box(c, 57, 205, 108, 110, blend(p.sky, p.ground, 0.6), p.ink, 3);
  path(c, [[44, 209], [106, 156], [177, 199], [165, 211], [57, 218]], p.accent, p.ink, 2);
  box(c, 72, 229, 25, 36, p.mid, p.ink);
  box(c, 112, 227, 24, 74, p.ink);
}

function kiln(c, p, heat, time) {
  box(c, 0, 0, W, H, blend(p.sky, p.surface, .3));
  for (let row = 0; row < 8; row++) {
    const y = 43 * row + 20;
    path(c, [[0, y], [760, y]], null, blend(p.ink, p.surface, .82));
    for (let i = 0; i < 10; i++) {
      const x = i * 82 + (row % 2) * 29;
      path(c, [[x, y], [x - 2, y + 41]], null, blend(p.ink, p.surface, .86));
    }
  }
  path(c, [[0, 275], [760, 243], [760, 380], [0, 380]], p.ground, p.ink, 3);
  path(c, [[175, 316], [625, 314], [725, 276], [380, 263]], blend(p.accent, p.surface, .35));
  const arch = (color, stroke) => {
    c.beginPath();
    c.moveTo(295, 278);
    c.lineTo(295, 184);
    c.bezierCurveTo(294, 88, 605, 52, 662, 166);
    c.lineTo(661, 260);
    c.lineTo(295, 278);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 4; c.stroke(); }
  };
  arch(blend(p.danger, p.surface, .38), p.ink);
  c.save();
  c.translate(42, 42);
  c.scale(.85, .82);
  arch(p.night, p.ink);
  c.restore();
  for (let i = 0; i < 7; i++) {
    const x = 327 + i * 45, y = 180 - 24 * Math.sin(i / 6 * Math.PI);
    path(c, [[x, 269], [x, y - 22]], null, blend(p.ink, p.danger, .3), 2);
  }
  for (const y of [207, 248]) {
    path(c, [[319, y + 11], [596, y - 5], [639, y + 5], [371, y + 20]], p.mid, p.ink, 2);
    for (let i = 0; i < 6; i++) {
      const x = 366 + i * 43, top = y + 2 - i * 2;
      path(c, [[x-11, top - 13], [x-6, top - 4], [x-7, top + 3], [x+11, top + 3],
        [x+12, top - 5], [x+8, top - 12]], blend(p.surface, p.danger, .28 + (i % 2) * .25), p.ink, 1);
      ellipse(c, x, top - 13, 10, 3, p.sky);
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = 475 + i * 22, y = 270 - i * 1.6;
    const lick = 9 + 14 * heat + 4 * Math.sin(i * 2 + time * 5);
    path(c, [[x - 12, y], [x - 6, y - lick * .7], [x, y - lick], [x + 10, y], [x, y + 4]],
      blend(p.danger, p.sky, .21 + i % 3 * .17));
  }
  for (let y = 266; y < 332; y += 8) {
    for (let x = 27 + (y % 3) * 7; x < 739; x += 17) {
      path(c, [[x, y + 4], [x + 6, y - 3]], null, blend(p.ink, p.ground, .61), .75);
    }
  }
}

function observatory(c, p, heat, time) {
  const sky = blend(p.night, p.mid, .14);
  box(c, 0, 0, W, H, sky);
  for (let i = 0; i < 58; i++) {
    const x = (i * 137 + 43) % W;
    const y = 42 + (i * 79) % 145;
    box(c, x, y, i % 7 === 0 ? 8 : 4, 4, blend(sky, p.sky, .24 + (.25 + .12 * Math.sin(time + i)) * (i % 3)));
  }
  disc(c, 641, 119, 30, p.surface);
  disc(c, 653, 111, 26, sky);
  path(c, [[0, 204], [72, 167], [157, 209], [228, 141], [306, 183], [373, 152], [487, 212], [595, 173], [760, 218], [760, 323], [0, 323]], blend(p.mid, p.night, .52));
  path(c, [[0, 250], [100, 216], [198, 256], [308, 205], [426, 250], [521, 222], [760, 268], [760, 380], [0, 380]], blend(p.accent, p.night, .46));
  path(c, [[0, 287], [176, 275], [315, 285], [501, 264], [760, 285], [760, 380], [0, 380]], p.night);
  path(c, [[340, 258], [345, 194], [364, 171], [385, 140], [428, 115], [527, 108], [582, 128],
    [614, 152], [641, 194], [653, 260]], p.mid, p.ink, 4);
  path(c, [[350, 248], [359, 202], [376, 179], [410, 162], [480, 144], [532, 146], [590, 165], [616, 201], [628, 249]],
    blend(p.night, p.ink, .2), p.ink, 4);
  path(c, [[441, 117], [456, 141], [541, 144], [532, 111]], blend(p.surface, p.mid, .36), p.ink, 4);
  box(c, 337, 252, 323, 25, p.ground, p.ink, 5);
  for (let i = 0; i < 7; i++) box(c, 354 + 43 * i, 276, 11, 18, p.ink);
  path(c, [[478, 244], [495, 204], [520, 245]], null, p.ground, 7);
  path(c, [[481, 218], [472, 203], [543, 163], [559, 180]], blend(p.surface, p.accent, .28), p.ink, 4);
  path(c, [[547, 162], [561, 156], [573, 176], [559, 184]], p.mid, p.ink, 3);
  for (let i = 0; i < 4; i++) {
    const slide = (time * 11 + 15 * i) % 60;
    path(c, [[556 + slide / 2, 209 - slide], [573 + slide, 204 - slide], [582 + slide, 217 - slide]],
      null, blend(sky, p.mid, .26 + heat * .53), 3);
  }
  box(c, 77, 214, 87, 83, blend(p.mid, p.night, .45), p.ink, 4);
  box(c, 87, 228, 35, 29, blend(p.sky, p.mid, .24), p.ink, 3);
  path(c, [[67, 219], [92, 188], [153, 188], [179, 219]], blend(p.ground, p.night, .45), p.ink, 3);
}

const sites = { orchard, kiln, observatory };

function worker(c, p, x, y, tune, time, lift) {
  const bob = Math.sin(time * 3 + x) * 2;
  const skin = blend(p.sky, p.danger, tune ? .33 : .48);
  const coat = tune ? p.accent : p.mid;
  ellipse(c, x, y, 20, 5, blend(p.night, p.ground, .38));
  path(c, [[x - 7, y - 21], [x - 8, y - 3], [x - 15, y - 2]], null, p.ink, 6);
  path(c, [[x + 7, y - 20], [x + 9, y - 4], [x + 16, y - 2]], null, p.ink, 6);
  path(c, [[x - 11, y - 45 + bob], [x + 7, y - 47 + bob], [x + 14, y - 21],
    [x - 12, y - 20]], coat, p.ink, 2);
  disc(c, x + 2, y - 53 + bob, 9, skin, p.ink);
  path(c, [[x - 10, y - 54 + bob], [x - 7, y - 64 + bob], [x + 8, y - 64 + bob],
    [x + 15, y - 54 + bob]], tune ? p.ground : p.surface, p.ink, 2);
  path(c, [[x + 8, y - 43 + bob], [x + 19, y - 36 - lift], [x + 21, y - 39 - lift]], null, coat, 6);
  disc(c, x + 21, y - 39 - lift, 3.2, skin);
}

function device(c, p, shape, setting, time, flash) {
  box(c, 173, 263, 112, 49, blend(p.accent, p.night, .32), p.ink, 3);
  path(c, [[175, 263], [197, 243], [301, 244], [283, 263]], p.mid, p.ink, 2);
  disc(c, 225, 223, 47, p.night, p.ink, 4);
  disc(c, 225, 223, 38, blend(p.mid, p.sky, .21), p.ink, 2);
  c.save();
  c.translate(225, 223);
  c.rotate(shape === 'rotor' ? setting * .44 + time * (1.3 + setting * 0.42) : setting * .42 + flash * .18);
  if (shape === 'rotor') {
    for (let i = 0; i < 5; i++) {
      c.rotate(TAU / 5);
      path(c, [[-5, 1], [-25, -11], [-23, -27], [-10, -26], [5, -5]], p.accent, p.ink, 1);
    }
  } else if (shape === 'wheel') {
    disc(c, 0, 0, 31, null, p.surface, 6);
    for (let i = 0; i < 6; i++) {
      path(c, [[0, 0], [29, 0]], null, p.ink, 4);
      c.rotate(TAU / 6);
    }
  } else {
    for (let i = -2; i <= 2; i++) {
      const x = 10 * i;
      box(c, x - 4, -19 + 1.4 * i, 8, 38 - Math.abs(i) * 3, p.accent, p.ink, 1);
    }
  }
  disc(c, 0, 0, 8, p.surface, p.ink, 2);
  c.restore();
  for (let i = 0; i < 6; i++) {
    box(c, 190 + i * 12, 286 - 2.4 * i, 7, 9 + 2.4 * i,
      i < setting / 2 ? p.surface : blend(p.night, p.accent, .22), p.ink, 1);
  }
}

function signal(c, p, shape, flash, guidance) {
  const colors = { tighten: p.danger, ease: p.mid, steady: p.success };
  const beam = guidance ? blend(p.surface, colors[guidance], .58 + flash * .2) : blend(p.surface, p.night, .15);
  if (flash > 0) disc(c, 688, 207, 24 + (1 - flash) * 18, null, beam, 2 + flash * 5);
  path(c, [[675, 292], [675, 184]], null, p.ink, 5);
  if (shape === 'flag') {
    path(c, [[677, 186], [718, 192 + flash * 5], [718, 215], [677, 208]], beam, p.ink, 2);
    path(c, [[680, 192], [710, 199], [708, 209], [680, 203]], p.accent);
  } else if (shape === 'bell') {
    path(c, [[676, 192], [690, 189], [701, 198], [705, 217], [672, 219], [677, 207]], beam, p.ink, 2);
    disc(c, 689, 222, 4, p.ink);
  } else {
    box(c, 671, 190, 29, 37, p.night, p.ink, 3);
    box(c, 677, 195, 17, 23, beam, p.ink, 2);
  }
}

function pipe(c, p, S, config, time, orderPulse, settlement) {
  const duct = [[265, 232], [319, 223], [319, 201], [661, 183]];
  path(c, duct, null, p.ink, 25);
  path(c, duct, null, blend(p.mid, p.surface, .46), 17);
  path(c, duct.map(([x, y]) => [x, y - 3]), null, p.surface, 2);
  const delays = config.dynamics.lag.map(({ turns }) => turns);
  const last = delays.at(-1);
  for (let i = 0; i <= last; i++) {
    const x = 342 + i / last * 294;
    const y = 200 - i / last * 15;
    const order = S.orders.find(({ period }) => S.period - period === i);
    const arriving = order && delays.includes(i);
    const fill = order ? (arriving ? p.danger : p.accent) : blend(p.mid, p.surface, .65);
    disc(c, x, y, 10, p.ink, p.surface, 1.5);
    disc(c, x, y, 6.5 + (arriving ? Math.sin(time * 5 + i) * 1.2 : 0), fill);
    if (order?.move) {
      path(c, [[x - 3, y], [x + 3, y]], null, p.surface, 1.5);
      if (order.move > 0) path(c, [[x, y - 3], [x, y + 3]], null, p.surface, 1.5);
    }
  }
  if (orderPulse > 0) disc(c, 272 + (1 - orderPulse) * 63, 224 - (1 - orderPulse) * 20, 5 + orderPulse * 3, p.surface, p.danger, 2);
  if (settlement > 0) {
    for (const i of delays) {
      const x = 342 + i / last * 294, y = 200 - i / last * 15;
      disc(c, x, y, 12 + (1 - settlement) * 20, null, blend(p.surface, p.danger, settlement), Math.max(1, settlement * 4));
    }
  }
}

function world(c, { S, config, theme, p, time, age, actionId }) {
  const diff = S.reading - config.dynamics.target;
  const heat = Math.max(0, Math.min(1, .32 + diff * .14));
  const flash = Math.max(0, 1 - age / 570);
  const orderPulse = Object.hasOwn(window.GAME_RULES.moves, actionId) ? flash : 0;
  const settlement = Object.hasOwn(window.GAME_RULES.statements, actionId) ? flash : 0;
  sites[theme.scene](c, p, heat, time);
  if (theme.texture === 'hatch' && theme.scene !== 'kiln') {
    for (let x = 5; x < W; x += 12) {
      path(c, [[x, 321], [x + 17, 301]], null, blend(p.ink, p.surface, .67), 1);
    }
  }
  pipe(c, p, S, config, time, orderPulse, settlement);
  worker(c, p, 151, 306, true, time, orderPulse * 12);
  worker(c, p, 708, 303, false, time, settlement * 16);
  device(c, p, theme.instrument, S.instrument, time, orderPulse);
  signal(c, p, theme.signal, settlement, S.lastGuidance);
  if (S.outcome) {
    const color = S.outcome === 'won' ? p.success : p.danger;
    box(c, 0, H - 12, W, 12, color);
    disc(c, 675, 183, 11, color, p.surface);
  }
}

export function paint(c, options) {
  const { w, h, theme } = options;
  if (!options.S || !w || !h) return;
  c.save();
  c.scale(w / W, h / H);
  if (theme.texture === 'pixel') {
    pixelContext.setTransform(.25, 0, 0, .25, 0, 0);
    world(pixelContext, options);
    c.imageSmoothingEnabled = false;
    c.drawImage(pixels, 0, 0, W, H);
  } else world(c, options);
  c.restore();
}

export function trend(c, { history, forecast, target, tolerance, total, reviewTurns, p, w, h }) {
  c.clearRect(0, 0, w, h);
  const known = history.at(-1);
  const high = Math.max(target + tolerance, forecast.reading, ...history.map(({ reading }) => reading)) + .4;
  const low = Math.min(target - tolerance, forecast.reading, ...history.map(({ reading }) => reading)) - .4;
  const px = (period) => 5 + period / (total + reviewTurns) * (w - 10);
  const py = (reading) => 2 + (high - reading) / (high - low) * (h - 4);
  box(c, 0, py(target + tolerance), w, py(target - tolerance) - py(target + tolerance), blend(p.surface, p.success, .15));
  path(c, [[0, py(target)], [w, py(target)]], null, blend(p.surface, p.success, .58), 1);
  path(c, history.map(({ period, reading }) => [px(period), py(reading)]), null, p.ink, 2);
  c.setLineDash([4, 4]);
  path(c, [[px(known.period), py(known.reading)], [px(known.period + reviewTurns), py(forecast.reading)]], null, p.accent, 2);
  c.setLineDash([]);
  disc(c, px(known.period), py(known.reading), 3.1, p.ink);
  disc(c, px(known.period + reviewTurns), py(forecast.reading), 3.1, p.surface, p.accent, 2);
}
