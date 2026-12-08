import { sample,W,H } from '../_shared/sample.mjs';
import { layer, line, oval, rect, rng, shape, easeOut } from '../_shared/draw.mjs';

const pads = [[228,295],[457,242],[638,299]];
const ink='#343c33', red='#9c3c2c';
function glyph(g,i,x,y,scale=1,color=ink) {
  g.save();g.translate(x,y);g.scale(scale,scale);g.lineCap='round';
  if (i===0) {
    for(let n=0;n<5;n++){
      line(g,[[n*6-13,18],[n*6-18,-4],[n*5-24,-24+n*2]],color,2.5);
      oval(g,n*5-24,-25+n*2,2.8,7,color,null,1,-.35);
    }
  } else if (i===1) {
    shape(g,[[-20,1],[-4,-10],[13,-9],[23,0],[9,11],[-7,9],[-20,1],[-26,9],[-24,-8]],color);
    oval(g,12,-2,1.9,1.9,'#e7d4ad');
    line(g,[[-6,-4],[2,0],[-5,5]],'#e7d4ad',1);
  } else {
    g.beginPath();g.arc(-2,0,18,Math.PI*-.55,Math.PI*1.2,true);
    g.quadraticCurveTo(22,13,-2,-18);g.fillStyle=color;g.fill();
  }
  g.restore();
}
function ridge(g,points,color) {
  g.beginPath();g.moveTo(0,points[0]);
  for(let i=1;i<points.length;i++){
    const prev=points[i-1],now=points[i];
    g.quadraticCurveTo((i-.5)*120,prev,i*120,now);
  }
  g.lineTo(W,H);g.lineTo(0,H);g.closePath();g.fillStyle=color;g.fill();
}
function keeper(g,x,y,phase,sprites) {
  g.save();g.translate(x,y);
  oval(g,1,5,28,6,'#715a4033');
  shape(g,[[-16,-61],[-38,-13],[-20,0],[17,-3],[20,-22],[7,-59]],'#46534a',ink,2);
  shape(g,[[-16,-58],[-30,-17],[-12,-21],[8,-49]],'#768071');
  shape(g,[[-12,-33],[-1,-13],[15,-7],[18,-31]],'#ab5740');
  g.drawImage(sprites.keeper,-22,-86,34,34);
  shape(g,[[-31,-77],[-13,-91],[7,-88],[25,-76],[11,-72],[-24,-72]],'#5a5741',ink,2);
  line(g,[[17,-36],[32,-24],[42+phase,-33]],ink,3);
  g.drawImage(sprites.staff,26+phase,-51,27,49);
  g.restore();
}

