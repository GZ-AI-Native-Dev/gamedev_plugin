import { sample, W, H } from '../_shared/sample.mjs';
import { layer, line, oval, shape, rect, rng, pointsOnCurve, smooth } from '../_shared/draw.mjs';
import tokens from './style-pack/tokens.mjs';
const { palette } = tokens;

const stations = [[255,344], [425,229], [557,338], [717,169], [422,429], [628,237]];
const edges = [
  [0,1,294,251], [1,2,528,231], [2,3,708,330], [0,4,304,436],
  [1,5,518,159], [4,2,511,409], [5,3,713,234],
];
const routes = edges.map(([a,b,x,y]) => ({ a, b, points: pointsOnCurve(stations[a], [x,y], stations[b]) }));

const land = {
  mist: '#e8e6c8', ridge: '#b5c4a6', meadow: palette.ground, field: '#e7d99d',
  shade: '#9eb785', fir: '#537664', leaf: '#7fa076', stone: '#b1ac8a',
  barn: '#a36550', wood: '#b79267', cream: palette.surface,
};
const workers = [
  [312,371,1,land.barn], [351,376,-1,palette.accent], [365,220,-1,land.barn],
  [600,359,1,palette.accent], [684,154,1,land.barn], [679,263,-1,palette.accent],
];

function terrain(g, color, start, curves) {
  g.beginPath();
  g.moveTo(...start);
  for (const curve of curves) g.bezierCurveTo(...curve);
  g.lineTo(W,H); g.lineTo(0,H);
  g.fillStyle = color;
  g.fill();
}

function tree(g,x,y,size,front = false) {
  oval(g,x+size*.35,y+2,size*.85,size*.23,land.shade);
  rect(g,x-2,y-size*.65,4,size*.66,land.wood);
  oval(g,x,y-size*.72,size*.57,size*.62,front ? palette.accent : land.fir);
  oval(g,x-size*.19,y-size*.92,size*.39,size*.44,land.leaf);
  if (!front) oval(g,x+size*.17,y-size*.69,size*.16,size*.13,land.field);
}

function cottage(g,x,y,size,main = false) {
  g.save(); g.translate(x,y); g.scale(size,size);
  oval(g,14,1,35,8,land.shade);
  shape(g,[[14,-20],[34,-29],[34,-6],[14,4]],land.wood);
  rect(g,-24,-22,39,26,land.cream);
  shape(g,[[-30,-21],[-6,-47],[16,-22],[39,-31],[16,-48],[-6,-47]],main?palette.accent:land.barn);
  rect(g,-5,-12,8,16,land.fir);
  rect(g,-18,-14,6,7,palette.mid);
  line(g,[[-25,3],[15,3],[34,-6]],land.stone,1.5);
  g.restore();
}

function worker(g,x,y,direction,coat,phase) {
  oval(g,x+1,y+1,9,3,land.shade);
  g.save(); g.translate(x,y); g.scale(direction,1);
  line(g,[[-3,-5],[-4,0],[-7,0]],palette.ink,2);
  line(g,[[3,-5],[4,0],[7,0]],palette.ink,2);
  shape(g,[[-5,-6],[-5,-14],[5,-14],[6,-6]],coat);
  oval(g,0,-18,4.6,5.4,'#c89469');
  line(g,[[-6,-20],[6,-20]],land.field,3);
  line(g,[[4,-12],[8,-9+phase],[14,-11+phase]],coat,2.8);
  line(g,[[14,-16+phase],[16,-2]],land.wood,1.8);
  line(g,[[15,-2],[21,-2]],palette.ink,1.3);
  g.restore();
}

function van(g,x,y,turn) {
  g.save(); g.translate(x,y-6); g.rotate(turn);
  oval(g,2,10,29,8,land.shade);
  oval(g,-13,10,5.4,5.4,palette.ink);
  oval(g,14,10,5.4,5.4,palette.ink);
  shape(g,[[-24,-15],[8,-15],[17,-9],[24,1],[23,9],[-24,9]],palette.danger,palette.ink,2);
  shape(g,[[9,-11],[16,-7],[21,0],[8,0]],palette.mid,palette.ink,1.3);
  rect(g,-19,-10,22,13,palette.surface);
  line(g,[[-19,-9],[-8,-1],[3,-9]],palette.danger,1.6);
  rect(g,19,4,5,3,palette.surface);
  g.restore();
}

