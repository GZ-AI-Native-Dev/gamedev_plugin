import art from './art-settings.js';
import { box, shape, line, orb, lot, terrain, loader, processor, truck, worker, flag } from './floor.js';

export const clock = false;
export const roundKey = 'shift', quotaKey = 'quota', winKey = 'winReason', lossKey = 'lossReason';
export const opening = () => '';

function board({ w, h, phone }) {
  const xy = (x, y) => ({ x: w * x, y: h * y });
  const compact = phone && h < 700;
  const source = phone ? xy(.49, compact ? .34 : .294) : xy(.166, .535);
  const raw = phone ? xy(.49, compact ? .435 : .392) : xy(.292, .535);
  const press = phone ? [xy(.25,compact ? .518 : .482), xy(.75,compact ? .518 : .482)] : [xy(.443,.398), xy(.443,.69)];
  const rack = phone ? xy(.50,compact ? .666 : .612) : xy(.636,.544);
  const dock = phone ? [xy(.25,compact ? .775 : .743), xy(.75,compact ? .775 : .743)] : [xy(.828,.398), xy(.828,.69)];
  return { source, raw, press, rack, dock,
    clock: phone ? xy(.50,compact ? .915 : .866) : xy(.56,.897),
    size: phone ? Math.min(.93, w / 410, h / 870) : Math.min(1.55,w / 850,h / 548) };
}

export function view({ S, config, layout, status, t, tutorial, button, label, legal }) {
  if (status !== 'playing') return;
  const b = board(layout);
  const { round, pressure } = S;
  const phone = layout.phone;
  const fee = config.cost.switch;
  const reroute = (caption, selected) => selected < 0 ? caption : t('changeover', { route: caption, cost: fee });
  const firstWave = round < config.shifts[0];
  const portW = phone ? Math.min(156, layout.w / 2 - 16) : 185;
  const at = (origin, dy = 0, dx = 0, w) => ({ x: origin.x + dx, y: origin.y + dy, w });
  const next = !S.primed ? 'feed' : S.press < 0 ? 'process-0' : S.dock < 0 ? 'ship-0' : '';
  const control = (id, caption, where, style = '') => {
    const hot = id === next && tutorial;
    return legal.has(id) && button(id, caption, where, { hot, style: 'port ' + style });
  };
  control('feed', t(S.feedOn ? 'feedStop' : 'feedStart'), at(b.source, phone ? 36 : 61, 0, portW));
  const raw = phone ? at(b.raw, 7, Math.min(123, layout.w*.275)) : at(b.raw, 32);
  label(t('inStock', { n: S.raw, max: config.rawCapacity, cost: config.cost.raw }), raw, { style: 'queue-label' });
  label(t('outStock', { n: S.stock[0] + S.stock[1], max: config.stockCapacity }), at(b.rack, phone ? 28 : 56),
    { style: 'queue-label' });

  for (const [i, p] of b.press.entries()) {
    if (firstWave && i === 1) continue;
    const active = S.press === i;
    const where = at(p, phone ? 39 : 56, 0, portW);
    const speed = t('speed', { n: S.rates[i], cost: config.cost.process });
    if (active && legal.has('press-boost')) {
      control('press-boost', t('pressBoost', { cost: config.cost.boost }), where, 'overtime');
    } else if (!control('process-' + i, reroute(t('process' + i), S.press), where, 'grade-' + i)) {
      label(t('machine' + i), where, { style: 'machine-label' });
    }
    label(speed, at(p, phone ? -37 : -58), { style: 'queue-label rate' });
  }

  for (const [i, d] of b.dock.entries()) {
    if (firstWave && i === 1) continue;
    const where = at(d, phone ? 40 : 56, 0, portW);
    if (S.dock === i && legal.has('dock-boost')) {
      control('dock-boost', t('dockBoost', { cost: config.cost.boost }), where, 'overtime');
    } else if (!control('ship-' + i, reroute(t('ship' + i), S.dock), where, 'grade-' + i)) {
      label(t('dock' + i), where, { style: 'machine-label' });
    }
    label(t('orderSummary', { n: S.remaining[i], price: S.prices[i], rate: S.trucks[i] }), at(d, phone ? -37 : -61),
      { style: 'order-label', attrs: { 'data-order-grade': i } });
  }
  button('wait', t('wait'), at(b.clock, 0, 0, phone ? 130 : 153), { style: 'clock-button' });
  label(t('pickup', { time: S.deadline - round, fee: S.missFee }), at(b.clock, phone ? 35 : 1, phone ? 0 : 210), {
    style: 'pickup ' + (pressure > .8 ? 'last-pickup' : ''),
  });
}

