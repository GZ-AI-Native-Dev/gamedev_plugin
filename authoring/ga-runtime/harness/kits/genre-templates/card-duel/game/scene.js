const roles = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];

function palette() {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(roles.map((role) => [role, css.getPropertyValue('--ga-' + role).trim()]));
}

function path(ctx, points, color, width = 2, fill) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function box(ctx, x, y, w, h, color, line, weight = 2, r = 0) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
}

function spot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function component(ctx, x, y, unit, colors, instrument, join, isBase) {
  const r = unit;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const color = join === 'parallel' ? colors.danger : colors.accent;
  if (instrument === 'wall') {
    path(ctx, [[-23, 7], [-23, -10], [-13, -17], [27, -17], [27, 0], [17, 7]], colors.ink, 1.4, colors.ground);
    box(ctx, -23, -10, 40, 17, colors.surface, colors.ink, 1.5);
    path(ctx, [[17, -10], [27, -17], [27, 0], [17, 7]], colors.ink, 1.5, color);
    for (let n = -20; n < 10; n += 8) path(ctx, [[n, 5], [n + 8, -8]], color, 1.4);
  } else if (instrument === 'spring') {
    box(ctx, -26, -16, 52, 32, isBase ? colors.surface : colors.ground, colors.ink, 3);
    path(ctx, [[-31, 0], [-19, 0], [-13, -9], [-7, 9], [-1, -9], [5, 9], [11, -9], [17, 9], [21, 0], [31, 0]],
      colors.ink, 3);
    path(ctx, [[-23, -11], [-23, 11]], color, 3);
  } else {
    box(ctx, -22, -10, 44, 20, isBase ? colors.surface : colors.ground, colors.ink, 2.4, 3);
    for (const n of [-11, 0, 11]) path(ctx, [[n, -7], [n, 7]], n ? color : colors.ink, 3.5);
  }
  ctx.restore();
}

export function paintGlyph(canvas, instrument, join) {
  const ctx = canvas.getContext('2d');
  const colors = palette();
  ctx.scale(canvas.width / 112, canvas.height / 56);
  const y = join === 'series' ? 28 : 34;
  ctx.lineJoin = 'round';
  if (join === 'parallel') {
    path(ctx, [[15, 34], [15, 11], [97, 11], [97, 34]], colors.ink, 2.8);
  }
  path(ctx, [[5, y], [107, y]], colors.ink, 2.8);
  component(ctx, 56, y, .73, colors, instrument, join, false);
  spot(ctx, 5, y, 3.2, colors.ink);
  spot(ctx, 107, y, 3.2, colors.ink);
}

function shape(parts) {
  let node = { w: 1, h: 1, card: null };
  for (const card of parts) {
    const leaf = { w: 1, h: 1, card };
    node = card.join === 'series'
      ? { w: node.w + 1, h: node.h, join: 'series', bounded: node, leaf }
      : { w: node.w, h: node.h + 1, join: 'parallel', bounded: node, leaf };
  }
  return node;
}

function network(ctx, node, x0, x1, y, row, colors, instrument, unit) {
  if (!node.join) {
    path(ctx, [[x0, y], [x1, y]], colors.ink, 2.2);
    component(ctx, (x0 + x1) / 2, y, unit, colors, instrument, node.card?.join, !node.card);
    return { x: (x0 + x1) / 2, y };
  }
  if (node.join === 'series') {
    const middle = x0 + (x1 - x0) * node.bounded.w / node.w;
    network(ctx, node.bounded, x0, middle, y, row, colors, instrument, unit);
    return network(ctx, node.leaf, middle, x1, y, row, colors, instrument, unit);
  }
  const top = y - node.bounded.h * row;
  const left = x0 + 8;
  const right = x1 - 8;
  path(ctx, [[left, y], [left, top], [right, top], [right, y]], colors.ink, 2.2);
  network(ctx, node.bounded, x0, x1, y, row, colors, instrument, unit);
  spot(ctx, left, y, 4, colors.ink);
  spot(ctx, right, y, 4, colors.ink);
  return network(ctx, node.leaf, left, right, top, row, colors, instrument, unit);
}

