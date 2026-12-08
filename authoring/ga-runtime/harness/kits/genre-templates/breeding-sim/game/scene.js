const add = (parent, tag, value, { className, attrs } = {}) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  for (const [name, content] of Object.entries(attrs ?? {})) node.setAttribute(name, content);
  parent.append(node);
  return node;
};

function traits(specimen, locale) {
  return [locale.colour[specimen.colour], locale.edge[Number(!specimen.frilly)], locale.height[Number(!specimen.dwarf)]];
}

function matching(p, w) {
  return p.occupied && (w.colour < 0 || p.colour === w.colour) &&
    (w.petal < 0 || w.petal === Number(!p.frilly)) && (w.height < 0 || w.height === Number(!p.dwarf));
}

function proved(p, w, n) {
  return !w.seedLine || (w.petal !== 1 || p.petalLabel === 4 || p.testedPetal >= n) &&
    (w.height !== 1 || p.heightLabel === 4 || p.testedHeight >= n);
}

function lineage(p, locale, t, config, want) {
  if (!p) return '';
  if (p.phase) return [1, 0].map((bit) => t('linkedTag', {
    colour: locale.colour[2 * bit], edge: locale.edge[p.phase === 1 ? bit : 1 - bit],
  })).join(' / ');
  if (p.heightLabel === 2 && want.height === 0) return t('carrier', { trait: locale.height[0] });
  if (p.petalLabel === 2 && want.petal === 0) return t('carrier', { trait: locale.edge[0] });
  if (want.seedLine && matching(p, want)) {
    if (proved(p, want, config.proofCount)) return t('lineReady');
    const counts = [];
    if (want.petal === 1 && p.petalLabel !== 4) counts.push(p.testedPetal);
    if (want.height === 1 && p.heightLabel !== 4) counts.push(p.testedHeight);
    return t('tested', { n: Math.min(...counts), target: config.proofCount });
  }
  return '';
}

function button(parent, id, label, act, attrs = {}, className = '') {
  const control = add(parent, 'button', label, { className: 'ga-button ' + className,
    attrs: { type: 'button', 'data-ga-action': id, 'data-ga-world-object': id, ...attrs } });
  control.onclick = () => act(id);
  return control;
}

function telemetry(root, o, S, t) {
  add(root, 'span', t('orderCount', o), { className: 'measure' });
  const title = t('week', { n: o.week });
  const deadline = o.weeksLeft >= 0;
  const range = {
    'data-ga-meter': 'deadline', 'data-ga-min': 0, 'data-ga-max': S.order.weeks + 1,
    'data-ga-threshold': 0, 'data-ga-fail': 'below', 'data-ga-meter-label': title,
    'data-ga-level': o.weeksLeft <= 2 ? 'danger' : 'ok',
  };
  const timer = add(root, 'span', deadline ? t('remain', { n: o.weeksLeft }) : t('noDeadline'),
    { className: 'measure timer', attrs: deadline ? range : {} });
  timer.title = title;
  if (S.order.strikes || o.strikes) add(root, 'span', t('misses', { n: o.strikes, max: o.strikesMax }), {
    className: 'measure', attrs: { 'data-ga-meter': 'strikes', 'data-ga-min': 0, 'data-ga-max': o.strikesMax,
      'data-ga-threshold': o.strikesMax, 'data-ga-fail': 'above', 'data-ga-meter-label': t('misses', { n: o.strikes, max: o.strikesMax }),
      'data-ga-level': o.strikes === o.strikesMax - 1 ? 'danger' : 'ok' },
  });
}