sample({
  words:{
    en:{title:'River Seals',hint:'Tap the three seals to fill the river record.',win:'River record complete',pads:['Reed seal','Fish seal','Moon seal']},
    'zh-CN':{title:'河岸盖印',hint:'点三枚印章，完成河岸记录。',win:'河岸记录完成',pads:['芦苇印','鱼印','月印']},
  },
  images:{keeper:'keeper.png',staff:'staff.png',cart:'cart.png'},
  goal:3, hitFile:'assets/style-ink-and-paper/contact.ogg',
  setup(api){
    const g=api.canvas.getContext('2d');
    const bg=layer(W,H,c=>{
      const wash=c.createLinearGradient(0,0,0,H);wash.addColorStop(0,'#f4e8c6');wash.addColorStop(.58,'#e7d3a5');wash.addColorStop(1,'#b39a65');
      rect(c,0,0,W,H,wash);
      oval(c,768,123,72,72,'#b95d3d70');
      ridge(c,[219,144,181,98,181,136,192,116,202],'#88938164');
      ridge(c,[244,174,202,150,230,198,234,147,204],'#52675a72');
      ridge(c,[331,240,219,268,254,304,224,201,262],'#53675c');
      shape(c,[[0,304],[149,286],[277,301],[397,270],[531,286],[742,262],[960,277],[960,560],[0,560]],'#a0a28b');
      shape(c,[[0,327],[178,307],[313,331],[483,311],[619,335],[759,304],[960,295],[960,560],[0,560]],'#b8b99c');
      shape(c,[[0,386],[179,360],[285,391],[451,380],[585,422],[741,376],[960,352],[960,560],[0,560]],'#c6b88e');
      shape(c,[[0,407],[146,387],[311,444],[467,424],[588,464],[752,431],[960,397],[960,560],[0,560]],'#866d4f');
      const r=rng(196);
      for(let i=0;i<15000;i++){
        const x=r()*W,y=r()*H;
        rect(c,x,y,.7+r()*1.8,.35+r()*.8,i%6?'#754c2910':'#fdf1cc36');
      }
      for(let i=0;i<210;i++){
        const x=r()*W,y=274+r()*196,w=6+r()*86;
        line(c,[[x,y],[x+w*.65,y-1],[x+w,y]],y>399?'#d0b77d48':'#f7ebbb55',.5+r()*2);
      }
      for(let i=0;i<58;i++){
        const x=r()*W,y=418+r()*134;
        if (x>630 && x<915 && y<530) continue;
        const sway=(r()-.5)*27,l=23+r()*79;
        line(c,[[x,y],[x+sway*.3,y-l*.62],[x+sway,y-l]],i%3?'#434c3d99':'#67513d',1+r()*2);
        if(i%3===0) oval(c,x+sway,y-l+5,2.9,10,'#4c503d',null,1,sway/62);
      }
      for(const [i,[x,y]] of pads.entries()){
        oval(c,x+4,y+5,37,21,'#5e655f63');
        shape(c,[[x-28,y+7],[x-24,y-17],[x-4,y-23],[x+25,y-16],[x+33,y+4],[x+19,y+14],[x-7,y+17]],'#ded0a7',ink,1.2);
        glyph(c,i,x,y-3,.76);
      }
      shape(c,[[615,365],[935,345],[921,471],[620,496]],'#68573d77');
      shape(c,[[610,361],[930,340],[916,465],[616,490]],'#ead6aa',ink,1.2);
      line(c,[[634,384],[909,366]],'#856946',1.2);
      line(c,[[631,456],[899,434]],'#856946',1.2);
      c.drawImage(api.sprites.cart,36,346,104,86);
    });
    const used=new Set();
    let last=-4;
    let source=165;
    let stamping;
    pads.forEach(([x,y],i)=>{
      const action=api.button(api.labels.pads[i],x,y,()=>{
        used.add(i);
        action.disabled=true;
        last=api.time;source=x;stamping=i;api.progress(used.size);
      },{width:77,height:61});
    });
    return (t,still)=>{
      g.drawImage(bg,0,0);
      const age=t-last;
      const cue=api.demo?.impact(age*1000, still);
      const clock=api.demo ? api.demo.exposure(t*1000)/1000 : t;
      for (const i of used) {
        if (cue && i===stamping && !cue.contacted) continue;
        const x=674+i*87,y=424-i*6;
        g.save();g.translate(x,y);g.rotate((i-1)*.105);
        g.strokeStyle=red;g.lineWidth=3;g.strokeRect(-25,-25,50,48);glyph(g,i,0,-1,.74,red);
        g.restore();
      }
      const settle=still?1:easeOut(cue ? cue.poseMs/(api.demo.preset.settle-api.demo.preset.stop) : age/.4);
      const hand=cue && !still ? cue.reach*11 : still ? 0 : Math.sin(clock*2.6)*3;
      keeper(g,185+(source-185)*.53*settle,414,hand,api.sprites);
      const inkAge=cue ? age-api.demo.preset.contact/1000 : age;
      if(inkAge>=0&&inkAge<.65&&!still){
        const [x,y] = pads[stamping];
        oval(g,x,y,43+inkAge*67,20+inkAge*36,null,`rgba(158,58,44,${1-inkAge/.65})`,2);
      }
      if(!still) for(let i=0;i<7;i++){
        const x=(clock*(12+i*2)+i*147)%W;
        line(g,[[x,321+i*9],[x+23,320+i*9]],'#ece0b16b',1.6);
      }
    };
  },
});
