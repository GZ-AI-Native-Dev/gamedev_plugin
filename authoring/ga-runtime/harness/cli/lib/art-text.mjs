// This probe runs in the page. Measure DOM text lines and confirm that a painted
// element is in front before treating a geometric intersection as an obstruction.
export function textOcclusions() {
  const minimumShare = .15;
  const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const intersection = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  const name = (el) => el.id ? `#${el.id}` : `${el.localName}${[...el.classList].map((c) => `.${c}`).join('')}`;
  const alpha = (color) => {
    if (color === 'transparent') return 0;
    const part = color.match(/^rgba\([^)]+,\s*([\d.]+)\)$/) ?? color.match(/\/\s*([\d.]+)(%)?\s*\)$/);
    return part ? Number(part[1]) / (part[2] ? 100 : 1) : 1;
  };
  const backgroundAlpha = (style) => {
    if (style.backgroundImage.includes('url(')) return 1;
    const stops = style.backgroundImage.match(/(?:rgba?|hsla?|color|(?:ok)?lab|(?:ok)?lch)\([^()]*\)|\btransparent\b/g) ?? [];
    return Math.max(alpha(style.backgroundColor), ...stops.map(alpha));
  };
  const styles = new Map();
  const styleOf = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  };
  const opacities = new Map();
  const opacityOf = (el) => {
    if (!el) return 1;
    if (!opacities.has(el)) {
      const style = styleOf(el);
      opacities.set(el, style.display === 'none' ? 0 : Number(style.opacity) * opacityOf(el.parentElement));
    }
    return opacities.get(el);
  };
  const paints = new Map();
  const addPaint = (el, bounds) => {
    const onScreen = bounds.map((rect) => intersection(rect, viewport)).filter(area);
    if (onScreen.length) paints.set(el, (paints.get(el) ?? []).concat(onScreen));
  };
  const backgrounds = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const style = styleOf(el);
    if (style.visibility !== 'visible') continue;
    const fill = backgroundAlpha(style) * opacityOf(el);
    if (fill === 0) continue;
    const boxes = [...el.getClientRects()];
    // A translucent backdrop across the viewport tints the entire scene. Its
    // foreground card and any other painted children are evaluated separately.
    if (fill < 1 && boxes.some((box) => area(intersection(box, viewport)) === area(viewport))) continue;
    // A tint under half opacity leaves the text readable; it does not cover it.
    if (fill < .5) continue;
    addPaint(el, boxes);
    if (paints.has(el)) backgrounds.add(el);
  }
  const lines = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement, text = node.textContent.trim();
    if (!text || el.closest('script, style, noscript, template')) continue;
    const style = styleOf(el);
    if (style.visibility !== 'visible' || !opacityOf(el) || alpha(style.webkitTextFillColor || style.color) === 0) continue;
    range.selectNodeContents(node);
    const boxes = [...range.getClientRects()];
    for (const box of boxes) if (area(intersection(box, viewport))) lines.push({ el, text, box });
    if (!backgrounds.has(el)) addPaint(el, boxes);
  }

  const forceHitTest = document.createElement('style');
  forceHitTest.textContent = '* { pointer-events: auto !important }';
  document.head.append(forceHitTest);
  const viewportPoints = [0.01, .5, .99].flatMap((x) =>
    [0.01, .5, .99].map((y) => [x * innerWidth, y * innerHeight]));
  const fillsViewport = (el) => [...el.getClientRects()].some((rect) =>
    area(intersection(rect, viewport)) === area(viewport)) &&
    viewportPoints.every(([x, y]) => document.elementsFromPoint(x, y).includes(el));
  const paintedInset = (el, pseudo) => {
    const style = getComputedStyle(el, pseudo);
    return style.visibility === 'visible' && style.display !== 'none' &&
      Number(style.opacity) > 0 && backgroundAlpha(style) > 0 &&
      ['fixed', 'absolute'].includes(style.position) &&
      parseFloat(style.width) >= innerWidth && parseFloat(style.height) >= innerHeight &&
      [style.top, style.right, style.bottom, style.left].every((offset) => parseFloat(offset) <= 0);
  };
  function backdropFor(dialog) {
    if (dialog.matches(':modal') && paintedInset(dialog, '::backdrop')) return dialog;
    // Custom modals can paint the backdrop on the dialog or on its overlay wrapper.
    for (let el = dialog; el && el !== document.body; el = el.parentElement) {
      const style = styleOf(el);
      if (!['fixed', 'absolute'].includes(style.position) || !fillsViewport(el)) continue;
      if (backgroundAlpha(style) > 0 || ['::before', '::after'].some((pseudo) => {
        const content = getComputedStyle(el, pseudo).content;
        return content !== 'none' && content !== 'normal' && paintedInset(el, pseudo);
      })) return el;
    }
    return null;
  }
  // Sample within the geometric intersection, so narrow strips still get hit-tested.
  // The browser accounts for stacking contexts, clipping and rounded corners.
  const frontShare = (subject, covering, overlap) => {
    const grid = 5;
    let front = 0;
    for (let row = 0; row < grid; row++) for (let col = 0; col < grid; col++) {
      const x = overlap.left + (col + .5) * (overlap.right - overlap.left) / grid;
      const y = overlap.top + (row + .5) * (overlap.bottom - overlap.top) / grid;
      const stack = document.elementsFromPoint(x, y);
      const subjectIndex = stack.indexOf(subject), coveringIndex = stack.indexOf(covering);
      if (coveringIndex !== -1 && coveringIndex < subjectIndex) front++;
    }
    return front / (grid * grid);
  };
  const findings = new Map();
  try {
    const dialogs = [...document.querySelectorAll('[aria-modal="true"]')].filter((dialog) =>
      !dialog.closest('[hidden], [aria-hidden="true"]') && dialog.getClientRects().length &&
      styleOf(dialog).visibility === 'visible' && opacityOf(dialog));
    const modals = dialogs.flatMap((dialog) => {
      const backdrop = backdropFor(dialog);
      return backdrop ? [{ dialog, backdrop, native: dialog.matches(':modal') }] : [];
    });
    for (const { el, text, box } of lines) {
      if (modals.some(({ dialog, backdrop, native }) => !dialog.contains(el) &&
          (native || frontShare(el, backdrop, intersection(box, viewport)) === 1))) continue;
      const inDialog = dialogs.some((dialog) => dialog.contains(el));
      const textArea = area(box);
      for (const [covering, regions] of paints) {
        if (covering.contains(el)) continue; // The text belongs on its own panel.
        for (const region of regions) {
          const overlap = intersection(box, region);
          const share = area(overlap) / textArea;
          if (share < minimumShare) continue;
          const covered = share * frontShare(el, covering, overlap);
          // Preserve the visible-line rule for the scene. All of the active modal's own text is in scope.
          if (covered < minimumShare || (!inDialog && covered >= .99)) continue;
          const subject = name(el), foreground = name(covering);
          const excerpt = text.replace(/\s+/g, ' ').slice(0, 80);
          const key = JSON.stringify([subject, foreground, excerpt]);
          if ((findings.get(key)?.share ?? 0) < covered) {
            findings.set(key, { text: excerpt, subject, covering: foreground, share: covered });
          }
        }
      }
    }
  } finally { forceHitTest.remove(); }
  return [...findings.values()];
}

export function describeTextOcclusion({ text, subject, covering, share }) {
  return `“${text}” (${subject}) is ${Math.round(share * 100)}% covered by ${covering}`;
}