export function view({ ui, S, observed: o, t, locale, config, status, legal, act }) {
  telemetry(ui.stats, o, S, t);
  const who = locale.orders[S.order.id];
  const ticket = add(ui.scenery, 'section', '', { className: 'order-paper', attrs: { 'aria-label': t('order', { n: o.order + 1 }) } });
  const specimen = add(ticket, 'div', '', { className: 'order-sample', attrs: { 'aria-hidden': 'true' } });
  const details = add(ticket, 'div', '', { className: 'order-details' });
  const customer = add(details, 'p', who.name, { className: 'customer' });
  customer.dataset.gaActor = S.order.id;
  const requested = add(details, 'p', '', { className: 'wanted-traits' });
  const w = o.want;
  const reqNames = [locale.colour[w.colour], locale.edge[w.petal], locale.height[w.height]].filter(Boolean);
  for (const name of reqNames) add(requested, 'span', name);
  if (w.seedLine) add(requested, 'span', t('lineWanted'), { className: 'repeat' });
  const stageText = add(details, 'p', who.bark, { className: 'customer-line',
    attrs: { 'data-ga-life': 'bark', 'data-ga-speaker': S.order.id } });
  if (w.seedLine) stageText.title = t('lineNote');

  const bench = add(ui.objects, 'div', '', { className: 'breeding-bench', attrs: { role: 'group', 'aria-label': locale.bench } });
  const track = add(bench, 'div', '', { className: 'breeding-track' });
  const inspection = add(bench, 'div', '', { className: 'inspection' });
  const tools = add(ui.objects, 'div', '', { className: 'breeding-tools' });
  const selected = o.pots[o.selected];
  const cross = S.events.find((event) => event.kind === 'cross');
  const canDeliver = selected && matching(selected, w);
  inspection.textContent = lineage(selected, locale, t, config, w);
  if (selected && !inspection.textContent && w.seedLine) inspection.textContent = t('lineNote');
  if (selected && !inspection.textContent && selected.parentA >= 0) {
    const describe = (code) => [
      locale.colour[Math.floor(code / 4)], locale.edge[1 - ((code >> 1) & 1)], locale.height[1 - (code & 1)],
    ].join(' · ');
    inspection.textContent = t('parentage') + ' ' + [selected.parentA, selected.parentB].map(describe).join(' / ');
  }
  if (!selected && status === 'playing' && S.turn > 2 && w.seedLine) inspection.textContent = t('lineNote');

  const slotNodes = o.pots.map((p, i) => {
    const id = legal.has('pick-' + i) ? 'pick-' + i : legal.has('cross-' + i) ? 'cross-' + i : '';
    const names = traits(p, locale);
    const label = p.occupied ? [locale.creature, ...names].join(', ') : t('emptySlot');
    const chosen = o.selected === i;
    const ready = matching(p, w) && proved(p, w, config.proofCount);
    const attributes = {
      'aria-label': p.occupied && id ? t(id.startsWith('cross-') ? 'cross' : 'pick', { name: label, n: i + 1 }) : label,
      'data-slot': i, 'data-occupied': String(p.occupied), 'data-chosen': String(chosen),
      'data-match': String(ready), 'data-fresh': String(!!cross?.kids.includes(i)),
    };
    if (id && ready && o.selected < 0) attributes['data-recommended'] = '';
    const slot = id ? button(track, id, '', act, attributes, 'slot') :
      add(track, 'div', '', { className: 'slot', attrs: attributes });
    const well = add(slot, 'div', '', { className: 'specimen-well', attrs: { 'aria-hidden': 'true' } });
    if (ready) add(slot, 'span', '✓', { className: 'match-mark', attrs: { 'aria-label': t('wanted') } });
    else if (p.phase || p.heightLabel === 2 && w.height === 0 || p.petalLabel === 2 && w.petal === 0) {
      add(slot, 'span', p.phase ? (p.phase === 1 ? 'Ⅱ' : 'Ⅹ') : '◇',
        { className: 'lineage-mark', attrs: { title: lineage(p, locale, t, config, w) } });
    }
    const tag = add(slot, 'span', '', { className: 'slot-tag' });
    if (p.occupied) {
      add(tag, 'span', names[0], { className: 'slot-color' });
      add(tag, 'span', names.slice(1).join(' · '), { className: 'slot-traits' });
    } else add(tag, 'span', String(i + 1), { className: 'slot-number', attrs: { 'aria-hidden': 'true' } });
    return well;
  });
  const toolSlots = [
    ['self', '⟲'], ['deliver', '✓'], ['compost', '−'], ['drop', '↶'], ['wait', '◷'],
  ];
  for (const [id, symbol] of toolSlots) {
    const attrs = { 'data-tool': id };
    if (id === 'deliver' && canDeliver && proved(selected, w, config.proofCount)) attrs['data-primary'] = '';
    const go = legal.has(id) ? button(tools, id, '', act, attrs, 'bench-tool') :
      add(tools, 'div', '', { className: 'bench-tool inactive', attrs: { 'aria-hidden': 'true', ...attrs } });
    if (id === 'wait') go.removeAttribute('data-ga-world-object');
    add(go, 'span', symbol, { className: 'tool-symbol', attrs: { 'aria-hidden': 'true' } });
    if (legal.has(id)) add(go, 'span', t(id), { className: 'tool-label' });
  }
  const notable = S.events.findLast((event) => ['cross', 'wait', 'compost', 'reject', 'accept', 'dusk', 'drop'].includes(event.kind));
  let feedback = '';
  if (notable?.kind === 'cross') feedback = t(notable.wanted.length ? 'bark.look' : 'bark.grow',
    { n: notable.kids.length, matches: notable.wanted.length });
  else if (notable?.kind === 'reject') feedback = t(notable.why === 'wrong' ? 'bark.wrong' : 'line');
  else if (notable?.kind === 'accept') feedback = t('bark.thanks');
  else if (notable) feedback = t('bark.' + notable.kind);
  else if (selected && S.turn > 2) feedback = t('choose');
  ui.news.textContent = feedback;
  ui.news.hidden = !feedback || status !== 'playing' || (notable?.kind === 'cross' && S.oi === 0 && S.turn === 2);
  ui.news.dataset.tone = notable?.kind === 'reject' ? 'danger' : notable?.kind === 'accept' || cross?.wanted.length ? 'success' : '';
  return { observed: o, slots: slotNodes.map((node) => node.getBoundingClientRect()), ticket: ticket.getBoundingClientRect(),
    specimen: specimen.getBoundingClientRect(), bench: bench.getBoundingClientRect() };
}

