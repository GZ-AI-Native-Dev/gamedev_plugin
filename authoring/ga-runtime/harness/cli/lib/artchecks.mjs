import { mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { readRounds, roundDir, shotPlan, artViewport } from './art.mjs';
import { artStagingChecks } from './artstaging.mjs';
import { BROWSER_READY_MS, gameReady, openGame } from './runtime.mjs';

const BOARD_FACTOR = 0.75;
const IMAGE_FILE = /\.(?:jpe?g|png)$/i;

const result = (status, summary, details = {}) => ({ status, summary, details });

async function optionalRead(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function listImages(dir) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && IMAGE_FILE.test(entry.name))
      .map((entry) => path.join(dir, entry.name)).sort();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return [];
  }
}

function paletteFrom(markdown) {
  const lines = (markdown ?? '').split('\n');
  const palette = [];
  let section = 0;
  let continuation = false;
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const labelled = /^\s*(?:[-*+]\s+)?(?:\*\*|__)?palette(?:\*\*|__)?\s*:/i.test(line);
    if (heading && section && heading[1].length <= section) section = 0;
    if (heading && /\bpalette\b/i.test(heading[2])) section = heading[1].length;
    if (section || labelled || (continuation && /^\s{2,}\S/.test(line))) {
      palette.push(...line.matchAll(/(?<![\w#])#([\da-f]{6}|[\da-f]{3})(?![\w])/gi));
    }
    continuation = labelled || (continuation && /^\s{2,}\S/.test(line));
  }
  return [...new Set(palette.map(([, hex]) => hex.toLowerCase()))];
}

// Install the same perceptual L/a/b and canvas operations in a blank analysis page or a live game page.
function installPixelMath() {
  const linear = Float64Array.from({ length: 256 }, (_, i) => {
    const value = i / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  function oklab(red, green, blue, out) {
    const r = linear[red], g = linear[green], b = linear[blue];
    const l = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
    const m = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
    const s = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
    out[0] = 0.2104542553*l + 0.7936177850*m - 0.0040720468*s;
    out[1] = 1.9779984951*l - 2.4285922050*m + 0.4505937099*s;
    out[2] = 0.0259040371*l + 0.7827717662*m - 0.8086757660*s;
  }
  const hue = (a, b) => (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  const chromatic = ([, a, b]) => a*a + b*b > 0.04**2;

  function pixelsAt640(source) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = Math.max(1, Math.round(640 * source.height / source.width));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  function statistics({ data, width, height }, palette = [], lightingOnly = false) {
    const lab = [0, 0, 0];
    const paletteHues = [];
    for (const swatch of palette) {
      const hex = swatch.replace(/^#/, '');
      const full = hex.length === 3 ? [...hex].map((ch) => ch + ch).join('') : hex;
      oklab(...full.match(/../g).map((part) => parseInt(part, 16)), lab);
      if (chromatic(lab)) paletteHues.push(hue(lab[1], lab[2]));
    }
    const size = width * height;
    const light = new Float64Array(size);
    const bins = new Uint32Array(24);
    let coloured = 0, offPalette = 0;
    let rg = 0, rgSquared = 0, yb = 0, ybSquared = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      oklab(r, g, b, lab);
      light[p] = lab[0];
      if (chromatic(lab)) {
        coloured++;
        if (!lightingOnly) {
          const angle = hue(lab[1], lab[2]);
          bins[Math.floor(angle / 15)]++;
          if (paletteHues.length && paletteHues.every((p) => Math.abs((angle - p + 540) % 360 - 180) > 20)) {
            offPalette++;
          }
        }
      }
      if (!lightingOnly) {
        const redGreen = r - g, yellowBlue = (r + g) / 2 - b;
        rg += redGreen;
        rgSquared += redGreen ** 2;
        yb += yellowBlue;
        ybSquared += yellowBlue ** 2;
      }
    }
    const chromaticShare = coloured / size;
    if (lightingOnly) {
      light.sort();
      const index = 0.98 * (size - 1);
      const low = Math.floor(index);
      const lightP98 = light[low] + (light[Math.ceil(index)] - light[low]) * (index - low);
      return { chromaticShare, lightP98 };
    }

    let edges = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const topLeft = light[i - width - 1], top = light[i - width], topRight = light[i - width + 1];
        const bottomLeft = light[i + width - 1], bottom = light[i + width], bottomRight = light[i + width + 1];
        const gx = topRight + 2*light[i + 1] + bottomRight - (topLeft + 2*light[i - 1] + bottomLeft);
        const gy = bottomLeft + 2*bottom + bottomRight - (topLeft + 2*top + topRight);
        if (gx*gx + gy*gy > 0.08**2) edges++;
      }
    }
    const varRg = rgSquared / size - (rg / size) ** 2;
    const varYb = ybSquared / size - (yb / size) ** 2;
    return {
      chromaticShare,
      colourfulness: Math.sqrt(Math.max(0, varRg + varYb)) + 0.3 * Math.hypot(rg, yb) / size,
      detailDensity: edges / size,
      hueFamilies: bins.filter((n) => n > 0.02 * coloured).length,
      offPaletteShare: paletteHues.length ? offPalette / Math.max(1, coloured) : null,
    };
  }

  function motion(before, after) {
    const { width, height, data } = before;
    if (after.width !== width || after.height !== height) return null;
    const totals = new Uint32Array(64), changed = new Uint32Array(64);
    const a = [0, 0, 0], b = [0, 0, 0];
    let moving = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = Math.floor(y * 8 / height) * 8 + Math.floor(x * 8 / width);
        const i = (y * width + x) * 4;
        totals[cell]++;
        const next = after.data;
        if (data[i] === next[i] && data[i + 1] === next[i + 1] && data[i + 2] === next[i + 2]) continue;
        oklab(data[i], data[i + 1], data[i + 2], a);
        oklab(next[i], next[i + 1], next[i + 2], b);
        if (Math.abs(a[0] - b[0]) > 0.02) {
          moving++;
          changed[cell]++;
        }
      }
    }
    return {
      movingShare: moving / (width * height),
      movingCells: changed.filter((count, i) => count > 0 && count >= 0.005 * totals[i]).length,
    };
  }
  return { pixelsAt640, statistics, motion };
}

// Serialise one self-contained browser evaluator. This uses browser automation’s evaluation channel,
// including on packages with a CSP that disallows inline scripts or eval.
function evaluateWithPixels(page, probe, arg) {
  return page.evaluate(`(${probe.toString()})(${JSON.stringify(arg)}, (${installPixelMath.toString()})())`);
}

async function analyseImage({ url, palette, lighting }, { pixelsAt640, statistics }) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const pixels = pixelsAt640(image);
  const measured = statistics(pixels, palette);
  if (lighting) measured.lightP98 = statistics(pixels, [], true).lightP98;
  return measured;
}

async function measureArtImages(browser, files, { palette = [], lighting = false } = {}) {
  const page = await browser.newPage();
  try {
    const rows = [];
    for (const file of files) {
      try {
        const mime = /\.png$/i.test(file) ? 'png' : 'jpeg';
        const data = await readFile(file);
        const stats = await evaluateWithPixels(page, analyseImage, {
          url: `data:image/${mime};base64,${data.toString('base64')}`, palette, lighting,
        });
        rows.push({ file, ...stats });
      } catch (error) {
        throw new Error(`Could not measure art image ${file}: ${error.message}`, { cause: error });
      }
    }
    return rows;
  } finally {
    await page.close();
  }
}

export async function compareArtImages(browser, references, screenshots, { palette = [] } = {}) {
  const options = { palette };
  const board = await measureArtImages(browser, references, options);
  const images = await measureArtImages(browser, screenshots, options);
  const floors = board.length ? {
    chromaticShare: BOARD_FACTOR * Math.min(...board.map((row) => row.chromaticShare)),
    colourfulness: BOARD_FACTOR * Math.min(...board.map((row) => row.colourfulness)),
    detailDensity: BOARD_FACTOR * Math.min(...board.map((row) => row.detailDensity)),
  } : null;
  const hueRange = board.length ? [
    Math.max(0, Math.min(...board.map((row) => row.hueFamilies)) - 2),
    Math.min(24, Math.max(...board.map((row) => row.hueFamilies)) + 2),
  ] : null;
  const shots = images.map((row) => ({
    ...row,
    A5: {
      withinBoardHueRange: hueRange ? row.hueFamilies >= hueRange[0] && row.hueFamilies <= hueRange[1] : null,
      meetsOffPaletteTarget: row.offPaletteShare === null ? null : row.offPaletteShare <= 0.05,
    },
    A13: {
      status: !floors ? 'NOT_RUN' : row.colourfulness >= floors.colourfulness ? 'PASS' : 'FAIL',
      meetsChromaticShareTarget: floors ? row.chromaticShare >= floors.chromaticShare : null,
    },
    A14: { meetsDetailTarget: floors ? row.detailDensity >= floors.detailDensity : null },
  }));
  const failures = shots.filter((shot) => shot.A13.status === 'FAIL').map((shot) => shot.file);
  const details = { floors, hueRange, palette, board, shots, failures,
    referenceSelection: 'Saved PNG and JPEG files directly under design/refs; measured input paths appear in board[].file' };
  if (!board.length || !shots.length) {
    return result('NOT_RUN', !board.length ? 'A13 needs reference images in design/refs' : 'A13 needs screenshots', details);
  }
  if (failures.length) return result('FAIL', `A13 colourfulness below its board floor in ${failures.length}/${shots.length} shots`, details);
  return result('PASS', `A13 colourfulness meets its board floor in all ${shots.length} shots`, details);
}

export async function artScreenshotChecks(ctx) {
  const { browser, pkg } = ctx;
  const latest = readRounds(pkg).filter((round) => round.n >= 1).at(-1);
  const [references, art] = await Promise.all([
    listImages(pkg.path('design', 'refs')), optionalRead(pkg.path('design', 'art.md')),
  ]);
  const metrics = latest ? await optionalRead(path.join(roundDir(pkg, latest.n), 'metrics.json')) : null;
  const files = metrics === null ? [] : JSON.parse(metrics).shots.map(({ file }) => pkg.path(file));
  return compareArtImages(browser, references, files, { palette: paletteFrom(art) });
}

// Use the current playthrough for the same board-relative check when no round record is required.
export async function artChecks(ctx) {
  if (ctx.portfolio) {
    return { live: await artLiveChecks(ctx), shots: await artScreenshotChecks(ctx) };
  }
  const references = await listImages(ctx.pkg.path('design', 'refs'));
  if (!references.length) {
    return { live: await artLiveChecks(ctx),
      shots: result('NOT_APPLICABLE', 'A13 is relative to a supplied image board') };
  }
  const shotDir = path.join(ctx.shotsDir, 'art');
  await mkdir(shotDir, { recursive: true });
  const files = [];
  const live = await artLiveChecks(ctx, async (page, id) => {
    const file = path.join(shotDir, id + '.jpg');
    await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
    files.push(file);
  });
  const palette = paletteFrom(await optionalRead(ctx.pkg.path('design', 'art.md')));
  const shots = await compareArtImages(ctx.browser, references, files, { palette });
  return { live, shots };
}

// All geometry is in CSS pixels. A8 composites the visible stage canvases at device
// resolution and compares luminance in-page, with no DOM overlays or player input.
async function probeArtFrame({ lightingPhases }, { pixelsAt640, statistics, motion }) {
  const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const area = (rect) => Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
  const intersect = (a, b) => ({
    left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
  });
  // Sweep x boundaries and merge overlapping vertical intervals within each strip.
  function unionArea(rects) {
    const visible = rects.filter((rect) => area(rect) > 0);
    const xs = [...new Set(visible.flatMap(({ left, right }) => [left, right]))].sort((a, b) => a - b);
    let work = 0;
    for (let i = 1; i < xs.length; i++) {
      const left = xs[i - 1], right = xs[i];
      const spans = visible.filter((r) => r.left < right && r.right > left).sort((a, b) => a.top - b.top);
      let height = 0, bottom = -Infinity;
      for (const span of spans) {
        height += Math.max(0, span.bottom - Math.max(bottom, span.top));
        bottom = Math.max(bottom, span.bottom);
      }
      work += (right - left) * height;
    }
    return work;
  }

  const media = 'img, canvas, svg, video, picture, iframe, object, embed';
  const controls = 'button, input, select, textarea, summary, a[href], [role="button"], [data-ga-action]';
  const namedStages = ['[data-ga-art-stage]', '.stage-wrap, .stage:not(canvas)', '#stage, canvas.stage'];
  const namedPanels = 'header, footer, section, aside, article, nav, [role="dialog"], [data-ga-art-panel]';
  const outside = '[data-ga-art-outside]';
  const label = (el) => el.id ? `#${el.id}` : el.tagName.toLowerCase() + [...el.classList].map((c) => `.${c}`).join('');
  const width = (r) => r.right - r.left;
  const height = (r) => r.bottom - r.top;
  const px = (s) => parseFloat(s) || 0;

  function geometry() {
    const styles = new Map();
    const style = (el) => {
      if (!styles.has(el)) styles.set(el, getComputedStyle(el));
      return styles.get(el);
    };
    const opacity = (el) => {
      let value = 1;
      for (let node = el; node; node = node.parentElement) value *= Number(style(node).opacity);
      return value;
    };
    const visible = (el) => style(el).visibility === 'visible' &&
      el.checkVisibility({ checkOpacity: true, contentVisibilityAuto: true });
    function clip(el, rect, boundary = viewport) {
      let clipped = intersect(rect, boundary);
      for (let node = el.parentElement; node && area(clipped); node = node.parentElement) {
        const css = style(node);
        if (css.overflowX === 'visible' && css.overflowY === 'visible') continue;
        const parent = node.getBoundingClientRect();
        const scaleX = parent.width / (node.offsetWidth || parent.width || 1);
        const scaleY = parent.height / (node.offsetHeight || parent.height || 1);
        const left = parent.left + node.clientLeft * scaleX, top = parent.top + node.clientTop * scaleY;
        clipped = intersect(clipped, {
          left: css.overflowX === 'visible' ? -Infinity : left,
          right: css.overflowX === 'visible' ? Infinity : left + node.clientWidth * scaleX,
          top: css.overflowY === 'visible' ? -Infinity : top,
          bottom: css.overflowY === 'visible' ? Infinity : top + node.clientHeight * scaleY,
        });
      }
      return clipped;
    }

    function paintedCanvas(el, rect) {
      const css = style(el);
      const hInset = px(css.borderLeftWidth) + px(css.paddingLeft) + px(css.paddingRight) + px(css.borderRightWidth);
      const vInset = px(css.borderTopWidth) + px(css.paddingTop) + px(css.paddingBottom) + px(css.borderBottomWidth);
      const w = px(css.width) - (css.boxSizing === 'border-box' ? hInset : 0);
      const h = px(css.height) - (css.boxSizing === 'border-box' ? vInset : 0);
      if (w <= 0 || h <= 0 || !el.width || !el.height) return null;
      const sx = rect.width / (w + hInset), sy = rect.height / (h + vInset);
      const originX = rect.left + (px(css.borderLeftWidth) + px(css.paddingLeft)) * sx;
      const originY = rect.top + (px(css.borderTopWidth) + px(css.paddingTop)) * sy;
      const contain = Math.min(w / el.width, h / el.height);
      let fitW = w, fitH = h;
      if (css.objectFit !== 'fill') {
        const scale = {
          contain, cover: Math.max(w / el.width, h / el.height),
          none: 1, 'scale-down': Math.min(1, contain),
        }[css.objectFit];
        if (scale !== undefined) {
          fitW = el.width * scale;
          fitH = el.height * scale;
        }
      }
      function offset(value, freeSpace) {
        if (value === 'center') return freeSpace / 2;
        if (value === 'left' || value === 'top') return 0;
        if (value === 'right' || value === 'bottom') return freeSpace;
        return [...(value ?? '50%').replaceAll(' ', '').matchAll(/([+-]?[\d.]+)(%|px)/g)]
          .reduce((sum, [, number, unit]) => sum + Number(number) * (unit === '%' ? freeSpace / 100 : 1), 0);
      }
      const position = css.objectPosition.match(/calc\([^)]*\)|\S+/g) ?? [];
      // Computed edge-offset values are normally calc(); CSS may retain four keywords/lengths.
      const [x, y] = position.length === 4
        ? [`calc(${position[0] === 'right' ? '100% - ' : ''}${position[1]})`,
          `calc(${position[2] === 'bottom' ? '100% - ' : ''}${position[3]})`]
        : position;
      const left = originX + offset(x, w - fitW) * sx;
      const top = originY + offset(y, h - fitH) * sy;
      const drawn = { left, top, right: left + fitW * sx, bottom: top + fitH * sy };
      const box = { left: originX, top: originY, right: originX + w * sx, bottom: originY + h * sy };
      return { drawn, painted: clip(el, intersect(drawn, box)) };
    }

    const canvases = [];
    for (const el of document.querySelectorAll('canvas')) {
      const rect = el.getBoundingClientRect();
      if (!visible(el) || !area(clip(el, rect))) continue;
      canvases.push({
        el, name: label(el), backing: [el.width, el.height], displayed: [rect.width, rect.height],
        widthRatio: el.width / (rect.width * devicePixelRatio),
        heightRatio: el.height / (rect.height * devicePixelRatio),
        fit: paintedCanvas(el, rect),
      });
    }

    const namedStage = namedStages.map((selector) => [...document.querySelectorAll(selector)]
      .find((el) => visible(el) && area(clip(el, el.getBoundingClientRect())))).find(Boolean);
    const stageElement = namedStage
      ?? canvases.reduce((largest, row) => !largest || row.displayed[0] * row.displayed[1] > largest.displayed[0] * largest.displayed[1] ? row : largest, null)?.el;
    const stage = stageElement && clip(stageElement, stageElement.getBoundingClientRect());
    const world = canvases.filter(({ el, fit }) => stageElement?.contains(el) && fit && area(intersect(fit.painted, stage)))
      .sort((a, b) => (Number(style(a.el).zIndex) || 0) - (Number(style(b.el).zIndex) || 0));
    // Main layers can share the same footprint. Smaller interface canvases get separate diagnostics.
    const paintedArea = ({ fit }) => fit ? area(fit.painted) : 0;
    const explicitCanvases = canvases.filter(({ el }) => el.matches('[data-ga-art-stage]'));
    const stageCandidates = namedStage?.matches('[data-ga-art-stage]') ? world : canvases;
    const largestPaintedArea = Math.max(0, ...stageCandidates.map(paintedArea));
    const stageCanvases = explicitCanvases.length ? explicitCanvases
      : stageCandidates.filter((row) => largestPaintedArea > 0 && paintedArea(row) === largestPaintedArea);
    return { style, opacity, visible, clip, canvases, stageCanvases, stageElement, stage, world };
  }

  function backgroundAlpha(colour) {
    if (colour === 'transparent') return 0;
    const alpha = colour.match(/\/\s*([\d.]+)(%)?\s*\)$/) ?? colour.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)(%)?\s*\)$/);
    return alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : 1;
  }
  function opaqueBackground(css) {
    if (backgroundAlpha(css.backgroundColor) === 1) return true;
    if (!css.backgroundImage.includes('gradient(')) return false;
    const colours = css.backgroundImage.match(/(?:rgba?|hsla?|oklch|oklab|lch|lab|color)\([^)]*\)/g) ?? [];
    return colours.length >= 2 && colours.every((colour) => backgroundAlpha(colour) === 1);
  }

  function layout({ style, opacity, visible, clip, canvases, stageCanvases, stageElement, stage, world }) {
    const covered = world.map(({ fit }) => intersect(fit.painted, stage));
    const outsideRects = [];
    const panels = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const rect = clip(el, el.getBoundingClientRect());
      if (!area(rect)) continue;
      if (el.matches(outside)) {
        outsideRects.push(rect);
        continue;
      }
      if (el.closest(outside)) continue;
      const css = style(el);
      if (!stageElement?.contains(el) && !el.contains(stageElement) &&
          (el.matches(`${namedPanels}, ${media}`) || backgroundAlpha(css.backgroundColor) > 0 || css.backgroundImage !== 'none')) {
        // A panel can overlap the stage. Only the portion outside the stage counts here.
        if (stage) {
          covered.push(
            intersect(rect, { ...viewport, bottom: stage.top }),
            intersect(rect, { ...viewport, top: stage.bottom }),
            intersect(rect, { ...viewport, left: stage.left, right: stage.left, top: stage.top, bottom: stage.bottom }),
            intersect(rect, { ...viewport, left: stage.right, top: stage.top, bottom: stage.bottom }),
          );
        } else {
          covered.push(rect);
        }
      }
      if (el === stageElement || el.contains(stageElement) || el.matches(`${media}, ${controls}`) ||
          area(rect) < 0.02 * area(viewport) || opacity(el) !== 1 || !opaqueBackground(css)) continue;
      const content = [];
      for (const child of el.querySelectorAll(`${media}, ${controls}`)) {
        if (visible(child)) content.push(clip(child, child.getBoundingClientRect(), rect));
      }
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const parent = node.parentElement;
        if (!node.textContent.trim() || !visible(parent) || backgroundAlpha(style(parent).color) === 0 ||
            parent.closest('script, style, template')) continue;
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) content.push(clip(parent, box, rect));
      }
      panels.push({ name: label(el), area: area(rect), contentShare: unionArea(content) / area(rect) });
    }
    // Explicit non-world backgrounds count once, even if a panel's geometry crosses them.
    const excluded = covered.flatMap((box) => outsideRects.map((rect) => intersect(box, rect)));
    const outsideArea = area(viewport) - unionArea(covered) + unionArea(excluded);
    return {
      dpr: devicePixelRatio,
      stage: stageElement ? label(stageElement) : null,
      canvases: canvases.map(({ el, fit, ...row }) => row),
      stageCanvases: stageCanvases.map(({ el, fit, ...row }) => row),
      outsideShare: Math.max(0, Math.min(1, outsideArea / area(viewport))),
      panels,
    };
  }

  function capture({ stage, world, opacity }) {
    if (!world.length) return null;
    const canvas = document.createElement('canvas');
    const dpr = devicePixelRatio;
    canvas.width = Math.max(1, Math.round(width(stage) * dpr));
    canvas.height = Math.max(1, Math.round(height(stage) * dpr));
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / width(stage), canvas.height / height(stage));
    for (const { el, fit } of world) {
      const rect = intersect(fit.painted, stage);
      ctx.save();
      ctx.globalAlpha = opacity(el);
      ctx.beginPath();
      ctx.rect(rect.left - stage.left, rect.top - stage.top, width(rect), height(rect));
      ctx.clip();
      ctx.drawImage(el, fit.drawn.left - stage.left, fit.drawn.top - stage.top, width(fit.drawn), height(fit.drawn));
      ctx.restore();
    }
    return canvas;
  }

  await new Promise(requestAnimationFrame);
  const first = geometry();
  const phase = window.__GA__?.phase?.() ?? null;
  const measurements = layout(first);
  const capturedAt = performance.now();
  const before = capture(first);
  if (!before) return { ...measurements, phase, motion: null, motionReason: 'stage could not be captured', lighting: null };
  const deadline = capturedAt + 500;
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, deadline - performance.now())));
  do {
    await new Promise(requestAnimationFrame);
  } while (performance.now() < deadline);
  const second = geometry();
  const intervalMs = performance.now() - capturedAt;
  const after = capture(second);
  const pixels = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const lighting = lightingPhases.includes(phase) ? statistics(pixelsAt640(before), [], true) : null;
  // A throttled or overloaded page can miss the capture window. Such a pair
  // cannot establish the prescribed 500 ms motion rate.
  const movement = after && intervalMs <= 550 ? motion(pixels(before), pixels(after)) : null;
  return { ...measurements, phase, motionIntervalMs: intervalMs, motion: movement ? { intervalMs, ...movement } : null,
    motionReason: intervalMs > 550 ? 'capture missed the 500–550 ms window' : !after ? 'follow-up stage could not be captured' : null, lighting };
}

