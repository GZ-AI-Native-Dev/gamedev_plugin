import { clamp, layer, lerp, line, oval, rect, rng, shape, smooth } from '../_shared/draw.mjs';

export const theatre = {
  light: { x: -.6, y: -.8 },
  layers: { separation: 7, cutEdge: 2.4 },
  feet: { start: [348, 466], end: [570, 410] },
  bench: { grip: [412, 377], surface: 432, base: 470 },
  stand: { grip: [637, 327], surface: 382, base: 418 },
  hinge: { pivot: [662, 334], closed: [-.35, -.22], open: [-1.18, .54], travel: 6 },
  lanternHeight: 55,
  lift: { contact: 150, settle: 350 },
  delivery: { walk: 480, contact: 640, settle: 960 },
};

const words = {
  en: {
    title: 'Lantern Cue',
    hint: 'Pick up the lantern on the bench.',
    next: 'Set the lantern in the folded stand.',
    pickup: 'Pick up the lantern',
    deliver: 'Set the lantern in the stand',
    win: 'The stage is open',
  },
  'zh-CN': {
    title: '纸灯开场',
    hint: '拿起工作台上的纸灯。',
    next: '把纸灯放入折叠灯座。',
    pickup: '拿起纸灯',
    deliver: '把纸灯放入灯座',
    win: '纸戏开场',
  },
};

const between = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const offset = ([x, y], dx, dy) => [x + dx, y + dy];

export function choreography(action, elapsed, { still = false, clock = 0 } = {}) {
  const { lift, delivery, feet, bench, stand } = theatre;
  const age = still && action ? Infinity : elapsed;
  const walk = action === 2 ? smooth(age / delivery.walk) : 0;
  const foot = between(feet.start, feet.end, walk);
  const scale = lerp(1, .89, walk);
  const resting = offset(foot, 34 * scale, -70 * scale);
  const holding = offset(foot, 48 * scale, -92 * scale);
  const swing = walk > 0 && walk < 1 ? Math.sin(walk * Math.PI * 8) : 0;
  const idle = still ? 0 : Math.sin(clock * 2.06);
  let hand = offset(resting, 0, idle * 2);
  let lantern = bench.grip;
  let fold = 0;
  if (action === 1) {
    if (age < lift.contact) {
      hand = between(resting, bench.grip, smooth(age / lift.contact));
    } else {
      hand = between(bench.grip, holding, smooth((age - lift.contact) / (lift.settle - lift.contact)));
      lantern = hand;
    }
  }
  if (action === 2) {
    if (age < delivery.contact) {
      hand = between(holding, stand.grip, smooth((age - delivery.walk) / (delivery.contact - delivery.walk)));
      lantern = hand;
    } else {
      fold = smooth((age - delivery.contact) / (delivery.settle - delivery.contact));
      lantern = offset(stand.grip, 0, fold * theatre.hinge.travel);
      hand = between(stand.grip, resting, smooth((age - delivery.contact) / 205));
    }
  }
  return { foot, scale, hand, lantern, swing, idle, fold };
}