export function drawResult(tally, S, t) {
  tally.replaceChildren();
  const copies = S.events.find((event) => event.sown)?.sown;
  if (!copies) return;
  add(tally, 'p', t('deliveryCheck', { matched: copies.filter(Boolean).length, total: copies.length }), { className: 'copy-count' });
  const marks = add(tally, 'div', '', { className: 'copy-marks', attrs: { 'aria-hidden': 'true' } });
  for (const good of copies) add(marks, 'span', good ? '✓' : '×', { className: good ? 'good' : 'bad' });
}

function fill(ctx, colour, x, y, w, h) {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

function path(ctx, points, colour, stroke, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const pair of points.slice(1)) ctx.lineTo(...pair);
  if (colour) {
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function ellipse(ctx, x, y, rx, ry, colour, ink, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  if (ink) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function lantern(ctx, form, a) {
  const { ink, body, dark, light, warm } = a;
  const crown = form.short ? -37 : -57;
  ellipse(ctx, 0, 26, 31, 32, body, ink, 3);
  ellipse(ctx, -8, 25, 19, 28, body, light, 1);
  path(ctx, [[-23, 9], [-28, 25], [-21, 44]], null, light, 1.5);
  path(ctx, [[18, 6], [25, 25], [20, 44]], null, dark, 1.5);
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.bezierCurveTo(-18, -6, -12, crown / 2, 4, crown);
  ctx.bezierCurveTo(4, crown / 2, 26, -17, 0, 4);
  ctx.fillStyle = warm;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.stroke();
  path(ctx, [[-4, -8], [1, crown * .58], [7, -14], [2, -3]], light);
  fill(ctx, ink, -16, 2, 32, 4);
  fill(ctx, ink, -16, 52, 32, 4);
  ellipse(ctx, -10, 27, 3, 4, ink);
  ellipse(ctx, 10, 27, 3, 4, ink);
  path(ctx, [[-3, 33], [0, 35], [3, 33]], null, ink, 2);
  if (form.edge) {
    for (let i = -3; i <= 3; i++) {
      path(ctx, [[i * 6 - 4, 51], [i * 6 + 4, 51], [i * 7, 65], [i * 6 - 3, 61]], body, ink, 1);
    }
  } else {
    path(ctx, [[-11, 58], [-19, 61], [-22, 58]], null, ink, 2);
    path(ctx, [[11, 58], [19, 61], [22, 58]], null, ink, 2);
  }
}

function clockwork(ctx, form, a) {
  const { ink, body, dark, light, warm } = a;
  const pin = form.short ? -32 : -54;
  fill(ctx, ink, -26, 45, 52, 15);
  fill(ctx, warm, -22, 49, 10, 7);
  fill(ctx, warm, 12, 49, 10, 7);
  fill(ctx, ink, -32, -4, 64, 52);
  fill(ctx, body, -28, 0, 56, 44);
  fill(ctx, dark, -28, 35, 56, 9);
  fill(ctx, light, -28, 0, 56, 4);
  fill(ctx, ink, -20, 8, 40, 20);
  fill(ctx, warm, -15, 13, 10, 8);
  fill(ctx, warm, 5, 13, 10, 8);
  fill(ctx, ink, -4, pin, 8, -pin);
  fill(ctx, warm, -9, pin - 3, 18, 8);
  for (let y = 3; y <= 38; y += 11) {
    fill(ctx, ink, -38, y, form.edge ? 10 : 7, form.edge ? 6 : 8);
    fill(ctx, ink, 28, y, form.edge ? 10 : 7, form.edge ? 6 : 8);
  }
  fill(ctx, light, -9, 35, 18, 5);
}

function kite(ctx, form, a) {
  const { ink, body, dark, light, warm } = a;
  const left = form.edge ? [[-25, 9], [-38, -3]] : [[-41, 7]];
  const right = form.edge ? [[38, -3], [25, 9]] : [[41, 7]];
  const tail = form.short ? 44 : 63;
  path(ctx, [[0, -49], ...left, [0, 31], ...right], body, ink, 3);
  path(ctx, [[0, -45], [0, 27], right[0]], light);
  path(ctx, [[0, -46], [0, 31], [-8, 44], [5, tail - 4], [1, tail]], null, ink, 2);
  path(ctx, [[-17, -6], [-7, -9], [-9, 2]], dark);
  path(ctx, [[17, -6], [7, -9], [9, 2]], dark);
  path(ctx, [[-12, 45], [1, 37], [-2, 49]], warm, ink, 1);
  if (!form.short) path(ctx, [[1, 56], [14, 56], [7, 64]], warm, ink, 1);
}

const shapes = { lantern, clockwork, kite };

function drawSpecimen(ctx, art, palette, form, x, y, scale, shade = 1) {
  ctx.save();
  ctx.globalAlpha = shade;
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  shapes[art.scene](ctx, form, { ink: palette.ink, body: art.colours[Math.max(0, form.colour)],
    light: palette.surface, dark: art.stage[1], warm: art.stage[3] });
  ctx.restore();
}

function loft(ctx, w, h, a, palettes) {
  const [beam, wood, ember, warm] = a;
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, beam);
  wash.addColorStop(.7, wood);
  wash.addColorStop(1, beam);
  fill(ctx, wash, 0, 0, w, h);
  const radius = Math.min(w * .53, h * .64);
  const lamp = ctx.createRadialGradient(w * .53, h * .36, 0, w * .53, h * .36, radius);
  lamp.addColorStop(0, warm);
  lamp.addColorStop(1, wood + '00');
  fill(ctx, lamp, 0, 0, w, h);
  ctx.globalAlpha = .42;
  for (let i = -1; i < 10; i++) {
    const x = w * i / 8;
    path(ctx, [[x - 20, 0], [x, h * .54], [x + 3, h]], null, beam, i % 4 === 0 ? 8 : 1.5);
  }
  path(ctx, [[0, h * .25], [w / 2, -h * .065], [w, h * .25]], null, beam, 12);
  path(ctx, [[0, h * .44], [w, h * .44]], null, beam, 8);
  for (let i = 0; i < 110; i++) {
    const x = (i * 213.61) % w, y = (i * 139.32) % h;
    path(ctx, [[x, y], [x + 4 + i % 9, y + 1]], null, i % 3 ? ember : palettes.surface);
  }
  ctx.globalAlpha = 1;

  const narrow = w < 680;
  const x = narrow ? w * .47 : w * .16;
  const y = narrow ? h * .468 : h * .36;
  const frameWidth = narrow ? w * .48 : Math.min(170, w * .205);
  const top = y - (narrow ? 34 : 46);
  const bottom = y + (narrow ? 43 : 47);
  const left = x - frameWidth / 2, right = x + frameWidth / 2;
  const panes = [[left, bottom], [left, top + 12], [x, top - 12], [right, top + 12], [right, bottom]];
  ctx.globalAlpha = .74;
  path(ctx, panes, beam, ember, 3);
  const glass = [[left + 7, bottom - 6], [left + 7, top + 14], [x, top - 4], [right - 7, top + 14], [right - 7, bottom - 6]];
  path(ctx, glass, palettes.mid);
  path(ctx, [[left + 7, bottom - 17], [x - 21, y - 12], [x + 16, y + 7], [right - 7, y - 9],
    [right - 7, bottom - 6], [left + 7, bottom - 6]], beam);
  ellipse(ctx, x + frameWidth * .18, y - 18, 8, 8, warm);
  for (const line of [
    [[x, top - 7], [x, bottom]],
    [[left, y - 4], [right, y - 4]],
    [[left + frameWidth / 4, top + 4], [left + frameWidth / 4, bottom]],
    [[right - frameWidth / 4, top + 4], [right - frameWidth / 4, bottom]],
  ]) path(ctx, line, null, beam, 3);
  path(ctx, [[left - 8, bottom + 1], [right + 8, bottom + 1]], null, wood, 6);
  ctx.globalAlpha = 1;
}

function workshop(ctx, w, h, a) {
  const [plum, copper, pink, light] = a;
  fill(ctx, plum, 0, 0, w, h);
  const unit = Math.max(6, Math.round(w / 140));
  for (let row = 0; row < 12; row++) {
    for (let col = -1; col < 18; col++) {
      const x = Math.round(col * w / 16 + row % 2 * w / 32);
      const y = Math.round(row * h / 11);
      if ((row * 13 + col * 9) % 7 < 4) {
        ctx.globalAlpha = .18;
        fill(ctx, pink, x, y, w / 16 - 2, Math.round(h / 11 - 2));
      }
    }
  }
  ctx.globalAlpha = 1;
  const rib = Math.round(h * .43);
  path(ctx, [[0, rib], [w * .22, rib], [w * .22, rib - unit * 9], [w, rib - unit * 9]], null, copper, unit * 2.4);
  path(ctx, [[0, rib - unit / 2], [w * .21, rib - unit / 2], [w * .21, rib - unit * 9.5], [w, rib - unit * 9.5]], null, light, unit * .34);
  for (const x of [w * .1, w * .85]) {
    const y = h * .48;
    fill(ctx, copper, x - unit * 4, y - unit * 8, unit * 8, unit * 8);
    fill(ctx, plum, x - unit * 3, y - unit * 7, unit * 6, unit * 4);
    fill(ctx, light, x - unit * 2, y - unit * 6, unit * 4, unit);
  }
  const x = Math.round(w * (w < 680 ? .47 : .19)), y = Math.round(h * .43);
  for (const [dx, dy, steps] of [[0, 0, 5], [unit * 8, unit * 3, 3]]) {
    const left = x + dx, top = y + dy, edge = unit * steps;
    fill(ctx, copper, left - edge, top - edge + unit, edge * 2, edge * 2 - unit * 2);
    fill(ctx, copper, left - edge + unit, top - edge, edge * 2 - unit * 2, edge * 2);
    for (const [ox, oy] of [[-edge - unit, -unit], [edge, -unit], [-unit, -edge - unit], [-unit, edge]]) {
      fill(ctx, light, left + ox, top + oy, unit * 2, unit * 2);
    }
    fill(ctx, pink, left - edge + unit * 2, top - edge + unit * 2, (edge - unit * 2) * 2, (edge - unit * 2) * 2);
    fill(ctx, plum, left - unit, top - unit, unit * 2, unit * 2);
  }
}

function outdoors(ctx, w, h, a, p) {
  const [deep, ridge, red, sun] = a;
  fill(ctx, ridge, 0, 0, w, h);
  ellipse(ctx, w * .75, h * .31, h * .155, h * .155, sun, p.ink, 3);
  path(ctx, [[0, h * .49], [w * .24, h * .28], [w * .47, h * .50], [w * .66, h * .39],
    [w, h * .56], [w, h], [0, h]], p.mid, deep, 3);
  path(ctx, [[0, h * .62], [w * .35, h * .48], [w * .6, h * .61], [w, h * .47], [w, h], [0, h]], deep);
  ctx.globalAlpha = .35;
  for (let i = 0; i < 14; i++) {
    const y = h * (.21 + (i % 6) * .046), x0 = w * ((i * .181) % 1);
    path(ctx, [[x0, y], [x0 + w * .09, y - 18]], null, p.surface, 1.5);
  }
  ctx.globalAlpha = 1;
  const left = h * .24, right = h * .19;
  path(ctx, [[0, left], [w, right]], null, deep, 2);
  for (let i = 1; i <= 9; i++) {
    const y = left + i * (right - left) / 10, x = w * i / 10;
    path(ctx, [[x - 10, y], [x + 9, y - 1], [x + 2, y + 19]], i % 2 ? red : sun, deep, 1.2);
  }
}

const locations = { lantern: loft, clockwork: workshop, kite: outdoors };
let background;
function world(ctx, art, palette, geometry, w, h, dpr) {
  const row = geometry.slots[0];
  const key = [w, h, dpr, row.top, geometry.bench.bottom].join(':');
  if (background?.key !== key) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const layer = canvas.getContext('2d', { alpha: false });
    layer.scale(dpr, dpr);
    locations[art.scene](layer, w, h, art.stage, palette);
    const rim = geometry.bench;
    const first = geometry.slots[0].top - 12, second = geometry.slots[5].top - 9;
    for (const y of [first, second]) {
      path(layer, [[0, y - 5], [rim.left + 12, y - 14], [rim.right - 12, y - 14], [w, y - 5],
        [w, y + 20], [0, y + 20]], art.stage[1]);
      fill(layer, art.stage[3], 0, y, w, 2);
      fill(layer, art.stage[0], 0, y + 20, w, 4);
    }
    background = { key, canvas };
  }
  ctx.drawImage(background.canvas, 0, 0, w, h);
}

function patron(ctx, art, p, index, ticket, w, age, celebrate, time) {
  const phone = w < 680;
  const x = phone ? Math.min(w - 29, ticket.right + 19) : Math.min(w - 87, ticket.right + 113);
  const scale = phone ? .44 : 1.08;
  const y = ticket.bottom - (phone ? 32 : 42) + Math.sin(time * 1.3) * 1.4;
  const jacket = art.colours[index % art.colours.length];
  const cheer = celebrate ? Math.sin(Math.min(age, 400) / 400 * Math.PI) : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(cheer * .055);
  ellipse(ctx, 0, 51, 48, 10, art.stage[0]);
  path(ctx, [[-40, 46], [-38, 1], [-22, -9], [22, -9], [38, 1], [43, 46]], jacket, p.ink, 4);
  path(ctx, [[-21, 0], [0, 20], [20, 0], [13, 46], [-14, 46]], art.stage[0]);
  ellipse(ctx, 0, -31, 27, 30, p.surface, p.ink, 4);
  ellipse(ctx, -10, -28, 3, 4, p.ink);
  ellipse(ctx, 9, -28, 3, 4, p.ink);
  path(ctx, [[-6, -16], [-1, -14], [4, -17]], null, p.ink, 2);
  if (art.scene === 'clockwork') path(ctx, [[-27, -39], [-27, -60], [24, -60], [24, -40], [39, -40], [39, -32],
    [-39, -32], [-39, -40]], art.stage[1], p.ink, 3);
  else path(ctx, [[-36, -48], [-26, -53], [-15, -69], [22, -68], [30, -48], [38, -42], [-36, -42]], art.stage[1], p.ink, 3);
  path(ctx, [[-30, 11], [-49, 17 - 23 * cheer], [-58, 4 - 28 * cheer]], null, p.ink, 11);
  path(ctx, [[-31, 11], [-48, 17 - 23 * cheer], [-55, 5 - 28 * cheer]], null, jacket, 7);
  ctx.restore();
}

function sketchTarget(ctx, art, palette, want, rect) {
  fill(ctx, palette.surface, rect.x, rect.y, rect.width, rect.height);
  const form = { colour: want.colour < 0 ? 1 : want.colour, edge: want.petal === 0, short: want.height === 0 };
  drawSpecimen(ctx, art, palette, form, rect.x + rect.width / 2,
    rect.y + rect.height * .45, Math.min(rect.width / 112, rect.height / 140), want.colour < 0 ? .64 : 1);
}

function sparks(ctx, x, y, age, colour) {
  const phase = Math.min(1, age / 410);
  ctx.globalAlpha = 1 - phase;
  for (let k = 0; k < 7; k++) {
    const angle = k * 0.897 + .25, r = 9 + phase * 27;
    const cx = x + Math.cos(angle) * r, cy = y + Math.sin(angle) * r;
    path(ctx, [[cx - 4, cy], [cx, cy - 6], [cx + 4, cy], [cx, cy + 6]], colour);
  }
  ctx.globalAlpha = 1;
}

export function paint(ctx, { geometry, palette, w, h, dpr, art, time, age, effect }) {
  world(ctx, art, palette, geometry, w, h, dpr);
  const events = effect?.events ?? [];
  const observed = geometry.observed;
  const cross = events.find((e) => e.kind === 'cross');
  const settled = 800;
  const elapsed = Math.max(0, age);
  const celebrating = elapsed < settled && events.some((e) => e.kind === 'accept');
  patron(ctx, art, palette, observed.order, geometry.ticket, w, elapsed, celebrating, time);
  sketchTarget(ctx, art, palette, observed.want, geometry.specimen);
  const coordinates = geometry.slots.map((r) => [r.x + r.width / 2, r.y + r.height * .44]);
  if (cross && elapsed < 330) {
    const [a, b] = [coordinates[cross.a], coordinates[cross.b]];
    if (cross.a !== cross.b) {
      const top = Math.min(a[1], b[1]) - 50;
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.bezierCurveTo(a[0], top, b[0], top, ...b);
      ctx.strokeStyle = art.stage[3];
      ctx.lineWidth = 3;
      ctx.globalAlpha = 1 - elapsed / 390;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    sparks(ctx, b[0], b[1], elapsed, art.stage[3]);
  }
  for (let i = 0; i < geometry.slots.length; i++) {
    const p = observed.pots[i], r = geometry.slots[i];
    const [x, y] = coordinates[i];
    const isChosen = observed.selected === i;
    const width = Math.min(r.width, 120);
    const cradle = width * .39, depth = Math.max(3, r.height * .08);
    ellipse(ctx, x, r.bottom - 3, cradle, depth, art.stage[1], art.stage[0], 1.5);
    ellipse(ctx, x, r.bottom - 5, cradle * .91, depth * .63, art.stage[0]);
    if (!p.occupied) continue;
    const form = { colour: p.colour, edge: p.frilly, short: p.dwarf };
    const index = cross?.kids.indexOf(i) ?? -1;
    const born = index >= 0 && elapsed < settled;
    const beat = Math.max(0, Math.min(1, (elapsed - 100 - index * 47) / 310));
    const idle = Math.sin(time * 2 + i * 1.1) * (art.scene === 'clockwork' ? 1 : 2.1);
    const scale = Math.min(width / 84, r.height / 124) * (isChosen ? 1.11 : 1);
    drawSpecimen(ctx, art, palette, form, x, y + idle - (isChosen ? 5 : 0) + (born ? (1 - beat) * 11 : 0),
      scale * (born ? .54 + beat * .46 : 1), born ? .39 + beat * .61 : 1);
    if (born && elapsed > 100 + index * 47 && beat < 1) {
      sparks(ctx, x, y, beat * 410, cross.wanted.includes(i) ? art.stage[3] : palette.surface);
    }
  }
  const hit = events.find((e) => ['pick', 'drop', 'compost', 'reject', 'accept'].includes(e.kind));
  if (hit && elapsed < 410) {
    const where = hit.kind === 'accept' || hit.kind === 'reject' ?
      [geometry.ticket.x + geometry.ticket.width / 2, geometry.ticket.y + 10] : coordinates[hit.at];
    if (where) sparks(ctx, ...where, elapsed, hit.kind === 'reject' ? palette.danger : art.stage[3]);
  }
}