const PHASE_PAIRS = [['day', 'night'], ['calm', 'event']];

function phasePairs(pkg) {
  const declaration = pkg.manifest.art?.lightingPhases;
  if (declaration === undefined) return PHASE_PAIRS;
  if (Array.isArray(declaration) && declaration.length === 2 && declaration[0] !== declaration[1] &&
      declaration.every((phase) => typeof phase === 'string' && phase.trim())) {
    return [declaration];
  }
  throw new Error('art.lightingPhases must contain two distinct phase IDs in bright, dark order');
}

export async function measureArtFrame(page, { lightingPhases = PHASE_PAIRS.flat() } = {}) {
  const attempts = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const frame = await evaluateWithPixels(page, probeArtFrame, { lightingPhases });
    attempts.push({ intervalMs: frame.motionIntervalMs ?? null, reason: frame.motionReason });
    if (!(frame.motionIntervalMs > 550) || attempt === 2) return { ...frame, motionAttempts: attempts };
  }
}

function lightingReport(frames, pairs) {
  const measurements = [];
  const unpaired = [];
  const groups = new Map();
  for (const frame of frames) {
    const key = JSON.stringify([frame.viewport, frame.seed, frame.stage]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(frame);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.step - b.step);
    for (const [bright, dark] of pairs) {
      const brightFrames = group.filter(({ phase }) => phase === bright);
      const darkFrames = group.filter(({ phase }) => phase === dark);
      if (!brightFrames.length && !darkFrames.length) continue;
      if (!darkFrames.length) unpaired.push(...brightFrames.map(({ id }) => id));
      for (const shot of darkFrames) {
        const previous = brightFrames.findLast(({ step }) => step <= shot.step) ?? brightFrames[0];
        if (!shot.lighting || !previous?.lighting) {
          unpaired.push(shot.id);
          continue;
        }
        const { chromaticShare, lightP98 } = shot.lighting;
        const ratio = previous.lighting.chromaticShare ? chromaticShare / previous.lighting.chromaticShare : null;
        measurements.push({
          bright: previous.id, dark: shot.id, brightChromaticShare: previous.lighting.chromaticShare,
          darkChromaticShare: chromaticShare, ratio, darkLightP98: lightP98,
          meetsRetentionTarget: ratio === null ? null : ratio >= 0.4,
          meetsLightTarget: lightP98 >= 0.75,
        });
      }
    }
  }
  return { phasePairs: pairs, pairs: measurements, unpaired };
}