function points(...vertices) { return vertices.map(({ x, y }) => [x, y]); }

function track(c, path, p, active, s, cargoColor, travelling) {
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  line(c, path, p.ink, 18 * s);
  line(c, path, active ? cargoColor : p.ground, 13 * s);
  c.lineCap = 'butt';
  c.lineDashOffset = travelling;
  line(c, path, active ? p.surface : p.mid, 5 * s, [4 * s, 8 * s]);
  c.restore();
}

function atPath(path, u) {
  const lengths = path.slice(1).map(([x,y], i) => Math.hypot(x-path[i][0], y-path[i][1]));
  let distance = u * lengths.reduce((a,b) => a + b, 0);
  for (const [i, len] of lengths.entries()) {
    if (distance <= len || i === lengths.length - 1) {
      const [x,y] = path[i], [nx,ny] = path[i+1];
      return [x + (nx-x)*distance/len, y + (ny-y)*distance/len];
    }
    distance -= len;
  }
  return path.at(-1);
}

function stream(c,path,count,grade,p,s,time,site) {
  if (time < 0 || time > 670) return;
  for (let i=0;i<Math.min(count,5);i++) {
    const u = (time - i*72) / 420;
    if (u < 0 || u > 1) continue;
    const [x,y] = atPath(path,u);
    lot(c,x,y,17*s,grade,p,site);
  }
}

function pulseRing(c, x, y, age, p, s, strong = false) {
  if (age < 0 || age > 580) return;
  c.save();
  c.globalAlpha = (1 - age / 580) * .8;
  const radius = (23 + age / 15) * s * (strong ? 1.25 : 1);
  c.setLineDash(strong ? [9*s,5*s] : []);
  orb(c, x, y, radius, 'transparent', p.accent, 4*s);
  c.restore();
}

function platform(c, at, contents, capacity, p, site, s, raw) {
  const deck = raw ? 59 : 77;
  const h = raw ? 15 : 29;
  const {x,y} = at;
  const hPad = raw ? 10 : 12;
  const side = deck * s;
  const half = side/2;
  box(c, x-half-7*s, y-(h/2+4)*s, side+14*s, (h+8)*s, p.ink, 5*s);
  box(c, x-half-4*s, y-(h/2+2)*s, side+8*s, (h+4)*s, p.surface, 3*s);
  const cols = raw ? capacity : Math.ceil(capacity/2);
  const width = (deck-hPad)/cols;
  for (let i=0;i<capacity;i++) {
    const px = x-half+(hPad/2+(i%cols+.5)*width)*s;
    const py = raw ? y : y + (i < cols ? -7 : 7)*s;
    box(c,px-width*.40*s,py-5*s,width*.8*s,10*s,p.ground,site === 'orchard' ? 0 : 2*s);
    if (i<contents.length) lot(c,px,py,Math.min(11,width*.7)*s,contents[i],p,site);
  }
}

function consolePad(c, b, s, p, time, live) {
  const { x,y } = b.clock;
  box(c,x-93,y-29,186,67,p.ink,14);
  box(c,x-89,y-27,178,61,p.ground,12,p.ink,1.5*s);
  for (const side of [-1,1]) {
    const active = live && Math.sin(time*4+side) > -.4;
    orb(c,x+side*83,y-3,5*s,active ? p.accent : p.surface,p.ink,s);
  }
}

function leadAt(b, { phone, h }) {
  return { x: b.source.x - (phone ? 88 : 87*b.size), y: b.source.y + (phone ? (h < 700 ? 26 : -3) : 48*b.size),
    size: b.size*.93 };
}

let visibleLead;
window.__GA_LIFE__ = () => ({
  actors: visibleLead ? [visibleLead.life] : [],
  projection: 'yard-floor',
});
window.__GA_ART_STAGE__ = () => ({
  scene: 'production-floor',
  subjects: visibleLead ? [visibleLead.body, ...visibleLead.machines] : [],
});

