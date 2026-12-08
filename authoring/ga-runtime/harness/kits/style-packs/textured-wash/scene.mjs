import { sample,W,H } from '../_shared/sample.mjs';
import { layer, line, oval, shape, rect, rng, easeOut, lerp } from '../_shared/draw.mjs';
const winds=[[299,267],[505,198],[704,134]];
const yarn=['#b24746','#af684f','#946b59'];
function sweep(g,points,fill,stroke){
  g.beginPath();g.moveTo(0,H);
  g.lineTo(...points[0]);
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i], [px,py]=points[i-1];
    g.bezierCurveTo((x+px)/2,py,(x+px)/2,y,x,y);
  }
  g.lineTo(W,H);g.closePath();g.fillStyle=fill;g.fill();
  if(stroke){g.strokeStyle=stroke;g.stroke();}
}
function fruitTree(g,x,y,s,variant=0){
  g.save();g.translate(x,y);g.scale(s,s);
  shape(g,[[-13,8],[-7,-57],[-27,-96],[-20,-99],[-1,-70],[14,-110],[21,-108],[10,-55],[11,8]],'#735944');
  line(g,[[1,-8],[1,-34],[9,-68]],'#d3a569',2);
  const r=rng(57+variant);
  const tones=['#57725283','#6f8b5085','#988f547c','#a3a46e91','#476a5c72','#c3ae66a4','#8194549c'];
  for(let i=0;i<133;i++){
    const th=r()*Math.PI*2, radius=Math.sqrt(r());
    const px=Math.cos(th)*88*radius, py=-108+Math.sin(th)*67*radius, size=6+r()*22;
    oval(g,px,py,size,size*.66,tones[(i+variant)%tones.length],null,1,th);
    if(i%9===0) {
      oval(g,px,py,5.3,4.6,'#ac5547d9');
      oval(g,px-1,py-1,1.9,1.4,'#f4ba7e');
    }
  }
  g.restore();
}
function flyer(g,x,y,bend) {
  g.save();g.translate(x,y);
  oval(g,0,5,31,7,'#8b664458');
  line(g,[[-11,-25],[-11,1],[-18,8]],'#593d43',7);
  line(g,[[6,-24],[11,0],[18,6]],'#714a48',7);
  shape(g,[[-11,-57],[-22,-37],[-20,-20],[11,-20],[16,-42],[8,-58]],'#b46652','#7d4c49',1.5);
  shape(g,[[-9,-52],[5,-48],[13,-24],[-12,-25]],'#e69b70');
  oval(g,0,-63,14,16,'#d59264');
  shape(g,[[-19,-62],[-15,-79],[2,-85],[14,-77],[15,-61]],'#644247');
  shape(g,[[-22,-62],[-3,-69],[24,-66],[14,-60],[-15,-57]],'#814f45');
  line(g,[[10,-45],[25,-45+bend],[38,-59+bend]],'#996350',6);
  oval(g,38,-60+bend,5,5,'#d59767');
  g.restore();
}

