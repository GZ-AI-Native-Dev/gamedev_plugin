const TAU = 2 * Math.PI;
const mix = (a, b, percent) => '#' + [1, 3, 5].map((start) => {
  const c = parseInt(a.slice(start, start + 2), 16) * (1 - percent) + parseInt(b.slice(start, start + 2), 16) * percent;
  return Math.round(c).toString(16).padStart(2, '0');
}).join('');

export function makeProjector({ w, h, phone }) {
  const compact = h < 550;
  const left = phone ? 13 : Math.max(24, (w - 1530) / 2);
  const top = phone ? Math.min(216, h * .245) : compact ? 116 : Math.max(150, h * .205);
  const ledgerWidth = phone ? w - 40 : Math.min(290, Math.max(220, w * .211));
  const width = phone ? w - left * 2 : w - 3 * left - ledgerWidth;
  const height = phone ? Math.max(205, h - top - 226) : Math.max(205, h - top - (compact ? 54 : 80));
  const at = (x, y) => ({ x: left + x * width / 100, y: top + y * height / 100 });
  const panel = phone ? { x: w * .5, y: top + height + 82, w: ledgerWidth }
    : { x: left * 2 + width + ledgerWidth / 2, y: top, w: ledgerWidth };
  return { left, top, width, height, at, panel, scale: Math.max(6, Math.min(width / 69, height / 60, 12)),
    action: at(phone ? 76 : 87, phone ? 95 : 84), phone };
}

function path(ctx, points, fill, stroke, width = 1) {
  ctx.beginPath();
  for (const [i, { x, y }] of points.entries()) i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function disc(ctx, x, y, rx, ry, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function rect(ctx, x, y, w, h, fill, stroke, weight = 1) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.strokeRect(x, y, w, h);
  }
}

function shape(ctx, x, y, scale, points, fill, stroke, weight) {
  path(ctx, points.map(([dx, dy]) => ({ x: x + dx * scale, y: y + dy * scale })), fill, stroke, weight);
}

function rail(ctx, project, route, c, moving, phase) {
  const { scale } = project;
  const points = route.map((p) => project.at(...p));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path(ctx, points.map(({ x, y }) => ({ x: x + 2, y: y + scale * .55 })), null, c.shadow, scale * 3.0);
  path(ctx, points, null, c.outline, scale * 2.75);
  path(ctx, points, null, c.rail, scale * 2.36);
  path(ctx, points, null, c.channel, scale * 1.81);
  ctx.lineCap = 'butt';
  ctx.setLineDash([2, scale * .7]);
  ctx.lineDashOffset = -phase * (moving ? 49 : 9);
  path(ctx, points, null, c.thread, scale * 1.61);
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.setLineDash([scale * 1.1, scale * 2.5]);
  ctx.lineDashOffset = -phase * (moving ? 62 : 9);
  path(ctx, points, null, c.lane, 2.5);
  ctx.restore();
}

function tileMark(ctx, x, y, s, c, heavy) {
  const w = s * 4.9;
  const h = s * 3.8;
  rect(ctx, x - w / 2 + s * .27, y - h / 2 + s * .38, w, h, c.shadow);
  rect(ctx, x - w / 2, y - h / 2, w, h, c.pad, c.outline, heavy ? 2.5 : 1.1);
  rect(ctx, x - w / 2 + 3, y - h / 2 + 3, w - 6, h - 6, c.floor);
  for (const sign of [-1, 1]) {
    rect(ctx, x + sign * (w / 2 - 6) - 2, y - h / 2 + 5, 4, 4, c.rail);
    rect(ctx, x + sign * (w / 2 - 6) - 2, y + h / 2 - 9, 4, 4, c.rail);
  }
  path(ctx, [{ x: x - s * .6, y }, { x: x + s * .6, y }], null, c.rail, 1.2);
  path(ctx, [{ x, y: y - s * .6 }, { x, y: y + s * .6 }], null, c.rail, 1.2);
}

