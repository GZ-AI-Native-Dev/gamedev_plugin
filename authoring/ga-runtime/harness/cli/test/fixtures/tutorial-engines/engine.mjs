import { phaserTarget, threeTarget } from '../../../../skills/ga-ux-flow/kit/canvas-targets.mjs';
import { createTutorial } from '../../../../skills/ga-ux-flow/kit/tutorial.mjs';

const sceneRoot = document.querySelector('#scene');
const button = document.querySelector('#target');
const script = { version: 1, goal: 'goal', steps: [{ action: 'move', prompt: 'prompt', confirm: 'confirm' }] };
const strings = { goal: 'Move the marker', prompt: 'Click the marker.', confirm: 'Marker moved.',
  alternate: 'Marqueur déplacé.', 'tutorial.skip': 'Skip help', 'tutorial.replay': 'Replay with help' };

function bind(getRect, reset, move, check, moveCamera) {
  function layout() {
    const box = getRect();
    button.hidden = !box;
    if (!box) return;
    Object.assign(button.style, { left: box.left + 'px', top: box.top + 'px',
      width: (box.right - box.left) + 'px', height: (box.bottom - box.top) + 'px' });
  }
  layout();
  const guide = createTutorial({ script, strings, targetFor: () => getRect(), onReplay: reset });
  const refresh = () => { layout(); requestAnimationFrame(refresh); };
  requestAnimationFrame(refresh);
  button.onclick = () => { move(); guide.actionApplied('move'); };
  window.fixture = {
    check() {
      const r = getRect();
      return check((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    },
    moveCamera,
    invalidAction: () => guide.actionApplied('wrong'),
    translate: () => guide.setStrings({ ...strings, confirm: strings.alternate }),
    destroy: () => guide.destroy(),
  };
}

if (new URLSearchParams(location.search).get('engine') === 'phaser') {
  const lib = document.createElement('script');
  lib.src = '../../../../kits/engine-templates/scene/game/vendor/phaser-4.2.1.min.js';
  await new Promise((resolve, reject) => {
    lib.onload = resolve;
    lib.onerror = reject;
    document.head.append(lib);
  });
  const Phaser = window.Phaser;
  new Phaser.Game({
    type: Phaser.CANVAS,
    width: 640, height: 400, parent: sceneRoot,
    banner: false, backgroundColor: '#514237',
    scene: {
      create() {
        const camera = this.cameras.main;
        camera.setViewport(24, 15, 580, 360).setZoom(1.2).setScroll(53, 20).setRotation(.13);
        const mark = this.add.rectangle(290, 183, 82, 62, 0x9b321b);
        this.game.events.once('postrender', () => {
          const getRect = phaserTarget(this, camera, () => mark.getBounds());
          const canvas = this.game.canvas;
          bind(getRect, () => { mark.x = 290; }, () => { mark.x += 70; }, (x, y) => {
            const rect = canvas.getBoundingClientRect();
            const world = camera.getWorldPoint((x - rect.left) * 640 / rect.width, (y - rect.top) * 400 / rect.height);
            return Phaser.Geom.Rectangle.Contains(mark.getBounds(), world.x, world.y);
          }, () => camera.setScroll(75, 44));
        });
      },
    },
  });
} else {
  const THREE = await import('../../../../kits/engine-templates/3d/game/assets/three/three.module.js');
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 640 / 400, .1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(640, 400);
  sceneRoot.append(renderer.domElement);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1), new THREE.MeshBasicMaterial({ color: '#9b321b' }));
  const parent = new THREE.Group();
  parent.position.set(-.6, .3, 0);
  parent.add(mark);
  world.add(parent);
  world.background = new THREE.Color('#514237');
  camera.position.set(1, 2, 7);
  camera.lookAt(0, 0, 0);
  renderer.setAnimationLoop(() => renderer.render(world, camera));
  renderer.render(world, camera);
  const getRect = threeTarget(renderer.domElement, camera, mark, { width: 56, height: 50 });
  bind(getRect, () => { mark.position.x = 0; }, () => { mark.position.x += 1.25; }, (x, y) => {
    const rect = renderer.domElement.getBoundingClientRect();
    const point = new THREE.Vector2((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(point, camera);
    return ray.intersectObject(mark).length === 1;
  }, () => camera.position.x += .7);
}
