import { oval, rect, line, poly, seeded } from './draw.js';

const colors = [
  ['#f5d7a8', '#4e463a', '#8c4735', '#acbd9d'],
  ['#fff28d', '#322351', '#ad415e', '#61ada2'],
  ['#f8d49a', '#512b51', '#b66164', '#73ad80'],
];
const looks = ['press', 'radio', 'cinema'];
let background, backgroundKey, pixels;

export function composition(w, h) {
  const phone = w < 680;
  const short = h < 620;
  const near = phone ? .22 : .27;
  const foot = h * (short ? .63 : phone ? .58 : .63);
  const size = Math.min(w * (phone ? .36 : .19), h * (short ? .24 : .34), 226);
  return { w, h, phone, short, foot, size, x: [w * near, w * (1 - near)],
    machine: [w / 2, foot - size * .19],
    docket: [w * (phone ? .235 : .29), w * (phone ? .765 : .71)],
    actionY: h * (short ? .76 : .76), speechY: foot - size * 1.08 };
}

function lantern(c, x, y, scale, p, oscillation) {
  c.save();
  c.translate(x, y);
  c.rotate(oscillation);
  c.scale(scale, scale);
  line(c, [[0, -24], [0, 0]], p.ink, 2);
  oval(c, 0, 10, 13, 11, p.accent);
  line(c, [[-4, 0], [-5, 19], [4, 19], [5, 0]], p.surface, 1.2);
  rect(c, -7, 20, 14, 3, p.ink);
  line(c, [[0, 22], [0, 29]], p.accent, 2);
  c.restore();
}

function windowScene(c, g, p, art) {
  const { w, h, phone } = g;
  const wide = w * (phone ? .76 : .52), top = h * .25;
  const left = (w - wide) / 2, depth = h * .30;
  rect(c, left - 10, top - 10, wide + 20, depth + 22, p.ink, art === 'press' ? 120 : 2);
  c.save();
  c.beginPath();
  c.roundRect(left, top, wide, depth, art === 'press' ? [wide * .2, wide * .2, 0, 0] : 0);
  c.clip();
  rect(c, left, top, wide, depth, p.mid);
  oval(c, w * .5, top + depth * .27, depth * .14, depth * .14, p.surface);
  for (let i = 0; i < 10; i++) {
    const x = left + (i - .55) * wide / 9;
    const roof = depth * (.44 + seeded(i + 22) * .33);
    const span = wide * .124;
    const wall = i % 2 ? p.night : p.ink;
    if (art === 'radio') {
      rect(c, x, top + roof, span, depth, wall);
      line(c, [[x + span * .6, top + roof], [x + span * .6, top + roof - depth * .17]], p.night, 2);
    } else {
      poly(c, [[x, top + roof], [x + span * .51, top + roof - depth * .13], [x + span, top + roof],
        [x + span, top + depth], [x, top + depth]], wall);
    }
    for (let j = 0; j < 3; j++) {
      rect(c, x + span * (.18 + j * .24), top + roof + depth * .16, span * .10, depth * .055, p.surface);
    }
  }
  if (art === 'press') {
    for (const k of [-1, 0, 1]) {
      const px = w / 2 + wide * .25 * k;
      lantern(c, px, top + depth * .42 + k * 5, 1.12, 0);
    }
  }
  if (art === 'cinema') {
    for (let i = 0; i < 12; i++) {
      const x = left + i * wide / 11;
      const y = top + depth * (.16 + .20 * Math.sin(i / 11 * Math.PI));
      rect(c, x - 3, y, 6, 7, p.surface);
    }
  }
  c.restore();
  line(c, [[left - 14, top + depth], [left + wide + 14, top + depth]], p.ink, 7);
  line(c, [[w / 2, top + depth], [w / 2, top + 4]], p.ink, 4);
}

