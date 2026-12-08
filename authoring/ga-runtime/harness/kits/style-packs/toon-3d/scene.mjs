import { sample } from '../_shared/sample.mjs';
import { lerp, smooth } from '../_shared/draw.mjs';
import { THREE, world3d } from '../_shared/world3d.mjs';
import { threeTheme } from './style-pack/engines.mjs';
import tokens from './style-pack/tokens.mjs';

const { palette } = tokens;

sample({
  words: {
    en: { title: 'Skate the Line', hint: 'Tap the yellow ring when the rider reaches it.', workshopHint: 'Tap the ring to jump.', win: 'Three clean tricks', action: 'Jump', miss: 'Wait for the rider to reach the yellow ring.' },
    'zh-CN': { title: '踩线起跳', hint: '滑手经过黄环时，点一下起跳。', workshopHint: '点击黄环起跳。', win: '三个动作顺利完成', action: '起跳', miss: '等滑手到黄环再点。' },
  },
  goal: 3,
  hitFile: 'assets/style-toon-3d/contact.ogg',
  async setup(api) {
    const w = world3d(api.canvas, threeTheme(THREE, tokens), { sky: '#aaa6d7', camera: [6, 4.8, 12], at: [0, 1, 0], span: 9.1 });
    const [rider, board, ramp, rail] = await Promise.all([
      w.model('rider.glb', { size: 1.74, toon: true }), w.model('board.glb', { size: .95, toon: true }),
      w.model('ramp.glb', { size: 4.2, toon: true }), w.model('rail.glb', { size: 2.5, toon: true }),
    ]);
    const { box, ellipse, group, mesh, sphere } = w;
    const plum = '#443756', peach = '#e9ae87', cream = '#fff1c4', yellow = '#ffe462';
    box(plum,0,-.46,0,11.65,.68,7.1);
    box(peach,0,-.035,0,11.65,.20,7.1);
    box('#bc7c9b',0,.08,0,10.72,.038,5.95,undefined,true);
    for (const z of [-2.93, 2.93]) box(cream,0,.104,z,10.74,.007,.049,undefined,true);
    for (const x of [-5.32, 5.32]) box(cream,x,.106,0,.049,.007,5.87,undefined,true);
    for (const x of [-3.88,-3.45,-3.02,-2.59,-2.16,-1.73,-1.3,-.87,.87,1.3,1.73,2.16,2.59,3.02,3.45,3.88]) {
      box('#f5d4a3',x,.108,.98,.24,.011,.034,undefined,true);
    }
    for (let i = 0; i < 13; i++) {
      const x = -21 + i * 3.1;
      const bluff = mesh(new THREE.ConeGeometry(3 + (i % 3), 3.5 + i%5,3),
        ['#8880b0','#a28bb9','#ba9bb9'][i%3],x, -.4,-11-i%3);
      bluff.rotation.y = .3+i*.2;
    }
    const sun = sphere('#f9cda0',-8,5,-13,1.96,undefined,true);
    sun.scale.z = .2;
    w.scene.add(ramp, rail);
    ramp.position.set(-3.1,.105,-1.3);
    ramp.rotation.y = Math.PI/2;
    rail.position.set(1.45,.105,-.82);
    rail.rotation.y = Math.PI/2;
    const skater = group(0, .13, .96);
    rider.position.y = .13;
    const riderScale = rider.scale.x;
    rider.rotation.y = Math.PI/2;
    board.rotation.y = Math.PI/2;
    skater.add(rider, board);
    const shadow = ellipse('#8b607f',0,.12,.96,.52,.23);
    const gate = mesh(new THREE.TorusGeometry(.55,.05,8,36),yellow,0,1.02,.98,undefined,true);
    gate.rotation.y = -.12;
    const [x,y] = w.project(0,1.02,.98);
    let jumped = -4;
    let start = 0;
    let chain = 0;
    api.button(api.labels.action,x,y,() => {
      const phase = (api.time - start) % 2.8;
      if (!api.workshop && !api.reduced && api.time-jumped < .64) return;
      if (!api.workshop && !api.reduced && (phase < 1.05 || phase > 1.76)) {
        api.miss(api.labels.miss);
        return;
      }
      jumped = api.time;
      start = jumped+.67;
      api.progress(++chain);
    }, { width: 125, height: 112 });

    return (t, still) => {
      const phase = Math.max(0,t-start)%2.8;
      const age = t-jumped;
      if (api.demo) {
        const { preset, impact, exposure } = api.demo;
        const take = impact(age*1000, still);
        const active = age >= 0 && age*1000 < preset.settle && !still;
        const motion = exposure(t*1000)/1000;
        const height = active ? Math.max(0, take.reach)*1.34 : 0;
        const x = still ? .04 : active ? take.reach*.4 : .04+Math.sin(motion*4)*.28;
        skater.position.set(x,.14+height,.96);
        skater.rotation.z = height*.42;
        rider.scale.set(riderScale*take.sx,riderScale*take.sy,riderScale*take.sx);
        board.rotation.x = height*.3;
        shadow.position.x = x;
        shadow.scale.set(.52-height*.1,.23-height*.04,1);
        gate.scale.setScalar(take.held ? 1.19 : 1);
        w.render();
        return;
      }
      const jump = age < .67 && !still ? smooth(age/.67) : 0;
      const height = Math.sin(Math.PI*jump)*1.43;
      skater.position.set(still ? .04 : jump ? jump*3.92 : lerp(-4.1,4.1,phase/2.8),.14+height,.96);
      skater.rotation.z = height*.42;
      board.rotation.x = height*.25;
      shadow.position.x = skater.position.x;
      shadow.scale.set(.52-height*.1,.23-height*.04,1);
      gate.scale.setScalar(!still && phase > 1.05 && phase < 1.76 ? 1.14 : 1);
      w.render();
    };
  },
});