export function evaluateArtFrames(frames, pairs = PHASE_PAIRS) {
  const failures = { A1: [], A2: [], A8: [], A9: [] };
  const missing = { A1: [], A8: [] };
  for (const { id, canvases, stageCanvases = canvases, outsideShare, motion, motionReason, motionAttempts, panels } of frames) {
    if (!stageCanvases.length) missing.A1.push(id);
    for (const canvas of stageCanvases) {
      if (canvas.widthRatio < 0.95 || canvas.heightRatio < 0.95) failures.A1.push({ id, ...canvas });
    }
    if (outsideShare > 0.02) failures.A2.push({ id, outsideShare });
    if (!motion) missing.A8.push({ id, reason: motionReason ?? 'missing motion capture', attempts: motionAttempts ?? [] });
    else if (motion.movingShare < 0.003 || motion.movingShare > 0.25 || motion.movingCells < 3) {
      failures.A8.push({ id, ...motion });
    }
    for (const panel of panels) {
      if (panel.contentShare < 0.5) failures.A9.push({ id, ...panel });
    }
  }
  const checks = Object.fromEntries(Object.entries(failures).map(([id, problems]) => {
    const unavailable = missing[id] ?? [];
    const status = problems.length ? 'FAIL' : !frames.length || unavailable.length ? 'NOT_RUN' : 'PASS';
    return [id, { status, problems, unavailable }];
  }));
  const A7 = lightingReport(frames, pairs);
  const failed = Object.keys(checks).filter((id) => checks[id].status === 'FAIL');
  const incomplete = Object.keys(checks).filter((id) => checks[id].status === 'NOT_RUN');
  const details = { checks, A7, frames };
  if (failed.length) return result('FAIL', `Live art checks failed: ${failed.join(', ')}`, details);
  if (incomplete.length) return result('NOT_RUN', `Live art checks need measurable frames: ${incomplete.join(', ')}`, details);
  return result('PASS', `A1, A2, A8 and A9 pass on all ${frames.length} frames`, details);
}

