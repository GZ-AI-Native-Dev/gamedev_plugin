import { sample, W, H } from '../_shared/sample.mjs';
import { layer, line, oval, shape, rect, rng, easeOut } from '../_shared/draw.mjs';
import tokens from './style-pack/tokens.mjs';

const targets = [[244,296],[468,174],[706,289]];
const { palette: P } = tokens;

sample({
  words: {
    en: { title: 'Cargo Rescue', hint: 'Tap the three stalled ships to tow them home.', win: 'Crews safe!', ships: ['Red ship','Green ship','Blue ship'] },
    'zh-CN': { title: '太空救援', hint: '点击三艘停摆的飞船，将它们拖回基地。', win: '救援成功！', ships: ['红色飞船','绿色飞船','蓝色飞船'] },
  },
  goal: targets.length,
  hitFile: 'assets/style-bold-comic/contact.ogg',
  images: { pilot:'pilot.png', red:'red.png', green:'green.png', blue:'blue.png' },
  setup(api) {
    const g = api.canvas.getContext('2d');
    const ground = layer(W,H,c => {
      rect(c,0,0,W,H,P.sky);
      const swatches = ['#e2a936','#be554c','#f3cf74','#d57a43'];
      const corner = [510,404];
      for (let i=0; i<16; i++) {
        const angle = i*Math.PI/8;
        shape(c, [corner,[510+800*Math.cos(angle),404+800*Math.sin(angle)],
          [510+800*Math.cos(angle+.154),404+800*Math.sin(angle+.154)]], swatches[i%swatches.length]);
      }
      for (let y=12;y<H;y+=8) for (let x=6;x<W;x+=8) {
        if ((x<165 || x>790 || y>445) && (x+y)%7<4) oval(c,x,y,1.65,1.65,'#57324358');
      }
      const random = rng(113);
      for(let i=0;i<37;i++) {
        const x=random()*W,y=random()*H;
        if (targets.some(([a,b])=>Math.hypot(x-a,y-b)<90)) continue;
        line(c,[[x-4,y+2],[x+3,y-1]],'#fff2b9',1.8);
      }
      shape(c,[[0,495],[105,466],[345,455],[615,477],[960,432],[960,H],[0,H]],P.ink);
      shape(c,[[29,515],[256,486],[431,490],[637,509],[859,469],[960,474],[960,H],[0,H]],'#754255');
      for(let i=0;i<18;i++) line(c,[[14+i*54,540],[46+i*54,537]],'#e3a870',2.4);
    });
    function stamp(image,x,y,s,tilt=0) {
      const w=s,h=s*image.naturalHeight/image.naturalWidth;
      g.save();
      g.translate(x,y); g.rotate(tilt);
      g.shadowColor=P.ink; g.shadowBlur=0; g.shadowOffsetX=3; g.shadowOffsetY=5;
      g.drawImage(image,-w/2,-h/2,w,h);
      g.restore();
    }
    const ships = [api.sprites.red,api.sprites.green,api.sprites.blue];
    const rescued = new Map();
    let active = -1;
    targets.forEach(([x,y],i) => {
      const button = api.button(api.labels.ships[i],x,y,() => {
        button.disabled=true;
        active=i;
        rescued.set(i,api.time);
        api.progress(rescued.size);
      },{ width:100,height:84 });
    });
    return (t,still) => {
      g.drawImage(ground,0,0);
      targets.forEach(([x,y],i) => {
        const delay = t-(rescued.get(i)??-20);
        const moving = rescued.has(i) && !still && delay<.48;
        const step = rescued.has(i) ? moving ? easeOut(delay/.48) : 1 : 0;
        x+=(393+i*100-x)*step;
        y+=(481-y)*step + (still||step?0:Math.sin(t*2.4+i)*7);
        if (!step) {
          oval(g,x,y,57,53,'#f6dc9430',P.ink,2.6);
          for(const side of [-1,1]) line(g,[[x+side*43,y-35],[x+side*54,y-50]],P.ink,2.5);
        }
        if (moving) {
          for(let n=0;n<5;n++) line(g,[[x+8*n-16,y-34-n*3],[x+12*n-11,y-83]],P.onAccent,2.1);
        }
        stamp(ships[i],x,y,92-43*step,(i-1)*.21);
      });
      const shift = !still && active>=0 ? Math.max(0,1-(t-rescued.get(active))/.44)*24 : 0;
      stamp(api.sprites.pilot,489,411-shift,136,-.09);
    };
  },
});
