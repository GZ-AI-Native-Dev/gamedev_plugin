export const PRESS_COUNT = 3;
export const HOLD_MS = 1000 / 12;
export const HANDOFF_MS = 450;
export const START = Object.freeze({ presses: 0, keeper: 1 });

const offsets = { left: -1, right: 1 };
const keeperIds = ['moss', 'oat', 'fig'];
const keeperX = [-2.05, 0, 2.05];
const feet = [-.22, .22];
const footHeight = .135;
const footDepth = .25;

export function passKey(state, die) {
  if (state.presses >= PRESS_COUNT || !Object.hasOwn(offsets, die)) return state;
  return {
    presses: state.presses + 1,
    keeper: (state.keeper + offsets[die] + keeperIds.length) % keeperIds.length,
  };
}

export function handoffPose(ageMs, reduced) {
  if (reduced || ageMs >= HANDOFF_MS) return { exposure: 1, press: 0, lift: 0 };
  const sampleMs = Math.floor(Math.max(0, ageMs) / HOLD_MS) * HOLD_MS;
  if (sampleMs < 2 * HOLD_MS) return { exposure: 0, press: sampleMs ? 1 : .45, lift: 0 };
  if (sampleMs < 3 * HOLD_MS) return { exposure: .33, press: .48, lift: .38 };
  if (sampleMs < 4 * HOLD_MS) return { exposure: .68, press: 0, lift: .38 };
  if (sampleMs < 5 * HOLD_MS) return { exposure: 1, press: 0, lift: 0 };
  return { exposure: 1, press: .15, lift: 0 };
}

const words = {
  en: {
    title: 'The Kiln Key', names: ['Moss', 'Oat', 'Fig'],
    hint: (keeper) => `${keeper}’s turn. Press a die to pass the key. Get it to Moss on press three.`,
    passed: (keeper) => `Next up: ${keeper}.`,
    done: (keeper) => `${keeper} fires the kiln.`,
    success: (keeper) => `${keeper} gets the key! The kiln is ready.`,
    retry: (keeper) => `${keeper} gets the key. Can you pass it to Moss next time?`,
    die: (keeper) => `Pass to ${keeper}`,
    counter: (n, goal) => `${n} / ${goal}`,
  },
  'zh-CN': {
    title: '轮到谁开窑', names: ['苔苔', '麦麦', '果果'],
    hint: (keeper) => `轮到${keeper}。压模传钥匙，第三次把钥匙传给苔苔。`,
    passed: (keeper) => `接下来轮到${keeper}。`,
    done: (keeper) => `${keeper}来开窑。`,
    success: (keeper) => `钥匙传给${keeper}了！开窑吧。`,
    retry: (keeper) => `钥匙传给了${keeper}。再试一次，把钥匙传给苔苔。`,
    die: (keeper) => `传给${keeper}`,
    counter: (n, goal) => `${n} / ${goal}`,
  },
};

