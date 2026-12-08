import { line, oval, poly, rect, seeded } from './draw.js';
import art from './art-settings.js';

export const quotaKey = 'quota';
export const roundKey = 'caseNo';
export const winKey = 'winReason';
export const lossKey = 'lossReason';

const ids = [0, 1, 2, 3];
const logIds = [1, 2];
const suspects = ['A', 'B', 'C'];
const windowGuide = (config) => ({ lower: config.window[0], upper: config.window[1] });

function geometry({ w, h, phone }) {
  const compact = phone && h < 680;
  const width = Math.min(w - (phone ? 24 : 128), 1120);
  const left = (w - width) / 2;
  const top = h * (phone ? .368 : .419);
  const widthOfCard = width / (phone ? 2 : 4) - (phone ? 15 : 28);
  const x = (i) => left + width * ((phone ? i % 2 : i) + .5) / (phone ? 2 : 4);
  const y = (i) => top + h * (phone ? .09 + Math.floor(i / 2) * .146 : .132);
  const pin = h * (phone ? .707 : .69);
  const tray = h * (phone ? .831 : .825);
  return { w, h, width, left, top, x, y, pin, tray, phone, compact, widthOfCard };
}

const place = (x, y, w) => ({ x, y, w });
const chars = (node, text, cls) => {
  const child = document.createElement('span');
  child.className = cls;
  child.textContent = text;
  node.append(child);
  return child;
};

export const opening = () => '';

export function view({ S, config, layout, status, t, locale, tutorial, button, label, stat, legal }) {
  const g = geometry(layout);
  const { w, h, phone, x, y, pin, tray, widthOfCard } = g;
  const incidentX = phone ? w * .30 : w * .238;
  label(t('subtitle'), place(incidentX, phone ? h * (g.compact ? .299 : .253) : h * .242,
    phone ? w * .55 : Math.min(w * .39, 405)),
  { style: 'incident', attrs: { 'data-ga-copy': 'subtitle' } });
  label(locale.locations[Math.min(S.round, config.rounds - 1)], place(incidentX,
    phone ? h * .204 : h * .197), { style: 'location' });
  if (status !== 'playing') return;

  const low = S.time <= 3 && !S.review;
  stat(t('movesLeft', S), { style: 'move-meter', meter: { max: S.budget, threshold: 3, now: S.time,
    key: 'time', title: t('movesLeft', { time: '' }), warn: low && '!' } });
  if (S.review) {
    const solved = S.verdict !== -1;
    const plaque = label('', place(w / 2, h * (phone ? .578 : .60), Math.min(w - 36, 460)), { style: 'ruling' });
    chars(plaque, t(solved ? 'caseSolved' : 'unsolved'), 'ruling-head');
    if (solved) {
      const delta = S.record.event - (S.record.field[S.verdict] - S.record.offset);
      chars(plaque, t('proved', { name: locale.names[S.verdict], delta }), 'ruling-text');
      chars(plaque, t('provedNote'), 'ruling-text');
    } else chars(plaque, t('missingProof'), 'ruling-text');
    button('next', t(S.round === config.rounds - 1 ? 'finalFile' : 'nextFile'), place(w / 2, tray),
      { style: 'next-file', hot: true });
  } else {
    label(t('triggerWindow', windowGuide(config)), place(w / 2, phone ? (y(0) + y(2)) / 2 : g.top + 14),
      { style: 'specimen' });
    for (const i of ids) {
      const id = 'inspect-' + i;
      const name = locale.objects[i];
      const where = place(x(i), y(i), widthOfCard);
      const shape = 'evidence evidence-' + i;
      const hot = tutorial && S.turn === i && i < 2;
      const actionable = legal.has(id);
      const card = actionable
        ? button(id, name, where, { hot, style: shape, label: t('inspectLabel', { name }) })
        : label(name, where, { style: shape + ' opened' });
      if (!S.seen[i]) {
        chars(card, i === 3 && !actionable ? t('clockLocked') : t('sealed'), 'card-detail seal-word');
      } else if (i === 0) {
        chars(card, t('stampedAt', { stamp: S.record.event }), 'card-detail');
      } else if (i === 3) {
        chars(card, t('clockBias', { amount: Math.abs(S.record.offset),
          direction: t(S.record.offset > 0 ? 'fastClock' : 'slowClock') }), 'card-detail');
      } else {
        const field = i === S.record.primary;
        chars(card, t(field ? 'fieldLog' : 'echoLog'), 'card-detail');
        const marks = field ? S.record.field : S.record.echo;
        chars(card, marks.map((stamp, j) => suspects[j] + ' ' + stamp).join('  '), 'stamps');
      }
    }
    for (const i of logIds) {
      const id = 'link-' + i;
      const where = place(x(i), pin, Math.min(widthOfCard, 154));
      if (legal.has(id)) button(id, t(i === 1 ? 'pinA' : 'pinB'), where, { style: 'pin-control' });
      else if (i === S.pinned) label(t('pinned'), where, { style: 'pinned' });
      else if (S.rejected.includes(i)) label(t('thrownOut'), where, { style: 'pinned discarded' });
    }
    label(t('suspectBench'), place(w / 2, tray - (g.compact ? 33 : 42)), { style: 'tray-heading' });
    for (const [i, mark] of suspects.entries()) {
      const id = 'accuse-' + i;
      const name = locale.names[i];
      const where = place(g.left + g.width * (i + .5) / 3, tray,
        g.width / 3 - (phone ? 9 : 28));
      if (legal.has(id)) {
        const card = button(id, name, where, { style: 'suspect', label: t('chargeLabel', { name }) });
        chars(card, mark, 'mark');
      } else {
        const card = label(name, where, { style: 'suspect suspect-locked' + (S.blamed.includes(i) ? ' crossed' : '') });
        chars(card, mark, 'mark');
      }
    }
    if (S.notice === 'echoRejected' || S.notice === 'timingRejected') {
      label(t(S.notice, { cost: config.wrongCost }), place(phone ? w * .43 : w / 2, h * .928,
        phone ? w * .69 : 380), { style: 'objection' });
    } else if (S.seen[3] && !S.pinned) {
      label(t('clockClue'), place(phone ? w * .43 : w / 2, h * .928, phone ? w * .69 : 390),
        { style: 'desk-note' });
    }
  }
  if (legal.has('wait')) button('wait', t('passTime'), place(w - (phone ? 44 : 82), h * .929),
    { object: false, style: 'idle' });
}

