// Canvas illustrations. Draw in scene pixels, with the same palette as the controls.
export function box(c, x, y, w, h, fill, radius = 0, edge, weight = 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = weight; c.stroke(); }
}

export function shape(c, points, fill, edge, weight = 2) {
  c.beginPath();
  for (const [i, [x, y]] of points.entries()) i ? c.lineTo(x, y) : c.moveTo(x, y);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = weight; c.stroke(); }
}

export function line(c, points, color, weight = 2, dash = []) {
  c.beginPath();
  for (const [i, [x, y]] of points.entries()) i ? c.lineTo(x, y) : c.moveTo(x, y);
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.setLineDash(dash);
  c.stroke();
  if (dash.length) c.setLineDash([]);
}

export function orb(c, x, y, r, fill, edge, weight = 2) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = weight; c.stroke(); }
}

function oval(c, x, y, w, h, color, alpha = 1) {
  c.save();
  c.globalAlpha = alpha;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.restore();
}

const pattern = (i) => (((i + 3) * 1597334677) >>> 6) % 101 / 101;

function hill(c, w, h, y, fill, key) {
  const xs = [-.06, .03, .16, .24, .33, .47, .56, .64, .74, .85, .93, 1.03];
  const points = xs.map((v, i) => [w * v, y * h + (pattern(i + key) - .5) * .16 * h]);
  shape(c, [...points, [w, h], [0, h]], fill);
}

function pine(c, x, y, size, p) {
  const n = size / 65;
  oval(c, x + 6 * n, y, 18 * n, 5 * n, p.night, .23);
  box(c, x - 2 * n, y - 14 * n, 4 * n, 16 * n, p.ink);
  for (let i = 2; i >= 0; i--) {
    const k = 12 + i * 4, v = y - (38 - i * 13) * n;
    shape(c, [[x - k * n, v + 12 * n], [x, v - 16 * n], [x + k * n, v + 12 * n]], i === 0 ? p.accent : p.success);
  }
}

function quarry(c, { w, h }, p) {
  box(c, 0, 0, w, h, p.sky);
  orb(c, .85 * w, .165 * h, Math.min(w * .09, h * .075), p.surface);
  c.globalAlpha = .36;
  hill(c, w, h, .28, p.mid, 4);
  c.globalAlpha = 1;
  shape(c, [[0, .30*h], [.19*w, .25*h], [.33*w, .29*h], [.52*w, .26*h], [.71*w, .30*h], [w, .24*h], [w,h], [0,h]], p.ground);
  c.save();
  c.globalAlpha = .34;
  for (let i = 0; i < 5; i++) {
    const y = h * (.29 + .027 * i);
    line(c, [[0,y+30], [w*.09,y+27], [w*.13,y], [w*.27,y-3], [w*.33,y+24], [w*.40,y+20]], p.accent, 2);
  }
  c.restore();
  shape(c, [[0, h * .46], [w * .21, h * .42], [w * .31, h * .57], [w * .15, h * .78], [0, h * .84]], p.accent);
  shape(c, [[0, h * .49], [w * .17, h * .46], [w * .22, h * .53], [w * .1, h * .58], [0, h * .59]], p.success);
  shape(c, [[0,h*.65],[w*.16,h*.59],[w*.24,h*.58],[w*.17,h*.69],[0,h*.75]], p.ground);
  shape(c, [[w*.74,h*.76],[w*.90,h*.66],[w,h*.68],[w,h],[w*.75,h]], p.success);
  for (let i = 0; i < 28; i++) {
    const edge = i < 13 ? .01 + .14 * pattern(i) : .87 + .14 * pattern(i);
    const y = h * (.26 + .73 * pattern(i * 3));
    if (i % 3) pine(c, edge * w, y, 16 + 39 * pattern(i + 22), p);
    else shape(c, [[edge*w-7,y],[edge*w-3,y-6],[edge*w+3,y-7],[edge*w+9,y-1]], p.surface);
  }
}

function appleTree(c, x, y, s, p, i) {
  const d = s / 5;
  box(c, x + d * 2, y - d * 2, d, d * 3, p.ink);
  box(c, x + d, y - d * 6, 3 * d, 5 * d, p.success);
  box(c, x, y - d * 5, 5 * d, 3 * d, p.success);
  box(c, x + d, y - d * 5, 3 * d, d, p.ground);
  for (let j = 0; j < 4; j++) box(c, x + Math.round(pattern(i + j) * 4) * d, y - (3 + j % 2) * d, d, d, p.accent);
}