async function mount() {
  const [{ sample, W, H }, { THREE, world3d }, { default: tokens }] = await Promise.all([
    import('../_shared/sample.mjs'),
    import('../_shared/world3d.mjs'),
    import('./style-pack/tokens.mjs'),
  ]);
  const { palette } = tokens;

  await sample({
    words, goal: PRESS_COUNT,
    hitFile: 'assets/style-clay-stopmotion/contact.ogg',
    images: { pigment: 'Textures/colormap.png' },
    setup(api) {
      const { labels } = api;
      const { scene, project, render } = world3d(api.canvas, {
        light(scene) {
          const fill = new THREE.HemisphereLight(palette.surface, palette.night, 1.45);
          const key = new THREE.DirectionalLight(palette['on-accent'], 1.75);
          key.position.set(-3.5, 6, 4);
          scene.add(fill, key);
        },
      }, { sky: palette.sky, camera: [0, 5.8, 10.4], at: [0, .48, 0], span: 5.05 });

      // One small linear height map. A few pigment samples add tone to the thumb marks.
      const grain = document.createElement('canvas');
      const size = 128;
      grain.width = grain.height = size;
      const grainPaint = grain.getContext('2d', { willReadFrequently: true });
      grainPaint.drawImage(api.sprites.pigment, 0, 0, 4, 4);
      const pigments = grainPaint.getImageData(0, 0, 4, 4).data;
      grainPaint.fillStyle = '#808080';
      grainPaint.fillRect(0, 0, size, size);
      for (const [index, x, y] of [[3, 28, 28], [8, 96, 49], [11, 54, 101]]) {
        grainPaint.save();
        grainPaint.translate(x, y);
        grainPaint.rotate(index * .43);
        const tone = 110 + Math.round(pigments[index * 4] / 16);
        grainPaint.strokeStyle = `rgba(${tone},${tone},${tone},.65)`;
        grainPaint.lineWidth = 1.05;
        for (let ring = 1; ring <= 5; ring++) {
          grainPaint.beginPath();
          grainPaint.ellipse(0, 0, 4.6 * ring, 3.2 * ring, 0, ring * .22, 4.6 + ring * .14);
          grainPaint.stroke();
        }
        grainPaint.restore();
      }
      const bump = new THREE.CanvasTexture(grain);
      bump.colorSpace = THREE.NoColorSpace;

      const shadowMap = document.createElement('canvas');
      shadowMap.width = shadowMap.height = 64;
      const shadowPaint = shadowMap.getContext('2d');
      const shade = shadowPaint.createRadialGradient(32, 32, 1, 32, 32, 32);
      shade.addColorStop(0, 'rgba(255,255,255,.64)');
      shade.addColorStop(.42, 'rgba(255,255,255,.44)');
      shade.addColorStop(1, 'rgba(255,255,255,0)');
      shadowPaint.fillStyle = shade;
      shadowPaint.fillRect(0, 0, 64, 64);
      const shadowTexture = new THREE.CanvasTexture(shadowMap);
      const shadowMaterial = new THREE.MeshBasicMaterial({
        map: shadowTexture, color: palette.ink, transparent: true, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      const shadowPlane = new THREE.PlaneGeometry(2, 2);
      const sphere = new THREE.SphereGeometry(1, 20, 12);
      const blob = sphere.clone();
      const vertices = blob.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
        const press = 1 + .04 * Math.sin(x * 7 + z * 4) * Math.cos(y * 6 - z);
        vertices.setXYZ(i, x * press, y * press, z * press);
      }
      blob.computeVertexNormals();

      const materials = new Map();
      function material(role, textured = true, unlit = false) {
        const id = `${role}:${textured}:${unlit}`;
        if (materials.has(id)) return materials.get(id);
        const color = palette[role];
        const next = unlit
          ? new THREE.MeshBasicMaterial({ color })
          : new THREE.MeshStandardMaterial({
            color, roughness: .86, metalness: 0, bumpMap: textured ? bump : null, bumpScale: .026,
          });
        materials.set(id, next);
        return next;
      }

      function part(parent, geometry, surface, x, y, z) {
        const shaped = new THREE.Mesh(geometry, surface);
        shaped.position.set(x, y, z);
        parent.add(shaped);
        return shaped;
      }
      function bead(parent, role, x, y, z, sx, sy, sz, textured = true) {
        const piece = part(parent, textured ? blob : sphere, material(role, textured), x, y, z);
        piece.scale.set(sx, sy, sz);
        return piece;
      }
      function softenBox(width, height, depth, radius) {
        const box = new THREE.BoxGeometry(width, height, depth, 8, 4, 8);
        const { position, normal } = box.attributes;
        const core = new THREE.Vector3(width / 2 - radius, height / 2 - radius, depth / 2 - radius);
        const inner = new THREE.Vector3();
        const vertex = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
          vertex.fromBufferAttribute(position, i);
          inner.x = THREE.MathUtils.clamp(vertex.x, -core.x, core.x);
          inner.y = THREE.MathUtils.clamp(vertex.y, -core.y, core.y);
          inner.z = THREE.MathUtils.clamp(vertex.z, -core.z, core.z);
          vertex.sub(inner).normalize();
          normal.setXYZ(i, vertex.x, vertex.y, vertex.z);
          vertex.multiplyScalar(radius).add(inner);
          position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        }
        return box;
      }
      function contact(x, y, z, sx, sz) {
        const disc = part(scene, shadowPlane, shadowMaterial, x, y, z);
        disc.rotation.x = -Math.PI / 2;
        disc.scale.set(sx, sz, 1);
        return disc;
      }
      function nameplate(name, x) {
        const badge = document.createElement('span');
        badge.className = 'keeper-name';
        badge.textContent = name;
        badge.setAttribute('aria-hidden', 'true');
        api.field.append(badge);
        api.place(badge, ...project(x, .025, .95));
        return badge;
      }

      part(scene, softenBox(8.4, .46, 5.75, .21), material('ground'), 0, -.23, .1);
      const back = bead(scene, 'mid', 0, .55, -2.46, 1.24, 1.1, .71);
      back.rotation.z = -.04;
      bead(scene, 'night', 0, .43, -1.86, .77, .69, .18, false);
      const kiln = bead(scene, 'ground', 0, .38, -1.73, .56, .46, .15, false);
      bead(scene, 'mid', .92, 1.24, -2.39, .25, .74, .26);
      bead(scene, 'surface', -3.1, .32, -1.59, .64, .34, .55);
      bead(scene, 'ink', -3.1, .52, -1.32, .47, .14, .42, false);
      bead(scene, 'mid', -3.1, .57, -1.26, .41, .11, .36);
      for (const [x, role] of [[2.82, 'surface'], [3.33, 'success'], [3.56, 'mid']]) {
        bead(scene, role, x, .16, -1.46, .31, .16, .34);
      }

      const keepers = keeperX.map((x, index) => {
        const role = ['success', 'surface', 'danger'][index];
        const root = new THREE.Group();
        root.position.set(x, 0, 0);
        scene.add(root);
        const boots = feet.map((offset) => {
          contact(x + offset, .006, footDepth, .34, .31);
          return bead(root, 'night', offset, footHeight, footDepth, .205, footHeight, .30, false);
        });
        const upper = new THREE.Group();
        upper.position.y = .25;
        root.add(upper);
        bead(upper, role, 0, .39, -.03, .52, .51, .39);
        bead(upper, 'ground', 0, .91, -.02, .43, .41, .36);
        bead(upper, role, 0, 1.15, -.04, .47, .19 + index * .04, .37);
        if (index === 0) {
          const leaf = bead(upper, 'success', -.23, 1.32, .02, .10, .34, .13);
          leaf.rotation.z = .60;
        } else if (index === 1) {
          bead(upper, 'mid', .20, 1.28, .06, .35, .09, .32);
        } else {
          bead(upper, 'danger', .14, 1.51, -.04, .16, .22, .16);
        }
        for (const eye of [-.15, .15]) bead(upper, 'ink', eye, .95, .307, .05, .061, .034, false);
        bead(upper, 'mid', 0, .855, .315, .077, .064, .062, false);
        bead(upper, role, -.40, .48, .12, .18, .21, .17);
        const hand = bead(upper, role, .40, .48, .12, .18, .21, .17);
        const badge = nameplate(labels.names[index], x);
        return { root, boots, upper, hand, badge };
      });

      const key = new THREE.Group();
      scene.add(key);
      const keyFace = part(key, new THREE.TorusGeometry(.18, .060, 8, 20), material('surface'), 0, .38, 0);
      keyFace.rotation.x = -.10;
      bead(key, 'surface', 0, .14, 0, .055, .16, .055);
      bead(key, 'surface', .09, .07, 0, .11, .046, .05);
      const keyRest = keeperX.map((x, i) =>
        bead(scene, ['success', 'mid', 'danger'][i], x, .064, .76, .28, .062, .20));
      const keyMark = part(scene, new THREE.RingGeometry(.33, .38, 28), material('accent', false, true), 0, .012, .76);
      keyMark.rotation.x = -Math.PI / 2;

      let state = START;
      let transition = null;
      let lastPressed = null;
      const trace = [];
      let recording = false;
      let readout;
      const worldPoint = new THREE.Vector3();
      const targets = Object.keys(offsets).map((die, i) => {
        const x = i === 0 ? -1.28 : 1.28;
        contact(x, .006, 1.93, .81, .63);
        bead(scene, 'night', x, .122, 1.93, .73, .125, .55);
        const top = bead(scene, i === 0 ? 'success' : 'mid', x, .283, 1.93, .68, .18, .51);
        const dimple = bead(scene, 'surface', x, .447, 1.98, .30, .046, .18, false);
        const button = api.button('', ...project(x, .34, 1.93), () => accept(die), { width: 142, height: 88 });
        return { die, top, dimple, button };
      });

      function updateLabels() {
        const name = labels.names[state.keeper];
        const done = state.presses === PRESS_COUNT;
        api.hint(done ? labels.done(name) : labels.hint(name));
        for (const [i, { badge }] of keepers.entries()) {
          badge.toggleAttribute('data-turn', i === state.keeper);
        }
        for (const { die, button } of targets) {
          const destination = labels.die(labels.names[passKey(state, die).keeper]);
          button.setAttribute('aria-label', destination);
          button.firstElementChild.textContent = destination;
          button.toggleAttribute('data-pressed', die === lastPressed);
          // The result takes over from the used dies. Keep the bench in view.
          button.hidden = button.disabled = done;
        }
      }
      function accept(die) {
        const from = state.keeper;
        state = passKey(state, die);
        const at = performance.now();
        transition = { from, to: state.keeper, at };
        lastPressed = die;
        if (state.presses === PRESS_COUNT) {
          const name = labels.names[state.keeper];
          labels.win = state.keeper === 0 ? labels.success(name) : labels.retry(name);
        }
        updateLabels();
        api.progress(state.presses);
        if (state.presses < PRESS_COUNT) {
          announcer.textContent = labels.passed(labels.names[state.keeper]);
        }
        if (recording) trace.push({ kind: 'press', die, at, ...state });
      }

      const announcer = document.createElement('span');
      announcer.className = 'clay-status';
      announcer.setAttribute('role', 'status');
      api.field.append(announcer);
      updateLabels();

      function diagnostics(sampledAt, renderedAt, reduced, pose) {
        const box = api.canvas.getBoundingClientRect();
        const point = (x, y, z) => {
          const [px, py] = project(x, y, z);
          return [box.left + px / W * box.width, box.top + py / H * box.height];
        };
        const actors = keepers.map(({ root, boots }, index) => ({
          id: keeperIds[index],
          root: point(root.position.x, root.position.y, root.position.z),
          feet: boots.map((boot, i) => {
            boot.localToWorld(worldPoint.set(0, -1, 0));
            return {
              point: point(worldPoint.x, worldPoint.y, worldPoint.z),
              surface: point(keeperX[index] + feet[i], 0, footDepth),
            };
          }),
        }));
        return { kind: 'paint', at: renderedAt, sampledAt, reduced, ...state, exposure: pose.exposure, actors };
      }

      window.__GA_CLAY_SAMPLE__ = Object.freeze({
        startTrace() { trace.length = 0; recording = true; },
        stopTrace() { recording = false; return trace.splice(0); },
        read() { return readout; },
      });

      return (_time, reduced) => {
        const now = performance.now();
        const pose = handoffPose(transition ? now - transition.at : HANDOFF_MS, reduced);
        const from = transition?.from ?? state.keeper;
        const sx = keeperX[from];
        const to = keeperX[state.keeper];
        const keyX = sx + (to - sx) * pose.exposure;
        key.position.set(keyX, .128 + pose.lift, .76);
        key.rotation.z = (to - sx) * .16 * (pose.lift ? 1 : 0);
        keyMark.position.x = to;
        keyRest.forEach((rest, i) => { rest.scale.y = i === state.keeper ? .073 : .062; });
        kiln.material = material(state.presses === PRESS_COUNT ? 'accent' : 'ground', false);
        keepers.forEach(({ upper, hand }, i) => {
          const stamp = from === i ? pose.press : 0;
          const idle = !reduced && i === state.keeper
            ? Math.sin(Math.floor(now / HOLD_MS) * .32) * .032 : 0;
          upper.rotation.x = .25 * stamp + idle;
          upper.rotation.z = -(i - 1) * idle * .72;
          hand.position.y = .48 - .34 * stamp;
          hand.position.z = .12 + .24 * stamp;
        });
        for (const { die, top, dimple } of targets) {
          const depth = die === lastPressed ? .085 * pose.press : 0;
          top.position.y = .283 - depth;
          dimple.position.y = .447 - depth;
        }
        render();
        readout = { presses: state.presses, keeper: keeperIds[state.keeper], reduced, at: now };
        if (recording) trace.push(diagnostics(now, performance.now(), reduced, pose));
        if (trace.length >= 720) recording = false;
      };
    },
  });
}

if (typeof document !== 'undefined') void mount();