function paintLead(c, canvas, layout, b, S, p, t, reacting) {
  const { x,y,size } = leadAt(b,layout);
  worker(c,x,y,size,p,t,p.accent,reacting);
  const root = { x, y: y + 10*size };
  const bob = Math.sin(t*2.4)*.9;
  const face = { x: x - 8*size, y: y + (-38+bob)*size, width: 18*size, height: 18*size };
  const machine = (id, anchor, width, height) => ({
    id, kind: 'target', layer: canvas,
    bounds: { x: anchor.x-width*b.size/2, y: anchor.y-height*b.size*.56,
      width: width*b.size, height: height*b.size },
  });
  visibleLead = {
    life: { id: 'shift-lead', role: 'player', x, y: face.y, height: 49*size,
      state: reacting ? 'working' : 'idle', revision: S.turn, action: S.last },
    body: { id: 'shift-lead', kind: 'actor', layer: canvas, root, height: 49*size, face,
      bounds: { x: x-12*size, y: face.y, width: 29*size, height: root.y-face.y },
      contact: { point: { x: x-9*size, y: root.y }, surface: { x: x-9*size, y: root.y } } },
    machines: [
      machine('loader-body', b.source, 104, 56),
      ...b.press.map((at,i) => machine('line-body-'+i, at, 92, 55)),
      ...b.dock.map((at,i) => machine('van-body-'+i, at, 108, 48)),
    ],
  };
}

function playfield(c, options, b, canvas) {
  const { S, config, p, time, motion, status, age, effect, layout } = options;
  const {phone} = layout;
  const {size:s,source,raw,press,rack,dock} = b;
  const {site} = art;
  const d = motion ? -time*14*s : 0;
  const colors = [p.accent,p.mid];
  const activeAge = effect ? age : -1;
  const sparks = motion && activeAge >= 0 && activeAge < 560;
  const kick = sparks ? Math.sin(activeAge/43)*Math.exp(-activeAge/160) : 0;
  const crossed = S.round >= config.shifts[0];
  const activeNow = status === 'playing';
  const rawPath = points(source,raw);
  const inputPaths = press.map((m) => phone ? points(raw,{x:m.x,y:raw.y+22},m) :
    points(raw,{x:m.x-65*s,y:raw.y},{x:m.x-39*s,y:m.y},m));
  const outputPaths = press.map((m) => phone ? points(m,{x:m.x,y:rack.y-15},rack) :
    points(m,{x:rack.x-40*s,y:m.y},{x:rack.x-14*s,y:rack.y},rack));
  const dockPaths = dock.map((m) => phone ? points(rack,{x:m.x,y:rack.y+44},m) :
    points(rack,{x:rack.x+35*s,y:rack.y},{x:m.x-75*s,y:m.y},m));
  track(c,rawPath,p,S.feedOn,s,p.accent,d);
  for (let i=0;i<2;i++) {
    c.save();
    if (!crossed && i === 1) c.globalAlpha = .42;
    track(c,inputPaths[i],p,S.press===i,s,colors[i],d);
    track(c,outputPaths[i],p,S.press===i,s,colors[i],d);
    track(c,dockPaths[i],p,S.dock===i,s,colors[i],d);
    c.restore();
  }

  consolePad(c,b,s,p,time,activeNow);
  const reacting = Boolean(effect && activeAge >= 0 && activeAge < 620);
  paintLead(c,canvas,layout,b,S,p,time,reacting);
  flag(c,source.x+(phone ? 86 : 61*s),source.y-19*s,s,p,time,S.feedOn);
  loader(c,source.x,source.y,s,p,site,S.feedOn && activeNow,time,effect?.id==='feed' ? kick : 0);

  for (let i=0;i<2;i++) {
    c.save();
    if (!crossed && i===1) c.globalAlpha = .67;
    const m = press[i], d0 = dock[i];
    const making = S.press===i && activeNow ? S.flow.press : 'off';
    processor(c,m.x,m.y,s,p,site,i,making,time,effect?.id==='process-'+i || (S.press===i && effect?.id==='press-boost') ? kick : 0);
    const shipped = S.dock===i ? S.flow.send : 0;
    truck(c,d0.x,d0.y,s,p,site,i,S.dock===i && activeNow,shipped,
      effect?.id==='ship-'+i || S.dock===i && (effect?.id==='dock-boost' || shipped) ? kick : 0);
    flag(c,d0.x+(phone ? 67 : 68*s),d0.y-7*s,s*.80,p,time+.4*i,S.dock===i);
    c.restore();
  }
  if (!phone) {
    const w0 = [rack.x-78*s,rack.y+30*s];
    const w1 = [dock[0].x+80*s,dock[0].y+22*s];
    worker(c,...w0,s*.88,p,time+.5,p.mid,Boolean(S.flow.make && sparks));
    worker(c,...w1,s*.84,p,time+1,p.success,Boolean(S.flow.send && sparks));
  }
  platform(c,raw,Array(S.raw).fill(-1),config.rawCapacity,p,site,s,true);
  const packed = S.stock.flatMap((n,i) => Array(n).fill(i));
  platform(c,rack,packed,config.stockCapacity,p,site,s,false);

  // A paid overtime tick leaves a brass marker by the relevant motor.
  const overtime = S.last === 'press-boost' ? press[S.press] : S.last === 'dock-boost' ? dock[S.dock] : null;
  if (overtime) {
    const x = overtime.x + 42*s, y = overtime.y - 20*s;
    box(c,x-10*s,y-12*s,21*s,26*s,p.surface,3*s,p.ink,2*s);
    shape(c,[[x-1*s,y-9*s],[x+6*s,y-9*s],[x+1*s,y-1*s],
      [x+6*s,y-1*s],[x-5*s,y+10*s],[x-2*s,y+1*s],[x-7*s,y+1*s]],p.accent);
  }

  if (sparks) {
    const { draw,make,send } = S.flow;
    stream(c,rawPath,draw,-1,p,s,age,site);
    if (S.press>=0) {
      stream(c,inputPaths[S.press],make,-1,p,s,age,site);
      stream(c,outputPaths[S.press],make,S.press,p,s,age-100,site);
    }
    if (S.dock>=0) stream(c,dockPaths[S.dock],send,S.dock,p,s,age,site);
    const id=effect.id;
    const object = id==='feed' ? source :
      id==='press-boost' || id.startsWith('process-') ? press[S.press] :
      id==='dock-boost' || id.startsWith('ship-') || send ? dock[S.dock] : b.clock;
    if (object) pulseRing(c,object.x,object.y-4*s,age,p,s,S.notice==='firstDelivery');
  }
  if (!activeNow) {
    const seal = status==='won' ? p.success : p.danger;
    const x = phone ? layout.w*.5 : rack.x;
    const y = phone ? layout.h*.77 : rack.y + 161*s;
    shape(c, [[x-70*s,y],[x+70*s,y],[x+55*s,y+36*s],[x-55*s,y+36*s]],seal,p.ink,3*s);
    const mark = status==='won' ? [[x-12*s,y+17*s],[x-2*s,y+25*s],[x+14*s,y+9*s]] :
      [[x-14*s,y+17*s],[x+14*s,y+17*s]];
    line(c,mark,p.surface,4*s);
  }
}