function renderer(api, width, height) {
  const g = api.canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const palette = Object.fromEntries(
    ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground']
      .map((role) => [role, css.getPropertyValue(`--ga-${role}`).trim()]),
  );
  const { sky, surface, ink, accent, danger, success, mid, night, ground } = palette;
  const pale = palette['on-accent'];
  const { light, layers, bench, stand, hinge, lanternHeight, lift, delivery } = theatre;

  function sheet(ctx, points, fill, gap = 1, edge = ground) {
    const move = (d) => points.map((point) => offset(point, -light.x * d, -light.y * d));
    shape(ctx, move(gap * layers.separation), ink + '32');
    shape(ctx, move(layers.cutEdge), edge);
    shape(ctx, points, fill);
  }

  function contact(ctx, x, y, rx, opacity = '35') {
    oval(ctx, x - light.x * 3, y - light.y * 3, rx, rx * .20, ink + opacity);
    oval(ctx, x, y, rx * .64, rx * .12, ink + '35');
  }

  function leaf(ctx, x, y, length, side, fill) {
    const tip = x + length * side * .38;
    shape(ctx, [[x, y], [x + side * 4, y - length * .52], [tip, y - length],
      [x + side * length * .30, y - length * .28]], fill);
  }

  function print(sprite) {
    const w = 92;
    const h = Math.round(w * sprite.naturalHeight / sprite.naturalWidth);
    return layer(w, h, (ctx) => {
      ctx.drawImage(sprite, 0, 0, w, h);
      ctx.globalCompositeOperation = 'source-in';
      rect(ctx, 0, 0, w, h, success);
    });
  }

  const tree = print(api.sprites.tree);
  const grove = print(api.sprites.grove);

  const backdrop = layer(width, height, (ctx) => {
    rect(ctx, 0, 0, width, height, night);
    sheet(ctx, [[57, 70], [904, 70], [898, 518], [57, 518]], ground, 2, ink);
    sheet(ctx, [[84, 88], [874, 88], [867, 499], [90, 499]], sky, 1.4, accent);
    sheet(ctx, [[136, 101], [817, 101], [852, 394], [108, 394]], surface, 1.2);
    const wash = ctx.createLinearGradient(0, 105, 0, 390);
    wash.addColorStop(0, surface);
    wash.addColorStop(1, sky);
    shape(ctx, [[150, 105], [806, 105], [835, 392], [122, 392]], wash);

    // Small cuts in the back wall suggest a second, distant layer beyond the room.
    for (const x of [287, 355]) {
      const recess = [[x, 278], [x, 204], [x + 8, 191], [x + 41, 191], [x + 49, 203], [x + 49, 278]];
      sheet(ctx, recess, sky, 1, ground);
      ctx.save();
      shape(ctx, recess, null);
      ctx.clip();
      rect(ctx, x, 248, 50, 31, surface);
      ctx.globalAlpha = .52;
      ctx.drawImage(x === 287 ? tree : grove, x + 3, 222, 44, 56);
      ctx.restore();
      line(ctx, [[x + 24, 194], [x + 24, 278]], ground, 1.4);
      line(ctx, [[x, 278], [x + 49, 278]], ground, 2);
    }

    const alcove = [[469, 365], [469, 179], [486, 157], [524, 136],
      [707, 136], [746, 156], [765, 181], [765, 365]];
    sheet(ctx, alcove, ground, 1.5, ink);
    sheet(ctx, [[480, 358], [480, 182], [499, 161], [527, 147],
      [704, 147], [735, 164], [753, 184], [753, 358]], mid, 1, ink);
    line(ctx, [[481, 357], [481, 187], [502, 164], [528, 149], [705, 149]], surface + '77', 2);
    line(ctx, [[485, 281], [751, 281]], ink + '48', 1);
    shape(ctx, [[491, 343], [547, 318], [590, 329], [651, 312], [748, 337], [748, 362], [488, 362]], success);
    shape(ctx, [[486, 359], [564, 340], [630, 346], [690, 336], [750, 355], [751, 364], [486, 364]], ink + '78');

    // The floor bands share one projection. Their screen-space spacing grows toward the apron.
    for (const [y, bottom, fill] of [[365, 399, ground], [399, 439, sky], [439, 485, sky], [485, 520, ground]]) {
      const left = lerp(125, 68, (y - 365) / 155);
      const right = width - left;
      sheet(ctx, [[left, y], [right, y], [right + 20, bottom], [left - 20, bottom]], fill, .55);
      line(ctx, [[left + 5, y + 2], [right - 5, y + 2]], surface + '70', 1.2);
    }
    for (const x of [195, 320, 456, 601, 745]) {
      line(ctx, [[lerp(x, 480, .40), 366], [x, 521]], ink + '1a', 1);
    }

    const noise = rng(606);
    for (let i = 0; i < 3700; i++) {
      const x = 86 + noise() * 788;
      const y = 90 + noise() * 427;
      rect(ctx, x, y, .7 + noise() * 2.3, .5 + noise() * .65, i % 4 ? ink + '15' : pale + '44');
    }
  });

  const frame = layer(width, height, (ctx) => {
    sheet(ctx, [[0, 63], [207, 63], [193, 109], [161, 132], [168, 215], [141, 300],
      [155, 458], [188, 506], [0, 506]], ink, 1.8, danger);
    sheet(ctx, [[width, 63], [753, 63], [770, 111], [800, 130], [790, 211], [815, 299],
      [805, 455], [772, 506], [width, 506]], ink, 1.8, danger);
    for (const side of [-1, 1]) {
      const x = side < 0 ? 143 : 817;
      for (let i = 0; i < 6; i++) {
        const y = 483 - i * 53;
        leaf(ctx, x + side * (i % 2 ? 21 : 5), y, 40 + i * 2, -side, i % 2 ? mid : danger);
      }
    }
    sheet(ctx, [[0, 0], [width, 0], [width, 61], [0, 61]], night, .95, danger);
    line(ctx, [[0, 66], [width, 66]], ground, 2);
    line(ctx, [[0, 73], [width, 73]], ground + '70', 1);
    sheet(ctx, [[0, 518], [width, 518], [width, height], [0, height]], night, 0, ink);
    line(ctx, [[0, 520], [width, 520]], ground, 2);
    line(ctx, [[0, 542], [width, 542]], ground + '60', 1);
  });

  function paperDawn(open, idle) {
    const start = lerp(hinge.closed[0], hinge.open[0], open);
    const end = lerp(hinge.closed[1], hinge.open[1], open);
    const [x, y] = hinge.pivot;
    const radii = [137, 157, 176, 182, 176, 158, 137];
    const rims = radii.map((r, i) => {
      const a = lerp(start, end, i / (radii.length - 1));
      return [x + Math.sin(a) * r + idle * open * Math.sin(i) * .7, y - Math.cos(a) * r];
    });
    const pigments = [ground, sky, surface, pale, sky, ground];
    for (let i = 0; i < pigments.length; i++) {
      const a = rims[i];
      const b = rims[i + 1];
      const ridge = offset(between(a, b, .53), -1, -5 * open);
      sheet(g, [hinge.pivot, a, ridge, b], pigments[i], .4 + i * .11, danger);
      line(g, [hinge.pivot, ridge], ink + '45', 1);
      line(g, [a, ridge, b], surface, 1.2);
    }
    shape(g, [[x - 12, y + 6], [x - 4, y - 6], [x + 12, y - 6],
      [x + 22, y + 7]], danger);
    oval(g, x + 2, y, 2.4, 2.4, pale);
  }

  function workbench() {
    const [x] = bench.grip;
    const y = bench.surface;
    contact(g, x, bench.base - 3, 65);
    sheet(g, [[x - 49, y], [x + 45, y], [x + 42, bench.base - 5],
      [x + 30, bench.base - 8], [x + 28, y + 19], [x - 33, y + 19],
      [x - 36, bench.base], [x - 49, bench.base]], danger, 1, ink);
    sheet(g, [[x - 61, y + 6], [x + 56, y + 6], [x + 45, y - 6],
      [x - 47, y - 6]], ground, .58, ink);
    line(g, [[x - 57, y + 4], [x + 53, y + 4]], pale, 1.4);
    shape(g, [[x - 50, y + 7], [x - 35, y + 7], [x - 37, y + 22], [x - 46, y + 19]], sky);
    line(g, [[x - 48, y + 10], [x - 39, y + 10]], danger, 1.4);
  }

  function cradle(open) {
    const [x] = stand.grip;
    const y = stand.surface + open * hinge.travel;
    contact(g, x + 3, stand.base - 2, 51);
    sheet(g, [[x - 38, y], [x + 41, y], [x + 33, stand.base], [x - 28, stand.base]],
      success, .85, ink);
    shape(g, [[x - 31, y + 4], [x - 9, stand.base - 1], [x + 17, y + 4]], mid);
    shape(g, [[x + 17, y + 4], [x - 9, stand.base - 1], [x + 34, stand.base - 1]], ink);
    line(g, [[x - 31, y + 4], [x - 9, stand.base - 1], [x + 17, y + 4]], sky, 1.1);
    // The mark on the top is the same hexagonal cut as the lantern's base.
    sheet(g, [[x - 37, y - 13], [x + 32, y - 13], [x + 43, y - 1],
      [x + 24, y + 5], [x - 26, y + 5], [x - 41, y - 2]], sky, .55, ink);
    shape(g, [[x - 20, y - 3], [x - 11, y - 9], [x + 12, y - 9],
      [x + 23, y - 3], [x + 16, y + 3], [x - 17, y + 3]], ink + '76');
    line(g, [[x + 34, y + 9], [x + 49, y - 4], [hinge.pivot[0] + 9, hinge.pivot[1] + 12]], ground, 5);
    line(g, [[x + 32, y + 7], [x + 46, y - 5], [hinge.pivot[0] + 7, hinge.pivot[1] + 12]], pale, 1.35);
  }

  function lantern([x, y], lit) {
    g.save();
    g.translate(x, y);
    line(g, [[-8, 14], [-8, 6], [-4, 0], [4, 0], [8, 6], [8, 14]], ink, 3.2);
    sheet(g, [[-14, 10], [13, 10], [22, 23], [20, 45], [12, lanternHeight],
      [-14, lanternHeight], [-23, 44], [-23, 24]], lit ? pale : accent, .55, ink);
    shape(g, [[-14, 13], [-4, 11], [-8, 26], [-8, 48], [-14, 53],
      [-22, 43], [-22, 24]], lit ? sky : danger);
    shape(g, [[10, 13], [15, 14], [21, 24], [19, 44], [11, 53], [7, 47],
      [9, 26]], lit ? sky : danger);
    line(g, [[-23, 26], [-7, 28], [8, 27], [21, 24]], pale + 'a0', 1.25);
    line(g, [[-22, 42], [-8, 45], [8, 45], [20, 42]], pale + 'a0', 1.25);
    line(g, [[-14, 53], [13, 53]], ink, 2);
    g.restore();
  }

  function actor({ foot, scale, swing, hand, idle }, open) {
    const [x, y] = foot;
    contact(g, x, y, 32 * scale);
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    const step = swing * 12;
    const rear = [-14 - step, -Math.max(0, -swing) * 7];
    const front = [15 + step, -Math.max(0, swing) * 7];
    for (const [[fx, fy], fill] of [[rear, ink], [front, night]]) {
      shape(g, [[fx - 9, fy - 24], [fx + 6, fy - 22], [fx + 6, fy - 7], [fx + 14, fy - 5],
        [fx + 17, fy], [fx - 11, fy + 1]], fill);
      line(g, [[fx - 7, fy], [fx + 14, fy]], ground, 1.3);
    }
    const shift = idle * 1.4 + open * 4;
    const shoulder = [17 + shift, -103];
    sheet(g, [[-9 + shift, -118], [12 + shift, -120], [27, -106], [20, -69],
      [34, -25], [-25, -23], [-32, -34], [-17, -77], [-23, -103]], success, .9, ink);
    shape(g, [[2, -100], [21, -101], [20, -67], [33, -26], [-6, -26], [-14, -67]], danger);
    shape(g, [[-9, -60], [25, -63], [27, -52], [-9, -48]], ground);
    line(g, [[-21, -95], [-18, -76], [-27, -38]], sky, 1.4);
    const face = [[-12, -148], [6, -153], [18, -145], [18, -139], [25, -132],
      [19, -129], [16, -120], [7, -117], [-6, -120], [-13, -130]];
    sheet(g, face.map((p) => offset(p, shift, 0)), sky, .42, danger);
    sheet(g, [[-23, -144], [-19, -159], [-8, -170], [9, -175], [21, -165], [16, -157],
      [27, -151], [19, -147], [-7, -146], [-19, -133]].map((p) => offset(p, shift, 0)), ink, .4, ground);
    line(g, [[-19 + shift, -151], [-4 + shift, -155], [21 + shift, -153]], ground, 2);
    oval(g, 13 + shift, -137, 2, 2.5, ink);
    line(g, [[9 + shift, -125], [16 + shift, -125 - open * 2]], danger, 1.4);
    const grip = [(hand[0] - x) / scale, (hand[1] - y) / scale];
    const elbow = offset(between(shoulder, grip, .55), -5, 15);
    line(g, [shoulder, elbow, grip], ink, 14);
    line(g, [shoulder, elbow, grip], mid, 10);
    oval(g, elbow[0], elbow[1], 3, 3, ground);
    shape(g, [offset(grip, -9, -4), offset(grip, 3, -4), offset(grip, 8, 1),
      offset(grip, 3, 6), offset(grip, -8, 5)], sky, ink, .8);
    g.restore();
  }

  function cue(x, y, time, still) {
    const n = still ? 0 : Math.sin(time * 5) * 3;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const arrow = [[x - 8, y - 6 + n], [x, y + n], [x + 8, y - 6 + n]];
    line(g, arrow, pale, 7);
    line(g, arrow, accent, 3);
    g.restore();
  }

  let action = 0;
  let started = 0;
  let registered = 0;
  let transferFocus = false;
  api.field.setAttribute('role', 'group');
  api.field.setAttribute('aria-label', api.labels.title);
  document.querySelector('#hint').setAttribute('role', 'status');
  function begin(next, control) {
    if (action !== next - 1 || control.hidden) return;
    transferFocus = document.activeElement === control && control.matches(':focus-visible');
    action = next;
    started = api.time;
    control.hidden = true;
    api.hint('');
  }

  const pickup = api.button(api.labels.pickup, bench.grip[0], bench.grip[1] + 21,
    () => begin(1, pickup), { text: false, width: 66, height: 96 });
  const deliver = api.button(api.labels.deliver, stand.grip[0], stand.surface + 5,
    () => begin(2, deliver), { text: false, width: 86, height: 68 });
  deliver.hidden = true;

  return (clock, still) => {
    const elapsed = (clock - started) * 1000;
    const pose = choreography(action, elapsed, { still, clock });
    const timing = action === 1 ? lift : delivery;
    if (action > registered && (still || elapsed >= timing.contact)) {
      registered = action;
      api.progress(action);
    }
    if (action === 1 && deliver.hidden && (still || elapsed >= lift.settle)) {
      deliver.hidden = false;
      api.hint(api.labels.next);
      if (transferFocus && document.activeElement === document.body) deliver.focus({ preventScroll: true });
    }

    g.drawImage(backdrop, 0, 0);
    paperDawn(pose.fold, pose.idle);
    const pieces = [
      { y: bench.base, draw: workbench },
      { y: stand.base, draw: () => cradle(pose.fold) },
      { y: pose.foot[1], draw: () => actor(pose, pose.fold) },
    ];
    pieces.sort((a, b) => a.y - b.y).forEach(({ draw }) => draw());
    lantern(pose.lantern, registered === 2);
    // Two prongs cross the bottom seam while the rest of the lantern stays visible.
    if (registered === 2) {
      const y = stand.surface + pose.fold * hinge.travel;
      for (const dx of [-17, 14]) {
        const x = stand.grip[0] + dx;
        sheet(g, [[x - 3, y + 6], [x - 3, y - 2], [x + 3, y - 4], [x + 4, y + 5]], ground, .42, ink);
      }
    }
    if (!pickup.hidden) cue(bench.grip[0], bench.grip[1] - 16, clock, still);
    if (!deliver.hidden) cue(stand.grip[0], stand.surface - 23, clock, still);
    g.drawImage(frame, 0, 0);
  };
}

if (typeof document !== 'undefined') {
  const { sample, W, H } = await import('../_shared/sample.mjs');
  await sample({
    words, goal: 2,
    images: { tree: 'tree.png', grove: 'grove.png' },
    hitFile: 'assets/style-paper-cut-theatre/contact.ogg',
    setup: (api) => renderer(api, W, H),
  });
}