async function replayPlan(page, pkg, seed, planned, lightingPhases) {
  return page.evaluate(({ seed, playtest, planned, lightingPhases }) => {
    const game = window.__GA__;
    const run = window.__GA_AGENTS__.episode('informed', seed, { ...playtest, keepTrace: true });
    if (run.error) throw new Error(run.error);
    const { trace } = run;
    const stops = new Set(planned.map((step) => step === 'end' ? trace.length : Math.min(step, trace.length)));
    if (typeof game.phase === 'function') {
      game.reset(seed);
      let previous = null;
      for (let step = 0; step <= trace.length; step++) {
        const phase = game.phase();
        if (phase !== previous && lightingPhases.includes(phase)) stops.add(step);
        previous = phase;
        if (step < trace.length) {
          const action = game.legalActions().find(({ id }) => id === trace[step]);
          if (!action) throw new Error(`Art replay action disappeared: ${trace[step]}`);
          game.step(action);
        }
      }
    }
    return { trace, stops: [...stops].sort((a, b) => a - b) };
  }, { seed, playtest: pkg.playtest, planned, lightingPhases });
}

// Standalone verification suite. The art-shot writer can instead call measureArtFrame
// on its existing pages and pass the collected frame rows to evaluateArtFrames.
export async function artLiveChecks(ctx, capture) {
  const { browser, pkg, base } = ctx;
  const plan = shotPlan(pkg);
  const pairs = phasePairs(pkg);
  const lightingPhases = pairs.flat();
  const frames = [];
  for (const viewport of plan.freezeViewports) {
    const { width, height, dpr } = artViewport(pkg.manifest, viewport);
    for (const seed of plan.seeds) {
      const { page, context, agentReady, readinessError, errors, httpStatus } = await openGame(browser, pkg, base,
        { seed, fast: false, viewport: { width, height }, deviceScaleFactor: dpr });
      try {
        if (!agentReady) return result('NOT_RUN', `${viewport} browser agent unavailable (HTTP ${httpStatus}): ${readinessError}`, { errors, frames });
        const { trace, stops } = await replayPlan(page, pkg, seed, plan.steps, lightingPhases);
        // Agent search can leave effects in the renderer outside the game snapshot.
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(gameReady, null, { polling: 50, timeout: BROWSER_READY_MS });
        await page.evaluate((s) => window.__GA__.reset(s), seed);
        let at = 0;
        for (const step of stops) {
          while (at < step) {
            await page.evaluate((id) => {
              const action = window.__GA__.legalActions().find((candidate) => candidate.id === id);
              if (!action) throw new Error(`Art replay action disappeared: ${id}`);
              window.__GA__.step(action);
            }, trace[at++]);
          }
          await page.waitForTimeout(700);
          const id = `s${seed}-t${String(step).padStart(3, '0')}-${viewport}`;
          frames.push({ id, seed, step, viewport, ...await measureArtFrame(page, { lightingPhases }) });
          await capture?.(page, id);
        }
      } finally { await context.close(); }
    }
  }
  const live = evaluateArtFrames(frames, pairs);
  const staging = await artStagingChecks(ctx);
  const status = [live.status, staging.status].includes('FAIL') ? 'FAIL'
    : [live.status, staging.status].includes('NOT_RUN') ? 'NOT_RUN' : 'PASS';
  return result(status, `${live.summary}; ${staging.summary}`, { ...live.details, staging });
}
