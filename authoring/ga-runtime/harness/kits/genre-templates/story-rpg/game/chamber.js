import { line, oval, poly, rect, seeded, sparks } from './draw.js';

const tau = Math.PI * 2;
const mix = (a, b, balance) => {
  const rgb = [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - balance) +
    parseInt(b.slice(i, i + 2), 16) * balance).toString(16).padStart(2, '0'));
  return '#' + rgb.join('');
};

export function positions({ w, h, phone }) {
  const x = w / 2;
  const table = h * (phone ? .555 : .55);
  const stage = Math.min(w * .47, h * .66);
  const face = Math.min(stage * .43, h * .29);
  const castXs = phone ? [.17, .36, .55, .79, .88].map((col) => w * col) :
    [-.72, -.48, -.22, .27, .69].map((col) => x + stage * col);
  return { x, table, stage, face, castXs, floor: table + .47 * face,
    heading: phone ? Math.max(143, h * .248) : h * .245,
    control: h * (phone ? .76 : .81) };
}

let cached;
function background(c, { w, h, dpr, phone }, pos, p, art, round) {
  const signature = [w, h, dpr, p.pack, round].join(':');
  if (cached?.signature !== signature) {
    const layer = document.createElement('canvas');
    layer.width = Math.round(w * dpr);
    layer.height = Math.round(h * dpr);
    const bg = layer.getContext('2d');
    bg.scale(dpr, dpr);
    const { x, stage, floor, table } = pos;
    const wall = mix(p.night, p.mid, art === 'ward' ? .42 : .25);
    const frameEdge = phone ? 7 : Math.max(24, w * .027);
    rect(bg, 0, 0, w, h, p.sky);
    rect(bg, frameEdge, h * .207, w - 2 * frameEdge, h * .505, p.ink);
    rect(bg, frameEdge + 3, h * .207 + 4, w - 2 * frameEdge - 6, h * .494, wall);

    if (art === 'ward') windows(bg, w, h, pos, p, wall, phone);
    else if (art === 'archive') shelves(bg, w, h, pos, p, phone);
    else observatory(bg, w, h, pos, p);

    const tile = mix(p.ground, p.ink, art === 'ward' ? .18 : .02);
    poly(bg, [[frameEdge + 3, floor - h * .04], [w - frameEdge - 3, floor - h * .04],
      [w - frameEdge - 3, h * .706], [frameEdge + 3, h * .706]], tile);
    for (let i = -7; i <= 7; i++) {
      line(bg, [[x + i * w * .054, floor - h * .04], [x + i * w * .115, h * .706]], p.ink + '45', 1);
    }
    for (let i = 1; i < 4; i++) {
      const y = floor - h * .04 + (h * .746 - floor) * (i / 4) ** 1.7;
      line(bg, [[frameEdge + 2, y], [w - frameEdge - 2, y]], p.ink + '54');
    }
    const rug = art === 'ward' ? p.accent : art === 'archive' ? p.mid : p.success;
    const rim = .65 * stage, base = .76 * stage, end = h * .706;
    poly(bg, [[x - rim, table + .01 * h], [x + rim, table + .01 * h], [x + base, end], [x - base, end]], rug, p.ink, 2);
    line(bg, [[x - rim + 13, table + .03 * h], [x - base + 12, end]], p.surface + '99', 1.5);
    line(bg, [[x + rim - 13, table + .03 * h], [x + base - 12, end]], p.surface + '99', 1.5);

    line(bg, [[frameEdge, h * .709], [w - frameEdge, h * .709]], p.ink, art === 'archive' ? 4 : 2);
    const footerRule = h * (phone ? .98 : .961);
    line(bg, [[frameEdge, footerRule], [w - frameEdge, footerRule]], p.ink + '60');
    // Grain and halftone are fixed in world coordinates so reduced-motion frames stay stable.
    if (art === 'ward' || art === 'archive') {
      const count = art === 'ward' ? 980 : 640;
      for (let i = 0; i < count; i++) {
        const px = seeded(i + 19) * w;
        const py = seeded(i + 710) * h;
        if (art === 'archive' && px + py * 1.8 < w * .82) continue;
        bg.fillStyle = p.ink + (art === 'ward' ? '26' : '34');
        bg.fillRect(px, py, art === 'ward' ? 1 + seeded(i) * 3 : 2, 1.2);
      }
    }
    cached = { signature, layer };
  }
  c.drawImage(cached.layer, 0, 0, w, h);
}