sample({
  words:{
    en:{title:'Kite Day',hint:'Catch each gust to send the kite higher.',win:'Flying high!',gusts:['Low gust','Middle gust','High gust'],miss:'Catch the lowest remaining gust first.'},
    'zh-CN':{title:'放风筝',hint:'从低到高借风，把风筝送上天。',win:'风筝飞高了！',gusts:['低处来风','半空来风','高处来风'],miss:'先借最低处的风。'},
  },
  images:{tree:'tree.png',grove:'grove.png',house:'house.png'},
  goal:3, hitFile:'assets/style-textured-wash/contact.ogg',
  setup(api) {
    const g=api.canvas.getContext('2d');
    const bg=layer(W,H,c=>{
      const wash=c.createLinearGradient(0,0,0,H);
      wash.addColorStop(0,'#edccae');wash.addColorStop(.45,'#fcdfac');wash.addColorStop(1,'#efe2a8');
      rect(c,0,0,W,H,wash);
      const r=rng(244);
      for(let i=0;i<85;i++){
        const x=r()*W,y=25+r()*220;
        oval(c,x,y,36+r()*100,10+r()*22,i%4?'#fff3c822':'#b5adbd1d',null,1,-.13);
      }
      oval(c,797,96,55,55,'#ffd09167');
      sweep(c,[[0,293],[200,208],[388,326],[558,270],[720,310],[960,204]],'#abb3a1af');
      sweep(c,[[0,368],[187,308],[355,356],[617,278],[787,320],[960,255]],'#96a88bbb');
      sweep(c,[[0,412],[180,359],[371,389],[614,319],[793,349],[960,313]],'#829a74de');
      sweep(c,[[0,439],[187,400],[394,440],[611,355],[800,408],[960,373]],'#9b9d60');
      sweep(c,[[0,493],[187,423],[394,464],[700,409],[960,454]],'#aea66a');
      shape(c,[[0,522],[259,472],[552,483],[746,461],[960,484],[960,560],[0,560]],'#bdad72');
      for(let i=0;i<360;i++){
        const x=r()*W,y=367+r()*193,sz=2+r()*14;
        if(y<424 && x<240) continue;
        oval(c,x,y,sz,0.9+r()*2.5,i%5?'#d6c48775':'#62784e98',null,1,-.15);
      }
      for(let i=0;i<11;i++){
        const pine= i%3 ? api.sprites.tree : api.sprites.grove;
        const size=44+i%4*12;
        c.drawImage(pine,20+i*96,370+i%3*9,size,size);
      }
      c.drawImage(api.sprites.house,624,355,77,77);
      c.drawImage(api.sprites.house,720,361,54,54);
      for(let i=0;i<12900;i++){
        const x=r()*W,y=r()*H;
        rect(c,x,y,.5+r()*1.4,.3+r(),i%5?'#7c563615':'#fff7c53e');
      }
    });
    const near=layer(W,H,c=>{
      fruitTree(c,63,509,1.72,4);
      c.drawImage(api.sprites.grove,744,250,325,325);
      const r=rng(104);
      for(let i=0;i<100;i++){
        const x=r()*W,y=505+r()*65,h=6+r()*29;
        line(c,[[x,y],[x-3,y-h/2],[x+Math.sin(i)*5,y-h]],i%3?'#627747aa':'#b07553',1.5);
        if(i%9===0) oval(c,x+Math.sin(i)*5,y-h,3,1.8,'#f9d0a0');
      }
    });
    let next=0, began=-4;
    let from=[226,330], to=from;
    const buttons=winds.map(([x,y],i)=>api.button(api.labels.gusts[i],x,y,()=>{
      if(i!==next){api.miss(api.labels.miss);return;}
      from=to;to=[x+22,y-5];began=api.time;next++;buttons[i].disabled=true;api.progress(next);
    },{width:82,height:59}));
    return(t,still)=>{
      g.drawImage(bg,0,0);
      const age=t-began, s=still?1:easeOut(age/.85);
      const x=lerp(from[0],to[0],s)+(still?0:Math.sin(t*2)*7);
      const y=lerp(from[1],to[1],s)+(still?0:Math.cos(t*1.3)*5);
      for(const [i,[wx,wy]] of winds.entries()){
        if (i<next) continue;
        const a=still?0:Math.sin(t*4+i)*5;
        g.beginPath();g.moveTo(wx-30,wy+8);g.bezierCurveTo(wx+4,wy+11+a,wx+43,wy-18,wx+24,wy-20);
        g.bezierCurveTo(wx+11,wy-28,wx+8,wy-11,wx+23,wy-12);g.strokeStyle=i===next?'#714d63':'#a17576';g.lineWidth=i===next?3:1.5;g.stroke();
      }
      flyer(g,454,482,still?0:Math.sin(t*2)*2);
      g.beginPath();g.moveTo(493,422);g.quadraticCurveTo((493+x)/2,(422+y)/2+43,x,y+9);g.strokeStyle='#77595ad0';g.lineWidth=1.8;g.stroke();
      const tail=Array.from({length:13},(_,i)=>[x+16+i*5,y+21+i*4+(still?0:Math.sin(t*7-i*.55)*6)]);
      line(g,tail,'#984849',2.2);
      tail.forEach(([tx,ty],i)=>{if(i%3===1) shape(g,[[tx-6,ty-3],[tx+5,ty+4],[tx+7,ty-2],[tx-6,ty+4]],yarn[i%3]);});
      shape(g,[[x-25,y-4],[x+1,y-23],[x+25,y-2],[x+11,y+28]],'#d99057','#784b53',2);
      shape(g,[[x-25,y-4],[x+1,y-23],[x+11,y+28]],'#b4494b');
      shape(g,[[x-25,y-4],[x+5,y+4],[x+25,y-2],[x+11,y+28]],'#df9b6a');
      line(g,[[x+1,y-21],[x+11,y+26]],'#f5cca0',1.8);
      g.drawImage(near,0,0);
    };
  },
});
