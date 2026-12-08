import { bounds, PALETTES, PHOTO_SLOTS, photoCrop, SEAM_X, SEAM_Y, SWATCHES, TARGETS } from './scene.mjs';

const MAT = [[50, 149], [154, 129], [597, 145], [641, 387], [601, 409], [75, 400], [52, 376]];
const BED = [[146, 176], [512, 172], [522, 371], [511, 394], [151, 393], [138, 376]];
const LEFT = [[169, 198], [337, 195], [337, 369], [159, 365], [161, 215]];
const RIGHT = [[337, 195], [492, 199], [500, 359], [489, 366], [337, 369]];
const COVER = [[303, 220], [375, 222], [385, 243], [384, 337], [306, 340], [298, 324]];
const LEFT_WING = new Path2D('M337 277 C286 278 270 226 192 232 C242 239 244 262 269 273 L246 267 C277 299 315 294 337 287 Z');
const RIGHT_WING = new Path2D('M0 -5 C44 -5 65 -55 133 -50 C97 -40 91 -22 73 -9 L96 -17 C70 14 30 10 0 5 Z');

function polygon(points) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

function ellipse(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
  ctx.fill();
}

function stroke(ctx, path, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(path);
}

function tile() {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 108;
  const ctx = canvas.getContext('2d');
  let seed = 7321;
  const unit = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  // Three scales of bristle marks, each stamped once into a reusable atlas.
  for (let i = 0; i < 112; i++) {
    const x = unit() * canvas.width;
    const y = unit() * canvas.height;
    const length = i < 22 ? 54 : i < 62 ? 28 : 12;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((unit() - 0.5) * 0.32 - 0.14);
    ctx.fillStyle = i % 3 === 0 ? '#322c2590' : '#ffebbb85';
    ctx.globalAlpha = 0.12 + unit() * 0.19;
    for (let row = 0; row < 3; row++) {
      ctx.fillRect(-length / 2 + unit() * 5, row * 1.5, length * (0.45 + unit() * 0.55), 0.7);
    }
    ctx.restore();
  }
  return canvas;
}