function windows(c, w, h, { table }, p, wall, phone) {
  const panes = phone ? 3 : 5;
  const width = w / (panes * 1.33);
  const top = h * .24;
  const bottom = table - h * .077;
  for (let i = 0; i < panes; i++) {
    const x = w * (i + .5) / panes;
    const light = mix(p.surface, p.mid, .15 + i % 2 * .11);
    c.save();
    c.beginPath();
    c.ellipse(x, top + width * .53, width * .5, width * .38, 0, Math.PI, tau);
    c.lineTo(x + width * .5, bottom);
    c.lineTo(x - width * .5, bottom);
    c.closePath();
    c.clip();
    rect(c, x - width, top - width, width * 2, bottom - top + width, light);
    for (let j = 0; j < 7; j++) {
      const stem = x - .53 * width + j * width * .18;
      const y = bottom - (.05 + .13 * seeded(7 * i + j)) * h;
      line(c, [[stem, bottom], [stem + width * .063, y]], p.mid, 2);
      line(c, [[stem + width * .03, y + 20], [stem - width * .09, y + 2]], p.mid, 1.5);
    }
    for (let j = -1; j <= 1; j++) {
      line(c, [[x + j * width / 3, top], [x + j * width / 3, bottom]], wall, 3);
    }
    c.restore();
    line(c, [[x - width * .58, bottom], [x + width * .58, bottom]], p.ink, 5);
  }
  line(c, [[0, bottom + 9], [w, bottom + 9]], p.ink, 3);
}

function shelves(c, w, h, { table }, p, phone) {
  const margin = w * .065;
  for (let k = 0; k < 4; k++) {
    const y = h * (.256 + k * .053);
    line(c, [[margin, y + 10], [w - margin, y + (k % 2 ? -1 : 13)]], p.surface, 2);
    const reels = phone ? 12 : 28;
    for (let i = 0; i < reels; i++) {
      const px = margin * 1.3 + (w - margin * 2.6) * i / (reels - 1);
      const high = 12 + 20 * seeded(i * 5 + k);
      const color = [p.ground, p.mid, p.sky, p.night][Math.floor(seeded(i + 200 * k) * 4)];
      rect(c, px - (phone ? 5 : 10), y + 7 - high, phone ? 10 : 20, high, color, 2);
      line(c, [[px, y - high + 12], [px, y - high + 18]], p.ink, 2);
    }
  }
  const s = w * .125;
  poly(c, [[0, h * .21], [s, h * .21], [s * .72, table * 1.11], [0, table * 1.21]], p.ink);
  poly(c, [[w, h * .21], [w - s * .78, h * .21], [w - s * .62, table * 1.13], [w, table * 1.25]], p.ink);
}

function observatory(c, w, h, { x, table, stage }, p) {
  const y = h * .337;
  const radius = stage * .39;
  rect(c, w * .031, h * .218, w * .938, h * .32, p.mid);
  const points = Array.from({ length: 14 }, (_, i) => [w * i / 13, table * (.72 + seeded(i + 84) * .19)]);
  poly(c, [[0, table], ...points, [w, table]], p.success);
  poly(c, [[0, table], [w * .14, table * .87], [w * .26, table * .96], [w * .49, table * .79],
    [w * .76, table * .93], [w, table * .78], [w, table]], p.ground);
  oval(c, x, y, radius, radius * .50, p.surface);
  oval(c, x, y, radius * .92, radius * .44, p.sky);
  line(c, [[x - radius, y - radius * .08], [x + radius, y - radius * .08]], p.mid, 3);
  line(c, [[x, y - radius * .49], [x, y + radius * .47]], p.mid, 2);
  for (const side of [-1, 1]) {
    line(c, [[x + side * radius * .71, y - radius * .355], [x + side * radius * .71, y + radius * .37]], p.mid, 2);
  }
}

