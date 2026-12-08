import { sample } from '../_shared/sample.mjs';
import { layer, rect, oval, rng, lerp, easeOut } from '../_shared/draw.mjs';

import { canvasTheme } from './style-pack/recipes.mjs';
import tokens from './style-pack/tokens.mjs';

const PW = 240, PH = 140;
const items = [[55,74,'berry'],[118,60,'flour'],[181,75,'honey']];
const order = [1,0,2];
const C = { outline:'#41273a', night:'#4e344d', plank:'#a96a5e', high:'#dc9d6d', glaze:'#f6c580', cream:'#fff0bf', sage:'#899367' };

function ingredient(g,x,y,sprite) {
  rect(g,x-9,y-2,19,5,C.outline);
  rect(g,x-8,y-2,17,3,'#cc815e');
  g.drawImage(sprite,x-12,y-22,24,24);
}
function baker(g,x,y,t,active) {
  x=Math.round(x); y=Math.round(y);
  rect(g,x-8,y+3,17,3,'#68394a');
  rect(g,x-6,y-6,13,9,C.outline); rect(g,x-4,y-8,10,10,'#efd4aa');
  rect(g,x-7,y-19,13,9,C.outline); rect(g,x-6,y-17,11,7,'#d78368');
  rect(g,x-3,y-16,8,6,'#ecaa79'); rect(g,x+2,y-15,2,2,C.outline);
  rect(g,x-5,y-22,8,5,C.cream); rect(g,x-8,y-24,13,5,C.cream); rect(g,x-7,y-25,8,2,'#fff8db');
  rect(g,x-4,y-6,4,6,'#b45e54');
  const step=active ? Math.floor(t*12)%2*2 : 0;
  rect(g,x-6,y+1-step,4,3,C.outline); rect(g,x+3,y-1+step,4,3,C.outline);
  rect(g,x+6,y-6,3,4,'#ecaa79');
}

