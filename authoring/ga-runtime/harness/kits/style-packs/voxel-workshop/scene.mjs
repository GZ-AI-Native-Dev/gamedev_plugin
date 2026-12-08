export const CELL = .25;
export const ORDER = Object.freeze(['tile', 'step', 'tile']);
export const STOCK = 4;
const contact = (...cells) => Object.freeze(cells.map((cell) => cell * CELL));
export const PRESS = Object.freeze({
  tile: contact(-9, 3, 10),
  step: contact(9, 3, 10),
});
export const KILN = contact(0, 3, 1);
export const RACK = Object.freeze([-6, 0, 6].map((x) => contact(x, 6, -11)));
export const SCRAP = contact(15, 2, 1);
export const PHASE_MS = Object.freeze({ seat: 210, load: 510, fire: 730, land: 1080 });

const SHAPES = {
  tile: [[0, 0, 0, 3, 1, 3]],
  step: [[0, 0, 0, 4, 1, 3], [-.5, 1, 0, 3, 1, 3], [-1, 2, 0, 2, 1, 3]],
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function startShift() {
  return { trays: [], scraps: [], stock: STOCK, status: 'playing' };
}

export function placeClay(shift, shape) {
  if (shift.status !== 'playing' || !Object.hasOwn(PRESS, shape)) return null;
  const correct = shape === ORDER[shift.trays.length];
  const trays = correct ? [...shift.trays, shape] : shift.trays;
  const scraps = correct ? shift.scraps : [...shift.scraps, shape];
  const stock = shift.stock - 1;
  const status = trays.length === ORDER.length ? 'won'
    : stock < ORDER.length - trays.length ? 'lost' : 'playing';
  return { trays, scraps, stock, status };
}

function scrapContact(index) {
  return [SCRAP[0], SCRAP[1], SCRAP[2] + index * .56];
}

const smooth = (value) => value * value * (3 - 2 * value);
function travel(from, to, ratio, lift) {
  if (ratio <= 0) return [...from];
  if (ratio >= 1) return [...to];
  const eased = smooth(ratio);
  return from.map((value, axis) => value + (to[axis] - value) * eased
    + (axis === 1 ? Math.sin(Math.PI * eased) * lift : 0));
}

export function flightAt(shift, shape, age) {
  const from = PRESS[shape];
  const accepted = shape === ORDER[shift.trays.length];
  const dest = accepted ? RACK[shift.trays.length] : scrapContact(shift.scraps.length);
  if (age < PHASE_MS.seat) {
    const drop = 1 - smooth(clamp(age / PHASE_MS.seat, 0, 1));
    return { phase: 'press', at: [from[0], from[1] + drop * .65, from[2]], focus: from };
  }
  if (age < PHASE_MS.load) {
    return { phase: 'load', at: travel(from, KILN, (age - PHASE_MS.seat) / (PHASE_MS.load - PHASE_MS.seat), .35), focus: KILN };
  }
  if (age < PHASE_MS.fire) return { phase: 'fire', at: [...KILN], focus: KILN };
  return { phase: 'deliver', at: travel(KILN, dest, (age - PHASE_MS.fire) / (PHASE_MS.land - PHASE_MS.fire), .62), focus: dest };
}

const box = (material, x, y, z, w, h, d) => ({ material, x, y, z, w, h, d });
const grid = (material, x, y, z, w, h, d) => box(material, x * CELL, y * CELL, z * CELL, w * CELL, h * CELL, d * CELL);
const top = ([x, y, z], height) => [x, y + height, z];
export const orderSign = ([x, , z]) => [x, 2.24, z - .48];
export const pressHotspot = (shape) => top(PRESS[shape], .26);

function piece(shape, material, at, scale = 1) {
  return SHAPES[shape].map(([x, floor, z, w, h, d]) => box(material,
    at[0] + x * CELL * scale,
    at[1] + (floor + h / 2) * CELL * scale,
    at[2] + z * CELL * scale,
    w * CELL * scale, h * CELL * scale, d * CELL * scale));
}

export function furniture() {
  const parts = [
    box('sand', 0, -.91, 0, 132, .08, 132),
    grid('shadow', .5, -3.4, .75, 44, .12, 35),
    grid('edge', 0, -2, 0, 42, 3, 33),
    grid('wood', 0, -.5, 0, 42, 1, 33),
    grid('board', 0, .16, 0, 39, .32, 30),
    // The working strip has the largest uninterrupted value area on the bench.
    grid('quiet', 0, .35, .75, 26, .08, 24),
    grid('edge', 0, 1.75, -15, 40, 3.5, 1),
    grid('wood', 0, 3.7, -15, 40, .5, 1.5),
    grid('edge', 0, 3, -11, 22, 6, 5),
    grid('metal', 0, 5.5, -11, 20, 1, 4.5),
    grid('wood', 0, 8, -14.4, 22, 4, 1),
    grid('metal', 0, 10.25, -14.4, 22, .5, 1.5),
    grid('edge', 0, 1.5, 1, 10, 2.5, 9),
    grid('terracotta', 0, 2.75, 1, 9.5, .5, 8.5),
    grid('shadow', 0, 3, 1, 4.75, .012, 4.75),
    grid('terracotta', -3.9, 3.5, .75, 1.2, 1, 7.5),
    grid('terracotta', 3.9, 3.5, .75, 1.2, 1, 7.5),
    grid('terracotta', 0, 3.5, -2.5, 6.6, 1, 1),
    grid('shadow', 0, 1.42, 5.53, 3, 1, .07),
    grid('wood', -15, .96, 1, 5, 1.6, 6),
    grid('shadow', -15, 1.8, 1, 4.4, .08, 5.4),
    grid('wood', 15, 1.15, 1.5, 5.25, 1.7, 7),
    grid('shadow', 15, 2, 1.5, 4.6, .012, 6.4),
    grid('wood', 15, 2.45, -2.05, 5.25, .9, .5),
    grid('wood', 17.45, 2.45, 1.5, .4, .9, 6.6),
    grid('wood', 14, 1, -11, 4, 1.4, 4),
    grid('metal', 14, 1.8, -11, 4, .2, 4),
    grid('edge', -15, 1.15, -10, 4, 1.8, 4),
    grid('wood', -15, 2.25, -10, 4.25, .5, 4.25),
  ];

  for (const [shape, contact] of Object.entries(PRESS)) {
    const [x, , z] = contact;
    const hue = shape === 'tile' ? 'metal' : 'terracotta';
    parts.push(box('shadow', x, .1, z, 2.45, .032, 1.95));
    parts.push(box('edge', x, .32, z, 2.15, .5, 1.65));
    parts.push(box(hue, x, .66, z, 2, .18, 1.55));
    parts.push(box('quiet', x, .751, z, 1.2, .002, 1));
    for (const dx of [-.84, .84]) {
      parts.push(box(hue, x + dx, .93, z - .56, .19, .36, .23));
      parts.push(box('shadow', x + dx, .42, z + .829, .20, .12, .026));
    }
    parts.push(...piece(shape, shape === 'tile' ? 'ivory' : 'clay', [x, .80, z - .59], .62));
  }

  for (const [index, contact] of RACK.entries()) {
    const [x, y, z] = contact;
    parts.push(box('shadow', x, y - .03, z, 1.25, .06, .96));
    parts.push(box('ivory', x, 2.18, z - .48, 1.25, .12, .45));
    parts.push(...piece(ORDER[index], ORDER[index] === 'tile' ? 'ivory' : 'clay', orderSign(contact), .93));
  }

  for (const z of [-3.35, -1.6, .5, 2.77]) {
    parts.push(box('wood', -4.86, .08, z, .6, .15, 1.08));
    parts.push(box('wood', 4.86, .08, z, .6, .15, 1.08));
  }
  for (const x of [-4.7, -3.7, -2.7, -1.7, -.7, .3, 1.3, 2.3, 3.3, 4.3]) {
    parts.push(box('wood', x, -.30, 4.13, .46, .17, .028));
  }
  for (const x of [-.89, .89]) {
    for (const z of [1.46, 1.83, 2.14, 2.48]) parts.push(box('board', x, .103, z, .093, .014, .16));
  }
  return parts;
}

function focusBand(focus, scale) {
  const [x, y, z] = focus;
  const width = 1.25 * scale;
  const depth = .90 * scale;
  return [-1, 1].flatMap((sign) => [
    box('brass', x + sign * width / 2, y + .035, z, .068, .052, depth),
    box('brass', x, y + .035, z + sign * depth / 2, width, .052, .068),
  ]);
}

export function movingParts(shift, shot, time, still) {
  const parts = [];
  for (let i = 0; i < shift.stock; i++) {
    parts.push(box('ivory', -3.75 + (i % 2 - .5) * .49, .57, .25 + (Math.floor(i / 2) - .5) * .59, .40, .22, .46));
  }
  shift.trays.forEach((shape, i) => parts.push(...piece(shape, shape === 'tile' ? 'ivory' : 'glaze', RACK[i])));
  shift.scraps.forEach((shape, i) => parts.push(...piece(shape, 'fault', scrapContact(i), .68)));

  const open = shift.status === 'playing';
  const fire = shot?.frame.phase === 'fire';
  const focus = shot?.frame.focus ?? (open ? orderSign(RACK[shift.trays.length]) : null);
  if (focus) parts.push(...focusBand(focus, fire ? 1.13 : 1));

  if (shot) {
    const raw = shot.age < PHASE_MS.fire;
    const material = raw ? 'clay' : shot.accepted ? (shot.shape === 'tile' ? 'ivory' : 'glaze') : 'fault';
    parts.push(...piece(shot.shape, material, shot.frame.at, shot.accepted || raw ? 1 : .68));
  }
  for (const [shape, [pressX, , pressZ]] of Object.entries(PRESS)) {
    const x = pressX + (shape === 'tile' ? -.84 : .84);
    const push = shot?.shape === shape && shot.frame.phase === 'press'
      ? .19 * Math.sin(Math.PI * shot.age / PHASE_MS.seat) : 0;
    parts.push(box('edge', x, .92, pressZ + .24, .19, .36, .19));
    parts.push(box(shape === 'tile' ? 'metal' : 'terracotta', x, 1.16 - push, pressZ + .24, .29, .18, .27));
  }

  // The face belongs to the kiln's stoker, whose eyes and lid react in place.
  const celebration = shift.status === 'won';
  const cooling = shift.status === 'lost';
  const blink = !still && !fire && (time % 2.8) > 2.7;
  const lift = still ? 0 : fire ? .25 : celebration ? .13 + Math.sin(time * 6) * .10 : 0;
  const y = .98;
  parts.push(box('metal', -3.77, y, -2.5, .82, .71, .74));
  parts.push(box('ivory', -3.77, y + .43 + lift, -2.5, .56, .16, .55));
  parts.push(box('metal', -3.77, y + .56 + lift, -2.5, .19, .15, .19));
  for (const sign of [-1, 1]) {
    parts.push(box('edge', -3.77 + sign * .17, y + .06, -2.12, .09, blink ? .027 : .14, .025));
  }
  parts.push(box(cooling ? 'fault' : 'brass', -3.77, y - .13, -2.12, .17, celebration ? .10 : .055, .025));
  parts.push(box(fire ? 'brass' : cooling ? 'fault' : 'terracotta', 0, .35, 1.639, fire ? .60 : .25, .14, .03));
  if (fire && !still) {
    const cycle = (shot.age - PHASE_MS.load) / (PHASE_MS.fire - PHASE_MS.load);
    for (const [i, x] of [-.43, .03, .50].entries()) {
      parts.push(box('brass', x + (cycle - .5) * .1, 1.05 + cycle * .9 + i * .14, .22 - i * .20, .13, .13, .13));
    }
  }
  if (celebration) {
    parts.push(box('glaze', 0, 2.88 + lift, -3.24, 1.08, .35, .22));
    parts.push(box('brass', 0, 2.88 + lift, -3.11, .29, .16, .045));
  }
  if (cooling) {
    parts.push(box('fault', 3.75, 1.14, -.51, .7, .20, .19));
    parts.push(box('fault', 3.75, 1.14, -.51, .20, .66, .19));
  }
  return parts;
}

export function makeCamera(THREE, width, height) {
  const aspect = width / height;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 90);
  camera.position.set(...(aspect < .85 ? [3.2, 17, 17] : [6, 11, 17]));
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const bounds = new THREE.Box2();
  const vector = new THREE.Vector3();
  // Fit the plinth and the highest action prop separately to avoid padding the whole footprint.
  for (const y of [-.9, 0]) {
    for (const x of [-5.6, 5.6]) {
      for (const z of [-4.3, 4.3]) {
        vector.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        bounds.expandByPoint(vector);
      }
    }
  }
  for (const x of [-4.5, 4.5]) {
    vector.set(x, 3.1, -3.4).applyMatrix4(camera.matrixWorldInverse);
    bounds.expandByPoint(vector);
  }
  const size = bounds.getSize(new THREE.Vector2());
  const center = bounds.getCenter(new THREE.Vector2());
  const halfHeight = Math.max(size.x / (.93 * aspect), size.y / .70) / 2;
  camera.left = center.x - halfHeight * aspect;
  camera.right = center.x + halfHeight * aspect;
  camera.top = center.y + halfHeight;
  camera.bottom = center.y - halfHeight;
  camera.updateProjectionMatrix();
  return camera;
}

