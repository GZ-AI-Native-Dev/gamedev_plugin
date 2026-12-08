// Material ramps run from occluded faces through the ambient midtone to the key-lit edge.
const gray = {
  ground: ['#252525', '#373737', '#505050', '#676767', '#888888'],
  concrete: ['#353535', '#555555', '#777777', '#999999', '#b9b9b9'],
  metal: ['#181818', '#333333', '#555555', '#7c7c7c', '#aeaeae'],
  fabric: ['#202020', '#3a3a3a', '#636363', '#949494', '#cccccc'],
  enamel: ['#535353', '#757575', '#a0a0a0', '#cacaca', '#ededed'],
  live: ['#525252', '#737373', '#a1a1a1', '#d2d2d2', '#ffffff'],
  fault: ['#292929', '#404040', '#696969', '#969696', '#c5c5c5'],
};

const neutral = {
  materials: gray, sky: ['#626262', '#353535', '#1e1e1e'], ink: '#242424',
  paper: '#f1f1f1', panel: '#232323', outline: 1.3, key: [-0.62, -0.42, 0.66],
  bloom: 0.20, vignette: 0.24, lut: [[0, 0, 0], [.24, .24, .24], [.51, .51, .51], [.76, .76, .76], [1, 1, 1]],
};

const demos = {
  oxide: {
    ...neutral, sky: ['#bb8467', '#674940', '#30282a'], ink: '#33231e', outline: 1.8,
    paper: '#ffe9ce', panel: '#382721', bloom: .32, vignette: .25,
    materials: {
      ground: ['#453235', '#594042', '#735049', '#906957', '#ab8266'],
      concrete: ['#51342c', '#754e39', '#9d6e4e', '#c89468', '#e8b991'],
      metal: ['#2c2627', '#443131', '#69453a', '#9f6349', '#d5855c'],
      fabric: ['#252829', '#394548', '#506467', '#789297', '#adc6c7'],
      enamel: ['#6d4a3b', '#9e6c4b', '#c99566', '#eabf89', '#ffe1b1'],
      live: ['#3c5557', '#5b8280', '#83ada1', '#b5dcc2', '#ebffdd'],
      fault: ['#49282c', '#754029', '#ab4f37', '#d97853', '#ffc198'],
    },
    lut: [[0, 0, 0], [.26, .21, .20], [.56, .48, .44], [.81, .76, .71], [1, .99, .97]],
  },
  midnight: {
    ...neutral, sky: ['#31445d', '#1a2239', '#111526'], ink: '#131b36', outline: .8,
    paper: '#e2f5ff', panel: '#152039', bloom: .42, vignette: .38,
    materials: {
      ground: ['#1e2844', '#283859', '#394d70', '#4c6082', '#6f83a2'],
      concrete: ['#293956', '#3d5075', '#516990', '#6984a8', '#98b5ce'],
      metal: ['#161f37', '#222c50', '#354366', '#536185', '#7c8fb0'],
      fabric: ['#282343', '#422451', '#663c70', '#9c6493', '#d6a6be'],
      enamel: ['#4a3d6a', '#66598d', '#7a8db4', '#a8c3d6', '#d5ecf2'],
      live: ['#286673', '#388791', '#54b4b9', '#92dfdb', '#e2fff5'],
      fault: ['#36223a', '#643354', '#96516d', '#c97794', '#fcb3c2'],
    },
    lut: [[0, 0, 0], [.19, .23, .29], [.44, .50, .59], [.70, .79, .88], [.98, 1, 1]],
  },
  newsprint: {
    ...neutral, sky: ['#c6bca4', '#9a927e', '#4a4740'], ink: '#211f1a', outline: 2.6,
    paper: '#fff4da', panel: '#292722', bloom: .06, vignette: .14,
    materials: {
      ground: ['#42403a', '#655f52', '#8a8270', '#aaa18b', '#c6bca2'],
      concrete: ['#3a372f', '#7b7360', '#a69b83', '#cbbc9d', '#e2d5b7'],
      metal: ['#25231d', '#3b3930', '#625c47', '#867c60', '#a9966f'],
      fabric: ['#332622', '#5e382b', '#8f4b35', '#ad6e4f', '#d49c74'],
      enamel: ['#655c49', '#958769', '#b4a688', '#e5d7b6', '#fff3d6'],
      live: ['#49472e', '#787146', '#a69c5e', '#d6c67f', '#fff1a8'],
      fault: ['#3e2821', '#6c392e', '#944c3a', '#bb6247', '#e98864'],
    },
    lut: [[0, 0, 0], [.20, .17, .13], [.53, .50, .42], [.82, .77, .68], [1, .98, .90]],
  },
};

export function lookFor(name, tokens) {
  if (Object.hasOwn(demos, name)) return demos[name];
  if (!tokens?.getPropertyValue('--ga-pack').trim()) return neutral;
  const role = (name) => tokens.getPropertyValue(`--ga-${name}`).trim();
  const ramp = (roleName) => [.52, .67, .82, 1, 1.18].map((gain) => shade(role(roleName), gain));
  return {
    ...neutral,
    sky: [role('sky'), role('mid'), role('ground')],
    ink: role('ink'),
    paper: role('surface'),
    panel: role('night'),
    materials: { ground:ramp('ground'), concrete:ramp('surface'), metal:ramp('mid'),
      fabric:ramp('accent'), enamel:ramp('sky'), live:ramp('success'), fault:ramp('danger') },
  };
}

const lighting = {
  approach: { ambient: .59, key: .57, pools: .23, sky: 1 },
  yard: { ambient: .43, key: .66, pools: .36, sky: .82 },
  summit: { ambient: .29, key: .74, pools: .50, sky: .60 },
  won: { ambient: .65, key: .62, pools: .57, sky: 1.14 },
  lost: { ambient: .18, key: .41, pools: .25, sky: .52 },
};

export const lightFor = (phase, status) => lighting[status === 'playing' ? phase : status];
export const hex = (color) => parseInt(color.slice(1), 16);
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export function shade(color, gain) {
  const rgb = hex(color);
  return '#' + [16, 8, 0].map((shift) => Math.round(clamp(((rgb >> shift) & 255) * gain, 0, 255))
    .toString(16).padStart(2, '0')).join('');
}

export function lit(look, light, material, normal, detail = 0) {
  const key = Math.max(0, normal.reduce((dot, component, axis) => dot + component * look.key[axis], 0));
  const exposure = clamp(light.ambient + light.key * key + detail);
  return shade(look.materials[material][Math.round(exposure * 4)], .83 + exposure * .25);
}
