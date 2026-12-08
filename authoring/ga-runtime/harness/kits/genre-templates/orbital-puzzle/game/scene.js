import tokens from './style-pack/tokens.mjs';

const TYPE_SMALL = tokens.type.scale[0];
const TYPE_BODY = tokens.type.scale[1];
const TAU = 2 * Math.PI;
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function flightView(S, { consts: c, mech }, legal) {
  const orbit = mech.elements(S.tug);
  const target = mech.target(S);
  const distance = mech.dockInfo(S).d;
  const round = mech.burnPoint(S) === 'round';
  const difference = Math.abs(orbit.r - target.r);
  const ahead = wrap(mech.stationAt(target, S.t).ang - Math.atan2(S.tug.y, S.tug.x));
  const reaches = orbit.rp < target.r + c.CAP * .12 && orbit.ra > target.r - c.CAP * .12;
  const waits = round && difference > c.CAP ? mech.waitFrom(S, orbit.r, target) : 0;
  const forecast = reaches && !S.out ? mech.predictMin(S) : null;
  const nearPass = forecast && forecast.d < c.CAP * 1.25;
  const cue = orbit.rp < c.R_HAZARD ? 'unsafe'
    : legal.has('dock') ? 'dockable'
    : S.fuel < mech.fuelFor(S, .01) ? 'dry'
    : round && difference <= c.CAP * .15 ? ahead > 0 ? 'catchUp' : 'fallBack'
    : round && difference > c.CAP ? waits ? 'opens' : 'window'
    : nearPass ? 'nearPass'
    : reaches ? 'crossing'
    : !mech.burnPoint(S) ? 'moving' : 'adjust';
  const minutes = cue === 'nearPass' ? (forecast.t - S.t) / 60 : waits / 60;
  return { orbit, target, distance, forecast, cue: { key: cue, values: { n: Math.ceil(minutes) } } };
}