function fixtures(c, g, p, art) {
  const { w, h, phone } = g;
  const left = w * (phone ? .035 : .095);
  const right = w - left;
  const top = h * .365;
  const unit = Math.min(w / 1050, 1.3);
  for (const [x, facing] of [[left, 1], [right, -1]]) {
    c.save();
    c.translate(x, top);
    c.scale(unit * facing, unit);
    if (art === 'press') {
      rect(c, -46, -66, 88, 132, p.night, 3);
      rect(c, -42, -61, 80, 123, p.ground, 2);
      rect(c, -34, -55, 64, 55, p.surface);
      poly(c, [[-30, -15], [-13, -38], [-3, -26], [12, -42], [25, -19], [25, -9], [-30, -9]], p.mid, p.night, 1);
      oval(c, 17, -44, 4, 4, p.accent);
      for (let i = 0; i < 7; i++) line(c, [[-32, 9 + i * 6], [24 - i % 3 * 4, 8 + i * 6]], p.ink, 1.1);
      line(c, [[-58, 72], [47, 72]], p.ink, 7);
      for (let i = 0; i < 4; i++) {
        rect(c, -45 + i * 19, 43 - (i % 2) * 5, 15, 26 + (i % 2) * 5, i % 2 ? p.ink : p.accent, 1);
      }
    } else if (art === 'radio') {
      rect(c, -44, -65, 88, 136, p.ink, 3);
      rect(c, -37, -59, 74, 124, p.ground, 2);
      oval(c, 0, -25, 28, 28, p.night);
      oval(c, 0, -25, 20, 20, p.mid);
      oval(c, 0, -25, 8, 8, p.ink);
      oval(c, 0, 35, 18, 18, p.night);
      oval(c, 0, 35, 9, 9, p.mid);
    } else {
      rect(c, -47, -65, 94, 132, p.ink);
      rect(c, -42, -61, 84, 126, p.ground);
      for (let i = 0; i < 7; i++) {
        rect(c, -41, -46 + i * 16, 82, 9, i % 2 ? p.mid : p.night);
        rect(c, -22 + i % 3 * 7, -44 + i * 16, 38, 3, p.surface);
      }
    }
    c.restore();
  }
  if (phone) return;
  const shelf = h * .543;
  for (const [x, dir] of [[w * .116, 1], [w * .884, -1]]) {
    rect(c, x - w * .082, shelf, w * .164, 9, p.night, 1);
    for (let i = 0; i < 3; i++) {
      const span = w * (.069 - i * .005);
      const px = x - span * .5 + dir * (i - 1) * 10;
      rect(c, px, shelf - 12 - i * 11, span, 11, i % 2 ? p.accent : p.ink, 1);
      rect(c, px + 5, shelf - 9 - i * 11, span * .70, 4, p.surface, 1);
    }
  }
}

function deskWork(c, g, p, art) {
  const { w, h, foot } = g;
  for (const [x, side] of [[w * .17, -1], [w * .83, 1]]) {
    const y = foot + 9;
    const s = g.phone ? .52 : 1.08;
    c.save();
    c.translate(x, y);
    c.scale(s * side, s);
    poly(c, [[-34, 12], [29, 12], [43, 27], [-23, 27]], p.ink + '82');
    if (art === 'press') {
      for (let i = 3; i >= 0; i--) {
        poly(c, [[-36 + i * 2, i * 3], [20 + i * 2, -5 + i * 3], [35 + i * 2, 15 + i * 3], [-25 + i * 2, 20 + i * 3]], p.surface, p.ink);
      }
      line(c, [[-29, 5], [13, 1], [20, 9], [-25, 13]], p.accent, 1.2);
      rect(c, 38, -6, 22, 20, p.ink, 5);
      oval(c, 49, -6, 11, 5, p.accent);
    } else if (art === 'radio') {
      rect(c, -33, -9, 64, 24, p.ink, 2);
      rect(c, -27, -4, 51, 13, p.ground, 1);
      for (let i = 0; i < 5; i++) oval(c, -21 + i * 9, 2, 2.8, 2.8, i % 2 ? p.surface : p.accent);
      line(c, [[34, 5], [48, 6], [51, 22], [71, 23]], p.ink, 3);
    } else {
      rect(c, -30, -7, 62, 24, p.ink);
      rect(c, -26, -3, 54, 16, p.mid);
      for (let i = 0; i < 3; i++) rect(c, -20 + i * 15, 2, 9, 4, p.surface);
    }
    c.restore();
  }

  // Cut-in ribs and worn corners break the large plane of the workbench.
  for (let i = 0; i < (g.phone ? 4 : 9); i++) {
    const x = w * (.11 + i * (g.phone ? .25 : .098));
    line(c, [[x, h * .818], [x + (w / 2 - x) * .026, h * .951]], p.ink + '38', 1.3);
  }
  line(c, [[w * .08, h * .95], [w * .92, h * .95]], p.ink + '5a', 2.5);
}

