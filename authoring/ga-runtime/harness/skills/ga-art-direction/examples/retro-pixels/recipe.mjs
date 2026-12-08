export const WORLD = { width: 160, height: 90, ground: 70 };

export const MODES = {
  '8-bit': { width: 160, height: 90, density: 1 },
  '16-bit': { width: 320, height: 180, density: 2 },
  'hi-bit': { width: 640, height: 360, density: 4 },
  'low-3d': { width: 320, height: 180, density: 2 },
  crt: { width: 320, height: 180, density: 2 },
};

export const STATIONS = [
  { id: 'vent', x: 55, top: 45, halfWidth: 10 },
  { id: 'latch', x: 91, top: 45, halfWidth: 11 },
  { id: 'cup', x: 129, top: 45, halfWidth: 11 },
];

export const FEET = [24, 42, 76, 115];

const basic = {
  ink: '#241f2a', sky: '#cf9a79', haze: '#b67869', ridge: '#765368',
  ground: '#513c4b', earth: '#795066', face: '#aa624d', rim: '#e2a76c',
  work: '#637f78', cloth: '#a0b381', lamp: '#f5daa0', signal: '#e37859',
  dim: '#b67869', thread: '#a0b381', grain: '#795066', ember: '#e37859',
};

const coloured = {
  ...basic,
  dim: '#88566d', thread: '#cad093', grain: '#956272', ember: '#ca4d42',
};

export const PALETTES = {
  '8-bit': basic,
  '16-bit': coloured,
  'hi-bit': { ...coloured, glaze: '#fbe5b4', sage: '#7f9b86', seam: '#5f394c', dust: '#eab38a' },
  'low-3d': coloured,
  crt: {
    ink: '#081d1c', sky: '#112b27', haze: '#214239', ridge: '#1b3931',
    ground: '#102923', earth: '#20463b', face: '#336a50', rim: '#73aa69',
    work: '#3f7b5a', cloth: '#8dc679', lamp: '#d8f6a2', signal: '#ffc581',
    dim: '#285644', thread: '#b6de8a', grain: '#285644', ember: '#74a460',
  },
};

export function resetKiln() {
  return { step: 0, feedback: 'ready', target: null };
}

export function operateKiln(state, id) {
  if (state.step === STATIONS.length || !STATIONS.some((station) => station.id === id)) return state;
  if (STATIONS[state.step].id !== id) return { ...state, feedback: 'blocked', target: id };
  return { step: state.step + 1, feedback: id, target: id };
}

// Align both ends of the frame to actual device pixels, including a fractional CSS origin.
export function fitStage(rect, dpr, mode) {
  const left = Math.ceil(rect.left * dpr);
  const top = Math.ceil(rect.top * dpr);
  const availableWidth = Math.floor(rect.right * dpr) - left;
  const availableHeight = Math.floor(rect.bottom * dpr) - top;
  const { width, height } = MODES[mode];
  const fit = Math.min(availableWidth / width, availableHeight / height);
  if (fit <= 0) return null;
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  const displayWidth = Math.max(1, Math.floor(width * scale));
  const displayHeight = Math.max(1, Math.floor(height * scale));
  return {
    left: (left + Math.floor((availableWidth - displayWidth) / 2)) / dpr,
    top: (top + Math.floor((availableHeight - displayHeight) / 2)) / dpr,
    width: displayWidth,
    height: displayHeight,
    scale,
    dpr,
  };
}

export function backingSize(frame, mode, cssBlur) {
  if (!cssBlur) return [frame.width, frame.height];
  const { width, height } = MODES[mode];
  // Hold the CSS rectangle fixed. Drop to at most 3/4 of the presented device area per axis.
  return [Math.max(1, Math.floor(Math.min(frame.width, width) * 0.75)),
    Math.max(1, Math.floor(Math.min(frame.height, height) * 0.75))];
}

export function worldPoint(rect, clientX, clientY) {
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  if (x < 0 || x >= 1 || y < 0 || y >= 1 || !Number.isFinite(x + y)) return null;
  return { x: x * WORLD.width, y: y * WORLD.height };
}

export function hitStation(point) {
  if (!point) return null;
  return STATIONS.find(({ x, top, halfWidth }) => Math.abs(point.x - x) < halfWidth &&
    point.y >= top && point.y < WORLD.ground + 2)?.id ?? null;
}

export function visualFrame(state, age, reduced, actionAge) {
  return {
    state,
    beat: reduced ? 0 : Math.floor(age / 100),
    impact: !reduced && actionAge >= 0 && actionAge < 240 ? Math.floor(actionAge / 80) : null,
    foot: { x: FEET[state.step], y: WORLD.ground },
  };
}

export function steamOffset(beat, index) {
  return (beat + index * 3) % (7 + index * 2);
}

