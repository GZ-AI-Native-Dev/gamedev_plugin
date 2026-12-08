// Shared coordinates are in world units. Surfaces and photo pixels have no input authority.
export const SEAM_X = 337;
export const SEAM_Y = 282;

export const STYLES = Object.freeze(['oil', 'sketch', 'collage']);
export const TARGETS = {
  upper: [[87, 440], [109, 430], [221, 436], [228, 448], [224, 538], [102, 542], [88, 529]],
  lower: [[259, 441], [388, 431], [402, 444], [404, 528], [389, 541], [267, 539]],
  press: [[498, 446], [508, 426], [538, 414], [582, 414], [610, 426], [620, 446], [620, 496],
    [611, 510], [587, 523], [533, 524], [509, 513], [498, 496]],
};

export const SWATCHES = {
  upper: { joinY: SEAM_Y, anchor: [103, 480] },
  lower: { joinY: SEAM_Y + 25, anchor: [274, 480] },
};

export const PALETTES = {
  oil: {
    wall: '#283b39', bench: '#704639', benchLight: '#a96c49', mat: '#374f48', matLight: '#668172',
    metal: '#353d37', brass: '#c89355', light: '#eac78d', paper: '#f1dcac', paperShade: '#c49864',
    mark: '#293d39', dark: '#242925', pale: '#f8e8bf', error: '#943e2b',
  },
  sketch: {
    wall: '#d3c9ad', bench: '#c2ae8f', benchLight: '#ebdec1', mat: '#c0beb0', matLight: '#dbd9c7',
    metal: '#a6a298', brass: '#a99676', light: '#eee5d2', paper: '#f1e8d5', paperShade: '#cec2a8',
    mark: '#393833', dark: '#34322d', pale: '#fcf3df', error: '#773f31',
  },
  collage: {
    wall: '#283f43', bench: '#68463b', benchLight: '#825545', mat: '#48696a', matLight: '#64817b',
    metal: '#303d3b', brass: '#ad804d', light: '#e4c297', paper: '#efe0bd', paperShade: '#bd9e77',
    mark: '#233d3b', dark: '#202c2b', pale: '#f9ebcd', error: '#8d3c2b',
  },
};

export const PHOTO_SLOTS = {
  bench: { tone: '#704c3d', range: 68 },
  cloth: { tone: '#506f6c', range: 56 },
};

export function freshProof() {
  return { phase: 'choose', swatch: null, outcome: null };
}

export function applyAction(proof, action) {
  if (action === 'retry' && proof.phase === 'result') return freshProof();
  if (proof.phase === 'result') return proof;
  if (Object.hasOwn(SWATCHES, action)) {
    return { phase: 'check', swatch: action, outcome: null };
  }
  if (action === 'press' && proof.phase === 'check') {
    const aligned = SWATCHES[proof.swatch].joinY === SEAM_Y;
    return { ...proof, phase: 'result', outcome: aligned ? 'aligned' : 'offset' };
  }
  return proof;
}

export function cameraFor(width, height) {
  const scale = Math.min(width / 680, height / 690);
  return {
    scale,
    x: width / 2 - 340 * scale,
    y: height * 0.50 - 319 * scale,
  };
}

export function bounds(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

export function controlGeometry(target, camera) {
  const points = TARGETS[target];
  const { left, top, width, height } = bounds(points);
  return {
    x: camera.x + left * camera.scale,
    y: camera.y + top * camera.scale,
    width: width * camera.scale,
    height: height * camera.scale,
    clip: 'polygon(' + points.map(([x, y]) =>
      `${(x - left) / width * 100}% ${(y - top) / height * 100}%`).join(', ') + ')',
  };
}

// A centered cover crop uses source aspect only. The destination and clipping path stay fixed.
export function photoCrop(sourceWidth, sourceHeight, width, height) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  return [(sourceWidth - cropWidth) / 2, (sourceHeight - cropHeight) / 2, cropWidth, cropHeight];
}

export function contrast(first, second) {
  function luminance(hex) {
    const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255);
    const [r, g, b] = channels.map(value =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