function room(c, g, p, art) {
  const { w, h, foot } = g;
  const dark = art === 'cinema';
  rect(c, 0, 0, w, h, dark ? p.night : p.sky);
  rect(c, 0, 0, w, h * .204, p.surface);
  rect(c, 0, h * .204, w, h * .014, p.ink);
  rect(c, 0, h * .218, w, h * .010, p.accent);
  rect(c, 0, h * .49, w, h * .25, art === 'radio' ? p.mid : p.ground);
  rect(c, 0, foot, w, h - foot, p.night);
  for (let i = 0; i < 15; i++) {
    const x = w * i / 14;
    line(c, [[w * .5 + (x - w * .5) * .4, foot], [x, h]], p.ink, 1);
  }
  if (art === 'press') {
    for (let i = 0; i < 94; i++) {
      const x = w * seeded(i + 100), y = h * (.23 + seeded(i + 220) * .38);
      line(c, [[x, y], [x + 12 + seeded(i) * 25, y - 3]], p.ink + '27', 1);
    }
  } else if (art === 'radio') {
    for (let row = 0; row < 24; row++) {
      for (let col = 0; col < 31; col++) {
        const x = (col + (row % 2) * .5) / 31 * w, y = (.242 + row * .012) * h;
        if (x < w * .255 || x > w * .75) oval(c, x, y, 1.1 + row * .075, 1.1 + row * .075, p.ink + '77');
      }
    }
    poly(c, [[0, h * .422], [w * .5, h * .46], [w, h * .382], [w, h * .501], [w * .51, h * .557], [0, h * .49]], p.ink);
  } else {
    for (let i = 0; i < 52; i++) {
      const x = w * seeded(i + 13), y = h * (.24 + seeded(i + 222) * .42);
      rect(c, Math.round(x / 4) * 4, Math.round(y / 4) * 4, 16, 4, p.mid);
    }
  }
  windowScene(c, g, p, art);
  fixtures(c, g, p, art);
  const lip = foot + h * .044;
  poly(c, [[w * .18, foot - h * .04], [w * .82, foot - h * .04], [w * .98, lip], [w * .02, lip]], p.ground, p.ink, 4);
  poly(c, [[w * .025, lip], [w * .975, lip], [w * .93, h * .98], [w * .07, h * .98]], p.mid, p.ink, 4);
  poly(c, [[w * .025, lip], [w * .975, lip], [w * .968, lip + 17], [w * .032, lip + 17]], p.ink);
  line(c, [[w * .07, h * .91], [w * .93, h * .91]], p.ink, 2);
  deskWork(c, g, p, art);
  if (art === 'press') {
    for (let i = 0; i < 1400; i++) {
      const y = h * (.23 + seeded(i + 1200) * .75);
      rect(c, w * seeded(i + 300), y, 1.2 + seeded(i + 2400) * 2, 1, p.ink + '25');
    }
  }
  for (const x of g.docket) {
    const y = g.actionY - 5;
    const span = w * (g.phone ? .21 : .142);
    poly(c, [[x - span, y - 28], [x + span, y - 28], [x + span * .86, y + 32],
      [x - span * .86, y + 32]], p.ink);
    poly(c, [[x - span + 4, y - 31], [x + span - 4, y - 31], [x + span * .87 - 3, y + 24],
      [x - span * .87 + 3, y + 24]], p.ground, p.night, 1);
    rect(c, x - 14, y - 41, 28, 13, p.ink, 2);
    rect(c, x - 10, y - 39, 20, 4, p.surface, 1);
  }
}

