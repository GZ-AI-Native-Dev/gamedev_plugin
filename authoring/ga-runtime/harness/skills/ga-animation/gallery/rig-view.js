import * as THREE from 'three';
import { GLTFLoader } from '../../../kits/engine-templates/3d/game/vendor/three/addons/loaders/GLTFLoader.js';
import { createThreeAnimator, kayKitClips } from '../kit/actors.js';

export async function rigView(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#4e425b');
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 50);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  try {
    const loader = new GLTFLoader();
    const names = ['Knight', 'Skeleton_Warrior'];
    const gltfs = await Promise.all(names.map((name) => loader.loadAsync(new URL('../kit/families/' + name + '.glb', import.meta.url).href)));
    const players = gltfs.map((gltf, i) => {
      const actor = createThreeAnimator(THREE, gltf, kayKitClips);
      gltf.scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(gltf.scene, true);
      const height = bounds.max.y - bounds.min.y;
      const group = new THREE.Group();
      const scale = 1.82 / height;
      group.scale.setScalar(scale);
      // The gallery platform is in world space and the glTF stays local to the wrapper.
      group.position.set(i ? 1.15 : -1.15, -.025 - bounds.min.y * scale, 0);
      group.rotation.y = i ? -.27 : .35;
      group.add(gltf.scene);
      scene.add(group);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(.82, .94, .22, 8),
        new THREE.MeshStandardMaterial({ color: i ? '#ae7874' : '#619492', roughness: .84 }));
      top.position.set(group.position.x, -.135, 0);
      scene.add(top);
      return actor;
    });
    scene.add(new THREE.HemisphereLight('#ffefca', '#695380', 2.3));
    const lamp = new THREE.DirectionalLight('#ffd7a1', 2.2);
    lamp.position.set(-3, 3.8, 4);
    scene.add(lamp);
    const rim = new THREE.DirectionalLight('#a4ceff', 1.7);
    rim.position.set(2, 2, -4);
    scene.add(rim);
    container.append(renderer.domElement);
    let revision = 0;
    return {
      set(state) {
        revision++;
        for (const actor of players) actor.set(state, revision);
      },
      resize() {
        const { width, height } = container.getBoundingClientRect();
        if (!width || !height) return;
        camera.aspect = width / height;
        camera.position.set(0, 2.05, Math.max(5.4, 7.0 / camera.aspect));
        camera.lookAt(0, .9, 0);
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
      },
      draw(delta, still) {
        for (const actor of players) actor.advance(delta, still);
        renderer.render(scene, camera);
      },
    };
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}