function backing(ctx, w, h, colors, instrument, side) {
  ctx.fillStyle = instrument === 'spring' ? colors.ground : instrument === 'wall' ? colors.surface : colors.ground;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = side ? .18 : .23;
  if (instrument === 'spring') {
    for (let x = -4; x < w; x += 10) {
      for (let y = 6; y < h; y += 10) {
        if (x + y * 1.7 < w * .42 || x - y * 2 > w * .58) spot(ctx, x, y, 1.6, colors.ink);
      }
    }
    path(ctx, [[-10, h * .68], [w * .46, -5], [w + 2, -5], [w * .6, h + 5]], null, 0, colors.surface);
  } else {
    ctx.beginPath();
    const spacing = instrument === 'wall' ? 10 : 19;
    for (let x = 0; x < w; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(instrument === 'wall' ? x - h * .82 : x, h);
    }
    if (instrument !== 'wall') {
      for (let y = 0; y < h; y += spacing) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
    }
    ctx.strokeStyle = colors.mid;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
  const margin = Math.min(12, w * .04);
  for (const x of [margin, w - margin]) {
    spot(ctx, x, margin, 2.4, colors.ink);
    spot(ctx, x, h - margin, 2.4, colors.ink);
  }
}

function impact(ctx, end, w, h, colors, instrument, effect, reduced) {
  if (!effect || effect.age < 0 || effect.age > 1120) return;
  const tick = reduced ? .32 : effect.age / 1120;
  if (effect.kind === 'lock') {
    ctx.globalAlpha = (1 - tick) * .45;
    box(ctx, 4, 4, w - 8, h - 8, 'transparent', colors.success, 4);
    ctx.globalAlpha = 1;
    return;
  }
  const { x, y } = end;
  if (tick < .19) {
    const settle = 1 - (1 - tick / .19) ** 3;
    component(ctx, x + (w * .25 - x) * (1 - settle), y + (h - y) * (1 - settle), 1.06, colors, instrument, effect.card.join, false);
  }
  const radius = 8 + 65 * (1 - (1 - tick) ** 2);
  ctx.globalAlpha = (1 - tick) * .8;
  for (let i = 0; i < 9; i++) {
    const angle = i * Math.PI * 2 / 9;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle) * .65;
    path(ctx, [[x + dx * radius, y + dy * radius], [x + dx * (radius + 7), y + dy * (radius + 7)]],
      colors.danger, instrument === 'spring' ? 4 : 2.6);
  }
  ctx.globalAlpha = 1;
}

export function createBenchPainter(canvas, instrument, side) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let w = 0;
  let h = 0;
  let dpr = 0;
  let colors;
  let resize = true;
  let background;
  let lastStill;
  let subject;
  let reaction;
  const observer = new ResizeObserver(() => { resize = true; });
  observer.observe(canvas);
  const draw = ({ time, reduced, parts, effect, reading, target }) => {
    if (resize) {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      dpr = window.devicePixelRatio || 1;
      if (w <= 0 || h <= 0) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      colors = palette();
      background = document.createElement('canvas');
      background.width = canvas.width;
      background.height = canvas.height;
      const bg = background.getContext('2d');
      bg.scale(dpr, dpr);
      backing(bg, w, h, colors, instrument, side);
      resize = false;
      lastStill = null;
    }
    const still = reduced ? parts.map(({ join, value }) => join + value).join() + ':' + (effect?.age <= 1120) : null;
    if (still !== null && still === lastStill) return;
    lastStill = still;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(background, 0, 0);
    ctx.scale(dpr, dpr);
    const layout = shape(parts);
    const margin = Math.min(35, w * .10);
    const anchor = parts.length ? h * .65 : h * .53;
    const unit = Math.min(1.24, (w - margin * 2) / (layout.w * 65), h / 80);
    const row = Math.min(30, (anchor - 13) / Math.max(1, layout.h - 1));
    const y = Math.max(0, anchor);
    const end = network(ctx, layout, margin, w - margin, y, row, colors, instrument, unit);
    for (const x of [margin, w - margin]) {
      spot(ctx, x, y, 7, colors.ink);
      spot(ctx, x, y, 3.5, colors.surface);
    }
    if (!reduced) {
      const x = margin + ((time / (side ? 15 : 12) + side * 25) % Math.max(1, w - margin * 2));
      spot(ctx, x, y, instrument === 'wall' ? 4 : 5, side ? colors.mid : colors.danger);
      spot(ctx, Math.max(margin, x - 12), y, 3, side ? colors.mid : colors.danger);
    }
    impact(ctx, end, w, h, colors, instrument, effect, reduced);
    const meter = mountMeter(ctx, w, h, colors, reading, target, effect, instrument);
    if (!side) {
      const { left, top } = canvas.getBoundingClientRect();
      const { x, y, radius } = meter;
      const root = { x: left + x, y: top + y + radius + 5 };
      const bounds = { x: left + x - radius, y: top + y - radius, width: radius * 2, height: radius * 2 + 5 };
      const face = { ...bounds, height: radius * 2 };
      subject = { id: 'bench-meter', kind: 'actor', layer: canvas, root, bounds, face,
        height: bounds.height, contact: { point: root, surface: root } };
      reaction = { id: subject.id, action: effect?.action ?? '', revision: effect?.revision ?? 0,
        state: effect && effect.age < 900 ? 'measuring' : 'idle' };
    }
  };
  return { draw, subject: () => subject, reaction: () => reaction };
}

