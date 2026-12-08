const colors = {
  ink: '#332324', plum: '#4b3030', brick: '#805347', tile: '#a56c50',
  butter: '#f1cf97', cream: '#ffdfa2', wood: '#8a4e38', teal: '#4d7772',
};

export function layout(width, height) {
  const phone = width < 620;
  const unit = Math.min(width / (phone ? 430 : 1150), height / (phone ? 790 : 760));
  const x = (value) => width * value;
  const y = (value) => height * value;
  const actors = {
    ben: { x: x(phone ? .19 : .26), y: y(.62), top: '#ac623c', hair: '#40262b', skin: '#b87955' },
    nell: { x: x(.49), y: y(.57), top: '#487b74', hair: '#433337', skin: '#e6a875' },
    mia: { x: x(phone ? .82 : .73), y: y(.64), top: '#9e474f', hair: '#38242b', skin: '#cf8f64' },
  };
  return {
    width, height, unit, actors,
    bowl: { x: x(phone ? .33 : .42), y: y(.66) },
    oven: { x: x(.83), y: y(phone ? .40 : .42) },
    bell: { x: x(.52), y: y(.83) },
  };
}

export function paintBakery(ctx, g, story, frame, speech, reduced) {
  const { width: w, height: h, unit: u, actors, bowl, oven, bell } = g;
  const hatch = story.scene === 'hatch';
  const won = story.variables.outcome === 1;
  const lost = story.variables.outcome === -1;
  const phase = reduced ? 0 : frame.tick;
  const pulse = reduced ? 0 : Math.max(0, 1 - frame.elapsed / 700);
  const box = (x, y, width, height, fill, stroke) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, width, height);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1, 2 * u);
      ctx.strokeRect(x, y, width, height);
    }
  };
  const shape = (points, fill) => {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const oval = (x, y, rx, ry, fill) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const arch = (x, y, width, height, fill) => {
    ctx.beginPath();
    ctx.moveTo(x, y + height);
    ctx.lineTo(x, y + width / 2);
    ctx.arc(x + width / 2, y + width / 2, width / 2, Math.PI, 0);
    ctx.lineTo(x + width, y + height);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  const wall = ctx.createLinearGradient(0, 0, 0, h * .64);
  wall.addColorStop(0, '#30252a');
  wall.addColorStop(.65, hatch ? '#79504a' : '#8b5d49');
  wall.addColorStop(1, '#634439');
  box(0, 0, w, h * .64, wall);
  box(0, h * .14, w, 8 * u, '#302329');
  box(0, h * .14 + 8 * u, w, 2 * u, '#b27b56');
  const rows = 10;
  const columns = Math.ceil(w / (105 * u));
  for (let row = 0; row < rows; row++) {
    const base = h * (.16 + row * .049);
    for (let col = -1; col <= columns; col++) {
      const x = (col + (row % 2) * .5) * (w / columns);
      box(x + 1, base, w / columns - 3, h * .049 - 2,
        (row + col) % 4 ? '#c88a6014' : '#211c232a');
    }
  }

  const windowWidth = Math.min(w * .58, (hatch ? 420 : 290) * u);
  const windowX = w * .5 - windowWidth / 2;
  const windowY = h * .20;
  const windowHeight = h * .33;
  arch(windowX - 11 * u, windowY - 11 * u, windowWidth + 22 * u, windowHeight + 16 * u, '#432d30');
  arch(windowX - 4 * u, windowY - 4 * u, windowWidth + 8 * u, windowHeight + 6 * u, '#b27b57');
  const sky = ctx.createLinearGradient(0, windowY, 0, windowY + windowHeight);
  sky.addColorStop(0, '#43586c');
  sky.addColorStop(1, '#e6a677');
  arch(windowX, windowY, windowWidth, windowHeight, lost ? '#4c393a' : sky);
  if (lost) {
    for (let y = windowY + windowWidth / 2; y < windowY + windowHeight - 4; y += 14 * u) {
      box(windowX + 3, y, windowWidth - 6, 2 * u, '#99705c');
    }
  } else {
    oval(windowX + windowWidth * .67, windowY + windowWidth * .33, 16 * u, 16 * u, '#ffda9b');
    for (let i = 0; i < 7; i++) {
      const x = windowX + windowWidth * (.025 + i * .135);
      const roof = windowY + windowHeight * (.61 + (i % 3) * .09);
      shape([[x, roof + 10 * u], [x + windowWidth * .066, roof], [x + windowWidth * .13, roof + 10 * u]], '#634957');
      box(x + 3 * u, roof + 9 * u, windowWidth * .12, windowY + windowHeight - roof - 9 * u, '#604954');
      box(x + windowWidth * .055, roof + 15 * u, 5 * u, 7 * u, '#d59967');
    }
  }
  box(windowX + windowWidth / 2 - 3 * u, windowY + 2 * u, 6 * u, windowHeight - 2 * u, '#5f4140');
  box(windowX, windowY + windowHeight * .57, windowWidth, 5 * u, '#5f4140');
  box(windowX - 15 * u, windowY + windowHeight, windowWidth + 30 * u, 10 * u, '#c68556');

  const floor = ctx.createLinearGradient(0, h * .59, 0, h);
  floor.addColorStop(0, '#654239');
  floor.addColorStop(1, '#31262b');
  box(0, h * .60, w, h * .4, floor);
  for (let row = 0; row < 7; row++) {
    const y0 = h * (.6 + (row / 7) ** 1.55 * .4);
    const y1 = h * (.6 + ((row + 1) / 7) ** 1.55 * .4);
    const dist = 29 * u + (y0 - h * .58) * .55;
    const next = 29 * u + (y1 - h * .58) * .55;
    for (let col = -Math.ceil(w / dist); col <= Math.ceil(w / dist); col++) {
      if ((row + col) % 2 === 0) {
        shape([[w / 2 + col * dist, y0], [w / 2 + (col + 1) * dist, y0],
          [w / 2 + (col + 1) * next, y1], [w / 2 + col * next, y1]], '#c0845629');
      }
    }
    box(0, y0, w, 1, '#241c2365');
  }

  function shelf(x, y) {
    box(x - 57 * u, y, 114 * u, 9 * u, '#49302e');
    box(x - 54 * u, y, 108 * u, 3 * u, '#c78952');
    for (let i = 0; i < 3; i++) {
      const px = x + (-33 + i * 32) * u;
      box(px - 9 * u, y - (22 + (i % 2) * 9) * u, 18 * u, (22 + (i % 2) * 9) * u,
        i % 2 ? '#8a9b83' : '#ca975f', '#5f4140');
      box(px - 10 * u, y - (25 + (i % 2) * 9) * u, 20 * u, 4 * u, '#5a433b');
    }
  }
  shelf(w * .14, h * .35);

  if (!hatch) {
    const ox = oven.x;
    const oy = oven.y;
    box(ox - 53 * u, oy - 75 * u, 106 * u, 141 * u, '#5c453d', '#422f30');
    box(ox - 45 * u, oy - 65 * u, 90 * u, 118 * u, '#343035', '#b17955');
    arch(ox - 36 * u, oy - 45 * u, 72 * u, 70 * u, '#211d23');
    const flame = .55 + Math.sin(phase / 280) * .09;
    oval(ox, oy + 18 * u, 31 * u, 9 * u, `rgba(238, 103, 48, ${flame})`);
    for (let i = 0; i < 3; i++) {
      const height = (11 + i * 4 + Math.sin(phase / 240 + i) * 4) * u;
      const x = ox + (i - 1) * 15 * u;
      shape([[x - 9 * u, oy + 20 * u], [x + 1 * u, oy + 20 * u - height],
        [x + 9 * u, oy + 20 * u]], '#f5aa59');
    }
    box(ox - 19 * u, oy + 37 * u, 38 * u, 4 * u, '#d8a976');
    if (lost) box(ox - 38 * u, oy - 9 * u, 76 * u, 38 * u, '#463a3b', '#241f25');
  } else {
    shelf(w * .86, h * .35);
  }

  function person(actor, id) {
    const { x, y, top, hair, skin } = actor;
    const sway = Math.sin(phase / 580 + x) * u;
    const speaking = speech?.speaker === id;
    const reacts = speech?.to === id;
    const lean = (reacts ? 3 * u : 0) + sway;
    oval(x, y + 2 * u, 35 * u, 9 * u, '#231c2266');
    box(x - 19 * u, y - 29 * u, 13 * u, 27 * u, '#3b3035');
    box(x + 5 * u, y - 29 * u, 13 * u, 27 * u, '#3b3035');
    oval(x - 13 * u, y, 11 * u, 4 * u, '#34252a');
    oval(x + 13 * u, y, 11 * u, 4 * u, '#34252a');
    shape([[x - 27 * u, y - 26 * u], [x - 25 * u, y - 65 * u], [x - 12 * u, y - 76 * u],
      [x + 12 * u, y - 76 * u], [x + 27 * u, y - 64 * u], [x + 26 * u, y - 26 * u]], top);
    if (id === 'nell') {
      shape([[x - 14 * u, y - 70 * u], [x + 13 * u, y - 70 * u],
        [x + 21 * u, y - 26 * u], [x - 19 * u, y - 26 * u]], '#e2c091');
      box(x - 11 * u, y - 44 * u, 22 * u, 9 * u, '#b99168');
    }
    const handY = y - (speaking ? 56 : 39) * u;
    oval(x + 26 * u, handY, 7 * u, 7 * u, skin);
    oval(x + lean, y - 89 * u, 23 * u, 26 * u, hair);
    oval(x + lean + 1 * u, y - 87 * u, 18 * u, 20 * u, skin);
    shape([[x + lean - 20 * u, y - 90 * u], [x + lean - 18 * u, y - 105 * u],
      [x + lean - 3 * u, y - 114 * u], [x + lean + 22 * u, y - 99 * u],
      [x + lean + 19 * u, y - 90 * u], [x + lean + 7 * u, y - 100 * u]], hair);
    if (id === 'ben') {
      oval(x + lean - 2 * u, y - 107 * u, 24 * u, 8 * u, '#647b76');
      box(x + lean - 23 * u, y - 102 * u, 43 * u, 4 * u, '#425c5a');
    } else if (id === 'nell') {
      oval(x + lean - 19 * u, y - 106 * u, 9 * u, 9 * u, hair);
      oval(x + lean - 14 * u, y - 81 * u, 3 * u, 3 * u, '#fff0b3');
    } else {
      box(x + lean + 9 * u, y - 103 * u, 11 * u, 3 * u, '#e9ab73');
      box(x - 9 * u, y - 62 * u, 20 * u, 4 * u, '#e4a486');
    }
    oval(x + lean - 5 * u, y - 89 * u, 1.65 * u, 2 * u, colors.ink);
    oval(x + lean + 8 * u, y - 89 * u, 1.65 * u, 2 * u, colors.ink);
    oval(x + lean + 2 * u, y - 79 * u, speaking ? 4 * u : 2.5 * u,
      speech?.expression === 'pleased' && speaking ? 2.8 * u : 1.5 * u, '#894f48');
  }
  person(actors.nell, 'nell');
  person(actors.ben, 'ben');
  person(actors.mia, 'mia');

  const width = Math.min(w * .91, 740 * u);
  const x = (w - width) / 2;
  const y = h * (hatch ? .61 : .64);
  oval(w / 2, y + 92 * u, width / 2, 18 * u, '#231b2160');
  box(x + 19 * u, y + 24 * u, width - 38 * u, 65 * u, hatch ? '#4d6864' : '#61423a', '#432d30');
  for (let i = 1; i < 4; i++) box(x + width * i / 4, y + 35 * u, 2 * u, 52 * u, '#37282c65');
  shape([[x, y + 13 * u], [x + 22 * u, y - 15 * u], [x + width - 22 * u, y - 15 * u],
    [x + width, y + 13 * u]], '#d2935d');
  box(x, y + 13 * u, width, 15 * u, '#844837', '#573831');
  box(x + 7 * u, y + 15 * u, width - 14 * u, 2 * u, '#e3a67a');

  if (!hatch) {
    const px = bowl.x, py = bowl.y - 25 * u;
    oval(px, py + 11 * u, 36 * u, 10 * u, '#4c3432');
    oval(px, py, 33 * u, 17 * u, colors.teal);
    oval(px, py - 7 * u, 34 * u, 12 * u, '#9fbcab');
    oval(px, py - 7 * u, 29 * u, 9 * u, '#4a5551');
    oval(px, py - 8 * u, story.variables.mixed ? 21 * u : 25 * u, story.variables.mixed ? 9 * u : 6 * u,
      story.variables.mixed ? '#d4a469' : '#f1d6a8');
    const spoon = frame.action === 'mix' ? pulse * Math.sin(phase / 55) * 15 : 0;
    shape([[px + 8 * u, py - 9 * u], [px + (25 + spoon) * u, py - 38 * u],
      [px + (30 + spoon) * u, py - 36 * u], [px + 14 * u, py - 7 * u]], '#8f583d');
    for (let i = 0; i < 6; i++) oval(px - (43 + i * 4) * u, py + (i % 3) * 4 * u, 2 * u, 1 * u, '#efc78f');
  }

  const holder = actors[story.inventory.ticket];
  if (holder) {
    const px = holder.x + 27 * u, py = holder.y - 46 * u;
    box(px - 9 * u, py - 10 * u, 24 * u, 16 * u, '#6a4739');
    box(px - 8 * u, py - 12 * u, 21 * u, 16 * u, '#ffe3a1', '#805941');
    box(px - 4 * u, py - 7 * u, 12 * u, 1.6 * u, '#aa7756');
    box(px - 4 * u, py - 3 * u, 8 * u, 1.6 * u, '#aa7756');
  }

  const baker = actors[story.inventory.loaf];
  if (baker) {
    const progress = won && frame.action?.startsWith('check-') ? 1 - pulse ** 2 : 1;
    const px = actors.nell.x + (baker.x - actors.nell.x) * progress;
    const py = y - 10 * u - Math.sin(Math.PI * progress) * 40 * u;
    oval(px, py + 12 * u, 54 * u, 12 * u, '#f2d0a6');
    oval(px, py, 47 * u, 19 * u, '#b26537');
    oval(px - 1 * u, py - 5 * u, 43 * u, 16 * u, '#e8a856');
    for (let i = 0; i < 3; i++) {
      const sx = px + (i - 1) * 19 * u;
      shape([[sx - 8 * u, py + 4 * u], [sx + 4 * u, py - 16 * u],
        [sx + 9 * u, py - 14 * u], [sx - 2 * u, py + 4 * u]], '#ffe0a0');
    }
    for (let i = 0; i < 3; i++) {
      const drift = Math.sin(phase / 390 + i) * 6;
      oval(px + (i * 18 - 16 + drift) * u, py - (26 + i * 7) * u,
        (3 + i) * u, 9 * u, won ? '#ffe9b656' : '#eed4b041');
    }
  }

  oval(bell.x, bell.y + 30 * u, 41 * u, 9 * u, '#241b214d');
  shape([[bell.x - 23 * u, bell.y - 25 * u], [bell.x - 14 * u, bell.y - 25 * u],
    [bell.x - 17 * u, bell.y + 27 * u], [bell.x - 28 * u, bell.y + 27 * u]], '#62433d');
  shape([[bell.x + 14 * u, bell.y - 25 * u], [bell.x + 23 * u, bell.y - 25 * u],
    [bell.x + 28 * u, bell.y + 27 * u], [bell.x + 17 * u, bell.y + 27 * u]], '#62433d');
  oval(bell.x, bell.y - 24 * u, 34 * u, 11 * u, '#a47152');
  oval(bell.x, bell.y - 28 * u, 20 * u, 11 * u, '#b7844f');
  oval(bell.x, bell.y - 35 * u, 16 * u, 8 * u, '#efbf74');
  box(bell.x - 3 * u, bell.y - 45 * u, 6 * u, 8 * u, '#fff2b6');
  if (won && pulse > 0) {
    for (let i = 0; i < 12; i++) {
      const radius = (34 + (1 - pulse) * 85) * u;
      oval(actors.mia.x + Math.cos(i) * radius, y + Math.sin(i) * radius,
        3 * u, 3 * u, `rgba(255, 221, 143, ${pulse})`);
    }
  }
}
