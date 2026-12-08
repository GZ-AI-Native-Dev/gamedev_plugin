window.drawBellRelay = function drawBellRelay(canvas, scene) {
  const { round, timing, cue, age, contactMark, camera, ringerTime, keeperTime, bellTime, loaderTime,
    reduced, effects } = scene;
  const width = 560;
  const height = 380;
  const ink = '#2d251f';
  const gold = '#f4bd66';
  const cream = '#f8e7bd';
  const copper = '#a44a33';
  const teal = '#42716a';
  const px = Math.round(canvas.clientWidth * devicePixelRatio);
  const py = Math.round(canvas.clientHeight * devicePixelRatio);
  if (!px || !py) return;
  const extra = py > px ? Math.round(py / px * width) - height : 0;
  const ceiling = Math.round(extra * .4);
  const trench = extra - ceiling;
  const lowerTrack = Math.round(trench * .56);
  if (canvas.width !== px || canvas.height !== py) {
    canvas.width = px;
    canvas.height = py;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(px / width, 0, 0, py / (height + extra), 0, 0);
  ctx.fillStyle = '#eccd93';
  ctx.fillRect(0, 0, width, height + extra);

  const fill = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  function shape(color, points, outline = false) {
    ctx.beginPath();
    for (const [index, [x, y]] of points.entries()) {
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
  function disc(color, x, y, radius) {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(width / 2 + camera.x, height * .43 + ceiling);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-width / 2, -height * .43);
  fill('#eccd93', -40, -ceiling - 40, width + 80, height + extra + 80);
  for (let row = -Math.ceil(ceiling / 33); row < 7; row += 1) {
    const y = row * 33;
    fill('#d7af79', -40, y, width + 80, 1);
    for (let x = (Math.abs(row) % 2) * 50; x < width; x += 100) fill('#d7af79', x, y, 1, 32);
  }
  if (ceiling > 0) {
    fill('#ad855c', -40, 18 - ceiling, width + 80, 14);
    fill('#bb8e60', -40, 32 - ceiling, width + 80, 7);
    shape('#d5a46f', [[92, 39 - ceiling], [114, 39 - ceiling], [182, 108 - ceiling], [154, 108 - ceiling]]);
    shape('#d5a46f', [[447, 39 - ceiling], [487, 39 - ceiling], [409, 108 - ceiling], [382, 108 - ceiling]]);
  }
  shape('#e4b87e', [[36, 217], [36, 112], [60, 77], [108, 77], [130, 112], [130, 217]]);
  shape('#d5a46f', [[438, 217], [438, 112], [462, 77], [510, 77], [534, 112], [534, 217]]);
  for (const x of [92, 487]) {
    fill(ink, x - 4, -ceiling, 8, 61 + ceiling);
    shape(copper, [[x - 24, 75], [x - 12, 59], [x + 12, 59], [x + 24, 75]], true);
    fill(cream, x - 13, 78, 26, 4);
  }
  fill('#856046', -40, 218, width + 80, 33);
  shape('#ae794e', [[-40, 218], [600, 218], [568, 235], [-8, 235]]);
  fill('#472f27', -40, 252, width + 80, 160 + trench);
  for (let y = 266; y < height + trench + 40; y += 21) {
    fill('#654333', -40, y, width + 80, 2);
  }
  ctx.save();
  ctx.translate(0, lowerTrack);
  fill('#ad855c', -40, 321, width + 80, 4);
  fill('#765747', -40, 342, width + 80, 4);
  for (let x = 20; x < width; x += 32) fill('#765747', x, 326, 5, 15);

  // The loader's walk and cargo advance on the loader track through other actors' stops.
  const loaderX = reduced ? 115 : 63 + (Math.max(0, loaderTime) % 460) / 460 * 434;
  const walk = reduced ? 0 : 7 * Math.sin(loaderTime / 35);
  shape(ink, [[loaderX - 7, 314], [loaderX + 8, 314], [loaderX + 13 + walk, 335],
    [loaderX + 5 + walk, 335], [loaderX, 323], [loaderX - 6 - walk, 335], [loaderX - 14 - walk, 335]]);
  shape(teal, [[loaderX - 15, 286], [loaderX + 12, 286], [loaderX + 10, 317],
    [loaderX - 12, 317]], true);
  disc(ink, loaderX, 278, 11);
  shape('#d7a37c', [[loaderX - 4, 276], [loaderX + 11, 276], [loaderX + 7, 286],
    [loaderX - 4, 286]]);
  fill(gold, loaderX - 13, 270, 22, 6);
  shape('#c87d45', [[loaderX + 5, 290], [loaderX + 28, 290], [loaderX + 25, 308],
    [loaderX + 7, 308]], true);
  ctx.restore();

  const ready = cue === 'lit';
  fill(ink, 327, 30, 101, 9);
  fill('#926138', 330, 31, 95, 3);
  fill(ink, 411, 35, 10, 187);
  shape('#bb8755', [[344, 35], [351, 35], [367, 96], [360, 97]]);
  fill('#c49d6e', 414, 37, 3, 169);
  const bellRock = reduced ? 0 : Math.sin(bellTime / 72) * .028;
  ctx.save();
  ctx.translate(362, 93);
  ctx.rotate(bellRock);
  shape(ready ? '#ffdf87' : '#d79047',
    [[-17, 3], [-24, 12], [-27, 53], [-40, 72], [40, 72], [27, 53], [24, 12], [17, 3]], true);
  shape(ready ? cream : '#f2b866', [[-12, 10], [-21, 51], [-31, 66], [-12, 66], [-2, 10]]);
  fill(ink, -40, 71, 80, 5);
  disc(ink, 0, 81, 7);
  ctx.restore();
  disc(ink, 362, 26, 8);
  disc(ready ? '#fff3b2' : cue === 'approaching' ? gold : '#ac583e', 362, 26, 5);
  fill('#77533d', 316, 204, 115, 14);
  fill(ink, 320, 217, 7, 14);
  fill(ink, 420, 217, 7, 14);
  for (let i = 0; i < Math.min(4, round.blanks); i += 1) {
    fill(gold, 323 + i * 22, 196, 17, 8);
    fill(ink, 323 + i * 22, 196, 17, 2);
  }

  const swingAge = effects ? round.ticks.ringer - (round.move?.start ?? 0) : age / timing.tickMs;
  const swing = round.move ? Math.max(0, 1 - swingAge / 6) : 0;
  const brace = reduced ? 0 : Math.sin(keeperTime / 155) * 2;
  ctx.save();
  ctx.translate(461, 203);
  shape(ink, [[-23, -20], [18, -20], [18, 15], [3, 15], [0, -5], [-7, 15], [-20, 15]]);
  shape('#525970', [[-27, -56], [-18, -67 + brace], [16, -65 + brace], [27, -49], [21, -17],
    [-25, -17]], true);
  shape('#a1a58a', [[-13, -46], [13, -46], [14, -23], [-13, -23]]);
  disc(ink, -6, -78 + brace, 17);
  shape('#c68e6f', [[-19, -79 + brace], [-11, -85 + brace], [-5, -71 + brace], [-14, -66 + brace],
    [-23, -72 + brace]]);
  shape('#51566a', [[-27, -82 + brace], [-20, -94 + brace], [-2, -97 + brace], [12, -86 + brace],
    [13, -81 + brace]], true);
  shape('#525970', [[-18, -55], [-39 - swing * 7, -45 + brace], [-41 - swing * 7, -35 + brace],
    [-19, -39]], true);
  disc('#c68e6f', -43 - swing * 7, -41 + brace, 5);
  ctx.restore();

  const breathing = reduced ? 0 : Math.sin(ringerTime / 200) * 2;
  ctx.save();
  ctx.translate(209, 206);
  shape(ink, [[-19, -23], [17, -23], [15, 12], [0, 12], [-4, -10], [-9, 12], [-26, 12]]);
  shape(copper, [[-24, -58], [-13, -74 + breathing], [17, -74 + breathing],
    [32, -53], [20, -16], [-25, -16]], true);
  shape('#e6a75b', [[-16, -49], [16, -49], [17, -20], [-16, -20]]);
  disc(ink, 6, -86 + breathing, 19);
  shape('#e5ab79', [[7, -94 + breathing], [23, -91 + breathing], [26, -83 + breathing],
    [19, -78 + breathing], [11, -74 + breathing], [3, -83 + breathing]]);
  shape(gold, [[-16, -96 + breathing], [-8, -106 + breathing], [9, -104 + breathing],
    [25, -92 + breathing], [-19, -92 + breathing]], true);
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(18, -62);
  ctx.lineTo(38 + 32 * swing, -34 - 29 * swing);
  ctx.stroke();
  ctx.translate(38 + 32 * swing, -34 - 29 * swing);
  ctx.rotate(-1.04 * (1 - swing));
  fill(ink, 0, -4, 48, 8);
  fill(ink, 42, -13, 26, 26);
  fill('#a56951', 45, -9, 19, 18);
  ctx.restore();

  if (contactMark && effects) {
    const spread = reduced ? 0 : age * .13;
    const opacity = reduced ? 1 : 1 - age / 240;
    ctx.globalAlpha = opacity;
    shape(cream, [[320 - spread, 124], [310 - spread, 115], [335, 125],
      [325 - spread, 100], [341, 124], [366 + spread, 111], [348, 133], [361 + spread, 147],
      [339, 139], [326 - spread, 156], [330, 139], [302 - spread, 144]]);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Score petals sit on the frame and stay fixed through the camera move.
  for (let i = 0; i < 6; i += 1) {
    const x = width / 2 - 63 + 25 * i;
    const y = 358 + extra;
    shape(i < round.points ? gold : '#765747', [[x, y - 8], [x + 7, y], [x, y + 8], [x - 7, y]],
      i === round.target - 1);
  }
  if (round.status !== 'playing') {
    const color = round.status === 'won' ? teal : copper;
    fill(color, 146, 29, 157, 5);
    fill(color, 146, 36, 107, 3);
  }
};