const words = {
  en: {
    title: 'Kiln Shift',
    hint: 'Four blanks. Pick the press that matches the lit order.',
    press: { tile: 'Tile press', step: 'Step press' },
    next: { tile: 'Next up: tile.', step: 'Next up: step.' },
    working: 'Into the kiln…',
    reject: 'Scrapped. Match the lit order.',
    win: 'Order packed!',
    loss: 'Too little clay to fill the order.',
    winHint: 'The stoker sealed your crate.',
    lossHint: 'The kiln has gone cold.',
  },
  'zh-CN': {
    title: '小窑开炉',
    hint: '四块陶坯。选与亮起订单同形的压模。',
    press: { tile: '方片模', step: '阶梯模' },
    next: { tile: '下一件是方片。', step: '下一件是阶梯。' },
    working: '进窑烧制……',
    reject: '这件进了废料槽。看亮起的形状。',
    win: '订单装箱！',
    loss: '陶坯不够，订单未完成。',
    winHint: '炉工封好了箱子。',
    lossHint: '窑火熄了。',
  },
};

export function batchMaterials(THREE, palette) {
  const lit = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const flat = (color) => new THREE.MeshBasicMaterial({ color });
  return {
    sand: flat(palette.sky),
    shadow: flat('#8a634d'),
    edge: lit(palette.night),
    wood: lit('#a57554'),
    board: lit(palette.ground),
    quiet: lit('#d1ad83'),
    metal: lit(palette.accent),
    terracotta: lit(palette.mid),
    ivory: lit(palette.surface),
    clay: lit('#c78c60'),
    brass: flat('#ffd166'),
    glaze: lit(palette.success),
    fault: lit(palette.danger),
  };
}

