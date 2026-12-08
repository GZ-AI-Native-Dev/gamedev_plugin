const artWidth = 640;
const artHeight = 372;

function context(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const pixels = [Math.round(width * dpr), Math.round(height * dpr)];
  if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) {
    [canvas.width, canvas.height] = pixels;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

function fill(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function path(ctx, points, paint, width = 0) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  if (width) {
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.stroke();
  } else {
    ctx.closePath();
    ctx.fillStyle = paint;
    ctx.fill();
  }
}
function ellipse(ctx, color, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}
function arch(ctx, color, x, floor, w, h) {
  ctx.beginPath();
  ctx.moveTo(x, floor);
  ctx.lineTo(x, floor - h + w / 2);
  ctx.arc(x + w / 2, floor - h + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(x + w, floor);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function tree(ctx, p, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  path(ctx, [[-3, 0], [-1, -54], [2, -63], [4, 0]], p.ink);
  ellipse(ctx, p.mid, 3, -41, 21, 33);
  ellipse(ctx, p.success, -9, -33, 18, 24);
  path(ctx, [[1, -2], [1, -49], [9, -65]], p.ink, 1.6);
  path(ctx, [[1, -29], [-9, -43]], p.ink, 1.2);
  ctx.restore();
}

function keeper(ctx, p, x, y, face, stance, coat = p.accent) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  ellipse(ctx, p.night, 4, 5, 19, 4);
  path(ctx, [[-7, -30], [8, -30], [15, -6], [8, 0], [-14, -5]], coat);
  path(ctx, [[-7,-4],[-6,5],[-12,5]], p.ink, 3);
  path(ctx, [[7,-3],[8,5],[14,5]], p.ink, 3);
  ellipse(ctx, p.surface, 1, -38, 8, 10);
  path(ctx, [[-11,-43],[-4,-50],[8,-48],[11,-42],[16,-42],[14,-39],[-11,-40]], p.ink);
  path(ctx, [[5,-26],[15,-22 + stance],[20,-24 + stance]], p.ink, 3);
  ctx.restore();
}

function kiln(ctx, p, v) {
  fill(ctx, p.sky, 0, 0, 640, 372);
  ellipse(ctx, p.surface, 470, 76, 57, 57);
  ctx.globalAlpha = .5;
  path(ctx, [[0,167],[78,111],[141,126],[211,95],[285,127],[357,112],[416,149],[485,120],[552,116],[640,155],[640,293],[0,284]], p.mid);
  ctx.globalAlpha = 1;
  path(ctx, [[0,190],[117,156],[190,179],[286,138],[377,178],[460,161],[544,146],[640,185],[640,372],[0,372]], p.ground);
  path(ctx, [[0,246],[90,232],[226,268],[358,242],[490,225],[640,242],[640,372],[0,372]], p.surface);
  for (let line = 0; line < 5; line++) {
    const y = 271 + line * 14;
    path(ctx, [[0,y],[110,y - 5],[267,y + 10],[441,y - 7],[640,y - 2]], p.ground, 1);
  }
  tree(ctx, p, 538, 233, 1.03);
  tree(ctx, p, 584, 230, 0.75);
  tree(ctx, p, 95, 228, 1.23);
  tree(ctx, p, 60, 238, 0.8);
  path(ctx, [[111,261],[512,261],[560,297],[481,328],[132,307]], p.ground);
  path(ctx, [[126,255],[490,255],[530,279],[492,295],[151,285]], p.mid);
  path(ctx, [[144,252],[185,211],[319,217],[347,254],[332,278],[145,275]], p.ink);
  fill(ctx, p.sky, 162, 235, 153, 34);
  path(ctx, [[134,232],[174,196],[292,196],[333,232]], p.night);
  path(ctx, [[148,227],[178,205],[301,205],[326,227]], p.accent);
  for (let i = 0; i < 8; i++) {
    const x = 164 + 19 * i;
    path(ctx, [[x,226],[x+8,207]], p.ink, 1);
  }
  fill(ctx, p.night, 182, 244, 30, 25);
  fill(ctx, p.mid, 221, 243, 56, 13);
  path(ctx, [[299,266],[331,175],[431,161],[495,217],[488,266]], p.ink);
  path(ctx, [[408,162],[431,160],[493,214],[489,266],[409,277]], p.mid);
  fill(ctx, p.ink, 413, 111, 36, 60);
  fill(ctx, p.mid, 416, 115, 29, 53);
  fill(ctx, p.night, 407, 110, 43, 7);
  arch(ctx, p.ink, 285, 279, 139, 133);
  arch(ctx, p.accent, 290, 274, 129, 123);
  arch(ctx, p.night, 322, 273, 66, 88);
  arch(ctx, p.ink, 328, 269, 55, 74);
  for (let i = 0; i < 7; i++) {
    const x = 303 + ((i * 17) % 98);
    const y = 172 + i * 14;
    path(ctx, [[x,y],[x + 9,y]], p.ink, 1);
  }
  const breath = 1 + Math.sin(v.time * 3.1) * .09;
  const fire = v.outcome === 3 ? p.danger : p.ground;
  ellipse(ctx, fire, 354, 253, 21, 11 * breath);
  path(ctx, [[336,258],[339,243],[347,247],[354,220 - breath * 5],[358,243],[364,236],[373,256]], fire);
  for (let i = 0; i < 8; i++) {
    const age = (v.time * (8 + i % 3) + 8 * i) % 58;
    ctx.globalAlpha = (1 - age / 65) * .6;
    ellipse(ctx, p.surface, 436 + age * .7 + Math.sin(i * 3 + v.time) * 9, 104 - age, 8 + age / 7, 5 + age / 12);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 8; i++) {
    const x = 119 + i * 14;
    const y = 297 + (i % 2) * 7;
    ellipse(ctx, p.ink, x, y, 10, 5);
    ellipse(ctx, i % 2 ? p.success : p.accent, x, y - 2, 8, 4);
  }
  keeper(ctx, p, 272, 288, 1, Math.sin(v.time * 2) * 3);
  keeper(ctx, p, 472, 291, -1, Math.sin(v.time * 2.2) * 2, p.success);
  for (let i = 0; i < 60; i++) {
    ctx.globalAlpha = i % 2 === 0 ? .09 : .14;
    const x = (i * 137) % 642;
    const y = (i * 53) % 367;
    path(ctx, [[x,y],[x + 10 + i % 23,y - 1]], p.ink, 1);
  }
  ctx.globalAlpha = 1;
}

function car(ctx, p, x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  fill(ctx, p.night, -43, -20, 86, 40);
  fill(ctx, p.ink, -45, -24, 86, 40);
  fill(ctx, color, -41, -20, 78, 32);
  fill(ctx, p.surface, -31, -13, 52, 16);
  for (let i = 0; i < 3; i++) fill(ctx, p.ink, -15 + i * 16, -13, 2, 16);
  fill(ctx, p.sky, 27, -13, 6, 17);
  ctx.restore();
}

function yard(ctx, p, v) {
  fill(ctx, p.ground, 0, 0, 640, 372);
  path(ctx, [[0,168],[190,70],[508,70],[640,116],[640,0],[0,0]], p.sky);
  path(ctx, [[0,266],[164,95],[523,95],[640,132],[640,336],[584,372],[0,372]], p.surface);
  for (let i = 0; i < 10; i++) {
    const x = 58 + i * 54;
    fill(ctx, p.mid, x, 112, 1, 239);
  }
  const tracks = [
    [[-30,327],[145,248],[291,248],[414,149],[670,149]],
    [[-30,338],[153,260],[320,260],[450,224],[660,224]],
    [[-30,349],[152,271],[270,271],[454,302],[670,302]],
  ];
  for (const rail of tracks) {
    path(ctx, rail, p.ink, 14);
    path(ctx, rail, p.ground, 9);
    path(ctx, rail, p.ink, 2);
    for (let i = 1; i < rail.length; i++) {
      const [x, y] = rail[i - 1];
      const [xx, yy] = rail[i];
      const n = Math.max(1, Math.round(Math.hypot(xx - x, yy - y) / 15));
      for (let j = 1; j < n; j++) {
        const cx = x + (xx - x) * j / n;
        const cy = y + (yy - y) * j / n;
        path(ctx, [[cx - .025 * (yy - y),cy - 8],[cx + .025 * (yy - y),cy + 8]], p.ink, 1.5);
      }
    }
  }
  for (const [x, y, w] of [[178,160,102],[297,103,69],[391,350,149],[503,50,98]]) {
    fill(ctx, p.night, x + 4, y - 5, w, 34);
    fill(ctx, p.mid, x, y - 13, w, 34);
    fill(ctx, p.ink, x, y + 10, w, 5);
    for (let i = 1; i < w / 17; i++) fill(ctx, p.sky, x + 15 * i, y - 4, 8, 8);
  }
  car(ctx, p, 365 + Math.sin(v.time * 1.3) * 13, 191 - Math.sin(v.time * 1.3) * 10, -.68, p.mid);
  car(ctx, p, 490 + Math.sin(v.time) * 30, 223, 0, v.outcome === 3 ? p.danger : p.accent);
  if (v.outcome !== 4) car(ctx, p, 493 + 13 * Math.sin(v.time * .7), 300, 0, p.mid);
  for (let i = 0; i < 4; i++) {
    const x = 281 + i * 69, y = 280 - (i % 3) * 55;
    fill(ctx, p.ink, x, y - 32, 7, 32);
    ellipse(ctx, p.ink, x + 4, y - 34, 10, 10);
    ellipse(ctx, i === v.outcome % 4 ? p.danger : p.success, x + 4, y - 34, 5, 5);
  }
  keeper(ctx, p, 240, 223, 1, 2, p.accent);
  keeper(ctx, p, 570, 194, -1, 1, p.success);
}

function dither(ctx, color, x, y, width, height, stride, dot) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let row = 0; row < height; row += stride) {
    for (let column = (row / stride % 2) * Math.floor(stride / 2); column < width; column += stride) {
      ctx.rect(x + column, y + row, dot, dot);
    }
  }
  ctx.fill();
}

