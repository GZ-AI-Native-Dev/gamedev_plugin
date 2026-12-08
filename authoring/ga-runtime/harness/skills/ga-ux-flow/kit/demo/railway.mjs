// All geometry is drawn in a camera plane shared by the canvas and its DOM hotspots.
export function railway(canvas, palette, comic) {
  const c = canvas.getContext('2d');
  const p = palette;
  let scale, width, height, ground, points, lamp;
  let back;
  let lastWidth = 0, lastHeight = 0, ratio = 0;

  function shape(coords, fill, stroke, lineWidth = comic ? 3 : 1.5) {
    c.beginPath();
    c.moveTo(...coords[0]);
    for (const point of coords.slice(1)) c.lineTo(...point);
    if (fill) {
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lineWidth;
      c.stroke();
    }
  }

  function box(x, y, w, h, fill, stroke) {
    shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, stroke);
  }

  function disc(x, y, rx, ry, fill, stroke) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = comic ? 3 : 1.6;
      c.stroke();
    }
  }

  function ridge(coords, fill, opacity) {
    c.save();
    c.globalAlpha = opacity;
    shape([...coords.map(([x, y]) => [width * x, ground + y]), [width, height], [0, height]], fill);
    c.restore();
  }

  function tree(x, y, h) {
    shape([[x, y], [x, y - h * .8]], null, p.ink, 2);
    for (let i = 0; i < 3; i++) {
      const at = y - h + h * i * .19;
      const w = h * (.15 + i * .05);
      shape([[x, at], [x + w, at + h * .46], [x + 2, at + h * .39],
        [x - w, at + h * .47]], comic ? p.mid : p.night, comic ? p.ink : undefined);
    }
  }

  function depot(x, y) {
    c.save();
    c.translate(x, y);
    shape([[-155, -55], [-115, -75], [-17, -75], [0, -55]], p.accent, p.ink);
    box(-150, -55, 140, 48, p.ground, p.ink);
    box(-134, -43, 24, 36, p.night, p.ink);
    for (let i = 0; i < 3; i++) {
      const a = -96 + i * 27;
      box(a, -44, 16, 19, p.surface, p.ink);
      shape([[a + 8, -44], [a + 8, -25]], null, p.ink, 1);
    }
    shape([[-160, -8], [-6, -8], [6, 0], [-170, 0]], p.ink);
    c.restore();
  }

  function bridge(x, y) {
    const bottom = Math.min(height - 4, y + 230);
    box(x, y, width - x + 30, 23, p.ground, p.ink);
    for (let start = x + 12; start <= width + 78; start += 102) {
      shape([[start, y + 22], [start + 20, y + 22], [start + 29, bottom], [start - 7, bottom]],
        p.ground, p.ink);
      shape([[start + 12, y + 23], [start + 20, y + 23], [start + 29, bottom], [start + 18, bottom]],
        p.mid);
      c.beginPath();
      c.moveTo(start + 20, y + 75);
      c.quadraticCurveTo(start + 61, y - 4, start + 102, y + 75);
      c.strokeStyle = p.ink;
      c.lineWidth = comic ? 4 : 2;
      c.stroke();
    }
    shape([[x, y - 1], [width, y - 1]], null, p.ink, 3);
  }

  function paper() {
    c.save();
    c.globalAlpha = comic ? .18 : .22;
    for (let row = 4; row < height; row += comic ? 7 : 4) {
      for (let col = 4; col < width; col += comic ? 8 : 11) {
        const n = (col * 137 + row * 31) % 47;
        if (comic && row > ground - 155 && row < ground + 125) continue;
        c.fillStyle = n < 21 ? p.surface : p.ink;
        if (comic) {
          if (col < width * .6 && row < ground) continue;
          c.fillRect(col + (row % 2) * 3, row, 1.65, 1.65);
        } else if (n % 4 === 0) {
          c.fillRect(col + n % 5, row + n % 3, 2 + n % 7, .7);
        }
      }
    }
    c.restore();
  }

  function background() {
    box(0, 0, width, height, p.sky);
    const sunY = ground - 260;
    disc(width * .74, sunY, 94, 94, comic ? p.surface : p.ground, comic ? p.ink : undefined);
    if (!comic) {
      c.globalAlpha = .65;
      disc(width * .74, sunY, 78, 78, p.surface);
      c.globalAlpha = 1;
    }
    ridge([[0, -170], [.11, -199], [.24, -186], [.34, -274], [.42, -226], [.52, -248],
      [.68, -184], [.78, -226], [.91, -242], [1, -203]], p.mid, .34);
    ridge([[0, -113], [.14, -178], [.25, -150], [.44, -206], [.61, -148],
      [.77, -173], [.90, -140], [1, -169]], p.mid, .6);
    ridge([[0, -103], [.12, -119], [.27, -88], [.44, -130], [.64, -78],
      [.80, -113], [1, -92]], p.mid, .9);
    const treeSpan = Math.ceil(width / 22);
    for (let i = 0; i < treeSpan; i++) {
      const x = i * 22 + (i * 13) % 16;
      tree(x, ground - 29 - (i * 17) % 37, 22 + (i * 19) % 36);
    }

    shape([[0, ground - 24], [points - 80, ground - 16], [points + 56, ground + 25],
      [width * .61, ground + 67], [width * .53, height], [0, height]], p.ground, p.ink);
    shape([[0, ground + 58], [points - 110, ground + 93], [width * .59, ground + 159],
      [width * .51, height], [0, height]], p.mid);
    shape([[0, ground + 162], [width * .21, ground + 185], [width * .44, height], [0, height]], p.night);
    shape([[width * .48, height], [width * .72, ground + 92], [width, ground + 68],
      [width, height]], comic ? p.mid : p.ground);
    shape([[width * .47, height], [width * .71, ground + 120], [width * .9, ground + 116],
      [width, ground + 148], [width, height]], comic ? p.night : p.mid);
    bridge(width * .63, ground + 7);
    depot(width * .26 + 43, ground - 43);
    const clumps = Math.ceil(width / 30);
    for (let i = 0; i < clumps; i++) {
      const x = i * 30 + (i * 13) % 16;
      const y = ground + 186 + (i * 91) % Math.max(30, Math.round(height - ground - 188));
      tree(x, y, 13 + (i * 11) % 53);
    }
    paper();
  }

  function track(aligned) {
    // A long straight route crosses the bridge. The shorter siding falls away into the hill.
    shape([[points - 60, ground + 6], [points + 17, ground + 14], [points + 82, ground + 47],
      [points + 130, ground + 66]], null, p.ink, 7);
    shape([[points - 60, ground + 6], [points + 17, ground + 14], [points + 82, ground + 47],
      [points + 130, ground + 66]], null, p.ground, 3);
    for (let x = 0; x < width; x += 20) {
      shape([[x, ground - 4], [x + 7, ground + 12]], null, p.night, comic ? 4 : 2);
    }
    for (const off of [-3, 7]) {
      shape([[0, ground + off], [width, ground + off]], null, p.ink, 3);
    }
    for (const off of [-3, 7]) {
      const y = ground + off;
      shape([[points - 45, y], [points + 38, y + 24 * (1 - aligned)]], null, p.ink, 7);
      shape([[points - 45, y], [points + 38, y + 24 * (1 - aligned)]], null,
        aligned > .95 ? p.success : p.accent, 4);
    }
  }

  function switchLever(x, y, aligned) {
    const knobX = x - 25 + aligned * 47;
    box(x - 23, y - 8, 49, 8, p.surface, p.ink);
    shape([[x - 15, y - 8], [x, y - 27], [x + 16, y - 8]], p.ground, p.ink);
    shape([[x, y - 13], [knobX, y - 63]], null, p.ink, 8);
    disc(knobX, y - 63, 13, 8, aligned > .95 ? p.success : p.accent, p.ink);
  }

  function signal(x, y, green) {
    box(x - 6, y - 91, 12, 82, p.surface, p.ink);
    box(x - 18, y - 108, 36, 60, p.night, p.ink);
    disc(x, y - 92, 10, 10, green ? p.mid : p.danger, p.surface);
    disc(x, y - 64, 10, 10, green ? p.success : p.mid, p.surface);
    if (green) {
      c.save();
      c.globalAlpha = .4;
      disc(x, y - 64, 23, 23, p.success);
      c.restore();
      disc(x, y - 64, 5, 5, p.surface);
    } else disc(x, y - 92, 4, 4, p.surface);
    box(x - 12, y - 13, 24, 6, p.ink);
  }

  function train(x, y, travel, time) {
    c.save();
    c.translate(x, y);
    disc(-27, 3, 88, 10, p.night);
    box(-112, -35, 45, 24, p.ground, p.ink);
    shape([[-67, -39], [-58, -70], [-23, -70], [-17, -46], [29, -46],
      [42, -39], [42, -14], [56, -8], [-68, -8]], p.accent, p.ink);
    box(-61, -71, 42, 6, p.night, p.ink);
    box(-53, -62, 23, 18, p.surface, p.ink);
    box(14, -65, 13, 21, p.night, p.ink);
    box(10, -70, 21, 6, p.ink);
    shape([[-63, -21], [38, -21]], null, p.ground, 2);
    for (const [axle, size] of [[-101, 8], [-78, 8], [-48, 15], [-14, 12], [21, 10]]) {
      disc(axle, -8, size, size, p.night, p.ink);
      disc(axle, -8, size * .63, size * .63, p.ground);
      const a = travel * 27;
      shape([[axle - Math.cos(a) * size * .73, -8 - Math.sin(a) * size * .73],
        [axle + Math.cos(a) * size * .73, -8 + Math.sin(a) * size * .73]], null, p.ink, 2);
    }
    for (let i = 0; i < 4; i++) {
      const drift = (time * .65 + i / 4) % 1;
      c.globalAlpha = .72 * (1 - drift);
      disc(20 - drift * 54, -76 - drift * 81, 8 + drift * 25, 6 + drift * 14, p.surface);
    }
    c.restore();
  }

  function worker(x, y, wave) {
    disc(x, y, 11, 4, p.mid);
    shape([[x - 3, y - 11], [x - 6, y], [x + 1, y - 1], [x + 6, y]], null, p.ink, 3);
    shape([[x - 6, y - 11], [x - 6, y - 24], [x + 5, y - 24], [x + 8, y - 11]], p.ground, p.ink);
    shape([[x + 5, y - 21], [x + 13, y - 16 - wave * 16]], null, p.accent, 4);
    disc(x, y - 30, 6.5, 7, p.surface, p.ink);
    shape([[x - 9, y - 32], [x + 8, y - 32]], null, p.ink, 3);
  }

  function paint({ beat, track: aligned, travel, time }) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    if (w !== lastWidth || h !== lastHeight || dpr !== ratio || !back) {
      lastWidth = w;
      lastHeight = h;
      ratio = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      scale = Math.min(w / 540, h / 615);
      width = w / scale;
      height = h / scale;
      ground = height * (w < 650 ? .62 : .66);
      points = width * .46;
      lamp = width * .72;
      c.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      background();
      back = document.createElement('canvas');
      back.width = canvas.width;
      back.height = canvas.height;
      back.getContext('2d').drawImage(canvas, 0, 0);
    } else {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(back, 0, 0);
      c.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    }
    track(aligned);
    worker(points - 78, ground - 15, beat ? 1 : .08 * Math.sin(time * 2));
    switchLever(points, ground, aligned);
    signal(lamp, ground, beat === 2);
    const motion = travel * travel * (3 - 2 * travel);
    train(width * (.245 + .665 * motion), ground - 9, travel, time);
  }

  return {
    paint,
    target(key) {
      const isLever = key === 'lever';
      const w = isLever ? 104 : 160;
      const bottom = ground * scale + 37;
      const top = (ground - (isLever ? 78 : 117)) * scale;
      return { x: (isLever ? points : lamp) * scale - w / 2, y: top, width: w, height: bottom - top };
    },
  };
}