function orchard(c, { w, h, phone }, p) {
  box(c, 0, 0, w, h, p.sky);
  const sun = Math.min(w * .1, h * .095);
  for (let i = 0; i < 7; i++) {
    const y = i - 3;
    const half = Math.floor(Math.sqrt(16 - y * y));
    box(c, w * .83 - sun * half / 4, h * .15 + y * sun / 4, sun * half / 2, sun / 4, i > 3 ? p.ground : p.surface);
  }
  hill(c, w, h, .28, p.mid, 21);
  box(c, 0, h*.32, w, h*.68, p.success);
  for (let i = 0; i < 4; i++) {
    const y = h * (.36 + i * .12);
    box(c, 0, y, w, 10 + i * 5, p.mid);
    for (let j = 0; j < 14; j++) {
      const x = w * j / (phone ? 9 : 13) + pattern(i * 7 + j) * 13;
      appleTree(c, x, y + 15, 18 + i * 4, p, i * 7 + j);
    }
  }
  box(c, 0, h*.88, w, h*.12, p.night);
  for (let i = 0; i < 32; i++) {
    const x = pattern(i * 6) * w, y = h * (.9 + .1 * pattern(i * 3 + 8));
    box(c, x, y, 3, 2, i % 3 ? p.mid : p.ground);
  }
}

function printRoom(c, { w, h }, p) {
  box(c, 0, 0, w, h, p.sky);
  shape(c, [[0,h*.23],[w*.13,h*.29],[w*.25,h*.25],[w*.52,h*.31],[w,h*.25],[w,h],[0,h]], p.ground, p.ink, 5);
  for (let i = 0; i < 29; i++) {
    const x = i * w / 27, y = h * (.26 + pattern(i) * .09);
    box(c, x, y, w / 25, h * .12, p.mid, 0, p.ink, 3);
    for (let j = 0; j < 3; j++) {
      if (pattern(i + j) > .36) box(c, x + w/110, y + (j + 1)*h*.017, w*.009, h*.009, p.surface);
    }
  }
  shape(c, [[0,h*.42],[w,h*.38],[w,h],[0,h]], p.mid, p.ink, 5);
  c.save();
  for (let row = 0; row < 25; row++) {
    for (let col = 0; col < 64; col++) {
      const x = w * col / 62, y = h * (.435 + row / 39);
      if (y > h || (x > w * .24 && x < w * .76 && y < h*.88)) continue;
      orb(c, x + (row % 2) * w / 124, y, Math.min(1 + row * .085, w / 165), p.ink);
    }
  }
  c.restore();
  line(c, [[w*.05,h*.49],[w*.22,h*.44],[w*.67,h*.41],[w*.94,h*.43]], p.surface, 4);
}

export function terrain(c, layout, p, site, board) {
  const { w, h, phone } = layout;
  ({ quarry, orchard, print: printRoom })[site](c, layout, p);
  const pixel = site === 'orchard';
  const comic = site === 'print';
  const left = w * (phone ? .026 : .062), right = w - left;
  const top = board.source.y - (phone ? 64 : 0.17 * h), bottom = h * .944;
  const m = phone ? 11 : 33;
  const apron = [[left + m, top], [right - m * 2, top], [right, top + m], [right, bottom - m],
    [right - m, bottom], [left + m, bottom], [left, bottom - m], [left, top + m]];
  shape(c, apron.map(([x,y]) => [x+4,y+(pixel ? 7 : 12)]), p.night);
  shape(c, apron, pixel ? p.ground : comic ? p.ground : p.surface, p.ink, comic ? 5 : 2);
  c.save();
  c.globalAlpha = comic ? .26 : .30;
  for (let i = 1; i < (phone ? 7 : 13); i++) {
    const x = left + (right - left) * i / (phone ? 7 : 13);
    line(c, [[x,top+m], [x,bottom-m]], comic ? p.mid : p.ground, 1);
  }
  const divisions = phone ? 12 : 7;
  for (let i = 1; i < divisions; i++) {
    const y = top + (bottom-top) * i / divisions;
    line(c, [[left+m,y], [right-m,y]], comic || pixel ? p.ink : p.accent, 1);
  }
  c.restore();
  for (const x of [left+9,right-9]) {
    for (let y = top+30; y < bottom-20; y += 38) box(c,x-1,y,3,13,comic ? p.surface : p.ink);
  }
  for (let i = 0; i < 7; i++) {
    const size = phone ? 5 : 8;
    const x = left + m + i * size * 1.85;
    shape(c, [[x,bottom-8],[x+size,bottom-8],[x+size*1.65,bottom-19],[x+size*.65,bottom-19]], p.accent);
  }
}