export function gradePhoto(bitmap, slot) {
  const { tone, range } = PHOTO_SLOTS[slot];
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // Start with an opaque neutral to keep transparent imports from introducing gaps.
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const values = new Float32Array(canvas.width * canvas.height);
  const rgb = tone.slice(1).match(/../g).map(pair => parseInt(pair, 16));
  let sum = 0;
  for (let pixel = 0; pixel < values.length; pixel++) {
    const i = pixel * 4;
    values[pixel] = 0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2];
    sum += values[pixel];
  }
  const mean = sum / values.length;
  for (let pixel = 0; pixel < values.length; pixel++) {
    const shift = Math.max(-range, Math.min(range, (values[pixel] - mean) * 0.95));
    for (let channel = 0; channel < 3; channel++) image.data[pixel * 4 + channel] = rgb[channel] + shift;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function createPainter(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const underlay = document.createElement('canvas');
  const base = underlay.getContext('2d', { alpha: false });
  const atlas = tile();
  const patterns = new Map([ctx, base].map(context => [context, context.createPattern(atlas, 'repeat')]));
  let palette;
  let style;
  let photos;

  function material(context, path, box, color, light, { photo, weight = 1, quiet = false } = {}) {
    const { left, top, width, height } = box;
    context.save();
    context.clip(path);
    context.fillStyle = color;
    if (style === 'oil') {
      const glaze = context.createLinearGradient(left, top, left + width, top + height * 0.7);
      glaze.addColorStop(0, light);
      glaze.addColorStop(0.55, color);
      glaze.addColorStop(1, color);
      context.fillStyle = glaze;
    }
    context.fillRect(left, top, width, height);
    if (style === 'oil') {
      context.globalAlpha = quiet ? 0.44 : 0.88;
      context.fillStyle = patterns.get(context);
      context.fillRect(left, top, width, height);
    }
    if (style === 'collage' && photos[photo]) {
      const texture = photos[photo];
      context.globalAlpha = 0.90;
      context.drawImage(texture, ...photoCrop(texture.width, texture.height, width, height), left, top, width, height);
    }
    if (style === 'sketch' && !quiet) {
      // Hatching accumulates on the lower, shaded face of each shape.
      context.globalAlpha = 0.30;
      context.strokeStyle = palette.mark;
      for (let x = left - 32, index = 0; x < left + width + 27; x += 8, index++) {
        const y = top + height * (0.70 + 0.12 * Math.sin(index * 1.7));
        context.lineWidth = 0.45 + (index % 4) * 0.15;
        context.beginPath();
        context.moveTo(x, y);
        context.quadraticCurveTo(x - 10, y + height * 0.12, x - 24, top + height + 5);
        context.stroke();
      }
    }
    context.restore();
    if (style === 'sketch' && weight) {
      stroke(context, path, palette.dark, weight);
      context.save();
      context.translate(0.9, 0.45);
      context.globalAlpha = 0.27;
      stroke(context, path, palette.dark, Math.max(0.5, weight * 0.45));
      context.restore();
    } else if (style === 'collage' && weight) {
      stroke(context, path, light, Math.min(2.4, Math.max(0.9, weight)));
    }
  }

  function sheet(context, points, color, light, options) {
    material(context, polygon(points), bounds(points), color, light, options);
  }

  function shadow(context, points, x, y, opacity = 0.34) {
    context.save();
    context.translate(x, y);
    context.globalAlpha = opacity;
    context.fillStyle = palette.dark;
    context.fill(polygon(points));
    context.restore();
  }

  function paper(context, points) {
    shadow(context, points, 2, style === 'collage' ? 7 : 5);
    sheet(context, points, palette.paper, palette.pale, { quiet: true, weight: 1.4 });
  }

  function landmark(context, x, y, width = 17) {
    const path = new Path2D();
    path.moveTo(x, y);
    path.lineTo(x + width, y);
    path.moveTo(x, y + 7);
    path.lineTo(x + width * 0.55, y + 7);
    stroke(context, path, palette.mark, 1.5);
  }

  function paintBase(camera, width, height, dpr, nextStyle, nextPhotos) {
    style = nextStyle;
    palette = PALETTES[style];
    photos = nextPhotos;
    underlay.width = canvas.width;
    underlay.height = canvas.height;
    base.setTransform(dpr * camera.scale, 0, 0, dpr * camera.scale, dpr * camera.x, dpr * camera.y);
    // Extend the workshop beyond the camera at either aspect ratio.
    const x1 = -camera.x / camera.scale - 2;
    const x2 = (width - camera.x) / camera.scale + 2;
    const y1 = -camera.y / camera.scale - 2;
    const y2 = (height - camera.y) / camera.scale + 2;
    base.fillStyle = palette.wall;
    base.fillRect(x1, y1, x2 - x1, y2 - y1);
    const deskTop = 55;
    const desk = [[x1, deskTop], [x2, deskTop], [x2, y2], [x1, y2]];
    sheet(base, desk, palette.bench, palette.benchLight, { photo: 'bench', weight: 0, quiet: true });
    const rail = new Path2D(`M${x1} 55 H${x2} M${x1} 68 H${x2} M${x1} 411 H${x2} M${x1} 573 H${x2}`);
    stroke(base, rail, palette.dark, 2.5);
    const light = base.createRadialGradient(230, 173, 36, 245, 208, 492);
    light.addColorStop(0, palette.light + '50');
    light.addColorStop(1, palette.light + '00');
    base.fillStyle = light;
    base.fillRect(x1, deskTop, x2 - x1, y2 - deskTop);
    if (style === 'sketch') {
      base.save();
      base.globalAlpha = 0.24;
      for (let y = 98; y < y2; y += 71) {
        const grain = new Path2D(`M${x1} ${y} Q260 ${y - 14} ${x2} ${y + 2}`);
        stroke(base, grain, palette.mark, 0.85);
      }
      base.restore();
    }
    // A pot of ink and a ruled rack frame the proof without crossing its reading area.
    ellipse(base, 125, 127, 52, 13, palette.dark + '5e');
    ellipse(base, 119, 112, 43, 21, palette.metal);
    ellipse(base, 119, 102, 43, 20, palette.brass);
    ellipse(base, 119, 102, 36, 14, palette.mark);
    stroke(base, new Path2D('M90 102 Q113 90 128 97'), palette.pale + '83', 2);
    shadow(base, MAT, 3, 9);
    sheet(base, MAT, palette.mat, palette.matLight, { photo: 'cloth', weight: 2 });
    shadow(base, BED, 5, 9);
    sheet(base, BED, palette.metal, palette.mat, { weight: 2.3 });
    paper(base, LEFT);
    sheet(base, RIGHT, palette.paperShade, palette.paper, { quiet: true, weight: 1 });
    landmark(base, 173, 207);
    landmark(base, 173, 349);
    landmark(base, 477, 211, 10);
    const ruler = [[135, 384], [505, 382], [505, 395], [132, 397]];
    sheet(base, ruler, palette.brass, palette.light, { weight: 1.2, quiet: true });
    for (let x = 146; x < 500; x += 8) {
      stroke(base, new Path2D(`M${x} 383 v${(x - 146) % 40 === 0 ? 8 : 4}`), palette.dark, 1);
    }
  }

  function ink(path, tone, preview = false) {
    ctx.fillStyle = tone;
    ctx.fill(path);
    if (style === 'oil') {
      ctx.save();
      ctx.globalAlpha = preview ? 0.43 : 0.67;
      ctx.fillStyle = patterns.get(ctx);
      ctx.fill(path);
      ctx.restore();
    }
    if (style === 'sketch') {
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.translate(1.3, -0.7);
      stroke(ctx, path, tone, 0.85);
      ctx.restore();
    }
  }

  function wingAt(x, y, scale, tone, preview = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ink(RIGHT_WING, tone, preview);
    ctx.restore();
  }

  function render({ camera, dpr, proof, cover, focus, hover, shift, slide, impact, reveal, time }) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(underlay, 0, 0);
    ctx.setTransform(dpr * camera.scale, 0, 0, dpr * camera.scale, dpr * camera.x, dpr * camera.y);

    // The scraps and brush move relative to a locked interactive plane.
    ctx.save();
    ctx.translate(shift.x * 0.35, shift.y * 0.35);
    const scraps = [[516, 97], [600, 87], [615, 117], [601, 130], [522, 126]];
    paper(ctx, scraps);
    landmark(ctx, 530, 107, 33);
    ctx.restore();
    ctx.save();
    ctx.translate(shift.x, shift.y);
    stroke(ctx, new Path2D('M610 342 Q630 311 669 249'), palette.dark, 11);
    stroke(ctx, new Path2D('M615 333 Q638 308 669 249'), palette.brass, 6);
    stroke(ctx, new Path2D('M655 270 L670 249'), palette.pale, 3);
    ctx.restore();

    // The selection slide ends at the same anchors as the underlying proof geometry.
    const selected = SWATCHES[proof.swatch];
    if (selected) {
      ctx.save();
      const travel = proof.phase === 'check' ? slide : 0;
      const lift = style === 'collage' ? travel : 0;
      ctx.translate((24 + 18 * lift) * travel, 19 * travel - 31 * lift);
      ctx.translate(SEAM_X, SEAM_Y);
      ctx.scale(1 - 0.05 * travel, 1 - 0.12 * travel - 0.10 * lift);
      ctx.translate(-SEAM_X, -SEAM_Y);
      if (lift) shadow(ctx, RIGHT, 6 * lift, 17 * lift, 0.26);
      paper(ctx, RIGHT);
      if (style === 'sketch' && travel) ctx.clip(new Path2D(`M${SEAM_X} 205 h${134 - 100 * travel} v157 H${SEAM_X} Z`));
      if (style === 'oil' && travel) ctx.globalAlpha = 1 - 0.32 * travel;
      const tone = reveal && proof.outcome === 'offset' ? palette.error : palette.mark;
      wingAt(SEAM_X, selected.joinY, 1, tone, proof.phase === 'check' || !reveal);
      ctx.restore();
    }
    ink(LEFT_WING, palette.mark, proof.phase !== 'result');
    // Registration marks bracket the join without painting across the printed curve.
    stroke(ctx, new Path2D(`M${SEAM_X} 201 v53 m0 65 v43`), palette.mark, 1.35);

    if (cover && proof.phase === 'check') {
      // Deliberate negative control. This paper tag hides the connection, including the guides.
      paper(ctx, COVER);
      stroke(ctx, new Path2D('M308 236 L365 238 M309 246 L377 250 M310 319 L371 322'), palette.paperShade, 2);
    }

    for (const [id, swatch] of Object.entries(SWATCHES)) {
      const points = TARGETS[id];
      shadow(ctx, points, 2, 7);
      if (style === 'collage') {
        // Photo-backed edge under the paper = one separate clipped depth layer.
        sheet(ctx, points, palette.mat, palette.matLight, { photo: 'cloth', weight: 1.2 });
        ctx.save();
        ctx.translate(swatch.anchor[0] + 47, 488);
        ctx.scale(0.93, 0.89);
        ctx.translate(-swatch.anchor[0] - 47, -488);
        sheet(ctx, points, palette.paper, palette.pale, { quiet: true, weight: 0 });
        ctx.restore();
      } else {
        paper(ctx, points);
      }
      wingAt(swatch.anchor[0], swatch.anchor[1] + swatch.joinY - SEAM_Y, 0.82, palette.mark);
      if (proof.swatch === id) {
        const x = swatch.anchor[0] + 98;
        stroke(ctx, new Path2D(`M${x} 457 l5 5 l10 -11`), palette.mark, 2.6);
      }
    }

    // The pivot is planted. The cue travels through the handle, into the platen, then settles.
    const arm = new Path2D('M560 443 C559 412 546 393 513 385');
    stroke(ctx, arm, palette.dark, 26);
    stroke(ctx, arm, palette.metal, 19);
    stroke(ctx, new Path2D('M559 433 Q550 397 519 388'), palette.brass, 4);
    ctx.save();
    ctx.translate(0, -8 * impact);
    stroke(ctx, new Path2D('M513 386 H148'), palette.dark, 11);
    stroke(ctx, new Path2D('M513 383 H148'), palette.brass, 3);
    ctx.restore();
    const press = TARGETS.press;
    shadow(ctx, press, 3, 8);
    sheet(ctx, press, palette.metal, palette.mat, { weight: 2.4 });
    ellipse(ctx, 559, 468 + 8 * impact, 47 - 3 * impact, 33 - 4 * impact, palette.dark);
    ellipse(ctx, 559, 465 + 8 * impact, 42 - 3 * impact, 30 - 4 * impact, palette.brass);
    const knobLight = proof.phase === 'choose' ? palette.paperShade : palette.light;
    ellipse(ctx, 559, 462 + 8 * impact, 34, 22, knobLight);
    stroke(ctx, new Path2D(`M544 ${459 + 8 * impact} h30 m-25 8 h20`), palette.dark, 3);

    if (proof.phase === 'check') {
      ctx.save();
      ctx.globalAlpha = 0.82 + 0.18 * Math.sin(time * 0.004);
      stroke(ctx, polygon(press), palette.pale, 2.5);
      ctx.restore();
    }
    if (proof.phase === 'result' && reveal) {
      ctx.save();
      ctx.translate(0, impact * 3);
      const y = 307;
      const sign = new Path2D(proof.outcome === 'aligned'
        ? `M406 ${y} l13 12 l22 -25`
        : `M408 ${y - 12} l25 25 m0 -25 l-25 25`);
      stroke(ctx, sign, proof.outcome === 'aligned' ? palette.mark : palette.error, 4);
      ctx.restore();
    }

    for (const id of [hover, focus]) {
      if (!id) continue;
      const path = polygon(TARGETS[id]);
      stroke(ctx, path, palette.dark, 7);
      stroke(ctx, path, palette.pale, id === focus ? 3.5 : 2.5);
    }
  }

  return { paintBase, render };
}