const setting = art.slots.setting;
const cache = document.createElement('canvas');

function hills(c, w, top, edge, p, wash) {
  const depth = edge - top;
  for (let layer = 0; layer < 3; layer++) {
    const ridge = Array.from({ length: 15 }, (_, i) => [
      (i - 1) * w / 12,
      top + depth * (.38 + layer * .21) + depth * .23 * seeded(i + layer * 20),
    ]);
    poly(c, [...ridge, [w, edge + 3], [0, edge + 3]], wash
      ? [p.mid + '45', p.ground + 'aa', p.accent + '52'][layer]
      : [p.surface, p.mid, p.ink][layer]);
  }
}

function belfry(c, g, p) {
  const { w, h, top, phone } = g;
  const x = w * (phone ? .76 : .68);
  const base = top * 1.019;
  const b = Math.min(top * .265, w * .23);
  rect(c, 0, h * .145, w, top - h * .145 + 10, p.ink);
  const moon = b * .47;
  oval(c, x + b * .88, base - b * 2.04, moon, moon, p.surface);
  hills(c, w, h * .216, base, p, false);
  rect(c, 0, base - 17, w, 21, p.ink);
  for (let i = 0; i < 20; i++) {
    const tx = w * (.055 + i * .056);
    if (Math.abs(tx - x) < b * .66 || Math.abs(tx - w*.453) < b*.43) continue;
    const height = b * (seeded(i+21)*.36+.19);
    const ty = base - 8 - seeded(i+45)*12;
    poly(c, [[tx-height*.29,ty],[tx-height*.19,ty-height*.37],[tx-height*.23,ty-height*.37],
      [tx,ty-height],[tx+height*.23,ty-height*.37],[tx+height*.19,ty-height*.37],[tx+height*.29,ty]], p.ink);
    line(c, [[tx,ty-height*.13],[tx,ty+3]],p.ink,2);
  }
  for (let i = 0; i < 22; i++) {
    const sx = (w * .8 + seeded(i+125)*w*.54) % w;
    const sy = h*.149 + seeded(i+146)*top*.28;
    if (Math.abs(sx - x) > b) rect(c,sx,sy,1.7,1.7,p.surface);
  }
  poly(c, [[x-b*.72,base],[x-b*.57,base-b*1.6],[x-b*.4,base-b*1.79],
    [x+b*.40,base-b*1.79],[x+b*.57,base-b*1.6],[x+b*.72,base]],
  p.ink, p.surface, 2);
  poly(c, [[x-b*.66,base-b*1.79],[x,base-b*2.62],[x+b*.66,base-b*1.79]],
    p.ink, p.surface, 2);
  line(c, [[x,base-b*2.59],[x,base-b*2.74]], p.surface, 2);
  for (let i = 0; i < 6; i++) {
    const yy = base - b * (.08 + i * .115);
    line(c, [[x-b*.59,yy],[x+b*.59,yy]], p.surface + '62', 1);
    line(c, [[x+(i%2 ? .12 : -.19)*b,yy],[x+(i%2 ? .12 : -.19)*b,yy-b*.1]], p.surface + '62', 1);
  }
  rect(c, x - b*.42, base-b*1.62, b*.84, b*.86, p.ink, b*.32);
  rect(c, x-b*.35, base-b*1.55, b*.70, b*.73, p.surface, b*.27);
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI + Math.PI*i/7;
    const f = base-b*1.22;
    line(c, [[x+Math.cos(angle)*b*.43,f+Math.sin(angle)*b*.43],
      [x+Math.cos(angle)*b*.47,f+Math.sin(angle)*b*.47]],p.surface,1.5);
  }
  for (let row = 0; row < 6; row++) for (let col = 0; col < 11; col++) {
    if ((row + col) % 2 === 0) rect(c, x - b*.321 + col*b*.058, base-b*1.22 + row*b*.059, 2, 2, p.ink);
  }
  return { x, y: base-b*1.22, b };
}