function press(ctx, p, v) {
  const black = p.night, white = p.surface;
  fill(ctx, black, 0, 0, 640, 372);
  dither(ctx, white, 35, 88, 575, 256, 8, 1.4);
  for (let i = 0; i < 7; i++) {
    fill(ctx, black, i * 99, 130, 72, 98);
    path(ctx, [[i*99,130],[i*99+72,130],[i*99+72,228]], white, 1.2);
    dither(ctx, white, i*99+4, 143, 59, 67, 6, 1.4);
  }
  path(ctx, [[90,293],[175,260],[560,260],[611,304],[563,341],[127,342]], white);
  path(ctx, [[96,296],[174,264],[560,264],[602,304],[558,335],[130,337]], black);
  dither(ctx, white, 137, 293, 408, 30, 5, 1.2);
  path(ctx, [[203,294],[225,208],[280,197],[280,142],[314,105],[453,110],[486,161],[474,293]], white);
  path(ctx, [[208,289],[230,213],[285,201],[285,144],[316,110],[450,115],[480,164],[469,289]], black);
  path(ctx, [[239,271],[251,216],[285,208],[301,222],[293,270]], white, 2);
  path(ctx, [[310,193],[315,136],[445,140],[453,195]], white, 3);
  dither(ctx, white, 323, 145, 109, 33, 5, 2);
  fill(ctx, white, 296, 204, 164, 15);
  fill(ctx, black, 305, 207, 146, 9);
  ellipse(ctx, white, 414, 243, 42, 42);
  ellipse(ctx, black, 414, 243, 36, 36);
  const rotation = v.time * 1.9;
  for (let i = 0; i < 6; i++) {
    const a = rotation + Math.PI * i / 3;
    path(ctx, [[414,243],[414 + 34 * Math.cos(a),243 + 34 * Math.sin(a)]], white, 2);
  }
  ellipse(ctx, white, 414, 243, 8, 8);
  path(ctx, [[115,281],[170,256],[307,255],[272,290]], white);
  for (let i = 0; i < 4; i++) {
    const x = 143 + (i * 23 + (v.time % 1) * 23) % 104;
    const y = 273 - (x - 143) * .11;
    path(ctx, [[x,y],[x + 11,y - 11],[x + 35,y - 11],[x + 22,y]], black, 1.7);
    for (let row = 1; row < 3 + (v.outcome % 3); row++) {
      path(ctx, [[x + 5 + row * 2,y - row * 2],[x + 22 + row * 2,y - row * 2]], black, 1);
    }
  }
  keeper(ctx, { ...p, ink: white, surface: black, night: black }, 195, 251, 1, 4, white);
  keeper(ctx, { ...p, ink: white, surface: black, night: black }, 526, 292, -1, -3, white);
  fill(ctx, black, 494, 231, 87, 10);
  fill(ctx, white, 493, 229, 90, 3);
}