export function receipt(canvas, S, palette) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const dpr = Math.min(3, devicePixelRatio || 1);
  canvas.width = Math.round(width*dpr);
  canvas.height = Math.round(height*dpr);
  const c = canvas.getContext('2d');
  c.setTransform(dpr,0,0,dpr,0,0);
  const scale = (width-18)/Math.max(1,S.revenue,S.spent+S.fees,S.spent+S.fees+S.target);
  box(c,0,0,width,height,palette.ground,6);
  box(c,8,8,S.revenue*scale,15,palette.success,3);
  box(c,8,31,S.spent*scale,12,palette.mid,3);
  box(c,8+S.spent*scale,31,S.fees*scale,12,palette.danger,3);
  const goalX = 8 + (S.spent+S.fees+S.target)*scale;
  line(c,[[goalX,4],[goalX,47]],palette.ink,2,[3,3]);
}

let back, pixelCanvas;
export function paint(ctx, args) {
  const { layout, p } = args;
  const b = board(layout);
  const pixel = art.site === 'orchard';
  // The orchard is drawn to a low-resolution target and enlarged without interpolation.
  const scale = pixel ? .40 : 1;
  const { w,h } = layout;
  if (!back || back.layout !== layout) {
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
    const c=canvas.getContext('2d',{alpha:false});
    c.scale(scale,scale);
    terrain(c,layout,p,art.site,b);
    back={layout,canvas};
    if (pixel) {
      pixelCanvas=document.createElement('canvas');
      pixelCanvas.width=canvas.width;pixelCanvas.height=canvas.height;
    }
  }
  ctx.imageSmoothingEnabled=!pixel;
  if (pixel) {
    const pctx=pixelCanvas.getContext('2d',{alpha:false});
    pctx.setTransform(1,0,0,1,0,0);
    pctx.drawImage(back.canvas,0,0);
    pctx.scale(scale,scale);
    playfield(pctx,args,b,ctx.canvas);
    ctx.drawImage(pixelCanvas,0,0,w,h);
  } else {
    ctx.drawImage(back.canvas,0,0,w,h);
    playfield(ctx,args,b,ctx.canvas);
  }
}