function glasshouse(c, g, p) {
  const { w, h, top, phone } = g;
  const x = w * (phone ? .73 : .70);
  const b = Math.min(top * .37, w * .25);
  const base = top + 9;
  const peak = base-b*1.56;
  rect(c, 0, h * .143, w, top - h * .143 + 12, p.sky);
  hills(c, w, h * .15, base, p, true);
  for (let i = 0; i < 65; i++) {
    const dx = seeded(i + 60) * w;
    const dy = h*.155 + seeded(i+160)*(top-h*.155);
    oval(c, dx, dy, 5 + seeded(i+260)*24, 1+seeded(i+360)*5, p.ink+'11');
  }
  poly(c, [[x-b*1.5,base],[x-b*1.5,base-b*.87],[x-b*.57,peak],[x+b*.57,peak],
    [x+b*1.5,base-b*.87],[x+b*1.5,base]], p.surface+'b9', p.ink, 2);
  for (let i = -3; i <= 3; i++) {
    const xx = x + i*b*.42;
    line(c, [[xx,base],[xx,Math.abs(i) < 2 ? peak : base-b*1.02]], p.ink+'9e', 2);
    oval(c, xx, base-b*.18, b*.26, b*.19, p.success+'85');
    oval(c, xx+b*.12, base-b*.21, b*.26, b*.12, p.ground+'a7');
  }
  line(c, [[x-b*1.5,base-b*.86],[x+b*1.5,base-b*.86]], p.ink, 3);
  line(c, [[x-b*1.45,base-b*.42],[x+b*1.45,base-b*.42]], p.accent, 4);
  return { x, y: base-b*.42, b };
}

function coldroom(c, g, p) {
  const { w, h, top, phone } = g;
  const x = w * (phone ? .72 : .71);
  const b = Math.min(top * .38, w * .22);
  const base = top + 11;
  rect(c, 0, h*.145, w, top - h*.145 + 14, p.night);
  for (let i = 0; i < 7; i++) {
    const xx = x + (i - 3) * b * .45;
    rect(c, xx-b*.16, base-b*1.45, b*.32, b*1.45, p.mid);
    for (let j = 0; j < 4; j++) {
      rect(c, xx-b*.14, base-b*(.15+j*.33), b*.28, b*.105, i % 2 ? p.ground : p.surface);
    }
  }
  for (let i = 0; i < 3; i++) {
    const sx = x + b*(.36 + i*.19);
    const by = base-b*(1.75+i*.14);
    line(c, [[0,by],[sx-b*.27,by],[sx,by+b*.27],[sx,base]], [p.mid,p.ground,p.surface][i], 3+i);
  }
  return { x, y: base-b*1.1, b };
}