function station(ctx, x, y, s, c, kind, level, time, look) {
  const thick = look === 'quarry' ? 2.5 : 1.2;
  const pixel = look === 'parcel';
  const width = s * 3.0;
  const height = s * 2.35;
  rect(ctx, x - width / 2 + s * .4, y - height / 2 + s * .55, width, height, c.shadow);
  rect(ctx, x - width / 2, y - height / 2, width, height, kind ? c.rock : c.motor, c.outline, thick);
  rect(ctx, x - width / 2, y - height / 2, width, s * .39, c.light);
  rect(ctx, x - width / 2, y + height / 2 - s * .31, width, s * .31, c.outline);
  if (kind === 0) {
    if (pixel) {
      rect(ctx, x - s * .95, y - s * .58, s * 1.9, s * 1.17, c.outline);
      rect(ctx, x - s * .74, y - s * .38, s * 1.0, s * .74, c.light);
      rect(ctx, x + s * .48, y - s * .36, s * .17, s * .72, c.lamp);
    } else {
      disc(ctx, x, y, s * .91, s * .82, c.outline, c.light, 1);
      for (let i = 0; i < 3; i++) {
        const a = time * 2 + i * TAU / 3;
        const point = (r, delta) => ({ x: x + s * r * Math.cos(a + delta), y: y + s * r * Math.sin(a + delta) });
        path(ctx, [point(.1, 0), point(.65, -.45), point(.72, .32), point(.33, .74)], c.light);
      }
      disc(ctx, x, y, s * .15, s * .15, c.lamp);
    }
  } else {
    rect(ctx, x - s * .9, y - s * .67, s * 1.8, s * 1.25, c.outline);
    for (let i = -2; i <= 2; i++) {
      const dx = x + s * i * .29;
      path(ctx, [{ x: dx - s * .15, y: y + s * .50 }, { x: dx + s * .15, y: y - s * .56 }], null, c.light, 1.6);
    }
  }
  rect(ctx, x + s * .98, y - s * .61, s * .21, s * .27, c.lamp);
  if (level) rect(ctx, x + s * .98, y - s * .20, s * .21, s * .27, c.lamp);
}

function port(ctx, x, y, s, c, look, lane, time, active) {
  const pen = look === 'quarry' ? 2.5 : 1.1;
  const shutter = look === 'parcel' ? c.rock : c.motor;
  shape(ctx, x + s * .38, y + s * .6, s, [[-2,-2],[2,-2],[3,0],[2,2],[-2,2]], c.shadow);
  shape(ctx, x, y, s, [[-2,-2],[1.3,-2],[3,0],[1.3,2],[-2,2]], shutter, c.outline, pen);
  shape(ctx, x, y, s, [[-2,-2],[1.3,-2],[3,0],[1.1,-.7],[-2,-.7]], c.light);
  rect(ctx, x - s * 1.55, y - s * .60, s * 2.0, s * 1.2, c.channel, c.outline, 1);
  for (let i = 0; i < 4; i++) rect(ctx, x - s * (1.38 - i * .46), y - s * .54, s * .08, s * 1.08, c.rail);
  const lit = active ? (Math.floor(time * 3) + lane) % 2 === 0 : lane === 0;
  disc(ctx, x + s * 1.53, y - s * .83, s * .34, s * .34, lit ? c.lamp : c.outline, c.outline, 1);
}

function silo(ctx, x, y, s, c, look, finished, won) {
  const thick = look === 'quarry' ? 3 : 1.3;
  if (look === 'parcel') {
    rect(ctx, x - s * 2.4, y - s * 2.3, s * 4.0, s * 5.25, c.shadow);
    rect(ctx, x - s * 2.8, y - s * 2.7, s * 4.1, s * 5.3, c.motor, c.outline, thick);
    rect(ctx, x - s * 2.8, y - s * 2.7, s * 4.1, s * 2.05, c.light, c.outline, thick);
    rect(ctx, x - s * 1.96, y - s * 2.38, s * 2.57, s * .93, c.channel);
    rect(ctx, x - s * 2, y + s * .03, s * 2.6, s * 2.12, c.channel);
    for (const dx of [-2.7, 1.08]) rect(ctx, x + s * dx, y + s * 2.03, s * .42, s * .48, c.lamp);
    return;
  }
  disc(ctx, x + s * .29, y + s * 1.91, s * 2.8, s * 1.5, c.shadow);
  rect(ctx, x - s * 2.45, y - s * 2.8, s * 4.90, s * 4, c.motor, c.outline, thick);
  disc(ctx, x, y + s * 1.27, s * 2.44, s * .69, c.motor, c.outline, thick);
  for (const i of [-1, -.48, 0, .48, 1]) rect(ctx, x + s * i * 1.65, y - s * 2.62, s * .075, s * 3.8, c.lane);
  disc(ctx, x, y - s * 2.8, s * 2.45, s * 1.04, c.light, c.outline, thick);
  disc(ctx, x, y - s * 2.8, s * .74, s * .37, c.motor, c.outline, thick);
  rect(ctx, x - s * 1.63, y - s * .44, s * 3.27, s * 1.35, c.outline, c.light, 1);
  for (let i = -1; i <= 1; i++) rect(ctx, x + s * (i - .1) * .78, y - s * .08, s * .24, s * .49,
    finished ? (won ? c.lamp : c.alert) : c.rail);
}