function streetLife(c, g, p, time, art) {
  const span = g.w * (g.phone ? .76 : .52);
  const left = (g.w - span) / 2;
  const tail = g.h * .547;
  const height = Math.min(g.h * .080, span * .155);
  c.save();
  c.beginPath();
  c.rect(left + 3, tail - height * 1.3, span - 6, height * 1.3);
  c.clip();
  for (let i = 0; i < 6; i++) {
    const going = (time * (.070 + .014 * (i % 3)) + i / 6) % 1;
    const stride = Math.sin(time * 7.1 + i * 1.8);
    const x = left + (going * 1.15 - .08) * span;
    const y = tail - 4 - (i % 2) * 8;
    const h = height * (i % 2 ? .8 : 1);
    const coat = [p.accent, p.ground, p.success][i % 3];
    const head = art === 'cinema' ? p.surface : p.sky;
    line(c, [[x - h * .04, y - h * .33], [x - h * .13 + stride * h * .13, y]], p.ink, h * .13);
    line(c, [[x + h * .07, y - h * .33], [x + h * .15 - stride * h * .13, y]], p.ink, h * .13);
    poly(c, [[x - h * .16, y - h * .28], [x - h * .20, y - h * .58], [x - h * .05, y - h * .78],
      [x + h * .16, y - h * .70], [x + h * .20, y - h * .31]], coat, p.ink, 1.5);
    oval(c, x + h * .02, y - h * .81, h * .13, h * .14, head);
    line(c, [[x - h * .12, y - h * .87], [x + h * .145, y - h * .865]], p.ink, 2);
  }
  c.restore();
}
 
function figure(c, x, foot, size, i, p, art, time, lean, active) {
  const [paper, shadow, red, green] = colors[looks.indexOf(art)];
  c.save();
  c.translate(x, foot);
  c.scale(size / 112, size / 112);
  const side = i === 0 ? 1 : -1;
  c.scale(side, 1);
  oval(c, 0, 0, 34, 8, p.ink + '90');
  const coat = i === 0 ? red : green;
  // The lower silhouette is planted. The shoulders and arm move against it.
  poly(c, [[-29, -13], [33, -13], [36, 0], [-33, 0]], p.ink);
  poly(c, [[-27, -13], [30, -13], [32, -2], [-29, -2]], coat);
  const bob = Math.sin(time * 2.2 + i * 1.4) * 1.3;
  const lift = bob - Math.abs(lean) * 4;
  c.translate(lean * 5, lift);
  poly(c, [[-36, 0], [-34, -32], [-25, -57], [-13, -62], [18, -60], [32, -45],
    [39, 0]], p.ink);
  poly(c, [[-32, -3], [-30, -32], [-20, -54], [-10, -57], [15, -55], [28, -43],
    [35, -3]], coat);
  poly(c, [[-10, -56], [5, -40], [16, -55], [14, -8], [4, -4]], shadow);
  for (let i = 0; i < 3; i++) oval(c, 9, -30 + i * 9, 1.4, 1.4, paper);
  line(c, [[-22, -46], [-27, -22], [-13, -9]], shadow, 8);
  line(c, [[24, -42], [31, -26 + lean * 8], [41 + lean * 15, -24 - lean * 12]], coat, 12);
  oval(c, 43 + lean * 15, -25 - lean * 12, 7, 5, paper);
  rect(c, -7, -68, 15, 16, paper, 4);
  oval(c, 0, -84, 23, 25, p.ink);
  oval(c, 3, -83, 18, 21, paper);
  poly(c, [[15, -87], [24, -80], [17, -77]], paper);
  if (i === 0) {
    poly(c, [[-24, -93], [-19, -109], [8, -114], [23, -104], [31, -97], [10, -95], [-4, -101], [-15, -88]], p.ink);
    poly(c, [[-19, -97], [-15, -105], [7, -109], [21, -102], [24, -99], [5, -100]], coat);
    line(c, [[-12, -84], [12, -85], [19, -83]], shadow, 1.5);
  } else {
    poly(c, [[-23, -72], [-29, -90], [-19, -108], [5, -114], [20, -103],
      [18, -93], [8, -97], [-8, -90], [-8, -76], [-1, -68]], p.ink);
    line(c, [[-17, -100], [-3, -106], [9, -105]], coat, 3);
    oval(c, -17, -74, 4.5, 5.5, red);
  }
  const blinks = Math.sin(time * 1.45 + i * 3) > .993;
  oval(c, 11, -85, 2.1, blinks ? .5 : 2.7, p.ink);
  line(c, active ? [[11, -74], [15, -72], [19, -76]] : [[11, -74], [17, -74]], p.ink, 1.5);
  c.restore();
  const unit = size / 112;
  const top = foot + (lift - 114) * unit;
  const head = x + side * (lean * 5 + 3) * unit;
  return { x: head, y: top, height: foot - top, root: { x, y: foot },
    bounds: { x: x - size * .39, y: top, width: size * .78, height: foot - top },
    face: { x: head - unit * 18, y: foot + (lift - 104) * unit, width: unit * 36, height: unit * 42 } };

}