sample({
  words: {
    en: { title:'Mail Routes', hint:'Tap the next stop to take the post to Hilltop.', win:'Post delivered',
      miss:'Choose a stop linked by a solid road.', stops:['Mill','Elm','Pasture','Hilltop','Orchard','Ridge'] },
    'zh-CN': { title:'山间邮路', hint:'点击相邻站点，把邮件送到山顶。', win:'送达山顶',
      miss:'请走实线道路上的相邻站点。', stops:['磨坊','榆树','牧场','山顶','果园','山脊'] },
  },
  goal:1,
  hitFile:'assets/style-flat-vector/contact.ogg',
  images: { marker:'marker.png', tower:'tower.png' },
  setup(api) {
    const g = api.canvas.getContext('2d');
    const sprite = (ctx, image, x,y,w) => {
      const h = w*image.naturalHeight/image.naturalWidth;
      ctx.drawImage(image,x-w/2,y-h,w,h);
    };
    const base = layer(W,H,c => {
      rect(c,0,0,W,H,palette.sky);
      oval(c,782,84,51,51,land.field);
      terrain(c,land.mist,[0,144],[[106,126,143,41,264,89],[365,140,412,41,534,76],[668,121,678,96,764,127],[895,169,917,69,960,77]]);
      terrain(c,land.ridge,[0,217],[[111,99,206,205,324,162],[428,114,428,139,529,158],[661,183,692,109,798,139],[863,158,894,187,960,156]]);
      terrain(c,land.meadow,[0,229],[[124,165,214,242,327,218],[443,197,491,267,614,217],[765,164,820,235,960,183]]);
      terrain(c,'#bccd98',[0,336],[[151,254,180,334,335,343],[508,359,527,265,698,286],[788,302,856,252,960,272]]);
      terrain(c,'#a7bf8d',[0,497],[[125,378,207,431,308,452],[432,497,498,488,635,447],[753,412,817,389,960,373]]);

      for(const [polygon, rows] of [
        [[[147,273],[209,234],[291,248],[259,302],[192,319]],[[164,277,247,251],[171,286,260,256],[180,297,270,267],[194,306,257,284]]],
        [[[274,359],[335,329],[416,338],[416,373],[344,396],[284,393]],[[290,364,368,339],[302,371,404,342],[316,379,407,351],[328,386,409,365]]],
        [[[618,331],[682,308],[767,329],[778,359],[705,386],[633,372]],[[634,336,693,315],[646,345,722,322],[653,356,747,329],[674,366,756,339],[695,373,764,350]]],
        [[[459,462],[512,425],[574,432],[609,467],[563,505],[471,495]],[[470,466,535,431],[477,478,554,434],[493,488,567,443],[527,493,582,449]]],
      ]) {
        shape(c,polygon,land.field,'#bdb680',2);
        for(const [x,y,ex,ey] of rows) line(c,[[x,y],[(x+ex)/2,(y+ey)/2-3],[ex,ey]],'#b9af79',2);
      }
      const random = rng(719);
      for (let i=0; i<115; i++) {
        const x=random()*W, y=222+random()*338;
        if (stations.some(([sx,sy])=>Math.hypot(sx-x,sy-y)<45)) continue;
        line(c,[[x-3,y+2],[x,y],[x+5,y+1]],y>431?'#829e78':'#a1b68b',1.2);
      }
      for(const [x,y,scale] of [[158,392,23],[196,409,21],[206,382,17],[348,471,17],[375,481,20],
        [375,457,15],[399,469,18],[421,477,16],[334,455,12],[610,177,14],[633,187,17],
        [815,285,32],[833,308,25],[787,307,20],[112,235,34],[130,252,21],[831,391,39],
        [864,415,31],[57,522,54],[101,544,43],[149,542,38],[756,549,40],[806,531,52],[863,551,48]]) {
        tree(c,x,y,scale,y>520);
      }
      for(const [x,y,s,main] of [[237,332,.83,1],[209,341,.65],[263,315,.54],[397,216,.65],[438,210,.77,1],
        [472,204,.55],[544,324,.7],[578,325,.51,1],[635,222,.7,1],[666,216,.47],[400,417,.74,1],[429,409,.51]]) {
        cottage(c,x,y,s,main);
      }
      sprite(c,api.sprites.tower,720,157,62);
      sprite(c,api.sprites.marker,743,131,25);
      for (const [x,y] of [[234,364],[244,369],[444,434],[451,428],[619,244]]) {
        rect(c,x-5,y-4,10,8,land.wood);
        line(c,[[x-3,y-2],[x+3,y+2]],land.cream,1.2);
      }
      for (const [x,y] of [[591,363],[582,368],[613,373],[598,381]]) {
        oval(c,x,y,7,4,land.cream);
        oval(c,x+5,y+1,3,3,land.fir);
      }
      for (const [x,y] of [[175,468],[231,475],[679,455],[749,424]]) {
        const wall = [[x,y],[x+19,y-3],[x+37,y-12],[x+53,y-15]];
        line(c,wall,land.stone,6);
        line(c,wall,'#e6dfbe',2);
      }
    });
    let current = 0;
    let leg;
    let started = -9;
    const duration = () => (api.demo?.preset.settle ?? 440)/1000;
    const travelled = new Set();
    const buttons = stations.map(([x,y],i) => api.button(api.labels.stops[i],x,y,() => {
      if (i===current || (!api.workshop && !api.reduced && api.time-started<duration())) return;
      const route = routes.find(({ a,b }) => (a===current&&b===i)||(b===current&&a===i));
      if (!route) { api.miss(api.labels.miss); return; }
      travelled.add(route);
      leg = route.a===current ? route.points : [...route.points].reverse();
      buttons[current].removeAttribute('aria-current');
      current = i;
      buttons[current].setAttribute('aria-current','location');
      started = api.time;
      if(i===3) api.progress(1);
    }, { width:72,height:68 }));
    buttons[current].setAttribute('aria-current','location');

    return (t,still) => {
      g.drawImage(base,0,0);
      g.lineJoin='round'; g.lineCap='round';
      for (const route of routes) {
        const near = route.a===current || route.b===current;
        if (near || travelled.has(route)) line(g,route.points,palette.surface,10);
        g.setLineDash(near || travelled.has(route) ? [] : [3,8]);
        line(g,route.points,travelled.has(route)?palette.danger:near?palette.accent:palette.mid,near?6:3.2);
      }
      g.setLineDash([]);
      for (const [i,[x,y]] of stations.entries()) {
        oval(g,x,y,14,14,'#fff2cc',i===3?palette.danger:palette.ink,3);
        oval(g,x,y,5,5,i===3?palette.danger:palette.accent);
      }
      const cue = api.demo?.impact((t-started)*1000, still);
      const transit = cue ? cue.poseMs/(api.demo.preset.settle-api.demo.preset.stop) : (t-started)/duration();
      const ratio = leg && !still ? smooth(transit) : 1;
      const index = Math.round(ratio*32);
      const [x,y] = leg ? leg[index] : stations[current];
      if (!still && ratio===1) {
        const wave = t%1;
        oval(g,x,y,19+wave*15,14+wave*14,null,`rgba(204,101,73,${1-wave})`,2);
      }
      for (const [index,[px,py,facing,coat]] of workers.entries()) {
        worker(g,px,py,facing,coat,still ? 0 : Math.sin(t*3+index)*2.7);
      }
      const direction = leg ? Math.atan2(leg[32][1]-leg[0][1],leg[32][0]-leg[0][0])*.32 : 0;
      van(g,x,y-(cue && !still ? Math.max(0,cue.reach)*3 : 0),direction);
    };
  },
});