function perimeter(ctx, project, c, look) {
  const { left, top, width, height, scale: s, at } = project;
  const upper = top + height * .10;
  const bottom = top + height * .91;
  if (look === 'quarry') {
    shape(ctx, left, top, 1, [[0,0],[width,0],[width,upper - top + s],
      [width * .80,upper - top - s],[width * .72,upper - top + s],
      [width * .53,upper - top - s],[width * .41,upper - top + s * .6],[0,upper - top - s]],
    c.rock, c.outline, 2.6);
    shape(ctx, left, bottom, 1, [[0,0],[width * .25,-s],[width * .38,s * 1.2],
      [width * .56,s * .4],[width * .61,-s * .6],[width,s * .25],[width,height * .11],[0,height * .11]],
    c.warm, c.outline, 2.6);
    for (const [ux, uy, size] of [[51,8,1.6], [73,10,1.3], [35,94,1.2], [57,96,1.6]]) {
      const q = at(ux, uy);
      shape(ctx, q.x, q.y, s * size, [[-2,.5],[-1.1,-.6],[-.5,-.4],[.1,-1.1],[1.6,.3],[.9,.65]],
        c.floor, c.outline, 2);
      shape(ctx, q.x, q.y, s * size, [[-.5,-.4],[.1,-1.1],[.65,-.35],[.5,.28]], c.light);
    }
    return;
  }

  const pixel = look === 'parcel';
  const divider = pixel ? c.outline : c.rim;
  const trim = pixel ? c.rail : c.warm;
  rect(ctx, left + width * .32, top, width * .66, height * .115, divider);
  rect(ctx, left + width * .32, upper, width * .66, s * .61, pixel ? c.shadow : c.floor);
  for (const [position, bayWidth] of [[.37,.15],[.56,.11],[.75,.16]]) {
    const x = left + width * position;
    const w = width * bayWidth;
    const y = top + height * .045;
    if (pixel) {
      rect(ctx, x + s * .25, y + s * .36, w, s * 2.05, c.shadow);
      rect(ctx, x, y, w, s * 2.05, c.motor, c.outline, 1);
      rect(ctx, x, y, w, s * .40, c.rail);
      for (let i = 0; i < 4; i++) {
        const dx = x + w * (.12 + .23 * i);
        rect(ctx, dx, y + s * .77, w * .15, s * .56, i === 0 ? c.lamp : c.channel);
      }
    } else {
      rect(ctx, x + s * .54, y + s * .49, w, s * 1.76, c.shadow);
      rect(ctx, x, y, w, s * 1.76, trim, c.rail, 1);
      for (let i = 1; i < 5; i++) rect(ctx, x + w * i / 5, y + s * .1, 1.2, s * 1.5, c.light);
      rect(ctx, x + s * .24, y + s * .2, s * .29, s * 1.28, c.channel);
    }
  }
  const q = at(13, 54);
  const long = s * (pixel ? 5.2 : 5.7);
  rect(ctx, q.x - long / 2, q.y + s * .37, long, s * 1.3, c.shadow);
  rect(ctx, q.x - long / 2, q.y, long, s * .9, divider);
  for (let i = 0; i < 4; i++) rect(ctx, q.x - long / 2 + s * (.26 + i * 1.17), q.y + s * .12, s * .78, s * .37, trim);
}

