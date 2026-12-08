// Canvas 2D pass for raster sprites and billboards, run once per frame/size/light setup.
const luminance = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const clamp = (n) => Math.min(1, Math.max(0, n));

function rgb(hex) {
  if (typeof hex !== 'string' || !/^#[\da-f]{6}$/i.test(hex)) {
    throw new Error('art colours must be six-digit hex strings');
  }
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}

function unit(vector) {
  if (!Array.isArray(vector) || vector.length !== 3 || !vector.every(Number.isFinite)) {
    throw new Error('the key light needs a finite [x, y, z] direction');
  }
  const length = Math.hypot(...vector);
  if (!length) throw new Error('key light direction cannot be zero');
  return vector.map((value) => value / length);
}

function nonnegative(value, label) {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be nonnegative`);
  return value;
}

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function alphaOffsets(radius, stride) {
  const offsets = [];
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y <= radius * radius) offsets.push([x, y, (y * stride + x) * 4]);
    }
  }
  return offsets;
}

function expandedAlpha(pixels, index, x, y, width, height, offsets) {
  let alpha = pixels[index + 3];
  for (const [dx, dy, offset] of offsets) {
    if (alpha === 255) break;
    if (x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) {
      alpha = Math.max(alpha, pixels[index + offset + 3]);
    }
  }
  return alpha;
}

function selectRamp(pixel, swatches, fallback) {
  let closest = Infinity;
  let result = fallback;
  for (const { color, ramp } of swatches) {
    const distance = color.reduce((sum, channel, i) => sum + (channel - pixel[i]) ** 2, 0);
    if (distance < closest) {
      closest = distance;
      result = ramp;
    }
  }
  return result;
}

/**
 * Build the render pass from the art bible's ramps, outline, light rig and ground shadow.
 * Key direction points toward the light (+x right, +y down, +z toward the camera).
 */
export function createArtPass({ ramps, defaultRamp, outline, light, shadow }) {
  const palette = new Map(Object.entries(ramps).map(([name, shades]) => {
    if (!shades.length) throw new Error(`empty colour ramp: ${name}`);
    return [name, shades.map(rgb)];
  }));
  const fallback = palette.get(defaultRamp);
  if (!fallback) throw new Error(`unknown default ramp: ${defaultRamp}`);
  const radius = outline.width;
  if (!Number.isInteger(radius) || radius < 0) throw new Error('outline width must be a nonnegative integer');
  const stroke = rgb(outline.color);
  const [lx, ly, lz] = unit(light.direction);
  const ambient = nonnegative(light.ambient, 'ambient');
  const key = nonnegative(light.key, 'key');
  const [sr, sg, sb] = rgb(shadow.color);
  const strength = clamp(nonnegative(shadow.opacity, 'shadow opacity'));
  const radiusX = nonnegative(shadow.radiusX, 'shadow radiusX');
  const radiusY = nonnegative(shadow.radiusY, 'shadow radiusY');

  function prepare(source, { region, width, height, anchor, swatches = {}, smoothing = false } = {}) {
    const [sx, sy, sw, sh] = region ?? [
      0, 0, source.naturalWidth || source.width, source.naturalHeight || source.height,
    ];
    width ??= sw;
    height ??= sh;
    if (![sx, sy].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        ![sw, sh, width, height].every((n) => Number.isSafeInteger(n) && n > 0) ||
        sx + sw > (source.naturalWidth || source.width) ||
        sy + sh > (source.naturalHeight || source.height)) {
      throw new Error('sprite region must be within a loaded image, with positive integer output dimensions');
    }
    const [ax, ay] = anchor ?? [width / 2, height];
    if (![ax, ay].every(Number.isFinite)) throw new Error('sprite anchor must be finite');
    const sources = Object.entries(swatches).map(([color, name]) => {
      const ramp = palette.get(name);
      if (!ramp) throw new Error(`unknown ramp for ${color}: ${name}`);
      return { color: rgb(color), ramp };
    });

    const w = width + 2 * radius;
    const h = height + 2 * radius;
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = smoothing;
    if (region && smoothing && (width !== sw || height !== sh)) {
      // Isolate the frame before filtering, so a packed neighbour cannot bleed into it.
      const cell = makeCanvas(sw, sh);
      cell.getContext('2d').drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
      ctx.drawImage(cell, radius, radius, width, height);
    } else {
      ctx.drawImage(source, sx, sy, sw, sh, radius, radius, width, height);
    }
    const input = ctx.getImageData(0, 0, w, h).data;
    const result = ctx.createImageData(w, h);
    const pixels = result.data;
    const offsets = alphaOffsets(radius, w);
    const colors = new Map();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x);
        const base = input[i + 3];
        const alpha = expandedAlpha(input, i, x, y, w, h, offsets);
        if (!alpha) continue;
        let fill = stroke;
        if (base) {
          const id = input[i] * 65536 + input[i + 1] * 256 + input[i + 2];
          if (!colors.has(id)) {
            const pixel = [input[i], input[i + 1], input[i + 2]];
            colors.set(id, { ramp: selectRamp(pixel, sources, fallback), value: luminance(pixel) });
          }
          const { ramp, value } = colors.get(id);
          // A shallow convex surface gives unlit 2D art a common screen-space key.
          const nx = (2 * (x - radius + 0.5) / width - 1) * 0.65;
          const ny = (2 * (y - radius + 0.5) / height - 1) * 0.65;
          const nz = Math.sqrt(1 - nx * nx - ny * ny);
          const intensity = ambient + key * Math.max(0, lx * nx + ly * ny + lz * nz);
          const shade = Math.round(clamp(value * intensity) * (ramp.length - 1));
          fill = ramp[shade];
        }
        for (let channel = 0; channel < 3; channel++) {
          pixels[i + channel] = (fill[channel] * base + stroke[channel] * (alpha - base)) / alpha;
        }
        pixels[i + 3] = alpha;
      }
    }
    ctx.putImageData(result, 0, 0);
    return { canvas, anchorX: ax + radius, anchorY: ay + radius };
  }

  function drawShadow(ctx, groundX, groundY) {
    if (!radiusX || !radiusY || !strength) return;
    ctx.save();
    ctx.translate(groundX, groundY);
    ctx.scale(radiusX, radiusY);
    const ink = `${sr},${sg},${sb}`;
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(${ink},${strength})`);
    gradient.addColorStop(1, `rgba(${ink},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function draw(ctx, frame, x, y) {
    ctx.drawImage(frame.canvas, x - frame.anchorX, y - frame.anchorY);
  }

  return { prepare, drawShadow, draw };
}
