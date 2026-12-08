import { sample } from '../_shared/sample.mjs';
import { lerp, smooth } from '../_shared/draw.mjs';
import { THREE, world3d } from '../_shared/world3d.mjs';
import { threeTheme } from './style-pack/engines.mjs';
import token from './style-pack/tokens.mjs';

const tones = token.palette;
const orchard = [[-3.4, 1.0], [-.2, -1.2], [3.1, .45]];
const fruitColors = ['#b94432', '#d98935', '#b13744'];

sample({
  words: {
    en: { title: 'Apple Cart', hint: 'Tap the ripe apples to fill the cart.', win: 'Cart filled', apples: ['Red apples', 'Golden apples', 'Crimson apples'] },
    'zh-CN': { title: '苹果满车', hint: '点击成熟的苹果，把车装满。', win: '苹果装满了', apples: ['红苹果', '金苹果', '深红苹果'] },
  },
  goal: orchard.length,
  hitFile: 'assets/style-low-poly-diorama/contact.ogg',
  async setup(api) {
    const w = world3d(api.canvas, threeTheme(THREE, token), { sky: tones.sky, camera: [8, 11, 14], at: [0, .25, 0], span: 9.4 });
    const [roundTree, crookedTree, cartModel, hedge, lantern] = await Promise.all([
      w.model('tree-high-round.glb', { size: 3.4 }), w.model('tree-crooked.glb', { size: 2.75 }),
      w.model('cart.glb', { size: 2.12 }), w.model('hedge.glb', { size: 2.05 }), w.model('lantern.glb', { size: .65 }),
    ]);
    const { box, ellipse, group, mesh } = w;
    box('#9eb3a2', 0, -.95, 0, 70, .13, 50, undefined, true);
    box('#756451', 0, -.38, 0, 11, .92, 7.8);
    box('#80995e', 0, .09, 0, 11.03, .17, 7.83);
    box('#ae865f', 0, .183, 2.35, 10.67, .025, 1.47);
    box('#c59f70', 0, .197, 2.35, 10.67, .018, 1.02, undefined, true);
    const place = (original, x, z, angle = 0, size = 1) => {
      const model = original.clone();
      model.position.set(x, .202, z);
      model.rotation.y = angle;
      model.scale.multiplyScalar(size);
      w.scene.add(model);
      return model;
    };
    for (let i = 0; i < 5; i++) {
      place(hedge, -4.23 + i * 2.12, -3.4, 0);
      place(hedge, -5.04, -2.65 + i * .64, Math.PI / 2, .56);
    }
    for (const [x,z,size] of [[-4.2,-2,.75],[3.93,-2.27,.8],[5.0,-.65,.69],[-2.7,-2.58,.51]]) {
      place(crookedTree,x,z,Math.PI * size,size);
    }
    place(lantern,-4.7,2.77);
    place(lantern,4.76,2.77);
    const cart = place(cartModel,.35,2.25,-.18);
    const loaded = group(0, 0, 0, cart);
    const trees = orchard.map(([x, z], index) => {
      const tree = place(index === 1 ? crookedTree : roundTree,x,z,index * .45);
      ellipse('#697e53',x,.203,z,1.2,.84);
      const fruit = group(x,1.5,z+.58);
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * .4;
        const apple = mesh(new THREE.IcosahedronGeometry(.18,1),fruitColors[index],
          Math.cos(angle)*.68,Math.sin(angle)*.26, .2+(i%2)*.26,fruit);
        mesh(new THREE.IcosahedronGeometry(.065,0),'#537d43',0,.18,0,apple);
      }
      return { tree, fruit, x, z };
    });
    let last = -3;
    let active = -1;
    const harvested = new Set();
    for (const [i, { fruit }] of trees.entries()) {
      const [x,y] = w.project(...fruit.position.toArray());
      const target = api.button(api.labels.apples[i],x,y,() => {
        if (!api.reduced && api.time - last < .52) return;
        target.disabled = true;
        last = api.time;
        active = i;
        harvested.add(i);
        api.progress(harvested.size);
      }, { width: 104, height: 82 });
    }

    return (t, still) => {
      const age = t-last;
      for (const [i, { tree, fruit, x, z }] of trees.entries()) {
        tree.rotation.z = still ? 0 : Math.sin(t * 1.7 + i) * .018;
        if (!harvested.has(i)) {
          fruit.position.y = 1.5 + (still ? 0 : Math.sin(t * 2.6 + i) * .043);
          continue;
        }
        const move = i === active && !still ? smooth(age/.47) : 1;
        fruit.position.set(lerp(x,.32+(i-1)*.35,move),lerp(1.5,.76+(i%2)*.16,move)+Math.sin(move*Math.PI)*1.7,lerp(z+.58,2.27,move));
        fruit.scale.setScalar(lerp(1,.4,move));
      }
      loaded.rotation.y = still ? 0 : Math.sin(t * 2) * .02;
      w.render();
    };
  },
});