function setDressing(ctx, project, c, look) {
  const { scale: s, at } = project;
  if (look === 'mill') {
    for (const [x, y] of [[47, 13], [59, 13], [13, 50], [36, 90], [49, 88]]) {
      const p = at(x, y);
      rect(ctx, p.x - s * 1.4, p.y - s * .55, s * 2.8, s * 1.1, c.shadow);
      for (let i = 0; i < 3; i++) {
        const dx = p.x + (i - 1) * .82 * s;
        disc(ctx, dx, p.y, s * .42, s * .57, c.warm);
        path(ctx, [{ x: dx - s * .30, y: p.y }, { x: dx + s * .31, y: p.y }], null, c.rail, 1.3);
      }
    }
  } else if (look === 'parcel') {
    for (const [x, y, count] of [[44, 12, 5], [14, 50, 3], [46, 88, 4], [63, 11, 3]]) {
      const p = at(x, y);
      for (let i = 0; i < count; i++) {
        const xx = p.x + s * (i % 3 - 1);
        const yy = p.y + s * (Math.floor(i / 3) * .8 - .6);
        rect(ctx, xx + 3, yy + 3, s, s * .8, c.shadow);
        rect(ctx, xx, yy, s, s * .8, c.rock, c.outline, 1);
        rect(ctx, xx + s * .32, yy + 2, s * .23, s * .47, c.light);
      }
    }
  } else {
    for (const [x, y, seed] of [[48, 12, 1], [67, 12, 4], [13, 50, 7], [43, 91, 2], [55, 88, 6]]) {
      const p = at(x, y);
      for (let i = 0; i < 5; i++) {
        const dx = ((i * 8 + seed) % 11 - 5) * s * .32;
        const dy = ((i * 3 + seed) % 9 - 4) * s * .29;
        shape(ctx, p.x + dx, p.y + dy, s * .77, [[-1,.4],[-.6,-.6],[.2,-.8],[.9,-.1],[.7,.6]], i % 2 ? c.rock : c.warm, c.outline, 1.4);
      }
    }
  }
}

function operator(ctx, project, c, time, gesture) {
  const { scale: s } = project;
  const { x, y } = project.at(53, 86);
  const lean = s * gesture * .29;
  const bob = Math.sin(time * 3) * s * .1;
  rect(ctx, x - s * 1.42, y - s * .49, s * 3.05, s * 1.95, c.shadow);
  rect(ctx, x - s * .72, y + s * .65, s * .29, s * .61, c.outline);
  rect(ctx, x - s * .17, y + s * .65, s * .29, s * .61, c.outline);
  shape(ctx, x - s * .38, y, s, [[-.7,.75],[-.53,-.45],[.47,-.43],[.63,.75]], c.rock, c.outline, 1);
  const head = { x: x - s * .38 + lean, y: y - s * .57 + bob };
  disc(ctx, head.x, head.y, s * .43, s * .45, c.light, c.outline, 1);
  rect(ctx, head.x - s * .50, head.y - s * .38, s * .98, s * .24, c.lamp);
  rect(ctx, x + s * .39, y - s * .18, s * 1.52, s * .76, c.motor, c.outline, 1);
  const lever = { x: x + s * (1.12 - gesture * .6), y: y - s * (.24 + gesture * .36) };
  path(ctx, [{ x: x + s * 1.1, y: y + s * .44 }, lever], null, c.outline, s * .22);
  disc(ctx, lever.x, lever.y, s * .18, s * .18, c.lamp, c.outline, 1);
  if (gesture > 0) {
    path(ctx, [{ x, y: y + s * .02 }, { x: x + s * .27, y: y - s * .24 }, lever], null, c.light, s * .17);
  }
  const root = { x: x - s * .42, y: y + s * 1.26 };
  return {
    root, height: s * 2.36,
    bounds: { x: x - s * 1.08, y: y - s * 1.17, width: s * 1.77, height: s * 2.43 },
    face: { x: head.x - s * .43, y: head.y - s * .13, width: s * .86, height: s * .58 },
    contact: { point: root, surface: { x: root.x, y: y + s * 1.26 } },
  };
}

function colors(p, look) {
  const pixel = look === 'parcel';
  const comic = look === 'quarry';
  return {
    bg: p.sky, floor: pixel ? mix(p.ground, p.night, .47) : comic ? mix(p.sky, p.surface, .46) : p.ground,
    rim: pixel ? p.ground : comic ? p.ground : mix(p.ground, p.ink, .24),
    shadow: pixel ? p.night : mix(p.ground, p.ink, comic ? .7 : .36),
    outline: p.ink, rail: pixel ? p.ground : comic ? p.surface : p.mid,
    channel: pixel ? p.night : p.ink, lane: pixel ? p.surface : comic ? p.ground : mix(p.surface, p.mid, .3),
    thread: pixel ? p.mid : mix(p.ink, p.mid, .28),
    pad: pixel ? p.ground : p.surface, motor: pixel ? p.accent : p.success,
    rock: p.accent, light: p.surface, warm: pixel ? p.surface : mix(p.sky, p.accent, .5),
    lamp: pixel ? p.surface : comic ? p.surface : '#e4ab52', alert: p.danger,
  };
}