function gear(c, x, y, r, phase, p, face) {
  const pts = Array.from({ length: 32 }, (_, i) => {
    const a = phase + i * Math.PI / 16, d = i % 4 > 1 ? r : r * .82;
    return [x + Math.cos(a) * d, y + Math.sin(a) * d];
  });
  shape(c, pts, face, p.ink, 2);
  orb(c, x, y, r * .43, p.surface, p.ink, 2);
  orb(c, x, y, r * .14, p.ink);
}

export function lot(c, x, y, s, grade, p, site) {
  const face = grade === 0 ? p.accent : grade === 1 ? p.mid : p.ground;
  if (grade < 0) {
    if (site === 'orchard') {
      box(c,x-s*.62,y-s*.50,s*1.24,s, p.accent);
      box(c,x-s*.22,y-s*.78,s*.44,s*.34,p.success);
      box(c,x-s*.48,y-s*.4,s*.25,s*.25,p.surface);
    } else if (site === 'print') {
      shape(c, [[x-s*.7,y-s*.36],[x+s*.29,y-s*.63],[x+s*.66,y+s*.27],[x-s*.36,y+s*.56]], p.surface, p.ink, 1.5);
    } else {
      shape(c, [[x-s*.69,y+s*.38],[x-s*.68,y-s*.13],[x-s*.22,y-s*.61],[x+s*.33,y-s*.49],
        [x+s*.69,y+s*.25],[x+s*.29,y+s*.51]], p.ground, p.ink, 1.5);
      shape(c, [[x-s*.49,y-s*.09],[x-s*.18,y-s*.51],[x+s*.34,y-s*.15],[x+s*.02,y+s*.20]], p.surface);
    }
    return;
  }
  if (grade === 0) box(c, x-s*.60,y-s*.44,s*1.2,s*.88,face,site === 'quarry' ? s*.18 : 0,p.ink,1.6);
  else shape(c, [[x,y-s*.68],[x+s*.63,y],[x,y+s*.68],[x-s*.63,y]], face, p.ink, 1.6);
  line(c, [[x-s*.24,y],[x+s*.24,y]], p.surface, Math.max(1.5,s*.11));
}

export function loader(c, x, y, size, p, site, live, t, kick) {
  c.save();
  c.translate(x,y-kick*4);
  c.scale(size,size);
  const pixel = site === 'orchard';
  const bw = site === 'print' ? 4 : 2.25;
  oval(c,10,33,53,11,p.night,.28);
  box(c,-53,13,106,21,p.ink, pixel ? 0 : 8);
  for (let i=-37;i<=37;i+=18) orb(c,i,24,6,p.mid);
  box(c,-50,-4,75,22,p.accent,pixel ? 0 : 5,p.ink,bw);
  box(c,-42,-34,34,34,p.surface,pixel ? 0 : 5,p.ink,bw);
  box(c,-36,-27,22,16,p.mid,pixel ? 0 : 3,p.ink);
  if (site === 'quarry') {
    line(c, [[-7,-10],[18,-37],[52,-24]],p.ink,12);
    line(c, [[-7,-10],[18,-37],[52,-24]],p.accent,6);
    const dip = live ? Math.sin(t*7)*2 + kick*7 : 0;
    shape(c, [[43,-26+dip],[72,-24+dip],[65,-8+dip],[48,-11+dip]],p.ground,p.ink,bw);
    for (let i=0;i<3;i++) lot(c,50+i*7,-24+dip+(i%2)*3,9,-1,p,site);
  } else {
    shape(c, [[3,-35],[60,-35],[50,6],[13,6]],p.ground,p.ink,bw);
    box(c,11,-36,43,6,p.surface,0,p.ink,bw);
    for (let i=0;i<5;i++) lot(c,15+i*8,-39-Math.sin(i*3)*3,9,-1,p,site);
  }
  orb(c,-27,-39,5,live ? p.surface : p.mid,p.ink,1.8);
  c.restore();
}