function lantern(c, x, y, size, p, time, i) {
  const bob = Math.sin(time * 2.6 + i) * size * .12;
  const brightness = (Math.cos(time * 3 + i) + 1) * .5;
  line(c, [[x, y - size * 4], [x + bob, y - size * 1.2]], p.ink, 2);
  oval(c, x + bob, y, size * (1.6 + brightness * .3), size * 1.54, p.surface + '39');
  rect(c, x + bob - size * .58, y - size * .8, size * 1.16, size * 1.6, p.ink, size * .21);
  rect(c, x + bob - size * .43, y - size * .57, size * .86, size * 1.12, p.surface, size * .13);
  line(c, [[x + bob, y - size * .65], [x + bob, y + size * .66]], p.ground, 2);
}

function hangingStandards(c, { w, h, phone }, p, art, time, round) {
  const poles = phone ? [.12, .29, .71, .88] : [.116, .287, .713, .884];
  const top = h * .211;
  const width = Math.min(w * .056, h * .102);
  const height = h * .107;
  const coat = art === 'ward' ? p.accent : art === 'archive' ? p.mid : p.success;
  for (const [i, fraction] of poles.entries()) {
    const x = w * fraction;
    const lean = Math.sin(time * 2.45 + i * 1.67 + round * .4) * width * .25;
    const lift = Math.cos(time * 2.69 + i * 1.94) * height * .105;
    const left = x - width * .5;
    const right = x + width * .5;
    const foot = top + height;
    poly(c, [[left, top], [right, top], [right + lean, foot + lift],
      [x + lean, foot - height * .22 + lift], [left + lean, foot + lift * .5]], coat, p.ink, 2);
    line(c, [[left - 3, top + 3], [right + 3, top + 3]], p.surface, 2);
    const markX = x + lean * .58;
    const markY = top + height * .52 + lift * .48;
    if (art === 'archive') {
      for (const j of [-1, 0, 1]) rect(c, markX - width * .19, markY + j * height * .15,
        width * .38, Math.max(2, height * .058), p.surface);
    } else {
      const r = width * .218;
      poly(c, [[markX, markY - r], [markX + r, markY], [markX, markY + r], [markX - r, markY]], p.surface);
    }
  }
}

function glyph(c, type, x, y, s, color) {
  const weight = Math.max(1, s * .13);
  if (type === 0) {
    line(c, [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s], [x - s, y - s]], color, weight);
    for (const i of [-1, 0, 1]) line(c, [[x - s * .5, y + i * s * .47], [x + s * .35, y + i * s * .47]], color, weight);
  } else if (type === 1) {
    poly(c, [[x, y - s * 1.2], [x + s, y - s * .52], [x + s * .68, y + s * .46], [x, y + s * 1.15],
      [x - s * .68, y + s * .46], [x - s, y - s * .52]], null, color, weight);
    line(c, [[x - s * .53, y], [x, y + s * .49], [x + s * .55, y - s * .5]], color, weight);
  } else {
    line(c, [[x - s, y - s * .66], [x + s, y - s * .66], [x + s * .45, y - s * 1.08]], color, weight);
    line(c, [[x + s, y + s * .62], [x - s, y + s * .62], [x - s * .46, y + s * 1.07]], color, weight);
  }
}