let cachedKey;
let focal;
function paintBase(c, g, p) {
  const { w, h, left, width, top, tray } = g;
  rect(c, 0, 0, w, h, p.surface);
  focal = (setting === 'belfry' ? belfry : setting === 'glasshouse' ? glasshouse : coldroom)(c, g, p);
  rect(c, 0, top, w, h - top, p.ink);
  rect(c, left - 2, top, width + 4, h - top, p.mid);
  rect(c, left + 4, top + 5, width - 8, h - top - 9, p.surface);
  rect(c, left + 7, tray - (g.compact ? 18 : 25), width - 14, g.compact ? 38 : 53, p.mid);
  const tint = p.ink + (setting === 'glasshouse' ? '28' : '1a');
  for (let i = 0; i < 15; i++) {
    const xx = left + 10 + (width - 20) * i / 14;
    line(c, [[xx, top + 9], [xx, h - 12]], tint);
  }
  for (let i = 0; i < 6; i++) {
    const yy = top + (h - top) * (i + .5) / 6;
    line(c, [[left + 7, yy], [left + width - 7, yy]], tint);
  }
}

function signal(c, p, time) {
  const { x, y, b } = focal;
  if (setting === 'belfry') {
    c.save();
    c.translate(x, y-b*.22);
    c.rotate(Math.sin(time*2.4) * .19);
    poly(c, [[-b*.16,0],[-b*.14,b*.28],[-b*.27,b*.39],[b*.27,b*.39],[b*.14,b*.28],[b*.16,0]], p.ink);
    oval(c, 0, b*.47, b*.047, b*.06, p.ink);
    line(c, [[0,-b*.13],[0,0]], p.ink, 3);
    c.restore();
  } else if (setting === 'glasshouse') {
    for (let i = 0; i < 21; i++) {
      const u = (time*.48 + seeded(i+7)) % 1;
      const xx = x + (i - 10) * b*.106 + u*9;
      oval(c, xx, y + u*b*.46, 2 + u*3, 1.2, p.surface);
    }
  } else {
    rect(c, x-b*.36, y-b*.23, b*.5, b*.59, p.surface, 4);
    oval(c, x-b*.11, y+b*.005, b*.158, b*.158, p.night);
    for (let blade = 0; blade < 3; blade++) {
      const theta = time*5.8 + blade*Math.PI*2/3;
      const origin = [x-b*.11,y+b*.005];
      const radius = b*.124;
      poly(c, [origin, [origin[0]+Math.cos(theta)*radius,origin[1]+Math.sin(theta)*radius],
        [origin[0]+Math.cos(theta+.52)*radius,origin[1]+Math.sin(theta+.52)*radius]], p.surface);
    }
    oval(c, x-b*.11, y+b*.005, b*.045, b*.045, p.danger);
    line(c, [[x-b*.31,y+b*.23],[x+b*.09,y+b*.23]], p.ink, 3);
  }
}

// The keeper's boots stay on the sill while the hand lifts a slip in response to input.
let keeperFrame;
const world = document.querySelector('#stage > canvas');
const point = (x, y) => ({ x, y });
const box = (x, y, width, height) => ({ x, y, width, height });

function keeper(c, g, p, time, effect, age, revision) {
  const x = g.w * (g.phone ? (g.compact ? .62 : .48) : .453), feet = g.top - 5;
  const h = Math.min(g.top * (g.phone ? .166 : .27), 96);
  const k = h / 100;
  const responding = Boolean(effect && age >= 0 && age < 680);
  const lift = responding ? Math.sin(Math.PI * Math.min(age / 680, 1)) : 0;
  const handY = -49 - 29*lift + Math.sin(time*4)*2;
  c.save();
  c.translate(x, feet);
  c.scale(k, k);
  oval(c, 0, -1, 20, 3, p.ink);
  line(c, [[-9,-34],[-10,-17],[-13,-3]], p.ink, 9);
  line(c, [[8,-34],[10,-18],[13,-3]], p.ink, 9);
  rect(c, -19, -77, 39, 47, p.ink, 8);
  rect(c, -15, -73, 31, 38, p.success, 6);
  line(c, [[-10,-65],[-4,-46],[10,-51]], p.surface, 2);
  line(c, [[10,-64],[20,-53],[28,handY]], p.ink, 8);
  rect(c, 25, handY-6, 14, 10, p.surface, 1);
  line(c, [[27,handY-2],[36,handY-2]], p.ink, 1.3);
  oval(c, 1, -86, 14, 12, p.ink);
  oval(c, 3, -85, 12, 9, p.surface);
  line(c, [[-12,-91],[-6,-98],[9,-98],[18,-90]], p.night, 6);
  oval(c, 9, -85, 1.5, 1.5, p.ink);
  c.restore();
  keeperFrame = {
    subject: { id: 'keeper', kind: 'actor', layer: world, root: point(0,0), height: 1,
      bounds: box(x-19*k, feet-h, 58*k, h), face: box(x-10*k, feet-94*k, 25*k, 20*k),
      contact: { point: point(x-13*k,feet), surface: point(x-13*k,feet) } },
    pose: { id: 'keeper', x, y: feet-h, height: h, revision, state: responding ? 'work' : 'idle',
      action: responding ? effect.id : null },
  };
}