sample({
  words: {
    en: { title:'Bakery Batch', hint:'Tap milk, cheese, then the tart.', win:'Fresh pastries!', miss:'Check the recipe at the bottom.', items:['Cheese','Milk','Tart'] },
    'zh-CN': { title:'糕点出炉', hint:'依次点牛奶、奶酪和蛋挞。', win:'新鲜出炉！', miss:'看看底部的配方。', items:['奶酪','牛奶','蛋挞'] },
  },
  images:{berry:'food-26.png',flour:'food-7.png',honey:'food-9.png',pastry:'food-15.png'},
  goal:3, hitFile:'assets/style-cozy-pixel/contact.ogg',
  setup(api) {
    const bg=layer(PW,PH,(g) => {
      rect(g,0,0,PW,PH,C.night);
      for (let y=0;y<80;y+=8) for(let x=(y%16?0:-15);x<PW;x+=30) {
        rect(g,x,y,29,7,y%16?'#74475a':'#6f4758');
        rect(g,x,y,26,1,'#935a60');
      }
      for(let y=81;y<PH;y+=9) for(let x=(y%18?0:-28);x<PW;x+=36) {
        rect(g,x,y,35,8,C.plank); rect(g,x,y,35,1,C.high); rect(g,x+3,y+5,15,1,'#884e50');
      }
      for (const x of [19, 220]) {
        rect(g,x-12,15,24,33,'#422b44'); rect(g,x-10,17,20,29,'#977286');
        rect(g,x-8,19,16,25,'#b57f85'); rect(g,x-7,24,14,8,'#d19792');
        rect(g,x-1,16,2,31,'#523a4b'); rect(g,x-12,34,24,2,'#523a4b'); rect(g,x-14,46,28,4,C.high);
      }
      rect(g,11,59,37,19,C.outline); rect(g,13,60,33,17,'#80505b');
      rect(g,18,64,7,10,'#613948'); rect(g,33,64,7,10,'#613948');
      rect(g,8,56,42,5,C.high);
      for(const x of [15,28,35,44]) { rect(g,x,49,5,7,'#dcaa79'); rect(g,x,48,5,2,'#e66f65'); }
      rect(g,81,21,72,32,C.outline); rect(g,85,25,64,28,'#975860');
      rect(g,90,30,54,23,'#51334a'); rect(g,96,34,42,19,'#442839');
      rect(g,97,52,40,4,C.glaze); rect(g,79,52,76,4,'#d58b64');
      for(const x of [57,70,166,182]) { rect(g,x,21,11,2,'#d69872'); rect(g,x+3,23,5,6,'#bf765f'); }
      const r=rng(87);
      for(let i=0;i<125;i++) {
        const x=Math.floor(r()*PW), y=Math.floor(88+r()*52);
        rect(g,x,y,2+(i%5),1,i%5?'#d18c6a':'#844e50');
      }
      for(const [x,y] of items) {
        rect(g,x-17,y+6,35,4,'#673b4d'); rect(g,x-13,y-6,27,16,C.outline);
        rect(g,x-14,y-7,30,8,C.high); rect(g,x-12,y+1,26,5,'#96594f'); rect(g,x-10,y+3,2,6,C.outline);
        rect(g,x+9,y+3,2,6,C.outline);
      }
      rect(g,104,101,31,3,'#724253'); rect(g,107,98,25,5,C.outline);
      rect(g,109,96,21,5,'#8f5753');
    });
    const foreground=layer(PW,PH,()=>{});
    const p=foreground.getContext('2d'), out=api.canvas.getContext('2d');
    canvasTheme(tokens,out);
    canvasTheme(tokens,p);
    let step=0, from=120,to=120,last=-4;
    const buttons=items.map(([x,y,kind],i)=>api.button(api.labels.items[i],x*4,(y-4)*4,()=>{
      if(order[step]!==i){ api.miss(api.labels.miss); return; }
      from=to; to=x; last=api.time; step++; api.progress(step);
      buttons[i].disabled=true;
    },{width:105,height:56}));
    return (t, still)=>{
      p.drawImage(bg,0,0);
      const age = t-last;
      const cue = api.demo?.impact(age*1000, still);
      const clock = api.demo ? api.demo.exposure(t*1000)/1000 : t;
      const shown = cue && !cue.contacted ? Math.max(0, step-1) : step;
      const beat=still?0:Math.floor(clock*7)%4;
      for(let i=0;i<9;i++) {
        const x=101+i*4, h=6+((i+beat*3)%5)*2;
        rect(p,x,51-h,3,h,i%2?'#da7350':'#ef9964');
        rect(p,x+1,50-((i+beat)%4),2,3,'#f2b877');
      }
      for(const [i,[x,y,kind]] of items.entries()) {
        if(!order.slice(0,shown).includes(i)) ingredient(p,x,y,api.sprites[kind]);
      }
      const travel = cue ? cue.poseMs / (api.demo.preset.settle-api.demo.preset.stop) : age/.4;
      const x=lerp(from,to,still?1:easeOut(travel));
      baker(p,x,95-(cue && !still ? Math.round(Math.max(0,cue.reach)*3) : 0),clock,age<.42&&!still);
      if (shown>0) {
        for(let i=0;i<shown;i++) {
          const bx=111+i*8;
          p.drawImage(api.sprites.pastry,bx,88,9,9);
        }
        const sinceContact = cue ? clock - last - api.demo.preset.contact/1000 : age;
        if (sinceContact >= 0 && sinceContact<.52 && !still) {
          for(let i=0;i<9;i++) {
            const px=to+(i-4)*2, py=69-i%4*3-sinceContact*(13+i);
            rect(p,Math.floor(px),Math.floor(py),2,2,i%2?C.glaze:C.cream);
          }
        }
      }
      for(let i=0;i<3;i++){
        const dy=still?0:Math.floor(clock*5+i*3)%11;
        rect(p,115+i*4,41-dy,1,3,'#f4ceaa88');
      }
      out.drawImage(foreground,0,0,960,560);
    };
  },
});