function character(c, x, y, size, p, i, facing, time, drive, art, active) {
  const breathe = Math.sin(time * 2.4 + i * 2.1) * 2.6;
  const coat = [p.accent, p.success, p.mid, p.night, p.ground][i];
  oval(c, x, y, size * .24, size * .043, p.ink + '75');
  c.save();
  c.translate(x, y);
  c.scale(facing * size / 130, size / 130);
  const lean = drive * 12 + breathe * .65;
  c.transform(1, 0, -lean * .009, 1, 0, 0);
  line(c, [[-9, -53], [-13, -9], [-18, -3]], p.ink, 9);
  line(c, [[13, -53], [12, -9], [19, -3]], p.ink, 9);
  const trim = art === 'archive' ? 3 : 1.8;
  const cape = i === 1 || i === 3;
  poly(c, [[-14, -99 + breathe], [14, -99 + breathe], [24, -76], [cape ? 33 : 19, -31],
    [-15, -29], [-26, -40], [-24, -76]], coat, p.ink, trim);
  poly(c, [[-14, -98 + breathe], [4, -79], [-3, -57], [-17, -78]], mix(coat, p.surface, .21), p.ink, 1.4);
  line(c, [[-7, -73], [4, -55], [15, -62]], p.surface + 'a8', 1.5);
  line(c, [[12, -39], [19, -41]], p.ink, 1.7);
  line(c, [[8, -84], [20, -62 - drive * 18], [34 + drive * 7, -64 - drive * 22]],
    p.ink, 12);
  line(c, [[8, -84], [20, -62 - drive * 18], [34 + drive * 7, -64 - drive * 22]],
    coat, 8);
  oval(c, 35 + drive * 7, -65 - drive * 22, 5, 4.4, p.surface);
  oval(c, 1, -111 + breathe, 15, 18, p.ink);
  poly(c, [[-5, -123 + breathe], [10, -123 + breathe], [15, -115 + breathe], [18, -111 + breathe],
    [13, -108 + breathe], [11, -99 + breathe], [1, -97 + breathe], [-8, -103 + breathe]],
    p.surface, p.ink, trim / 2);
  oval(c, 10, -114 + breathe, 1.8, 1.8, p.ink);
  line(c, [[7, -118 + breathe], [13, -117 + breathe]], p.ink, active ? 2.4 : 1.3);
  if (i === 0 || i === 4) {
    poly(c, [[-19, -121 + breathe], [-7, -134 + breathe], [11, -131 + breathe], [16, -121 + breathe],
      [30, -118 + breathe], [-20, -116 + breathe]], coat, p.ink, trim);
  } else if (i === 1) {
    line(c, [[-14, -107 + breathe], [-20, -122 + breathe], [-7, -133 + breathe],
      [7, -128 + breathe], [18, -121 + breathe]], p.ink, 6);
    rect(c, 4, -118 + breathe, 13, 5.5, p.mid, 2);
  } else if (i === 2) {
    oval(c, -11, -126 + breathe, 8, 10, p.ink);
    line(c, [[-12, -118 + breathe], [0, -126 + breathe], [12, -123 + breathe]], p.ink, 5);
    line(c, [[-14, -97], [-5, -91], [2, -98]], p.accent, 6);
  } else {
    poly(c, [[-15, -120 + breathe], [-10, -134 + breathe], [13, -135 + breathe], [16, -122 + breathe], [24, -119 + breathe]],
      p.ground, p.ink, trim);
  }
  if (i < 3) glyph(c, i, 2, -47, 6, p.surface);
  c.restore();
  const head = { x: x + facing * lean * size * .009, y: y - size - 3 + breathe * size / 130 };
  const foot = { x: x - facing * 18 * size / 130, y: y - 3 * size / 130 };
  return { id: 'actor-' + i, player: i < 3, ...head, height: size, root: { x, y },
    contact: { point: foot, surface: { x: foot.x, y } }, pose: drive > .1 ? 'respond' : 'listen' };
}