function machine(c, g, p, art, S, age, motion, idle) {
  const [x, y] = g.machine;
  const scale = Math.min(g.w * (g.phone ? .0020 : .0016), 1.45);
  const live = S.ending === 'feature' || S.ending === 'alternate' || S.ending === 'house';
  const contact = motion ? Math.sin(Math.PI * Math.max(0, Math.min(1, (age - 35) / 420))) : 0;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.translate(0, contact * 6);
  oval(c, 0, 35, 86, 14, p.ink + '70');
  if (art === 'press') {
    rect(c, -73, 22, 146, 18, p.ink, 3);
    rect(c, -63, -52, 17, 86, p.ink, 4);
    rect(c, 46, -52, 17, 86, p.ink, 4);
    rect(c, -68, -66, 136, 19, p.ink, 4);
    rect(c, -9, -112, 18, 96, p.accent, 4);
    line(c, [[-47, -98], [0, -109], [56, -122]], p.ink, 7);
    oval(c, 58, -123, 9, 7, p.accent);
    rect(c, -49, -22, 98, 13, p.accent, 2);
    poly(c, [[-45, -6], [48, -6], [68, 18], [-60, 18]], p.surface, p.ink, 2);
    for (let i = 0; i < 4; i++) line(c, [[-26, i * 4], [39 - (i % 2) * 12, i * 4]], p.ink, 1.2);
    oval(c, -33, 8, 7, 6, p.accent);
  } else if (art === 'radio') {
    rect(c, -77, -72, 154, 112, p.ink, 5);
    rect(c, -71, -65, 142, 94, p.surface, 3);
    for (const x of [-37, 37]) {
      oval(c, x, -31, 29, 29, p.mid);
      oval(c, x, -31, 23, 23, p.ink);
      for (let n = 0; n < 3; n++) {
        const a = n * Math.PI * 2 / 3 + idle * (live ? 2.25 : .64);
        oval(c, x + Math.cos(a) * 13, -31 + Math.sin(a) * 13, 5, 5, p.surface);
      }
      oval(c, x, -31, 3.5, 3.5, p.ground);
    }
    line(c, [[-27, -14], [-9, 9], [11, 9], [30, -14]], p.ink, 2);
    rect(c, -52, 13, 104, 10, p.ink, 2);
    rect(c, -49, 15, 40 + Math.sin(idle * 4) * 9, 5, p.success, 1);
    oval(c, 61, 17, 4, 4, live ? p.accent : p.mid);
  } else {
    rect(c, -56, -57, 103, 86, p.ink);
    rect(c, -51, -51, 93, 63, p.accent);
    rect(c, 43, -39, 23, 29, p.ink);
    rect(c, 63, -34, 14, 20, p.surface);
    rect(c, -65, 27, 127, 9, p.ink);
    for (const [x, y, radius] of [[-41, -75, 27], [15, -78, 31]]) {
      oval(c, x, y, radius, radius, p.ink);
      oval(c, x, y, radius - 5, radius - 5, p.mid);
      for (let n = 0; n < 5; n++) {
        const a = n * Math.PI * 2 / 5 + idle * (live ? 2 : .6);
        oval(c, x + Math.cos(a) * (radius - 11), y + Math.sin(a) * (radius - 11), 4, 4, p.ink);
      }
    }
    rect(c, -43, -8, 42, 13, p.ink);
    rect(c, -38, -5, 32, 6, p.surface);
  }
  c.restore();
}