// Rectangles are emitted in integer source pixels. The browser and sampling test use the same scene.
export function paintRaster(mode, frame, drawRect) {
  const { density } = MODES[mode];
  const palette = PALETTES[mode];
  const { state, beat, impact, foot } = frame;
  const box = (x, y, width, height, role) => drawRect(
    x * density, y * density, width * density, height * density, palette[role],
  );
  const detail = mode === '16-bit' || mode === 'hi-bit';
  const crt = mode === 'crt';

  box(0, 0, 160, 90, 'sky');
  box(0, 23, 160, 28, 'haze');
  for (let x = 0; x < 160; x += 8) {
    const y = 30 + Math.abs((x + 17) % 36 - 18);
    box(x, y, 8, 60 - y, 'ridge');
  }
  box(0, 58, 160, 32, 'ground');
  box(0, 63, 160, 7, 'earth');
  box(0, 70, 160, 2, 'rim');

  // Brick kiln and side shed. The checker is confined to the kiln's half-lit face.
  box(65, 42, 50, 18, 'ink');
  box(71, 35, 38, 22, 'earth');
  box(77, 30, 26, 24, 'face');
  box(82, 27, 16, 4, 'rim');
  box(86, 36, 17, 20, 'face');
  for (let y = 36; y < 56; y += 2) {
    for (let x = 86 + y % 4; x < 103; x += 4) box(x, y, 1, 1, 'rim');
  }
  box(82, 44, 14, 13, 'ink');
  box(84, 42, 10, 4, 'ink');
  box(85, 51, 8, 3, state.step > 0 ? 'lamp' : 'dim');
  box(8, 46, 26, 13, 'ink');
  box(12, 48, 18, 11, 'dim');
  box(6, 44, 30, 3, 'ridge');

  if (crt) {
    // Fixed one-in-four source-row grille on the background. Critical shapes are drawn above it.
    for (let y = 2; y < 116; y += 4) drawRect(0, y, 320, 1, palette.ridge);
  }
  for (let i = 0; i < 4; i++) {
    const x = 16 + i * 40;
    const y = 31 + (i % 2) * 4 - steamOffset(beat, i);
    box(x, y, 7, 2, 'dim');
    box(x + 2, y - 2, 5, 2, 'grain');
  }
  for (let x = 4; x < 150; x += 9) {
    box(x, 78 + x % 5, 5, 1, 'earth');
    box(x + 3, 84 - x % 4, 3, 1, 'grain');
  }

  for (const [index, station] of STATIONS.entries()) {
    const { id, x } = station;
    const active = state.step === index;
    const spent = state.step > index;
    const trim = spent ? 'cloth' : active ? 'lamp' : 'rim';
    box(x - 9, 69, 18, 2, 'ink');
    if (id === 'vent') {
      // Two upright prongs leave an open slot.
      box(x - 6, 53, 12, 16, 'ink');
      box(x - 7, 49, 4, 9, trim);
      box(x + 3, 49, 4, 9, trim);
      box(x - 6, 57, 12, 3, trim);
      box(x - 3, 61, 6, 5, 'work');
    } else if (id === 'latch') {
      // Offset the raised crossbar while keeping the two post bases fixed.
      box(x - 8, 51, 3, 18, 'ink');
      box(x + 5, 51, 3, 18, 'ink');
      box(x - 9, spent ? 52 : 59, 18, 4, trim);
      box(x - 2, spent ? 51 : 58, 4, 6, 'signal');
    } else {
      // A wide mouth tapers down onto a narrow stem.
      box(x - 8, 54, 16, 3, trim);
      box(x - 6, 57, 12, 5, 'face');
      box(x - 4, 62, 8, 3, 'rim');
      box(x - 2, 65, 4, 4, 'ink');
      if (spent) {
        box(x - 3, 47, 6, 7, 'signal');
        box(x - 1, 44, 2, 10, 'lamp');
      }
    }
    if (active || (state.feedback === 'blocked' && state.target === id)) {
      const accent = state.target === id && state.feedback === 'blocked' ? 'signal' : 'lamp';
      box(x - 10, 47, 5, 1, accent);
      box(x - 10, 47, 1, 4, accent);
      box(x + 6, 47, 5, 1, accent);
      box(x + 10, 47, 1, 4, accent);
    }
    if (state.target === id && impact !== null) {
      box(x - 2 - impact * 2, 44 - impact * 2, 2, 1, 'signal');
      box(x + 1 + impact * 2, 44 - impact * 2, 2, 1, 'lamp');
      if (crt) {
        // Local phosphor persistence is limited to three short taps on the same trace.
        for (let trail = 1; trail <= impact; trail++) {
          box(x + 1 + (impact - trail) * 2, 44 - (impact - trail) * 2, 2, 1, trail === 1 ? 'rim' : 'dim');
        }
      }
    }
  }

  const { x, y } = foot;
  box(x - 7, y, 15, 2, 'ink');
  box(x - 5, y - 3, 4, 3, 'ink');
  box(x + 2, y - 3, 4, 3, 'ink');
  box(x - 6, y - 10, 12, 7, 'ink');
  box(x - 5, y - 10, 9, 6, 'work');
  const nod = impact === 0 ? 1 : 0;
  box(x - 4, y - 17 + nod, 9, 7, 'cloth');
  box(x - 1, y - 19 + nod, 5, 3, 'rim');
  box(x + 3, y - 14 + nod, 4, 3, 'lamp');
  box(x + 1, y - 13 + nod, 2, 1, 'ink');
  box(x - 4, y - 9, 2, 4, 'thread');

  if (detail) {
    box(x - 5, y - 6, 8, 1 / density, 'thread');
    box(x + 2, y - 17 + nod, 1 / density, 2, 'thread');
    for (let i = 0; i < 8; i++) box(72 + i * 4, 38 + i % 2, 2, 1 / density, 'grain');
  }
  if (mode === 'hi-bit') {
    box(x + 4, y - 13 + nod, 1, 1 / density, 'glaze');
    box(x - 5, y - 8.5, 6, 1 / density, 'sage');
    for (let i = 0; i < 14; i++) {
      box(72 + i * 2, 40.5 + (i % 2) / density, 1, 1 / density, 'dust');
      box(72 + i * 2, 39.5, 0.5, 1 / density, 'seam');
    }
  }

  // Paired ceramic tiles provide a fixed high-contrast edge beside the checker sample.
  box(137, 79, 6, 5, 'ink');
  box(143, 79, 6, 5, 'lamp');
}