function lectern(c, pos, p, art, open, time, won) {
  const { x, table: y, stage, face } = pos;
  const s = stage * .28;
  const height = face * .54;
  const front = mix(p.ground, p.night, art === 'ward' ? .23 : .08);
  oval(c, x, y + height * 1.14, s * 1.28, height * .16, p.ink + '56');
  poly(c, [[x - s, y], [x + s, y], [x + s * .72, y + height], [x - s * .72, y + height]], front, p.ink, 3);
  for (let i = -3; i <= 3; i++) {
    line(c, [[x + i * s / 5, y + height * .2], [x + i * s / 6, y + height * .89]], p.ink + '55');
  }
  poly(c, [[x - s * 1.15, y + 6], [x - s * .86, y - height * .58], [x + s * .88, y - height * .58],
    [x + s * 1.15, y + 6]], p.ink);
  poly(c, [[x - s * 1.03, y], [x - s * .79, y - height * .49], [x + s * .79, y - height * .49],
    [x + s * 1.03, y]], p.mid);
  const cy = y - height * .39;
  const paper = won ? p.onAccent ?? p.surface : p.surface;
  if (art === 'archive') {
    for (const side of [-1, 1]) {
      const px = x + side * s * .35;
      const r = s * (open ? .36 : .24);
      oval(c, px, cy, r, r * .54, p.surface);
      oval(c, px, cy, r * .83, r * .45, p.ink);
      for (let i = 0; i < 5; i++) {
        const a = time * (open ? 2.1 : .55) + i * tau / 5;
        oval(c, px + Math.cos(a) * r * .52, cy + Math.sin(a) * r * .28, r * .15, r * .08, p.ground);
      }
      oval(c, px, cy, r * .15, r * .09, p.sky);
    }
    line(c, [[x - s * .55, cy + .13 * s], [x, cy + .21 * s], [x + s * .46, cy + .13 * s]], p.ground, 3);
  } else if (art === 'dome') {
    poly(c, [[x - s * .7, cy + .21 * s], [x - s * .5, cy - .17 * s], [x + s * .5, cy - .21 * s],
      [x + s * .7, cy + .17 * s]], p.surface, p.ink, 1.5);
    const radius = s * (open ? .38 : .23);
    oval(c, x, cy, radius, radius * .43, p.mid);
    line(c, [[x, cy], [x + Math.cos(time) * radius, cy + Math.sin(time) * radius * .43]], p.night, 2);
    oval(c, x, cy, radius * .11, radius * .08, p.surface);
  } else {
    const spread = (open ? .69 : .39) * s;
    poly(c, [[x - spread, cy - height * .21], [x - spread * .87, cy + height * .34],
      [x + spread, cy + height * .31], [x + spread * .82, cy - height * .19]], paper, p.ink, 1.7);
    for (let i = 0; i < 4; i++) {
      line(c, [[x - spread * .61, cy - height * .12 + i * height * .087],
        [x + spread * (i === 3 ? .06 : .51), cy - height * .11 + i * height * .087]], p.night + 'a0', 1.4);
    }
    oval(c, x + spread * .44, cy + height * .24, 4 + s * .08, 2.5 + s * .048, p.accent);
  }
}

function voteRail(c, pos, p, S, open) {
  if (!open) return;
  const { x, table, stage, face } = pos;
  const pitch = Math.min(stage * .087, stage * 1.73 / S.seatCount);
  const start = x - (S.seatCount - 1) * pitch / 2;
  const y = table + face * .75;
  rect(c, start - pitch * .72, y - pitch * .59, pitch * (S.seatCount + .44), pitch * 1.18, p.ink, pitch * .4);
  for (let i = 0; i < S.seatCount; i++) {
    const px = start + i * pitch;
    const kind = i < S.yes ? 1 : i < S.yes + S.no ? -1 : i < S.present ? 0 : 2;
    const color = { 1: p.success, '-1': p.danger, 0: p.surface, 2: p.night }[kind];
    if (kind === 2) {
      oval(c, px, y, pitch * .25, pitch * .25, p.ground);
      oval(c, px, y, pitch * .17, pitch * .17, color);
    } else {
      oval(c, px, y, pitch * .31, pitch * .31, color);
      if (kind) {
        line(c, [[px - pitch * .13, y], [px + pitch * .13, y]], p.onAccent ?? p.surface, Math.max(1, pitch * .085));
        if (kind === 1) line(c, [[px, y - pitch * .13], [px, y + pitch * .13]], p.onAccent ?? p.surface, Math.max(1, pitch * .085));
      }
    }
  }
}

