// Store covers: no-text key art plus a title set in code, per ratio and per locale.
// Render key art at the requested output ratio. Place the localized title inside its safe area.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { escapeHTML as esc, sha256 } from './encoding.mjs';
import { UsageError } from './runtime.mjs';
import { cjkLocale } from './presentation.mjs';

export const RATIOS = {
  '16x9': { width: 1920, height: 1080, min: [1280, 720], box: [0.2, 0.05, 0.8, 0.3] },
  '3x4': { width: 1200, height: 1600, min: [900, 1200], box: [0.08, 0.05, 0.92, 0.26] },
};
const HUB_COVER = { width: 640, height: 360 };
// A cover logo must stay readable as a 640 × 360 hub card: ink height ≥ 8% of the cover (≥ 29 px on the card).
const MIN_LOGO_SHARE = 0.08;
// Web accessibility 2.x non-text contrast for the logo edge against the art behind it.
const MIN_EDGE_CONTRAST = 3;
// Shared with the GIF frame check: one 4-bit colour covering more than 99.5% of the frame is a blank frame.
export const BLANK_SHARE = 0.995;
const origin = 'http://pack.invalid';
const hex = /^#[0-9a-f]{6}$/i;

function luminance(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Share of pixels in the most common colour after 4-bit quantisation (1 = one flat colour). */
export function dominantShare(raw, channels = 3) {
  const bins = new Uint32Array(4096);
  let best = 0;
  for (let i = 0; i < raw.length; i += channels) {
    const key = ((raw[i] >> 4) << 8) | ((raw[i + 1] >> 4) << 4) | (raw[i + 2] >> 4);
    if (++bins[key] > best) best = bins[key];
  }
  return best / (raw.length / channels);
}

/**
 * Shorten a title into a cover logo: drop a subtitle after a colon or dash, then allow at most four
 * English words or eight CJK characters. Longer titles need an explicit short logo in store/cover.json.
 */
export function logoText(title, locale, { uppercase = true } = {}) {
  if (typeof title !== 'string' || !title.trim()) throw new UsageError(`${locale} title is missing`);
  const short = title.split(/\s*[:：|｜]\s*|\s+[—–-]\s+|\s*——\s*/u)[0].trim();
  if (!cjkLocale(locale)) {
    const words = short.split(/\s+/u).filter((word) => /\p{L}|\p{N}/u.test(word));
    if (!words.length || words.length > 4) {
      throw new UsageError(`${locale} cover logo "${short}" has ${words.length} words; covers take 1–4. Put a shorter logo in store/cover.json title.${locale}`);
    }
    return uppercase ? short.toLocaleUpperCase(locale) : short;
  }
  const letters = [...short].filter((ch) => /\p{L}|\p{N}/u.test(ch)).length;
  if (!letters || letters > 8) {
    throw new UsageError(`${locale} cover logo "${short}" has ${letters} characters; covers take 1–8. Put a shorter logo in store/cover.json title.${locale}`);
  }
  return short;
}

/** Split a logo into one or two balanced lines; the fitter keeps whichever layout sets larger type. */
function layouts(text, locale) {
  const options = [[text]];
  if (!cjkLocale(locale)) {
    const words = text.split(/\s+/);
    for (let i = 1; i < words.length; i++) options.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  } else {
    const chars = [...text];
    if (chars.length >= 5) {
      const half = Math.ceil(chars.length / 2);
      options.push([chars.slice(0, half).join(''), chars.slice(half).join('')]);
    }
  }
  return options;
}

/** Check key art exists at the right ratio and size, and is not a blank frame. */
export async function readKeyart(file, ratio) {
  const spec = RATIOS[ratio];
  let bytes;
  try { bytes = await readFile(file); } catch (error) {
    if (error.code === 'ENOENT') {
      throw new UsageError(`${path.basename(file)} is missing from store/. Add no-text key art, or run ga pack <dir> --keyart to have an image tool draw it.`);
    }
    throw error;
  }
  const image = sharp(bytes);
  const { width, height, format, pages } = await image.metadata();
  if (!['png', 'jpeg', 'webp'].includes(format) || (pages ?? 1) !== 1) throw new UsageError(`${path.basename(file)} must be a still PNG, JPEG or WebP`);
  const want = spec.width / spec.height;
  if (Math.abs(width / height - want) / want > 0.02) {
    throw new UsageError(`${path.basename(file)} is ${width}×${height}; it must be ${ratio.replace('x', ':')} (within 2%)`);
  }
  if (width < spec.min[0] || height < spec.min[1]) {
    throw new UsageError(`${path.basename(file)} is ${width}×${height}; it must be at least ${spec.min.join('×')}`);
  }
  const small = await image.clone().resize(160, Math.round(160 * height / width), { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const share = dominantShare(small);
  if (share > BLANK_SHARE) throw new UsageError(`${path.basename(file)} is ${(share * 100).toFixed(1)}% one colour; it looks blank`);
  return { bytes, width, height, sha256: sha256(bytes) };
}

function page({ width, height, box, lines, style, tilt, background, fontFace, family, weight }) {
  const [x0, y0, x1, y1] = box;
  const fill = Array.isArray(style.fill) ? `linear-gradient(180deg, ${style.fill[0]} 18%, ${style.fill[1]} 92%)` : style.fill;
  const text = lines.map(esc).join('<br>');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFace}
html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:transparent}
#art{position:absolute;inset:0;width:${width}px;height:${height}px;display:block}
#scrim{position:absolute;left:${(x0 - 0.12) * width}px;top:${(y0 - 0.12) * height}px;width:${(x1 - x0 + 0.24) * width}px;height:${(y1 - y0 + 0.24) * height}px;
  background:radial-gradient(closest-side, ${style.scrimColor} 0%, transparent 100%);opacity:${style.scrim}}
#box{position:absolute;left:${x0 * width}px;top:${y0 * height}px;width:${(x1 - x0) * width}px;height:${(y1 - y0) * height}px;
  display:flex;align-items:center;justify-content:center}
