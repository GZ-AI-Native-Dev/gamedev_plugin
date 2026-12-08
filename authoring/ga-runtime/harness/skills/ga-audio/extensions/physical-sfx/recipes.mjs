// Original physical effects, v1.0.0. Times are ms, frequencies Hz and gains dB.
// A layer has offset, duration, attack, band centre, resonant frequency and gain.
// A take has noise seed, pitch multiplier, body/tail duration multiplier and gain trim.
export const cues = {
  'gravel-step': {
    pack: 'foot-and-material', bus: 'sfx', gainDb: 3.5, noiseMix: 0.82, bodyPulseHz: 47,
    caption: { 'zh-CN': '碎石嘎吱', en: 'Gravel crunches' },
    contact: [0, 31, 2, 2100, 210, -11],
    body: [11, 91, 5, 1650, 155, -16],
    tail: [47, 89, 12, 1000, 111, -24],
    takes: [[101, 0.95, 0.94, 0], [103, 1.04, 1.02, -0.3], [107, 1.10, 1.09, -0.6]],
  },
  'crate-setdown': {
    pack: 'foot-and-material', bus: 'sfx', gainDb: 0.5, noiseMix: 0.28,
    caption: { 'zh-CN': '木箱落地', en: 'Wooden crate lands' },
    contact: [0, 40, 2, 1250, 345, -10],
    body: [8, 100, 6, 780, 218, -12],
    tail: [54, 105, 4, 550, 154, -23],
    takes: [[211, 0.92, 1.09, -0.6], [223, 1, 1, 0], [227, 1.08, 0.94, 0.4]],
  },
  'air-sweep': {
    pack: 'motion-and-crossing', bus: 'sfx', moving: true, gainDb: -5.5, noiseMix: 0.94,
    caption: { 'zh-CN': '掠过', en: 'Sweeps past' },
    contact: [0, 26, 3, 2500, 370, -17],
    body: [7, 191, 47, 1950, 295, -10],
    tail: [104, 166, 16, 1450, 185, -22],
    takes: [[307, 0.93, 1.06, -0.2], [311, 1, 1, 0], [317, 1.09, 0.92, 0.1]],
  },
  'line-cross': {
    pack: 'motion-and-crossing', bus: 'sfx', moving: true, gainDb: 1.5, noiseMix: 0.45,
    caption: { 'zh-CN': '越过标线', en: 'Crosses the line' },
    contact: [0, 38, 2, 2400, 620, -9],
    body: [13, 105, 6, 1500, 460, -15],
    tail: [61, 127, 17, 1050, 295, -25],
    takes: [[401, 0.94, 1.11, -0.2], [409, 1.02, 1, 0], [419, 1.11, 0.90, 0.2]],
  },
  'clutch-seat': {
    pack: 'machine-and-traffic', bus: 'sfx', gainDb: 2.5, noiseMix: 0.34, bodyPulseHz: 31,
    caption: { 'zh-CN': '离合器扣合', en: 'Clutch engages' },
    contact: [0, 29, 2, 2600, 740, -12],
    body: [13, 121, 10, 1450, 382, -11],
    tail: [56, 137, 7, 1050, 520, -23],
    takes: [[503, 0.96, 1.13, -0.7], [509, 1, 1, 0], [521, 1.06, 0.92, 0.5]],
  },
  'wheel-pass': {
    pack: 'machine-and-traffic', bus: 'sfx', moving: true, gainDb: 0.5, noiseMix: 0.53, bodyPulseHz: 26,
    caption: { 'zh-CN': '车辆驶过', en: 'Vehicle rolls past' },
    contact: [0, 41, 4, 1350, 280, -15],
    body: [4, 234, 23, 950, 204, -10],
    tail: [96, 234, 26, 680, 133, -18],
    takes: [[601, 0.91, 1.08, -0.3], [607, 1, 1, 0], [613, 1.10, 0.93, 0.2]],
  },
  'yard-wash': {
    pack: 'machine-and-traffic', bus: 'amb', moving: true, gainDb: -7, noiseMix: 0.92,
    caption: { 'zh-CN': '', en: '' },
    contact: [0, 78, 24, 740, 170, -25],
    body: [28, 316, 80, 600, 140, -16],
    tail: [147, 268, 65, 490, 103, -20],
    takes: [[701, 0.91, 1.09, -0.3], [709, 1, 1, 0], [719, 1.08, 0.92, 0.3]],
  },
};