window.__GA_ART_STAGE__ = () => {
  const subjects = keeperFrame ? [keeperFrame.subject] : [];
  const target = document.querySelector('#objects [data-ga-action]:not(.idle)');
  if (target?.getClientRects().length) {
    const { x, y, width, height } = target.getBoundingClientRect();
    subjects.push({ id: target.dataset.gaAction, kind: 'target', layer: target, bounds: box(x, y, width, height) });
  }
  return { scene: 'incident-bench', subjects };
};
window.__GA_LIFE__ = () => ({ actors: keeperFrame ? [keeperFrame.pose] : [] });

function stripFeed(c, g, p, time) {
  const x = g.left + 13, y = g.phone ? g.h * .749 : g.h * .732;
  const width = g.width - 26, height = g.phone ? 19 : 27;
  rect(c, x, y, width, height, p.ink + '20', 3);
  const pad = g.phone ? 9 : 13;
  const beat = (time % 1) * pad * 2;
  c.save();
  c.beginPath();
  c.rect(x+5, y+2, width-10, height-4);
  c.clip();
  for (let left = x - beat; left <= x+width; left += pad*2) {
    rect(c, left, y+4, pad, 4, p.ink + '69', 1);
    rect(c, left+pad, y+height-8, pad, 4, p.ink + '69', 1);
    rect(c, left+pad/2, y+height/2-1.5, pad, 3, p.ink + '42', 1);
  }
  c.restore();
}

function openPlates(c, g, p, S) {
  for (const i of ids) {
    const ready = S.seen[1] || S.seen[2];
    if (!S.seen[i] && (i !== 3 || ready)) continue;
    const x = g.x(i) - g.widthOfCard/2;
    const h = g.phone ? (g.compact ? 68 : 90) : 116;
    rect(c, x+3, g.y(i)-h/2+4, g.widthOfCard, h, p.ink);
    rect(c, x, g.y(i)-h/2, g.widthOfCard, h, p.surface);
    rect(c, x+2, g.y(i)-h/2+2, g.widthOfCard-4, 3, p.mid);
    for (const edge of [x+6, x+g.widthOfCard-10]) {
      rect(c, edge, g.y(i)+h/2-10, 4, 4, p.ink);
    }
  }
}

function resultSheet(c, g, p, won) {
  const width = Math.min(476, g.w - 28);
  const height = g.phone ? 310 : 296;
  const x = (g.w-width)/2, y = (g.h-height)/2;
  rect(c, x+4, y+6, width, height, p.ink);
  rect(c, x, y, width, height, p.surface);
  line(c, [[x+12,y+9],[x+width-12,y+9]], won ? p.success : p.danger, 5);
  line(c, [[x+12,y+height-9],[x+width-12,y+height-9]], p.ink, 2);
}

function layCord(c, points, color, fraction) {
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * fraction;
  const traced = [points[0]];
  for (const [i, length] of lengths.entries()) {
    const [x, y] = points[i], [nx, ny] = points[i + 1];
    const along = Math.min(1, remaining / length);
    traced.push([x + (nx-x)*along, y + (ny-y)*along]);
    remaining -= length;
    if (remaining <= 0) break;
  }
  line(c, traced, color, 3.5);
  oval(c, ...traced[0], 4.5, 4.5, color);
  oval(c, ...traced.at(-1), 4.5, 4.5, color);
}