function pennant(ctx, p, view, print) {
  const ink = print ? p.surface : p.ink;
  const paper = print ? p.night : p.surface;
  const pole = 583;
  const top = 38;
  path(ctx, [[pole,top],[pole,top+118]], ink, 4);
  ellipse(ctx, ink, pole, top - 2, 6, 5);
  if (view.pennant === 'none') return;
  const progress = Math.min(1, Math.max(0, view.pennantAge / 550));
  const y = top + 12 + 53 * (1 - progress) ** 2;
  const flag = [[pole,y], [pole-64,y+3], [pole-48,y+18], [pole-64,y+37], [pole,y+38]];
  path(ctx, flag, paper);
  path(ctx, [...flag, flag[0]], ink, 2.8);
  const direction = view.pennant === 'warmer' ? -1 : view.pennant === 'cooler' ? 1 : 0;
  const tip = [pole - 16, y + 19 + direction * 9];
  path(ctx, [[pole-38,y+19-direction*9], tip, [tip[0]-8,tip[1]-6]], ink, 2.5);
  path(ctx, [tip, [tip[0]-8,tip[1]+6]], ink, 2.5);
}

function settlement(ctx, p, view, print) {
  const ink = print ? p.surface : view.tone === 'danger' ? p.danger : p.ink;
  const paper = print ? p.night : p.surface;
  const x = 91;
  const y = 302;
  ellipse(ctx, ink, x, y, 27, 27);
  ellipse(ctx, paper, x, y, 24, 24);
  ellipse(ctx, ink, x, y, 21, 21);
  ellipse(ctx, paper, x, y, 17.5, 17.5);
  if (view.tone === 'danger') {
    path(ctx, [[x-8,y-8],[x+8,y+8]], ink, 3);
    path(ctx, [[x+8,y-8],[x-8,y+8]], ink, 3);
  } else path(ctx, [[x-9,y],[x-2,y+7],[x+10,y-7]], ink, 3);
}

