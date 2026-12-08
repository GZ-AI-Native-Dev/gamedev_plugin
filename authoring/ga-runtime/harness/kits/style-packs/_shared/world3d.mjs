import * as THREE from './three/three.module.js';
import { GLTFLoader } from './three-addons/loaders/GLTFLoader.js';

export { THREE };

export function world3d(canvas, theme, { sky, camera: eye, at, span }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const { width, height } = canvas;
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  const ratio=width/height;
  const camera=new THREE.OrthographicCamera(-span*ratio/2,span*ratio/2,span/2,-span/2,.05,160);
  camera.position.set(...eye);
  camera.lookAt(...at);
  camera.updateMatrixWorld();
  const lighting = theme.light(scene);
  const loader = new GLTFLoader();
  const cache=new Map();
  function material(color, flat) {
    const key=color+'|'+flat;
    if(!cache.has(key)){
      const m = flat ? new THREE.MeshBasicMaterial({color}) : theme.material('surface');
      m.color.set(color);
      cache.set(key,m);
    }
    return cache.get(key);
  }
  function mesh(geo,color,x,y,z,parent=scene,flat=false) {
    const part=new THREE.Mesh(geo,material(color,flat));
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  }
  return {
    scene,camera,lighting,
    mesh,
    box: (color,x,y,z,w,h,d,parent,flat) => mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z,parent,flat),
    sphere: (color,x,y,z,r,parent,flat) => mesh(new THREE.SphereGeometry(r,18,12),color,x,y,z,parent,flat),
    cylinder: (color,x,y,z,r,h,s=12,parent,flat) => mesh(new THREE.CylinderGeometry(r,r,h,s),color,x,y,z,parent,flat),
    ellipse(color,x,y,z,sx,sz,parent) {
      const mat=mesh(new THREE.CircleGeometry(1,40),color,x,y,z,parent,true);
      mat.rotation.x=-Math.PI/2;
      mat.scale.set(sx,sz,1);
      return mat;
    },
    group(x,y,z,parent=scene){
      const group=new THREE.Group();
      group.position.set(x,y,z);parent.add(group);
      return group;
    },
    project(x,y,z){
      const p=new THREE.Vector3(x,y,z).project(camera);
      return [(p.x+1)*width/2,(1-p.y)*height/2];
    },
    async model(file, { toon = false, size = 1 } = {}) {
      const model = (await loader.loadAsync(`assets/style-${document.documentElement.dataset.pack}/${file}`)).scene;
      if (toon) model.traverse((node) => {
        if (!node.isMesh || Array.isArray(node.material)) return;
        const original = node.material;
        node.material = theme.material('surface');
        node.material.color.copy(original.color ?? colorsWhite);
        if (original.map) node.material.map = original.map;
      });
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      const dimensions = bounds.getSize(new THREE.Vector3());
      model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
      const pivot = new THREE.Group();
      pivot.add(model);
      pivot.scale.setScalar(size / Math.max(dimensions.x, dimensions.y, dimensions.z));
      return pivot;
    },
    render: () => renderer.render(scene,camera),
  };
}

const colorsWhite = new THREE.Color('white');