function effect(c, g, p, S, age, motion) {
  if (!motion || age < 0 || age > 825 || S.last === 'wait') return;
  const q = Math.min(1, age / 600);
  const smooth = q * q * (3 - 2 * q);
  const x = g.docket[S.last === 'left' ? 0 : 1] * (1 - smooth) + g.machine[0] * smooth;
  const y = g.actionY * (1 - smooth) + (g.machine[1] - 20) * smooth;
  const radius = 50 + age * .20;
  c.save();
  // Lift, flight and the contact ripple are independent of the rules clock.
  c.globalAlpha = 1 - q * .85;
  c.translate(x, y - Math.sin(Math.PI * q) * 65);
  c.rotate((S.last === 'left' ? 1 : -1) * (.21 + Math.sin(q * 7) * .22));
  rect(c, -32, -22, 64, 44, p.ink, 2);
  rect(c, -29, -19, 58, 38, p.surface, 1);
  poly(c, [[-28, -18], [0, 4], [28, -18]], p.ground, p.accent, 2);
  c.restore();
  c.save();
  c.globalAlpha = Math.max(0, 1 - age / 825) * .84;
  c.lineWidth = 6 - 4 * q;
  c.strokeStyle = S.ok ? p.surface : p.danger;
  c.beginPath();
  c.ellipse(g.machine[0], g.machine[1] - 12, radius, radius * .38, 0, 0, 2 * Math.PI);
  c.stroke();
  for (let i = 0; i < 12; i++) {
    const angle = 2 * Math.PI * i / 12;
    const dx = Math.cos(angle) * radius * .87, dy = Math.sin(angle) * radius * .39;
    line(c, [[g.machine[0] + dx, g.machine[1] + dy], [g.machine[0] + dx * 1.26, g.machine[1] + dy * 1.32]], p.surface, 2.5);
  }
  c.restore();
}

