import { actorFrame, depthBasis } from './stage.js';

export function lightDiorama(THREE, scene, { sky = 0xfff4dc, ground = 0x726857,
  fill = 1.65, strength = 1.65, shadows = false, position = [-6, 9, 5] } = {}) {
  const ambient = new THREE.HemisphereLight(sky, ground, fill);
  const key = new THREE.DirectionalLight(sky, strength);
  key.position.set(...position);
  key.castShadow = shadows;
  scene.add(ambient, key);
  return { ambient, key };
}

export function orthographicDiorama(THREE, { span = 14, aspect = 1, target = [0, 0, 0],
  offset = [9, 10, 9] } = {}) {
  const camera = new THREE.OrthographicCamera();
  camera.position.set(...target.map((coordinate, i) => coordinate + offset[i]));
  camera.lookAt(...target);
  function resize(ratio) {
    camera.left = -span * ratio / 2;
    camera.right = span * ratio / 2;
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.updateProjectionMatrix();
  }
  resize(aspect);
  return { camera, resize };
}

export function threeStage(THREE, camera, canvas, { blockers = [] } = {}) {
  const point = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function project(x, z, y) {
    point.set(x, y, z).project(camera);
    return { x: (point.x + 1) * canvas.clientWidth / 2,
      y: (1 - point.y) * canvas.clientHeight / 2, depth: point.z };
  }
  return {
    actor(actor, rig, height) {
      const foot = project(rig.position.x, rig.position.z, rig.position.y);
      const head = project(rig.position.x, rig.position.z, rig.position.y + height);
      if (!rig.visible || head.depth < -1 || head.depth > 1 || head.y > canvas.clientHeight
        || head.x < 0 || head.x > canvas.clientWidth || foot.y < 0) return null;
      if (blockers.length) {
        const y = rig.position.y + height * .65;
        point.set(rig.position.x, y, rig.position.z).project(camera);
        ray.setFromCamera(ndc.set(point.x, point.y), camera);
        point.set(rig.position.x, y, rig.position.z);
        ray.far = point.distanceTo(ray.ray.origin) - .05;
        if (ray.intersectObjects(blockers, false).length) return null;
      }
      return actorFrame(actor, head, foot.y - head.y);
    },
    depth(at) {
      return depthBasis(camera.isOrthographicCamera ? 'orthographic' : 'perspective',
        project, [...at, 0]);
    },
  };
}