const illustrations = { kiln, 'tram-yard': yard, 'print-room': press };
export function paintScene(canvas, palette, scene, view) {
  const surface = context(canvas);
  if (!surface) return;
  const { ctx, width, height } = surface;
  ctx.scale(width / artWidth, height / artHeight);
  illustrations[scene](ctx, palette, view);
  const print = scene === 'print-room';
  pennant(ctx, palette, view, print);
  if (view.settled) settlement(ctx, palette, view, print);
  if (view.age < 730) {
    // Let the reveal travel and settle. Squared decay keeps the aftermath quiet.
    const age = view.age / 730;
    ctx.strokeStyle = scene === 'print-room' ? palette.surface : view.tone === 'danger' ? palette.danger : palette.surface;
    ctx.lineWidth = 3;
    ctx.globalAlpha = (1 - age) ** 2;
    ctx.beginPath();
    ctx.ellipse(369, 234, 42 + age * 170, 32 + age * 89, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

export function paintTrace(canvas, points, p) {
  const surface = context(canvas);
  if (!surface) return;
  const { ctx, width, height } = surface;
  const pad = 6;
  fill(ctx, p.surface, 0, 0, width, height);
  for (let i = 1; i < 4; i++) {
    ctx.globalAlpha = .36;
    const y = height * i / 4;
    path(ctx, [[0,y],[width,y]], p.mid, 1);
  }
  ctx.globalAlpha = 1;
  const middle = points[0];
  const span = Math.max(4, ...points.map((n) => Math.abs(n - middle)));
  const line = points.map((value, i) => [pad + (width - 2 * pad) * i / (points.length - 1),
    height / 2 - ((value - middle) / span) * (height / 2 - pad)]);
  path(ctx, line, p.accent, 2);
  for (const [x,y] of line) ellipse(ctx, p.ink, x, y, 2.7, 2.7);
}