export function processor(c, x, y, size, p, site, grade, state, t, kick) {
  c.save();
  c.translate(x,y-kick*3);
  c.scale(size,size);
  const pixel=site==='orchard', comic=site==='print';
  const edge=comic ? 4 : 2.25, corner=pixel || comic ? 0 : 7;
  const color=grade ? p.mid : p.accent;
  oval(c,13,32,50,11,p.night,.28);
  box(c,-46,-26,92,58,p.ink,corner);
  box(c,-49,-36,91,60,color,corner,p.ink,edge);
  box(c,-39,-28,72,28,p.surface,corner,p.ink,edge);
  if (site === 'quarry') {
    for (let i=0;i<7;i++) line(c,[[-35+i*10,-25],[-38+i*10,-3]],p.mid,grade ? 2 : 4);
    box(c,-40,4,32,11,p.ink,2);
    gear(c,17,9,13,state==='run' ? t*4 : .3,p,color);
    shape(c, [[25,-37],[46,-30],[45,-9],[29,-16]],p.ground,p.ink,edge);
  } else if (pixel) {
    box(c,-40,-27,69,30,p.ground,0,p.ink,2);
    line(c, [[-24,-24],[-24,15],[20,15],[20,-26]],p.ink,5);
    box(c,-14,-17+(state==='run' ? (1+Math.sin(t*8))*3 : 0),24,7,p.surface,0,p.ink);
    box(c,-20,5,40,13,p.accent,0,p.ink);
    box(c,-2,19,4,10,p.surface);
  } else {
    box(c,-49,-39,70,17,p.surface,0,p.ink,edge);
    shape(c, [[-42,-20],[31,-24],[33,-2],[-39,4]],p.ground,p.ink,edge);
    for (let i=0;i<4;i++) line(c,[[-34+i*15,-15],[-19+i*15,-17]],p.ink,2);
    gear(c,16,10,13,state==='run' ? t*5 : 0,p,p.surface);
  }
  box(c,-52,27,15,8,p.ink,corner);
  box(c,24,27,15,8,p.ink,corner);
  lot(c,45,13,15,grade,p,site);
  if (state === 'run') orb(c,-43,-34,5,p.surface,p.ink);
  if (state === 'empty') { orb(c,-45,-35,8,p.surface,p.ink); orb(c,-45,-35,3,p.mid); }
  if (state === 'full') {
    box(c,-53,-43,19,15,p.danger,3,p.ink);
    line(c,[[-50,-31],[-38,-41]],p.surface,3);
  }
  c.restore();
}

export function truck(c, x, y, size, p, site, grade, active, carry, kick) {
  c.save();
  c.translate(x+kick*11,y-kick*2);
  c.scale(size,size);
  const pixel=site==='orchard', comic=site==='print', edge=comic ? 4 : 2.25, corner=pixel || comic ? 0 : 7;
  const color=grade ? p.mid : p.accent;
  oval(c,6,28,59,12,p.night,.28);
  box(c,-53,-9,107,33,p.ink,corner);
  box(c,-55,-24,76,35,color,corner,p.ink,edge);
  box(c,-49,-18,65,20,site === 'quarry' ? p.ground : p.surface,corner,p.ink,edge);
  if (carry) for (let i=0;i<Math.min(4,carry);i++) lot(c,-41+i*15,-9,12,grade,p,site);
  shape(c, [[16,-27],[38,-27],[53,-14],[58,-6],[58,10],[18,10]], color, p.ink,edge);
  shape(c, [[25,-22],[37,-22],[48,-11],[25,-11]],p.surface,p.ink,edge);
  box(c,49,-2,12,7,active ? p.surface : p.ground,2,p.ink);
  for (const x0 of [-33,36]) { orb(c,x0,22,11,p.ink); orb(c,x0,22,4,p.ground); }
  c.restore();
}

export function worker(c, x, y, s, p, t, face, working) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  const bob = Math.sin(t*2.4) * .9;
  const reach = working ? -10 + Math.sin(t*9)*2 : 0;
  oval(c,0,12,14,4,p.night,.26);
  line(c,[[-3,0],[-5,10],[-9,10]],p.ink,4);
  line(c,[[4,0],[6,10],[10,10]],p.ink,4);
  box(c,-8,-22+bob,16,23,face,5,p.ink,2);
  line(c,[[-6,-17+bob],[-13,-7+reach],[-9,-3+reach]],p.ink,4);
  line(c,[[7,-17+bob],[14,-11+reach],[19,-9+reach]],p.ink,4);
  orb(c,1,-29+bob,9,p.surface,p.ink,2);
  box(c,-10,-38+bob,22,5,p.accent,3,p.ink);
  orb(c,4,-29+bob,1.2,p.ink);
  c.restore();
}

export function flag(c,x,y,s,p,t,active) {
  c.save();
  c.translate(x,y);c.scale(s,s);
  line(c,[[0,0],[0,-38]],p.ink,2.5);
  const v = Math.sin(t*4)*3;
  shape(c, [[0,-38],[10,-40+v],[26,-35+v],[19,-28+v],[0,-27]],active ? p.accent : p.mid,p.ink,1.5);
  c.restore();
}