function mountMeter(ctx, w, h, colors, reading, target, effect, instrument) {
  const radius = Math.min(20, h * .16, w * .10);
  const x = w * .18;
  const y = radius + 8;
  const ring = effect && effect.age >= 0 && effect.age < 700;
  const line = instrument === 'spring' ? 2.5 : 1.5;
  box(ctx, x - radius - 4, y + radius + 5, (radius + 4) * 2, 4, colors.ink);
  box(ctx, x - radius * .55, y, radius * 1.1, radius + 5, colors.mid, colors.ink, line);
  spot(ctx, x, y, radius, colors.ink);
  spot(ctx, x, y, radius - line, ring ? colors.ground : colors.surface);
  const fraction = Math.min(1, reading / Math.max(target * 2, reading));
  const angle = Math.PI * (1.18 + .72 * fraction);
  path(ctx, [[x, y], [x + Math.cos(angle) * radius * .75, y + Math.sin(angle) * radius * .75]],
    ring ? colors.danger : colors.accent, 2.4);
  spot(ctx, x, y, 2.8, colors.ink);
  return { x, y, radius };
}

export function createHallPainter(canvas, instrument) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let width = 0;
  let height = 0;
  let ratio = 1;
  let colors, backingLayer, rotors;
  let resized = true;
  let wasReduced = false;
  new ResizeObserver(() => { resized = true; }).observe(canvas);

  return (time, reduced) => {
    const redraw = resized;
    if (resized) {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      ratio = devicePixelRatio || 1;
      if (!width || !height) return;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      backingLayer = document.createElement('canvas');
      backingLayer.width = canvas.width;
      backingLayer.height = canvas.height;
      const bg = backingLayer.getContext('2d');
      bg.scale(ratio, ratio);
      colors = palette();
      bg.fillStyle = colors.sky;
      bg.fillRect(0, 0, width, height);
      bg.globalAlpha = .48;
      bg.fillStyle = colors.ground;
      bg.fillRect(0, height * .16, width, height * .70);
      bg.globalAlpha = .23;
      const angle = instrument === 'wall' ? 11 : 22;
      for (let x = 0; x < width + height; x += angle) {
        path(bg, [[x, height * .16], [x - width * .54, height * .86]], colors.mid, instrument === 'spring' ? 2 : 1);
      }
      const extent = Math.min(63, Math.max(28, width * .058));
      rotors = [[.055, .25], [.945, .42], [.055, .66], [.945, .84]].map(([x, y]) =>
        ({ x: width * x, y: height * y, r: extent }));
      bg.globalAlpha = .65;
      for (const { x, y, r } of rotors) {
        spot(bg, x, y, r + 5, colors.mid);
        spot(bg, x, y, r + 2, colors.surface);
        spot(bg, x, y, r, colors.sky);
        path(bg, [[x, 0], [x, height]], colors.mid, 2);
      }
      ctx.drawImage(backingLayer, 0, 0);
      resized = false;
    }
    if (reduced && wasReduced && !redraw) return;
    wasReduced = reduced;
    for (const [index, { x, y, r }] of rotors.entries()) {
      const clipX = Math.max(0, Math.floor((x - r - 4) * ratio));
      const clipY = Math.max(0, Math.floor((y - r - 4) * ratio));
      const clipW = Math.min(canvas.width - clipX, Math.ceil((r * 2 + 8) * ratio));
      const clipH = Math.min(canvas.height - clipY, Math.ceil((r * 2 + 8) * ratio));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backingLayer, clipX, clipY, clipW, clipH, clipX, clipY, clipW, clipH);
      ctx.scale(ratio, ratio);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(index * 1.18 + (index % 2 ? 1 : -1) * (reduced ? 0 : time / 1800));
      ctx.globalAlpha = .75;
      for (let i = 0; i < 3; i++) {
        ctx.rotate(Math.PI * 2 / 3);
        path(ctx, [[0, 0], [r * .44, -r * .30], [r * .84, -r * .08], [r * .68, r * .37]],
          null, 0, colors.mid);
      }
      ctx.globalAlpha = 1;
      spot(ctx, 0, 0, 5, colors.ink);
      ctx.restore();
    }
  };
}

export function paintCertificate(canvas, status) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const colors = palette();
  const ink = status === 'won' ? colors.success : status === 'lost' ? colors.danger : colors.accent;
  const x = width / 2;
  const y = 44;
  ctx.globalAlpha = .45;
  box(ctx, 9, 9, width - 18, height - 18, 'transparent', ink, 1);
  spot(ctx, x, y, 26, ink);
  spot(ctx, x, y, 22, colors.surface);
  ctx.globalAlpha = 1;
  if (status === 'won') {
    path(ctx, [[x - 10, y], [x - 2, y + 8], [x + 10, y - 9]], ink, 3);
  } else {
    path(ctx, [[x - 8, y], [x + 8, y]], ink, 3);
    if (status === 'draw') path(ctx, [[x - 8, y + 5], [x + 8, y + 5]], ink, 3);
  }
}
