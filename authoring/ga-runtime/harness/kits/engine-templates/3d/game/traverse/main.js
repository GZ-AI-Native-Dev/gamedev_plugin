import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { makeCameraRig, terrainEntry } from '../three/camera.js';
import { groundAt, TICK } from '../three/controller.js';
import { COURSES, createCourse, stepCourse } from '../three/course-layouts.js';
import { bindTravelerInput } from '../three/input.js';
import { makeSkinnedTraveler } from '../three/rig.js';
import { makeScenery } from './scenery.js';

const query = new URLSearchParams(location.search);
const route = query.get('scene') === 'slope' ? 'slope' : 'room';
const nextRoute = route === 'room' ? 'slope' : 'room';
const layout = COURSES[route];
const replay = query.get('inspect') === 'replay';
const inspect = replay || query.get('inspect') === '1';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(pointer: coarse), (max-width: 700px)');
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const result = document.querySelector('.result');
const commands = [];
let current = createCourse(layout);
let previous = current.body;
let endTime = 0;
let rendered;
let lang;
let locale;

function writeCopy() {
  document.documentElement.lang = lang;
  document.title = $('title').textContent = locale[route].title;
  $('objective').textContent = locale[route].goal;
  $('locale').textContent = locale.locale;
  $('route').textContent = locale[nextRoute].title;
  $('route').href = `?scene=${nextRoute}&lang=${lang}`;
  for (const element of document.querySelectorAll('[data-label]')) {
    element.setAttribute('aria-label', locale[element.dataset.label]);
  }
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = locale[element.dataset.text];
  }
  $('instructions').textContent = phone.matches ? locale.touch : locale.desktop;
  $('result').textContent = locale[current.status] ?? '';
}
async function setLanguage(next) {
  const response = await fetch(`../i18n/traverse-${next}.json`);
  if (!response.ok) throw new Error(`Cannot load locale: ${next}`);
  locale = await response.json();
  lang = next;
  writeCopy();
}
await setLanguage(query.get('lang') === 'zh-CN' ? 'zh-CN' : 'en');
$('locale').addEventListener('click', async () => {
  const next = lang === 'en' ? 'zh-CN' : 'en';
  await setLanguage(next);
  query.set('lang', next);
  history.replaceState(null, '', `?${query}`);
});
phone.addEventListener('change', writeCopy);

try {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  const rig = makeCameraRig(THREE, 'follow', { orbit: true });
  const scenery = makeScenery(scene, layout, route);
  const gltf = await new GLTFLoader().loadAsync('../vendor/kaykit/Traveler.glb');
  const traveler = makeSkinnedTraveler(THREE, gltf, layout);
  scene.add(traveler.root);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.44, 24),
    new THREE.MeshBasicMaterial({ color: 0x2c3228, transparent: true, opacity: 0.33, depthWrite: false }));
  scene.add(shadow);
  const normal = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const side = (from, to, pad) => terrainEntry(from, to, layout.surfaces, pad);
  const input = bindTravelerInput({ view: canvas, stick: $('stick'), thumb: $('thumb'), jump: $('jump'), run: $('run') });

  let clock = performance.now();
  let accumulator = 0;
  let lastWidth = 0;
  let lastHeight = 0;
  const time = () => performance.now() / 1000;

  function update(command) {
    if (current.status !== 'playing') return;
    previous = current.body;
    current = stepCourse(layout, current, command);
    if (inspect) commands.push(command);
    if (current.status !== 'playing') {
      endTime = time();
      $('result').textContent = locale[current.status];
      result.hidden = false;
    }
  }

  function draw(alpha, now, dt, snap = false) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width !== lastWidth || height !== lastHeight) {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
      renderer.setSize(width, height, false);
      lastWidth = width;
      lastHeight = height;
    }

    const body = current.body;
    const pose = { ...body };
    for (const axis of ['x', 'y', 'z', 'gaitPhase', 'pitch']) {
      pose[axis] = THREE.MathUtils.lerp(previous[axis], body[axis], alpha);
    }
    const delta = body.yaw - previous.yaw;
    pose.yaw = previous.yaw + alpha * Math.atan2(Math.sin(delta), Math.cos(delta));
    pose.facing = THREE.MathUtils.lerp(previous.facing, body.facing, alpha);

    const won = current.status === 'won';
    const animation = won ? Math.max(0, now - endTime) : now;
    const motionTime = reduced.matches ? (won ? 0.7 : 0) : animation;
    const bones = traveler.draw(pose, { time: motionTime, snap, won });
    rig.update({ ...pose, aspect: width / height, dt, obstacles: layout.walls, terrainHit: side,
      snap: snap || reduced.matches });
    const support = groundAt(layout, pose.x, pose.z);
    shadow.visible = Boolean(support);
    if (support) {
      shadow.position.set(pose.x, support.y + 0.021, pose.z);
      shadow.quaternion.setFromUnitVectors(forward, normal.set(0, 1, -support.grade).normalize());
      shadow.material.opacity = 0.31 / (1 + 3 * Math.max(0, pose.y - support.y));
    }
    scenery.draw(motionTime, won, reduced.matches);
    renderer.render(scene, rig.camera);
    if (inspect) rendered = { body: { ...pose }, ...bones, camera: rig.camera.position.toArray(), blocker: rig.blocker,
      drawCalls: renderer.info.render.calls };
  }

  $('reset').addEventListener('click', () => {
    current = createCourse(layout);
    previous = current.body;
    result.hidden = true;
    commands.length = 0;
    input.clear();
    accumulator = 0;
    $('view').focus();
    draw(1, time(), 0, true);
  });

  if (inspect) {
    window.__TRAVELER__ = (trace = false) => ({ state: current, frame: rendered, ...(trace && { commands: commands.slice() }),
      reducedMotion: reduced.matches });
    if (replay) window.__TRAVELER_TICK__ = (count = 1) => {
      for (let i = 0; i < count && current.status === 'playing'; i++) update(input.read());
      draw(1, time(), TICK * Math.max(1, count));
    };
  }

  function raf(now) {
    const dt = Math.min(0.10, (now - clock) / 1000);
    clock = now;
    if (!document.hidden) {
      accumulator += Math.max(0, dt);
      while (accumulator >= TICK && current.status === 'playing') {
        update(input.read());
        accumulator -= TICK;
      }
      if (current.status !== 'playing') accumulator = 0;
      draw(current.status === 'playing' ? accumulator / TICK : 1, now / 1000, dt);
    } else accumulator = 0;
    requestAnimationFrame(raf);
  }

  draw(1, time(), 0, true);
  if (!replay) requestAnimationFrame(raf);
} catch (error) {
  $('instructions').textContent = locale.error;
  throw error;
}