function cord(c, g, p, pin, fraction = 1) {
  if (g.phone) {
    const edge = g.x(0) - g.widthOfCard / 2;
    const depth = g.compact ? 26 : 36;
    if (pin === 2) {
      // Keep the thread against the rail so it does not cross either exhibit's print.
      const start = g.y(0)+depth, end = g.y(2)+depth;
      layCord(c, [[edge+9,start],[edge-4,start],[edge-4,end],[edge+9,end]], p.ink, fraction);
    } else {
      const inner = g.x(0)+g.widthOfCard/2;
      const outer = g.x(1)-g.widthOfCard/2;
      const row = g.y(0)+depth;
      layCord(c, [[inner-9,row],[inner+2,row+6],[outer-2,row+6],[outer+9,row]], p.ink, fraction);
    }
    return;
  }
  const ax = g.x(0), bx = g.x(pin);
  const y = g.y(0)+54;
  const ex = ax + (bx-ax)*fraction;
  const bend = Math.min(g.pin - 10, y + g.h*.047*Math.sin(Math.PI*fraction*.5));
  c.beginPath();
  c.moveTo(ax, y);
  c.quadraticCurveTo((ax+ex)/2, bend, ex, y);
  c.strokeStyle = p.ink;
  c.lineWidth = 4;
  c.stroke();
  oval(c, ax, y, 5, 5, p.ink);
  oval(c, ex, y, 5, 5, p.ink);
}

function scenePulse(c, g, p, effect, age, S) {
  if (!effect || age < 0 || age > 900) return;
  const row = Number(effect.id.at(-1));
  const scan = effect.id.startsWith('inspect-'), pin = effect.id.startsWith('link-');
  const x = scan || pin ? g.x(row) : g.w/2;
  const y = scan || pin ? g.y(row) + (g.phone ? 49 : 65) : g.h*.58;
  const u = age / 900;
  c.save();
  c.globalAlpha = 1 - u;
  const reach = 12 + 76 * Math.sqrt(u);
  for (const sign of [-1, 1]) {
    const side = x + sign * reach;
    poly(c, [[side,y-8],[side+sign*19,y-3+u*9],[side+sign*11,y+11+u*11],
      [side-sign*7,y+9]], effect.good ? p.success : p.danger);
  }
  if (!scan && !pin) {
    const a = 34 + g.width*.40*u;
    line(c, [[x-a,y-52],[x+a,y-52]], S.ok ? p.success : p.danger, 8);
    line(c, [[x-a,y+58],[x+a,y+58]], S.ok ? p.success : p.danger, 8);
  }
  c.restore();
}

function trace(c, g, p, S, amount = 1) {
  const { w, h, width } = g;
  const yy = h * (g.phone ? .469 : .497);
  const measured = S.verdict !== -1;
  const color = measured ? p.success : p.danger;
  const half = Math.min(width * .37, 220);
  const x = w/2-half;
  line(c, [[x,yy],[x+2*half*amount,yy]], color, 5);
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    if (u > amount) break;
    const xx = x + 2*half*u;
    line(c, [[xx,yy-4],[xx,yy+4]], color);
  }
  oval(c, x, yy, 11, 11, color);
  oval(c, x + 2*half*amount, yy, 11, 11, color);
  if (!measured) line(c, [[w/2-7,yy-10],[w/2+7,yy+10]], p.surface, 5);
}

export function paint(c, { S, layout, p, time, effect, age, motion, status }) {
  const g = geometry(layout);
  const key = g.w + '/' + g.h + '/' + p.pack;
  if (key !== cachedKey) {
    cachedKey = key;
    cache.width = g.w;
    cache.height = g.h;
    paintBase(cache.getContext('2d'), g, p);
  }
  c.drawImage(cache, 0, 0);
  signal(c, p, time);
  keeper(c, g, p, time, effect, age, S.turn);
  stripFeed(c, g, p, time);
  if (!S.review) openPlates(c, g, p, S);
  const moving = motion && effect && age >= 0;
  if (S.pinned && !S.review) {
    const linking = moving && effect.id.startsWith('link-');
    cord(c, g, p, S.pinned, linking ? Math.min(1, age/470) : 1);
  }
  if (S.review) trace(c, g, p, S, moving && effect.id.startsWith('accuse-') ? Math.min(1, age/500) : 1);
  if (moving) scenePulse(c, g, p, effect, age, S);
  if (status !== 'playing') resultSheet(c, g, p, status === 'won');
}