export function paint(context, g, p, art, S, { motion, idle, age, status }) {
  let c = context, scale = 1;
  if (art === 'cinema') {
    scale = g.phone ? 3 : 4;
    pixels ??= document.createElement('canvas');
    const pw = Math.ceil(g.w / scale), ph = Math.ceil(g.h / scale);
    if (pixels.width !== pw || pixels.height !== ph) { pixels.width = pw; pixels.height = ph; }
    c = pixels.getContext('2d', { alpha: false });
    c.setTransform(1 / scale, 0, 0, 1 / scale, 0, 0);
  }
  const key = [g.w, g.h, p.ink, art].join('/');
  if (key !== backgroundKey) {
    backgroundKey = key;
    background = document.createElement('canvas');
    background.width = Math.ceil(g.w / scale);
    background.height = Math.ceil(g.h / scale);
    const bg = background.getContext('2d', { alpha: false });
    bg.scale(1 / scale, 1 / scale);
    room(bg, g, p, art);
  }
  c.imageSmoothingEnabled = false;
  c.drawImage(background, 0, 0, g.w, g.h);
  streetLife(c, g, p, idle, art);
  const actionLean = motion && age < 560 && age >= 0 ? Math.sin(Math.PI * Math.min(1, age / 560)) : 0;
  const absent = S.room === 'front-desk' && S.index >= 12;
  const actors = [];
  const responding = age >= 0 && age < 680 && S.index > 0;
  const gesture = S.history.at(-1)?.id ?? '';
  const responder = S.last === 'left' && !absent && status === 'playing' ? 'creator' : 'editor';
  const performance = (id) => ({
    state: responding && responder === id ? (status === 'won' ? 'celebrate' : status === 'lost' ? 'fail' : 'work') : 'idle',
    revision: S.index, action: responding && responder === id ? gesture : '',
  });
  if (!absent) actors.push({ id: 'creator', role: 'npc',
    ...figure(c, g.x[0], g.foot, g.size, 0, p, art, idle, responder === 'creator' ? actionLean : 0, status === 'won'),
    ...performance('creator') });
  else {
    rect(c, g.x[0] - g.size * .20, g.foot - g.size * .45, g.size * .40, g.size * .45, p.ink, 3);
    rect(c, g.x[0] - g.size * .16, g.foot - g.size * .41, g.size * .32, g.size * .22, p.ground, 2);
  }
  actors.push({ id: 'editor', role: 'npc',
    ...figure(c, g.x[1], g.foot, g.size, 1, p, art, idle, responder === 'editor' ? actionLean : 0, status === 'won'),
    ...performance('editor') });
  machine(c, g, p, art, S, age, motion, idle);
  if (S.index < 2) {
    const [x] = g.docket;
    const y = g.actionY - 28;
    const d = g.phone ? 35 : 63;
    poly(c, [[x - d, y - d * .36], [x + d, y - d * .36], [x + d, y + d * .40],
      [x - d, y + d * .40]], p.surface, p.ink, 2);
    line(c, [[x - d + 2, y - d * .34], [x, y + 3], [x + d - 2, y - d * .34]], p.accent, 2);
    oval(c, x, y + 4, 8, 7, p.accent);
  }
  if (S.index > 0) {
    const [x, y] = g.machine;
    const shade = S.last === 'wait' ? p.mid : S.ok ? p.surface : p.danger;
    const side = S.last === 'right' ? 1 : -1;
    const offset = g.phone ? 39 : 89;
    poly(c, [[x + side * offset - 25, y + 10], [x + side * offset + 22, y + 4],
      [x + side * offset + 31, y + 25], [x + side * offset - 22, y + 31]], shade, p.ink, 2);
    const stamp = S.permission ? p.success : S.credit ? p.accent : p.mid;
    oval(c, x + side * offset + 10, y + 16, 7, 7, stamp);
    if (S.index >= 7) {
      const height = g.phone ? 7 : 11;
      for (let i = 0; i < Math.min(S.reach, 12); i++) {
        rect(c, x + (i - 6) * (height + 2), y + g.size * .33, height, 4, p.surface, 1);
      }
    }
  }
  if (art === 'press') lantern(c, g.w * .92, g.h * .24, g.phone ? .8 : 1.6, Math.sin(idle * 2.4) * .15);
  if (art === 'cinema' && status === 'won') {
    const [x, y] = g.machine;
    poly(c, [[x + 42, y - 24], [g.w, g.h * .27], [g.w, g.h * .62]], p.surface + '67');
  }
  if (status === 'won') {
    const [x, y] = g.machine;
    const flare = Math.max(0, 1 - age / 1250);
    c.save();
    c.globalAlpha = motion ? .38 * flare : 0;
    oval(c, x, y - g.size * .6, g.size * .8, g.size * .69, p.surface);
    c.restore();
    const mark = S.ending === 'feature' ? p.accent : S.ending === 'alternate' ? p.success : p.mid;
    for (let i = 0; i < 4; i++) {
      const px = x - 35 + i * 22, py = y + 25 + Math.abs(1.5 - i) * 2;
      poly(c, [[px - 9, py - 10], [px + 10, py - 10], [px + 14, py + 5], [px - 7, py + 6]], p.surface, p.ink, 1);
      oval(c, px + 2, py - 2, 4, 3, mark);
    }
    const brightness = motion ? .86 + .14 * Math.sin(idle * 3) : 1;
    c.save();
    c.globalAlpha = brightness;
    for (let i = 0; i < 11; i++) {
      const a = i / 10 * Math.PI;
      const x = g.w * .5 + Math.cos(a) * g.w * .36;
      const y = g.h * .64 - Math.sin(a) * g.h * .27;
      rect(c, x, y, 6, 13, p.surface, 1);
    }
    c.restore();
  }
  effect(c, g, p, S, age, motion);
  if (pixels && art === 'cinema') {
    context.imageSmoothingEnabled = false;
    context.drawImage(pixels, 0, 0, g.w, g.h);
  }
  return actors;
}