function consequence(c, pos, p, S, age, effect, motion) {
  if (!effect) return;
  const { stage, table, x, face, castXs } = pos;
  const score = { evidence: 0, assure: 1, bargain: 2, witness: 3, escort: 4 };
  const source = castXs[score[effect.id]] ?? x;
  const root = effect.id === 'recall' ? castXs[4] : source;
  const y = table - face * .47;
  const rgb = effect.good ? p.surface : mix(p.surface, p.danger, .25);
  if (!motion) {
    line(c, [[root - 14, y + 8], [root, y - 16], [root + 14, y + 8]], rgb, 3);
    return;
  }
  if (age < 0 || age > 1120) return;
  const t = age / 1120;
  const wave = 1 - (1 - t) ** 2;
  const dest = (x - root) * Math.min(1, wave * 1.8);
  const cx = root + dest;
  const cy = y - Math.sin(t * Math.PI) * face * .42;
  c.save();
  c.globalAlpha = (1 - t) ** .7;
  for (let i = 0; i < 3; i++) {
    const radius = 6 + stage * (.11 + i * .058) * wave;
    c.beginPath();
    c.ellipse(cx, cy, radius, radius * .58, 0, 0, tau);
    c.strokeStyle = rgb;
    c.lineWidth = 2 + i * .55;
    c.stroke();
  }
  sparks(c, cx, cy, age, rgb, Math.max(.5, stage / 520));
  c.restore();
}

export function drawChamber(c, { S, p, layout, time, motion, age, status, effect }, art) {
  const pos = positions(layout);
  const { x, table, face, castXs, floor } = pos;
  const { w, h, phone } = layout;
  background(c, layout, pos, p, art, S.round);
  hangingStandards(c, layout, p, art, time, S.round);
  const count = phone ? 3 : 5;
  for (let i = 0; i < count; i++) {
    const lx = w * (i + .5) / count;
    const ly = h * .286;
    lantern(c, lx, ly, (phone ? 7 : 12) + (status === 'won' ? 3 : 0), p, time, i);
  }
  const answers = { evidence: 0, assure: 1, bargain: 2, witness: 3, escort: 4, recall: 4, read: 0, vote: 3, wait: 3 };
  const drive = motion && age >= 0 && age < 920 ? Math.sin(age / 920 * Math.PI) : 0;
  const actors = [];
  for (let i = 0; i < 5; i++) {
    const away = i === 4 && S.round === 2 && S.present < S.quorum;
    const who = castXs[i] + (away ? w * .025 : 0);
    const base = floor + face * (i === 0 || i === 4 ? .04 : i === 2 ? -.045 : -.105);
    const shown = character(c, who, base, face * ([.94, 1, .89, 1.11, .84][i]),
      p, i, i < 3 ? 1 : -1, time, answers[effect?.id] === i ? drive : 0, art,
      S.mode === 'debate' && i === 3);
    actors.push({ ...shown, visible: true, action: answers[effect?.id] === i && drive > .1 ? effect.id : '' });
  }
  lectern(c, pos, p, art, S.mode !== 'read', time, status === 'won');
  voteRail(c, pos, p, S, S.mode !== 'read' && S.mode !== 'pledge');
  consequence(c, pos, p, S, age, effect, motion);
  if (status !== 'playing') {
    const halo = phone ? face * 1.28 : face * 1.6;
    c.save();
    c.globalAlpha = .54 + (motion ? Math.sin(time * 2.5) * .06 : 0);
    const glow = c.createRadialGradient(x, table, 5, x, table, halo);
    glow.addColorStop(0, status === 'won' ? p.surface : p.danger);
    glow.addColorStop(1, (status === 'won' ? p.surface : p.danger) + '00');
    rect(c, x - halo, table - halo, halo * 2, halo * 2, glow);
    c.restore();
  }
  return actors;
}