#logo{position:relative;transform:rotate(${tilt}deg);font-family:${family};font-weight:${weight};line-height:.96;
  text-align:center;white-space:nowrap;letter-spacing:${style.tracking}em}
#logo span{display:block}
.l{position:absolute;inset:0}
.stroke{color:${style.stroke};-webkit-text-stroke:${style.outer * 2}em ${style.stroke};
  filter:drop-shadow(0 ${style.drop}em 0 ${style.shade}) drop-shadow(0 ${style.drop * 1.6}em ${style.drop * 2.2}em rgba(0,0,0,.42))}
.rim{color:${style.rim};-webkit-text-stroke:${style.inner * 2}em ${style.rim}}
.fill{background:${fill};-webkit-background-clip:text;background-clip:text;color:transparent}
.ghost{visibility:hidden}
</style></head><body>
<img id="art" src="${background}" alt="">
<div id="scrim"></div>
<div id="box"><div id="logo"><span class="ghost">${text}</span><span class="l stroke">${text}</span><span class="l rim">${text}</span><span class="l fill">${text}</span></div></div>
</body></html>`;
}

async function measureInk(tab) {
  await tab.evaluate(() => { for (const id of ['art', 'scrim']) document.getElementById(id).style.visibility = 'hidden'; });
  const alpha = await tab.screenshot({ type: 'png', omitBackground: true });
  await tab.evaluate(() => { for (const id of ['art', 'scrim']) document.getElementById(id).style.visibility = ''; });
  const { data, info } = await sharp(alpha).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[y * info.width + x] > 24) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

async function fit(pageHandle, family) {
  return pageHandle.evaluate(async (family) => {
    await document.fonts.ready;
    const loaded = !family || [...document.fonts].some((face) => face.family.replaceAll('"', '') === family && face.status === 'loaded');
    const box = document.getElementById('box').getBoundingClientRect();
    const logo = document.getElementById('logo');
    const ghost = logo.querySelector('.ghost');
    // Stroke and shadow reach about 0.16em past the glyph box; keep them inside the safe zone.
    const pad = 0.16;
    let lo = 8, hi = 900;
    while (hi - lo > 1) {
      const size = (lo + hi) / 2;
      logo.style.fontSize = size + 'px';
      const r = ghost.getBoundingClientRect();
      const ok = r.width + 2 * pad * size <= box.width && r.height + 2 * pad * size <= box.height;
      if (ok) lo = size; else hi = size;
    }
    logo.style.fontSize = Math.floor(lo) + 'px';
    return { size: Math.floor(lo), loaded };
  }, family);
}

/** Compose every cover for one locale. Returns measured facts per ratio. */
export async function composeCovers({ browser, store, locale, logo, art, font, style, boxes, tilt }) {
  const results = {};
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  try {
    for (const ratio of Object.keys(RATIOS)) {
      const { width, height } = RATIOS[ratio];
      const box = boxes[ratio];
      const background = await sharp(art[ratio].bytes).resize(width, height, { fit: 'cover', kernel: 'lanczos3' }).png().toBuffer();
      const tab = await context.newPage();
      try {
        await tab.setViewportSize({ width, height });
        await tab.route(origin + '/**', (route) => {
          const url = new URL(route.request().url()).pathname;
          if (url === '/art.png') return route.fulfill({ contentType: 'image/png', body: background });
          if (url === '/display' && font.bytes) return route.fulfill({ contentType: font.mime, body: font.bytes });
          return route.fulfill({ status: 404 });
        });
        const family = [font.family && JSON.stringify(font.family), '"PingFang SC"', '"Hiragino Sans GB"', '"Noto Sans CJK SC"',
          '"Source Han Sans SC"', '"Microsoft YaHei"', 'sans-serif'].filter(Boolean).join(', ');
        const fontFace = font.bytes ? `@font-face{font-family:${JSON.stringify(font.family)};src:url("${origin}/display");font-weight:${style.weight};}` : '';
        let best = null;
        for (const lines of layouts(logo, locale)) {
          // Latin display faces rarely carry Han glyphs; the CJK fallback is set at its heaviest weight.
          const weight = locale === 'en' ? style.weight : style.cjkWeight;
          const html = page({ width, height, box, lines, style, tilt, background: `${origin}/art.png`, fontFace, family, weight });
          await tab.route(origin + '/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
          await tab.goto(origin + '/');
          await tab.unroute(origin + '/');
          const { size, loaded } = await fit(tab, font.bytes ? font.family : null);
          if (font.bytes && !loaded) throw new UsageError(`display font ${font.family} did not load`);
          if (!best || size > best.size) best = { size, lines, html };
        }
        await tab.route(origin + '/', (route) => route.fulfill({ contentType: 'text/html', body: best.html }));
        await tab.goto(origin + '/');
        let fontPx = (await fit(tab, font.bytes ? font.family : null)).size;
        await tab.waitForFunction(() => document.getElementById('art').complete);
        // Measure the real ink of the logo (strokes, rotation and shadow included) on a transparent page,
        // and step the type down until that ink sits inside the safe zone.
        const zone = { left: box[0] * width, top: box[1] * height, right: box[2] * width, bottom: box[3] * height };
        let ink;
        for (let attempt = 0; ; attempt++) {
          ink = await measureInk(tab);
          if (!ink) throw new UsageError(`${locale} ${ratio} cover logo rendered no pixels`);
          const inside = ink.left >= zone.left && ink.top >= zone.top && ink.left + ink.width <= zone.right && ink.top + ink.height <= zone.bottom;
          if (inside) break;
          if (attempt === 12) throw new UsageError(`${locale} ${ratio} cover logo leaves its safe zone (${JSON.stringify(ink)})`);
          fontPx = Math.floor(fontPx * 0.96);
          await tab.evaluate((px) => { document.getElementById('logo').style.fontSize = px + 'px'; }, fontPx);
        }
        const png = await tab.screenshot({ type: 'png' });
        const share = ink.height / height;
        if (share < MIN_LOGO_SHARE) {
          throw new UsageError(`${locale} ${ratio} cover logo is ${(share * 100).toFixed(1)}% of the cover height; it needs ${MIN_LOGO_SHARE * 100}%. Use a shorter logo or a larger logo box`);
        }
        // Contrast against the mean art colour inside the logo ink box.
        const under = await sharp(background).extract(ink).resize(1, 1, { kernel: 'cubic' }).removeAlpha().raw().toBuffer();
        const behind = toHex([...under]);
        // The band rule already keeps each letter shape intact (fill, rim and stroke separate from each
        // other). Here at least one band must stand out from the art so the logo reads as an object.
        const fills = Array.isArray(style.fill) ? style.fill : [style.fill];
        const edge = Math.max(...[...fills, style.rim, style.stroke].map((c) => contrast(c, behind)));
        if (edge < MIN_EDGE_CONTRAST) {
          throw new UsageError(`${locale} ${ratio} cover logo contrast is ${edge.toFixed(2)}:1 against the art (${behind}); it needs ${MIN_EDGE_CONTRAST}:1`);
        }
        const base = path.join(store, `cover-${ratio}.${locale}`);
        await writeFile(base + '.png', png);
        await sharp(png).webp({ quality: 90, effort: 6 }).toFile(base + '.webp');
        results[ratio] = { png: `store/cover-${ratio}.${locale}.png`, webp: `store/cover-${ratio}.${locale}.webp`, width, height,
          lines: best.lines, fontPx, ink, box: box.map((v) => Number(v.toFixed(4))), logoShare: Number(share.toFixed(4)),
          edgeContrast: Number(edge.toFixed(2)), behind };
      } finally {
        await tab.close();
      }
    }
  } finally {
    await context.close();
  }
  return results;
}

export async function hubCover(store, locale, budget) {
  const file = path.join(store, `hub-cover.${locale}.webp`);
  const info = await sharp(path.join(store, `cover-16x9.${locale}.png`))
    .resize(HUB_COVER.width, HUB_COVER.height, { kernel: 'lanczos3' }).webp({ quality: 88, effort: 6 }).toFile(file);
  if (info.size > budget) throw new UsageError(`hub cover is ${info.size} bytes; the hub budget is ${budget}`);
  return { webp: `store/hub-cover.${locale}.webp`, ...HUB_COVER, bytes: info.size, budget };
}

export function checkStyle(style) {
  const colors = [...(Array.isArray(style.fill) ? style.fill : [style.fill]), style.stroke, style.rim, style.shade, style.scrimColor];
  if (!colors.every((c) => hex.test(c))) throw new UsageError('store/cover.json colours must be six-digit hex values');
  if (Array.isArray(style.fill) && style.fill.length !== 2) throw new UsageError('store/cover.json fill takes one colour or [top, bottom]');
  const fills = Array.isArray(style.fill) ? style.fill : [style.fill];
  // The letter is drawn as bands from the inside out: fill, rim, stroke. Each pair of touching bands must
  // separate at the non-text contrast level, so the letter shape survives whatever the art does.
  const fillRim = Math.min(...fills.map((c) => contrast(c, style.rim)));
  const rimStroke = contrast(style.rim, style.stroke);
  if (fillRim < MIN_EDGE_CONTRAST) throw new UsageError(`logo fill and rim contrast is ${fillRim.toFixed(2)}:1; it needs ${MIN_EDGE_CONTRAST}:1`);
  if (rimStroke < MIN_EDGE_CONTRAST) throw new UsageError(`logo rim and stroke contrast is ${rimStroke.toFixed(2)}:1; it needs ${MIN_EDGE_CONTRAST}:1`);
  return { ...style, bands: { fillRim: Number(fillRim.toFixed(2)), rimStroke: Number(rimStroke.toFixed(2)) } };
}
