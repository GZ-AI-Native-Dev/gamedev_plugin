const paletteNames = ['sky', 'surface', 'ink', 'accent', 'on-accent', 'danger', 'success', 'mid', 'night', 'ground'];

export function makeScene(canvas, machine) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const css = getComputedStyle(document.documentElement);
  const p = Object.fromEntries(paletteNames.map((key) => [key, css.getPropertyValue('--ga-' + key).trim()]));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let last = -100;
  let invalidated = true;
  let size;
  const resize = new ResizeObserver(([{ contentRect }]) => {
    size = contentRect;
    invalidated = true;
  });
  resize.observe(canvas);

  function paint(now, { live, age, ok, stopped, paused }) {
    if (!size || (!invalidated && (motion.matches || paused || now - last < 32))) return;
    invalidated = false;
    last = now;
    const { width, height } = size;
    if (!width || !height) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = p.night;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    const zoom = Math.min(width / 540, height / (width < 460 ? 280 : 385));
    ctx.scale(zoom, zoom);
    ctx.translate(-300, -200);

    function box(x, y, w, h, fill, border = false) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      if (border) {
        ctx.strokeStyle = p.ink;
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, w, h);
      }
    }
    function path(points, fill, edge, weight = 3) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      if (fill) {
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = weight;
        ctx.stroke();
      }
    }
    function ring(x, y, r, fill, edge = p.ink, weight = 3) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = weight;
        ctx.stroke();
      }
    }
    function dotField(x, y, w, h, spacing) {
      ctx.save();
      ctx.globalAlpha = .30;
      ctx.fillStyle = p.ink;
      for (let row = y; row < y + h; row += spacing) {
        for (let column = x + ((row - y) / spacing % 2) * spacing * .5; column < x + w; column += spacing) {
          ctx.fillRect(column, row, 1.5, 1.5);
        }
      }
      ctx.restore();
    }

    const slide = motion.matches ? 0 : Math.max(0, 1 - age / 450);
    const hum = motion.matches ? 0 : Math.sin(now / 370) * 2;
    if (machine === 'press') {
      box(-80, -20, 760, 258, p.night);
      for (let x = -100; x < 690; x += 55) path([[x, 0], [x, 296]], p.night, p.mid, 1);
      for (let y = 16; y < 277; y += 29) path([[-90, y], [690, y]], p.night, p.mid, 1);
      path([[8, 300], [173, 93], [398, 93], [591, 300]], p.ground);
      ctx.globalAlpha = .53;
      path([[88, 298], [227, 93], [345, 93], [522, 298]], p.sky);
      ctx.globalAlpha = 1;
      path([[286, 0], [286, 71]], null, p.ink, 6);
      path([[268, 64], [304, 64], [330, 98], [242, 98]], p.surface, p.ink);
      ring(285, 98, 11, p['on-accent']);
      box(-80, 316, 760, 140, p.ink);
      box(-80, 305, 760, 20, p.mid);
      path([[141, 293], [161, 154], [170, 144], [311, 144], [364, 208], [386, 292]], p.ink);
      path([[162, 298], [189, 176], [300, 176], [339, 216], [350, 298]], p.mid, p.ink);
      box(127, 289, 290, 19, p.accent, true);
      box(214, 260, 158, 14, p.night, true);
      path([[267, 246], [390, 246], [465, 287], [333, 287]], p.ground, p.ink);
      const page = (stopped ? -18 : 38) * slide;
      path([[299 + page, 244], [374 + page, 244], [410 + page, 268], [333 + page, 268]], p.surface, p.ink, 2);
      path([[323 + page, 250], [374 + page, 250], [389 + page, 261], [339 + page, 261]], p.mid);
      const theta = now / 850 * (motion.matches ? 0 : 1);
      ring(223, 221, 53, p.ink); ring(223, 221, 46, p.ground); ring(223, 221, 36, p.night);
      for (let i = 0; i < 6; i++) {
        const at = theta + i * Math.PI / 3;
        path([[223, 221], [223 + Math.cos(at) * 38, 221 + Math.sin(at) * 38]], null, p.ground, 6);
      }
      ring(223, 221, 10, p.accent);
      for (let i = 0; i < 8; i++) box(30, 290 - i * 3, 69, 2, i % 2 ? p.surface : p.ground);
      for (let i = 0; i < 6; i++) box(468, 297 - i * 4, 73, 2, p.surface);
    } else if (machine === 'rail') {
      box(-80, -20, 760, 345, p.sky);
      path([[-80, 220], [86, 83], [172, 170], [308, 60], [497, 212], [555, 112], [675, 221], [675, 420], [-80, 420]], p.ground, p.ink, 4);
      path([[-80, 281], [65, 227], [146, 274], [279, 170], [414, 230], [500, 180], [670, 254], [670, 420], [-80, 420]], p.mid, p.ink, 4);
      dotField(-7, 200, 625, 135, 7);
      path([[-80, 384], [675, 162]], null, p.ink, 24);
      path([[-80, 415], [675, 194]], null, p.ink, 24);
      for (let i = -60; i < 670; i += 27) path([[i, 401 - i * .294], [i - 6, 369 - i * .294]], null, p.surface, 5);
      path([[63, 197], [547, 68]], null, p.ink, 5);
      path([[62, 198], [62, 347]], null, p.ink, 8);
      path([[550, 64], [550, 198]], null, p.ink, 8);
      ctx.save();
      ctx.translate((stopped ? -24 : 100) * slide, (stopped ? 7 : -29) * slide + hum);
      path([[173, 277], [190, 219], [319, 184], [355, 244], [359, 270], [197, 316]], p.accent, p.ink, 6);
      path([[182, 225], [190, 207], [319, 172], [336, 180]], p.surface, p.ink, 5);
      path([[207, 227], [246, 216], [249, 256], [206, 267]], p.surface, p.ink, 3);
      path([[258, 212], [295, 202], [314, 237], [263, 252]], p.surface, p.ink, 3);
      path([[191, 278], [350, 234]], null, p.surface, 5);
      ring(223, 307, 13, p.night); ring(325, 278, 13, p.night);
      ring(342, 254, 7, ok ? p.success : p.surface);
      ctx.restore();
    } else {
      box(-80, -20, 760, 420, p.night);
      path([[112, 333], [182, 107], [420, 107], [494, 333]], p.mid);
      dotField(0, 95, 600, 256, 4);
      for (const x of [44, 436]) {
        box(x, 126, 119, 180, p.ink, true);
        for (let i = 0; i < 6; i++) {
          box(x + 9, 137 + 26 * i, 101, 20, p.ground, true);
          box(x + 51, 144 + 26 * i, 18, 5, p.ink);
        }
      }
      ring(302, 206, 112, p.ink, p.surface, 6);
      ring(302, 206, 95, p.mid, p.ground, 3);
      ring(302, 206, 73, p.night, p.ink, 3);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + slide * .32;
        ring(302 + Math.cos(a) * 83, 206 + Math.sin(a) * 83, 4, p.surface, null);
      }
      ring(302, 206, 29, p.ink, p.surface, 4);
      ring(302, 206, 8, p.ground);
      path([[300, 207], [300, 145 - slide * 8]], null, p.surface, 5);
      box(-80, 318, 760, 12, p.ground);
      path([[170, 318], [215, 264], [374, 264], [420, 319]], p.ground, p.ink);
      path([[223, 274], [370, 274], [396, 310], [193, 310]], p.ink);
      for (let i = 0; i < 5; i++) box(217 + 32 * i, 286 - 8 * slide, 22, 13, p.surface, true);
    }
    const lamp = !live ? p.mid : age < 450 ? (ok ? p.success : p.danger) : p.surface;
    ring(520, 83, 12, p.ink, p.surface);
    ring(520, 83, 5, lamp, null);
    ctx.restore();
  }

  return { paint, invalidate() { invalidated = true; } };
}