export function materialBatches(THREE, scene, materials, fixed) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const transform = new THREE.Object3D();
  const write = (mesh, index, part) => {
    transform.position.set(part.x, part.y, part.z);
    transform.scale.set(part.w, part.h, part.d);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  };
  const batches = Object.fromEntries(Object.entries(materials).map(([key, material]) => {
    const parts = fixed.filter(({ material: role }) => role === key);
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length + 32);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // One small workshop stays framed while the active tail of each batch changes.
    mesh.frustumCulled = false;
    parts.forEach((part, i) => write(mesh, i, part));
    mesh.count = parts.length;
    scene.add(mesh);
    return [key, { mesh, staticCount: parts.length }];
  }));
  return (moving) => {
    for (const { mesh, staticCount } of Object.values(batches)) mesh.count = staticCount;
    for (const part of moving) {
      const { mesh } = batches[part.material];
      write(mesh, mesh.count++, part);
    }
    for (const { mesh, staticCount } of Object.values(batches)) {
      mesh.visible = mesh.count > 0;
      if (mesh.count > staticCount) {
        mesh.instanceMatrix.addUpdateRange(staticCount * 16, (mesh.count - staticCount) * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };
}

async function mount() {
  const [{ sample, W, H }, THREE, { default: tokens }, { GLTFLoader }] = await Promise.all([
    import('../_shared/sample.mjs'),
    import('../_shared/three/three.module.js'),
    import('./style-pack/tokens.mjs'),
    import('../_shared/three-addons/loaders/GLTFLoader.js'),
  ]);
  const { palette } = tokens;
  await sample({
    words,
    goal: ORDER.length,
    hitFile: 'assets/style-voxel-workshop/contact.ogg',
    async setup(api) {
      const stage = document.querySelector('#room');
      stage.setAttribute('data-ga-world', '');
      stage.setAttribute('data-ga-art-stage', '');
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas: api.canvas, antialias: true });
      } catch {
        stage.dataset.kilnStatus = 'unavailable';
        api.hint(document.documentElement.lang === 'zh-CN' ? '此设备无法打开三维场景。' : 'This device could not open the 3D scene.');
        return () => {};
      }
      renderer.setClearColor(palette.sky);

      const scene = new THREE.Scene();
      const sky = new THREE.HemisphereLight('#fff0d5', palette.night, 1.65);
      const sun = new THREE.DirectionalLight('#ffe6c4', 2.4);
      sun.position.set(-4, 8, 5);
      scene.add(sky, sun);
      const draw = materialBatches(THREE, scene, batchMaterials(THREE, palette), furniture());

      // Load the existing decorative pin independently of the playable workshop.
      new GLTFLoader().load('assets/style-voxel-workshop/lantern.glb', ({ scene: lamp }) => {
        const bounds = new THREE.Box3().setFromObject(lamp);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const scale = .88 / Math.max(size.x, size.y, size.z);
        lamp.scale.setScalar(scale);
        lamp.position.set(3.5 - center.x * scale, .475 - bounds.min.y * scale, -2.75 - center.z * scale);
        scene.add(lamp);
        stage.dataset.kilnLantern = 'ready';
      }, undefined, () => { stage.dataset.kilnLantern = 'unavailable'; });

      const result = document.querySelector('#result');
      const restart = document.querySelector('#restart');
      let shift = startShift();
      let shot = null;
      let camera;
      let fit;
      const local = new THREE.Vector3();
      const placeButtons = () => {
        for (const [shape, button] of Object.entries(buttons)) {
          local.set(...pressHotspot(shape)).project(camera);
          api.place(button, (1 + local.x) * W / 2, (1 - local.y) * H / 2);
        }
      };
      const resize = () => {
        const width = api.canvas.clientWidth;
        const height = api.canvas.clientHeight;
        if (!width || !height) return;
        const dpr = Math.min(globalThis.devicePixelRatio || 1, 1.5);
        if (fit?.width === width && fit.height === height && fit.dpr === dpr) return;
        fit = { width, height, dpr };
        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height, false);
        camera = makeCamera(THREE, width, height);
        placeButtons();
      };

      function refresh() {
        stage.dataset.kilnStatus = shift.status;
        for (const button of Object.values(buttons)) {
          button.hidden = shift.status !== 'playing';
          button.setAttribute('aria-disabled', String(Boolean(shot)));
        }
      }

      function finish() {
        const accepted = shot.accepted;
        shift = shot.next;
        shot = null;
        refresh();
        if (accepted) api.progress(shift.trays.length);
        if (shift.status === 'lost') {
          result.textContent = api.labels.loss;
          result.dataset.tone = 'danger';
          result.hidden = false;
          restart.hidden = api.workshop;
          document.body.dataset.complete = 'true';
          api.hint(api.labels.lossHint);
        } else if (shift.status === 'won') api.hint(api.labels.winHint);
        else api.hint(accepted ? api.labels.next[ORDER[shift.trays.length]] : api.labels.reject);
      }

      function activate(shape) {
        if (shot) return;
        const next = placeClay(shift, shape);
        if (!next) return;
        shot = { shape, next, accepted: next.trays.length > shift.trays.length, start: api.time };
        if (api.reduced) finish();
        else {
          refresh();
          api.hint(api.labels.working);
        }
      }

      const buttons = Object.fromEntries(Object.keys(PRESS).map((shape) => {
        const button = api.button(api.labels.press[shape], W / 2, H / 2, () => activate(shape), { width: 85, height: 58 });
        button.dataset.gaAction = `press-${shape}`;
        button.dataset.gaWorldObject = 'press';
        return [shape, button];
      }));
      resize();
      new ResizeObserver(resize).observe(api.canvas);
      refresh();

      return (time, still) => {
        if (!camera) return;
        if (shot) {
          shot.age = (time - shot.start) * 1000;
          if (still || shot.age >= PHASE_MS.land) finish();
          else shot.frame = flightAt(shift, shot.shape, shot.age);
        }
        const phase = shot?.frame.phase ?? shift.status;
        if (stage.dataset.kilnPhase !== phase) stage.dataset.kilnPhase = phase;
        draw(movingParts(shift, shot, time, still));
        renderer.render(scene, camera);
        // Read live WebGL counters during phone QA without monkey-patching the renderer.
        const { calls, triangles } = renderer.info.render;
        const stats = `${calls}:${triangles}`;
        if (stage.dataset.kilnFrame !== stats) stage.dataset.kilnFrame = stats;
      };
    },
  });
}

if (typeof document !== 'undefined') await mount();