function line(ctx, points, color, width = 1, dash = []) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const xy of points.slice(1)) ctx.lineTo(...xy);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function circle(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

function polygon(ctx, points, color, outline, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const xy of points.slice(1)) ctx.lineTo(...xy);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function ring(ctx, x, y, r, color, width, dash = [], start = 0, end = TAU) {
  ctx.beginPath();
  ctx.arc(x, y, r, start, end);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function basinBackdrop(ctx, map, p) {
  const { w, h, cx, cy } = map;
  ctx.fillStyle = p.sky;
  ctx.fillRect(0, 0, w, h);
  // Low-contrast ridge bands are offset to leave the trajectory as the strongest mark.
  const rows = [[-.22, .26, .12, .44, .18, .31], [-.03, .38, .24, .51, .33, .50], [.14, .49, .38, .70, .51, .73],
    [.77, .66, .93, .78, .98, .82], [.91, .82, 1.04, .91, 1.09, .93]];
  rows.forEach((ys, i) => {
    const edge = i < 3 ? 0 : h;
    const ridge = ys.map((y, j) => [w * j / (ys.length - 1), h * y]);
    ctx.globalAlpha = [.22, .16, .14, .28, .20][i];
    polygon(ctx, [[0, edge], ...ridge, [w, edge]], i % 2 ? p.mid : p.ground);
    ctx.globalAlpha = .14;
    line(ctx, ridge, p.ink);
  });
  ctx.globalAlpha = .14;
  for (const [x, y] of [[w * .09, h * .33], [w * .89, h * .20], [w * .2, h * .80], [w * .78, h * .75]]) {
    line(ctx, [[x - 13, y + 13], [x, y - 7], [x + 23, y + 10], [x + 40, y - 8]], p.mid, 2);
    line(ctx, [[x - 18, y + 23], [x + 2, y + 4], [x + 24, y + 19], [x + 44, y + 1]], p.mid, 1.5);
  }
  line(ctx, [[cx - w * .5, cy], [cx + w * .5, cy]], p.ink, 1, [2, 9]);
  line(ctx, [[cx, cy - h * .5], [cx, cy + h * .5]], p.ink, 1, [2, 9]);
  ctx.globalAlpha = 1;
}

function greenhouseBackdrop(ctx, { w, h }, p) {
  const tile = 12;
  ctx.fillStyle = p.night;
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += tile) {
    for (let y = 0; y < h; y += tile) {
      const i = x / tile, j = y / tile;
      const aisle = (i + 2) % 11 === 0 || (j + 1) % 9 === 0;
      ctx.globalAlpha = aisle ? .22 : (i * 7 + j * 11) % 4 === 0 ? .17 : .09;
      ctx.fillStyle = aisle ? p.ground : p.mid;
      ctx.fillRect(x, y, tile - 1, tile - 1);
    }
  }
  ctx.globalAlpha = 1;
}

function archiveBackdrop(ctx, { w, h, cx, cy }, p) {
  ctx.fillStyle = p.sky;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = .5;
  ctx.fillStyle = p.mid;
  for (let y = 0; y < h; y += 4) {
    for (let x = (y % 8) / 2; x < w; x += 4) {
      const edge = Math.hypot((x - cx) / w, (y - cy) / h);
      if (edge > .36 && (edge > .46 || (x + y) % 12 === 0)) ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
  for (const xx of [cx - 42, cx, cx + 42]) line(ctx, [[xx, 11], [xx, 25]], p.mid);
  for (const xx of [cx - 42, cx, cx + 42]) line(ctx, [[xx, h - 44], [xx, h - 58]], p.mid);
}

function core(ctx, map, p, mode, hazard, body) {
  const { cx, cy, scale } = map;
  const radius = hazard * scale;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.clip();
  ctx.globalAlpha = mode === 'basin' ? .10 : .14;
  circle(ctx, cx, cy, radius, p.danger);
  ctx.globalAlpha = mode === 'basin' ? .18 : .26;
  const hatchAngle = mode === 'archive' ? .7 : 1;
  for (let i = -radius * 2; i <= radius * 2; i += mode === 'greenhouse' ? 13 : 10) {
    line(ctx, [[cx + i + radius * hatchAngle, cy + radius], [cx + i - radius * hatchAngle, cy - radius]],
      mode === 'basin' ? p.danger : p.ground);
  }
  ctx.restore();
  ring(ctx, cx, cy, radius, mode === 'basin' ? p.danger : p.ground, 1.4, [3, 5]);
  const r = body * scale * .56;
  ctx.save();
  ctx.translate(cx, cy);
  if (mode === 'basin') {
    polygon(ctx, [[-r, r * .4], [-r * .79, -r * .38], [-r * .06, -r], [r * .52, -r * .62],
      [r, r * .22], [r * .45, r * .81], [-r * .55, r * .76]], p.ink);
    polygon(ctx, [[-r * .79, -r * .38], [-r * .06, -r], [r * .18, -r * .06],
      [-r * .31, r * .29], [-r, r * .4]], p.accent);
    polygon(ctx, [[-r * .06, -r], [r * .52, -r * .62], [r, r * .22],
      [r * .18, -r * .06]], p.mid);
    polygon(ctx, [[-r * .31, r * .29], [r * .18, -r * .06], [r, r * .22], [r * .45, r * .81]], p.night);
    const glint = [[-r * .06, -r * .9], [r * .13, -r * .13], [-r * .31, r * .24]];
    line(ctx, glint, p.ground, 2);
  } else if (mode === 'greenhouse') {
    const size = Math.max(3, Math.round(r / 7));
    for (let x = -7; x <= 7; x++) {
      for (let y = -7; y <= 7; y++) {
        if (Math.abs(x) + Math.abs(y) > 8) continue;
        ctx.fillStyle = Math.abs(x) <= 1 ? p.surface : (x > 0) === (y > 0) ? p.ground : p.accent;
        ctx.fillRect(x * size, y * size, size, size);
      }
    }
  } else {
    circle(ctx, 0, 0, r, p.ink);
    ring(ctx, 0, 0, r, p.surface, 3);
    ring(ctx, 0, 0, r * .72, p.surface, 1, [1, 4]);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(TAU / 6);
      ring(ctx, 0, 0, r * .5, p.ground, r * .19, [], .1, .74);
    }
    circle(ctx, 0, 0, Math.max(3, r * .11), p.surface);
  }
  ctx.restore();
}

function chartFont(ctx, fontFamily, fontWeight, compact) {
  if (compact) {
    ctx.font = `${fontWeight} ${TYPE_SMALL}px ${fontFamily}`;
    return TYPE_SMALL;
  }
  ctx.font = `${fontWeight} ${TYPE_BODY}px ${fontFamily}`;
  return TYPE_BODY;
}

function label(ctx, text, sub, x, y, { w, bottom, fontFamily, fontWeight }, p, small = false) {
  const size = chartFont(ctx, fontFamily, fontWeight, false);
  const actualWidth = ctx.measureText(text).width;
  const subSize = sub ? chartFont(ctx, fontFamily, fontWeight, small) : 0;
  const width = Math.max(actualWidth, sub ? ctx.measureText(sub).width : 0) + 14;
  const height = size + subSize + (sub ? 10 : 8);
  const xx = Math.min(w - width - 5, Math.max(5, x - width / 2));
  const yy = Math.min(bottom - height - 5, Math.max(5, y));
  ctx.fillStyle = p.surface;
  ctx.fillRect(xx, yy, width, height);
  ctx.fillStyle = p.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chartFont(ctx, fontFamily, fontWeight, false);
  ctx.fillText(text, xx + width / 2, yy + size / 2 + 4);
  if (sub) {
    chartFont(ctx, fontFamily, fontWeight, small);
    ctx.fillText(sub, xx + width / 2, yy + size + subSize / 2 + 6);
  }
}

function route(ctx, map, orbit, color, width, dash) {
  if (orbit.eps >= 0) return;
  const angle = orbit.e < .0000001 ? 0 : Math.atan2(orbit.ey, orbit.ex);
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const points = [];
  for (let i = 0; i <= 100; i++) {
    const E = TAU * i / 100;
    const x = orbit.a * (Math.cos(E) - orbit.e);
    const y = orbit.a * Math.sqrt(1 - orbit.e ** 2) * Math.sin(E);
    points.push(map.point({ x: x * cosine - y * sine, y: x * sine + y * cosine }));
  }
  line(ctx, points, color, width, dash);
}

function carrier(ctx, style, x, y, angle, p, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  if (style === 'seed') {
    polygon(ctx, [[-12, -7], [-5, -7], [-5, -11], [4, -11], [4, -7], [10, -7], [10, -4],
      [14, -4], [14, 4], [10, 4], [10, 7], [4, 7], [4, 11], [-5, 11], [-5, 7], [-12, 7]], p.surface, p.ink, 1.6);
    ctx.fillStyle = p.success;
    ctx.fillRect(-5, -4, 8, 8);
    ctx.fillStyle = p.accent;
    ctx.fillRect(7, -2, 4, 4);
  } else if (style === 'reel') {
    polygon(ctx, [[15, 0], [5, -9], [-10, -9], [-13, 0], [-10, 9], [5, 9]], p.surface, p.ink, 1.7);
    circle(ctx, -2, 0, 5, p.ink);
    circle(ctx, -2, 0, 1.5, p.surface);
  } else {
    polygon(ctx, [[16, 0], [4, -9], [-10, -7], [-14, -11], [-12, 0], [-14, 11], [-10, 7], [4, 9]],
      p.accent, p.surface, 2);
    polygon(ctx, [[11, 0], [3, -5], [-3, 0], [3, 5]], p.ground);
  }
  ctx.restore();
}

const backdrops = { basin: basinBackdrop, greenhouse: greenhouseBackdrop, archive: archiveBackdrop };

export function createChart(canvas, palette, art, { consts: c, mech }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const legend = canvas.parentElement.querySelector('#legend');
  const plate = document.createElement('canvas');
  const plateCtx = plate.getContext('2d', { alpha: false });
  const style = getComputedStyle(document.documentElement);
  const fontFamily = style.getPropertyValue('--ga-font').trim();
  const fontWeight = style.getPropertyValue('--ga-weight').trim();
  let staticView, staticHover, map, dpr;
  const backdrop = palette[art.terrain === 'greenhouse' ? 'night' : 'sky'];
  const [red, green, blue] = backdrop.match(/[0-9a-f]{2}/gi).map((channel) => Number.parseInt(channel, 16));
  const light = .213 * red + .715 * green + .072 * blue > 145;
  const track = light ? palette.ink : palette.surface;
  const marker = light ? palette.accent : palette.ground;

  function prepare(S, view, hovered, w, h, bottom, density) {
    const { target, orbit } = view;
    const cx = w / 2, cy = bottom / 2;
    const radius = Math.max(target.r * 1.23, orbit.ra * 1.10);
    const scale = Math.max(30, Math.min(w / 2 - 20, cy - 23)) / radius;
    const camera = Math.PI * -.65 - S.st[0].a0;
    const cosine = Math.cos(camera), sine = Math.sin(camera);
    const point = ({ x, y }) => [cx + scale * (x * cosine - y * sine), cy - scale * (x * sine + y * cosine)];
    map = { w, h, bottom, cx, cy, scale, point, camera, fontFamily, fontWeight };
    plate.width = canvas.width = Math.round(w * density);
    plate.height = canvas.height = Math.round(h * density);
    plateCtx.setTransform(density, 0, 0, density, 0, 0);
    backdrops[art.terrain](plateCtx, map, palette);
    for (const radius of new Set(S.st.map(({ r }) => r))) {
      if (radius === target.r) continue;
      plateCtx.globalAlpha = .23;
      ring(plateCtx, cx, cy, radius * scale, track, 1.2, [2, 6]);
    }
    plateCtx.globalAlpha = 1;
    core(plateCtx, map, palette, art.terrain, c.R_HAZARD, c.R_CORE);
    ring(plateCtx, cx, cy, target.r * scale, marker, 2, [6, 6]);
    route(plateCtx, map, orbit, orbit.rp < c.R_HAZARD && light ? palette.danger : track, 2.5);
    if (view.forecast && view.forecast.d < c.CAP * 1.25) {
      const arrival = mech.propagate(S.tug, view.forecast.t - S.t, orbit);
      const [x, y] = map.point(arrival);
      ring(plateCtx, x, y, 8, marker, 1.5, [2, 2]);
      circle(plateCtx, x, y, 2.5, marker);
    }
    const burn = /^burn-(pro|retro)-(\d+)$/.exec(hovered);
    if (burn) {
      const preview = mech.elements(mech.burned(S.tug, burn[1], Number(burn[2]) / 1000));
      route(plateCtx, map, preview, preview.rp < c.R_HAZARD && light ? palette.danger : marker, 2, [2, 4]);
    }
  }

  return {
    draw({ S, view, time, motion, effect, hovered, t, locale }) {
      const { width: w, height: h } = canvas.getBoundingClientRect();
      const density = Math.min(devicePixelRatio || 1, 2);
      if (!w || !h) return;
      const bottom = h - legend.offsetHeight;
      if (view !== staticView || hovered !== staticHover || map?.w !== w || map?.h !== h ||
          map?.bottom !== bottom || density !== dpr) {
        prepare(S, view, hovered, w, h, bottom, density);
        staticView = view;
        staticHover = hovered;
        dpr = density;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(plate, 0, 0);
      ctx.setTransform(density, 0, 0, density, 0, 0);
      const small = w < 490;
      const size = small ? .88 : 1.05;
      const age = motion && effect ? time - effect.stamp : Infinity;
      const anim = age >= 0 && age < 500 ? age / 500 : 1;
      let tug = S.tug, elapsed = S.t;
      const pass = effect?.action === 'coast' || effect?.action === 'warp';
      if (anim < 1 && pass && effect.from?.tug && effect.from.leg === S.leg) {
        const delta = (S.t - effect.from.t) * (1 - (1 - anim) ** 2);
        elapsed = effect.from.t + delta;
        tug = mech.propagate(effect.from.tug, delta);
      }
      label(ctx, t('core'), '', map.cx, map.cy - map.scale * c.R_HAZARD * .65 - TYPE_BODY, map, palette, small);
      for (const station of S.st) {
        if (station.id === view.target.id) continue;
        const [x, y] = map.point(mech.stationAt(station, elapsed));
        if (x < 4 || x > w - 4 || y < 4 || y > bottom - 4) continue;
        circle(ctx, x, y, 5.5, track);
        circle(ctx, x, y, 3.2, light ? palette.surface : palette.ink);
      }
      const station = mech.stationAt(view.target, elapsed);
      const [tx, ty] = map.point(station);
      const [sx, sy] = map.point(tug);
      const rhythm = motion ? (1 + Math.sin(time / 490)) / 2 : .5;
      const r = 10 + rhythm * 3;
      ctx.globalAlpha = .24;
      circle(ctx, tx, ty, r + 5, marker);
      ctx.globalAlpha = 1;
      circle(ctx, tx, ty, 4, marker);
      for (const a of [.08, .58, 1.08, 1.58]) ring(ctx, tx, ty, r, marker, 2.1, [], Math.PI * a, Math.PI * (a + .31));
      if (view.cue.key === 'dockable') line(ctx, [[sx, sy], [tx, ty]], marker, 1.8, [2, 3]);
      if (anim < 1 && (effect?.action?.startsWith('burn') || effect?.action === 'dock')) {
        const anchor = effect.action === 'dock' && effect.from ? map.point(effect.from.tug) : [sx, sy];
        ctx.globalAlpha = (1 - anim) * .75;
        ring(ctx, ...anchor, 5 + anim * (effect.action === 'dock' ? 52 : 34), marker, 3);
        ctx.globalAlpha = 1;
      }
      carrier(ctx, art.craft, sx, sy, -Math.atan2(tug.vy, tug.vx) - map.camera, palette, size);
      const close = Math.hypot(sx - tx, sy - ty) < 120;
      const targetAbove = ty > bottom - 60 || (close && ty <= sy);
      const towY = close && !targetAbove ? sy - 38 : sy + 16;
      const targetY = targetAbove ? ty - 54 : ty + 16;
      const availableBowLabel = !close || !targetAbove || Math.abs(ty - sy) > 14 || sy < bottom - 42;
      if (availableBowLabel) label(ctx, t('skiff'), '', sx, towY, map, palette, small);
      label(ctx, locale.stations[view.target.id], t('reticle', { n: Math.round(view.distance) }),
        tx, targetY, map, palette, small);
    },
  };
}
