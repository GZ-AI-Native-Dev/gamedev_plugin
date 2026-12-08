import { DEFAULTS, openGame } from './runtime.mjs';
import { canvasTextSkipped, gamePlatforms, isCanvasOnly, orient, platformSkipped, VIEWPORTS } from './presentation.mjs';

// Machado, Oliveira and Fernandes (2009), severity 1.0, linear sRGB.
// https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html
const visionMatrices = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.011820, 0.042940, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.303900],
  ],
};
export const VISION_MODES = Object.keys(visionMatrices);
const linearize = (n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
const linearBytes = Array.from({ length: 256 }, (_, n) => linearize(n / 255));
const linearChannel = (n) => linearBytes[n] ?? linearize(n / 255);
const encode = (n) => Math.round(255 * Math.min(1, n < 0.0031308
  ? 12.92 * Math.max(0, n) : 1.055 * n ** (1 / 2.4) - 0.055));

export function simulateRgb([r, g, b], mode) {
  if (mode === 'normal') return [r, g, b];
  const [red, green, blue] = [linearChannel(r), linearChannel(g), linearChannel(b)];
  return visionMatrices[mode].map(([x, y, z]) => encode(x * red + y * green + z * blue));
}

export function contrastRatio(foreground, background) {
  const luminance = (rgb) => [0.2126, 0.7152, 0.0722]
    .reduce((sum, weight, i) => sum + weight * linearize(rgb[i] / 255), 0);
  const [a, b] = [luminance(foreground), luminance(background)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function contrastByVision(foreground, background) {
  return Object.fromEntries(['normal', ...VISION_MODES].map((mode) => [mode,
    contrastRatio(simulateRgb(foreground, mode), simulateRgb(background, mode))]));
}

// Pixel floors in CSS pixels. 1080p uses the existing readability threshold.
export const A11Y_VIEWPORTS = {
  desktop: VIEWPORTS.desktop,
  fullHD: VIEWPORTS.reference,
  phone: VIEWPORTS.phone,
  landscape: orient(VIEWPORTS.phone, 'landscape'),
};
const A11Y_MIN_TEXT = 16;
const A11Y_TOUCH_TARGET = 44;

async function inspectScreen(page, {
  minTextPx = A11Y_MIN_TEXT, minContrast = DEFAULTS.thresholds.minContrast, touch = false,
} = {}) {
  const screen = await page.evaluate(() => {
    const visible = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const inViewport = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 &&
      r.top < innerHeight && r.left < innerWidth;
    const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const styles = new Map();
    const css = (el) => {
      if (!styles.has(el)) styles.set(el, getComputedStyle(el));
      return styles.get(el);
    };
    const parse = (color) => /^rgba?\(([\d.,\s]+)\)$/.exec(color)?.[1].split(',').map(Number);
    const media = [...document.querySelectorAll('canvas, img, video, svg, iframe')]
      .filter(visible).map((el) => el.getBoundingClientRect()).filter(inViewport);
    function solidBackground(el, rects) {
      const overMedia = () => media.some((area) => rects.some((rect) => overlap(area, rect)));
      let solid;
      for (let node = el; node; node = node.parentElement) {
        const style = css(node);
        if (+style.opacity !== 1 || style.filter !== 'none' || style.mixBlendMode !== 'normal' ||
            style.backdropFilter !== 'none') return null;
        if (solid) continue;
        if (style.backgroundImage !== 'none') return null;
        const paint = parse(style.backgroundColor);
        if (!paint || (paint.length === 4 && paint[3] > 0 && paint[3] < 1)) return null;
        if (paint.length === 3 || paint[3] === 1) {
          if ((node === document.body || node === document.documentElement) &&
              overMedia()) return null;
          solid = paint.slice(0, 3);
        }
      }
      return solid ?? (overMedia() ? null : [255, 255, 255]);
    }

    const text = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const label = node.textContent.trim();
      const el = node.parentElement;
      if (!label || el.closest('script, style, noscript, template, [inert]') || !visible(el)) continue;
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter(inViewport);
      if (!rects.length) continue;
      const style = css(el);
      const foreground = parse(style.color);
      text.push({
        label: label.slice(0, 80),
        px: parseFloat(style.fontSize),
        foreground: foreground && (foreground.length === 3 || foreground[3] === 1) ? foreground.slice(0, 3) : null,
        background: solidBackground(el, rects),
      });
    }
    const controls = [...document.querySelectorAll(
      'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [data-ga-action]',
    )].filter((el) => !el.matches(':disabled, [aria-disabled="true"]') && !el.closest('[inert]') &&
      visible(el) && inViewport(el.getBoundingClientRect())).map((el) => {
      const { width, height } = el.getBoundingClientRect();
      return { label: (el.getAttribute('aria-label') || el.textContent.trim() || el.id || el.tagName).slice(0, 80), width, height };
    });
    return { text, controls };
  });
  const findings = [];
  const manualContrast = [];
  for (const { label, px, foreground, background } of screen.text) {
    if (px < minTextPx) findings.push({ kind: 'text-size', label, px, minTextPx });
    if (!foreground || !background) {
      manualContrast.push(label);
      continue;
    }
    const ratios = contrastByVision(foreground, background);
    const failing = Object.keys(ratios).filter((mode) => ratios[mode] < minContrast);
    if (failing.length) findings.push({ kind: 'contrast', label, ratios, failing, minContrast });
  }
  if (touch) {
    for (const { label, width, height } of screen.controls) {
      if (Math.min(width, height) < A11Y_TOUCH_TARGET) {
        findings.push({ kind: 'touch-target', label, width, height, minPx: A11Y_TOUCH_TARGET });
      }
    }
  }
  return { findings, manualContrast, textRuns: screen.text.length, controls: screen.controls.length };
}

export async function a11ySuite({ browser, pkg, base }) {
  if (isCanvasOnly(pkg.manifest)) return canvasTextSkipped();
  const { phone, landscape } = pkg.languages.viewports ?? {};
  const { orientation } = pkg.manifest;
  const platforms = gamePlatforms(pkg.manifest);
  const views = {};
  if (platforms.includes('desktop')) {
    views.desktop = orient(A11Y_VIEWPORTS.desktop, orientation);
    views.fullHD = orient(A11Y_VIEWPORTS.fullHD, orientation);
  }
  if (platforms.includes('phone')) {
    views.phone = orient(phone || A11Y_VIEWPORTS.phone, orientation);
    if (landscape && orientation !== 'portrait') views.landscape = landscape === true ? A11Y_VIEWPORTS.landscape : landscape;
  }
  const locales = pkg.languages.locales.length ? pkg.languages.locales : [undefined];
  const rows = [], unavailable = [];
  for (const [view, { width, height, dpr = 1 }] of Object.entries(views)) {
    const touch = view === 'phone' || view === 'landscape';
    const device = { newContext: (options) => browser.newContext({ ...options, isMobile: touch, hasTouch: touch }) };
    for (const lang of locales) {
      const game = await openGame(device, pkg, base, {
        viewport: { width, height }, deviceScaleFactor: dpr, lang, fast: false,
      });
      const scope = `${view} ${lang}`;
      try {
        if (!game.apiReady) {
          unavailable.push(`${scope}: ${game.readinessError || 'Game API unavailable'}`);
          continue;
        }
        const options = {
          touch,
          minTextPx: view === 'fullHD' ? pkg.thresholds.minFontPx1080 : A11Y_MIN_TEXT,
          minContrast: pkg.thresholds.minContrast,
        };
        const settle = () => game.page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const scan = async (phase) => {
          await settle();
          const screen = await inspectScreen(game.page, options);
          rows.push({ view, lang, phase, viewport: { width, height, dpr }, ...screen });
          if (screen.textRuns <= screen.manualContrast.length) {
            unavailable.push(`${scope} ${phase}: no text contrast measured in DOM; review the rendered frame`);
          }
          if (touch && !screen.controls) {
            unavailable.push(`${scope} ${phase}: no DOM touch targets measured; review the rendered controls`);
          }
        };
        await scan('opening');

        // Use the rules API to expose one more UI state. Physical input is reviewed separately.
        const acted = await game.page.evaluate(() => {
          const api = window.__GA__;
          const action = api.status() === 'playing' && api.legalActions().find(({ idle }) => !idle);
          if (!action) return false;
          api.step(action);
          return true;
        });
        if (acted) await scan('after-action');
        if (game.errors.length) unavailable.push(`${scope}: ${game.errors[0]}`);
      } finally {
        await game.context.close();
      }
    }
  }

  const findings = rows.flatMap(({ view, lang, phase, findings }) =>
    findings.map((finding) => ({ view, lang, phase, ...finding })));
  const status = findings.length ? 'FAIL' : unavailable.length ? 'NOT_RUN' : 'PASS';
  const summary = findings.length
    ? `${findings.length} accessibility findings · ${findings[0].view} ${findings[0].lang}: ${findings[0].kind} on "${findings[0].label}"`
    : unavailable[0] || `text and touch measurements passed on ${rows.length} sampled screens`;
  return { status, summary, details: { rows, findings, unavailable,
    skipped: ['desktop', 'phone'].filter((platform) => !platforms.includes(platform)).map(platformSkipped) } };
}