export function drawYard(ctx, project, { p, settings, layout, lanes, sites, stations, time, gesture, running, initial, finished, won }) {
  const look = settings.look;
  const c = colors(p, look);
  const { left, top, width, height, scale, at } = project;
  const heavy = look === 'quarry';
  rect(ctx, 0, 0, layout.w, layout.h, c.bg);
  rect(ctx, left + 6, top + 8, width, height, c.shadow);
  rect(ctx, left, top, width, height, c.rim, c.outline, heavy ? 3 : 1);
  const margin = 5 + scale * .3;
  rect(ctx, left + margin, top + margin, width - margin * 2, height - margin * 2, c.floor);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left + margin, top + margin, width - margin * 2, height - margin * 2);
  ctx.clip();

  // Floor seams and low-contrast yard markings keep the moving belt legible.
  ctx.globalAlpha = heavy ? .23 : .13;
  ctx.strokeStyle = c.outline;
  ctx.fillStyle = c.outline;
  if (heavy) {
    for (let y = top + 18; y < top + height; y += 8) {
      for (let x = left + 14 + (y % 16); x < left + width; x += 13) {
        if (y < top + height * .16 || y > top + height * .83) ctx.fillRect(x, y, 2.1, 2.1);
      }
    }
  } else {
    ctx.beginPath();
    const gap = look === 'parcel' ? 22 : 36;
    for (let x = left + 18; x < left + width; x += gap) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + height);
    }
    for (let y = top + 12; y < top + height; y += gap) {
      ctx.moveTo(left, y);
      ctx.lineTo(left + width, y);
    }
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  perimeter(ctx, project, c, look);
  setDressing(ctx, project, c, look);
  for (let lane = 0; lane < lanes.length; lane++) {
    const route = lanes[lane];
    rail(ctx, project, route, c, running, time);
    const { x, y } = at(...route[0]);
    port(ctx, x + scale * 1.75, y, scale, c, look, lane, time, running);
  }

  for (const [i, site] of sites.entries()) {
    const { x, y } = at(...site);
    const [kind, level] = stations[i];
    tileMark(ctx, x, y, scale, c, heavy);
    if (kind >= 0) station(ctx, x, y, scale, c, kind, level, time, look);
    if (initial && i === 0) {
      const offset = scale * (2.88 + Math.sin(time * 2) * .16);
      ctx.setLineDash([3, 4]);
      disc(ctx, x, y, offset, offset * .81, 'transparent', c.lamp, 2);
      ctx.setLineDash([]);
    }
  }

  const out = at(...lanes[0].at(-1));
  silo(ctx, out.x - scale * 1.1, out.y, scale * 1.04, c, look, finished, won);
  const actor = operator(ctx, project, c, time, gesture);
  ctx.restore();
  return actor;
}

export function drawCargo(ctx, { x, y }, kind, p, project, look) {
  const c = colors(p, look);
  const s = project.scale;
  if (look === 'parcel') {
    rect(ctx, x - s * .7, y - s * .48, s * 1.4, s * .96, kind ? c.rock : c.light, c.outline, 1.2);
    rect(ctx, x - s * .23, y - s * .44, s * .43, s * .81, kind ? c.light : c.rock);
    return;
  }
  if (kind) {
    shape(ctx, x, y, s, [[-.69,.17],[-.44,-.51],[.23,-.69],[.66,-.12],[.48,.59],[-.27,.61]],
      c.rock, c.outline, look === 'quarry' ? 2 : 1);
    shape(ctx, x, y, s, [[-.44,-.51],[.23,-.69],[.43,-.14],[.03,.04]], c.light);
  } else {
    shape(ctx, x, y, s, [[-.88,.15],[-.56,-.36],[.28,-.47],[.76,.04],[.26,.48],[-.46,.51]],
      c.lamp, c.outline, look === 'quarry' ? 2 : 1);
    path(ctx, [{ x: x - s * .58, y: y + s * .18 }, { x: x + s * .46, y: y - s * .04 }],
      null, c.rock, 1.4);
  }
}
