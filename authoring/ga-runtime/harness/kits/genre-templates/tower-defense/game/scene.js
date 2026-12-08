import { sampleRoute } from './flow.mjs';
import { drawYard, makeProjector, drawCargo } from './art.js';
import settings from './art-settings.js';

export const quotaKey = 'quota';
export const roundKey = 'shift';
export const winKey = 'millWin';
export const lossKey = 'millMiss';
export const opening = () => '';

const glyphs = ['◈', '▣'];
const toolKey = (kind) => 'tool' + kind;
const unique = document.createElement('canvas');
let lastLayers;
let preview;
let shownPlayback = '';
const stage = document.querySelector('#stage');
const layer = stage.querySelector('canvas');
let painted;
window.__GA_ART_STAGE__ = () => ({ scene: 'switchyard', subjects: painted ? [painted.subject] : [] });
window.__GA_LIFE__ = () => painted ? { actors: [painted.life], depth: painted.depth } : null;

function buttonName(config, S, id, t) {
  const [type, index, role] = id.split('-');
  const site = Number(index);
  const isUpgrade = type === 'upgrade';
  const kind = isUpgrade ? S.stations[site][0] : Number(role);
  const tool = config.tools[kind];
  const n = isUpgrade ? tool.upgrade : tool.price + config.surcharges[site];
  const name = t(toolKey(kind));
  return { label: t(isUpgrade ? 'upgradeLabel' : 'fitLabel', { name, n }), n, name };
}

function placementHint(el, site, kind, level) {
  const candidate = { site, kind, level };
  const show = () => { preview = candidate; };
  const hide = () => { if (preview === candidate) preview = null; };
  el.addEventListener('pointerenter', show);
  el.addEventListener('pointerleave', hide);
  el.addEventListener('focus', show);
  el.addEventListener('blur', hide);
}

function forecast(ledger, S, t) {
  const box = document.createElement('div');
  box.className = 'arrival-strip';
  box.setAttribute('aria-label', t('timing'));
  const last = S.wave.at(-1)[0];
  for (let lane = 0; lane < 2; lane++) {
    const row = document.createElement('div');
    row.className = 'arrival-track';
    row.dataset.lane = t(lane ? 'lowerShort' : 'upperShort');
    for (const [at, from, kind] of S.wave) {
      if (from !== lane) continue;
      const token = document.createElement('i');
      token.className = 'chip kind-' + kind;
      token.style.left = (4 + at / Math.max(1, last) * 91) + '%';
      token.title = t('item' + kind);
      row.append(token);
    }
    box.append(row);
  }
  ledger.append(box);
}

export function view({ S, config, layout, status, t, button, label, stat, legal }) {
  preview = null;
  const project = makeProjector(layout);
  const { panel, action } = project;
  stat(t('budgetLabel', { n: S.funds }), { style: 'parts' });
  if (status !== 'playing') return;
  const lanes = config.layouts[S.layoutId];
  const ledger = label(t(S.review ? 'shiftReport' : 'forecast'), panel, { style: 'ledger heading' });
  const summary = document.createElement('div');
  summary.className = 'ledger-summary';
  ledger.append(summary);
  if (S.review) {
    summary.textContent = t('waveTally', { caught: S.playback.caught, leaked: S.wave.length - S.playback.caught });
    summary.dataset.waveTally = '';
  } else {
    const first = S.wave.filter(([, , kind]) => kind === 0).length;
    summary.textContent = t('forecastKinds', { first, second: S.wave.length - first, itemA: t('item0'), itemB: t('item1') });
    forecast(ledger, S, t);
  }
  const legend = document.createElement('div');
  legend.className = 'machine-guide';
  for (const kind of [0, 1]) {
    const row = document.createElement('div');
    row.className = 'machine-guide-row';
    const icon = document.createElement('i');
    icon.className = 'chip kind-' + kind;
    row.append(icon, t(toolKey(kind)) + ' / ' + t('item' + kind));
    legend.append(row);
  }
  ledger.append(legend);

  label(t('intakeA'), project.at(lanes[0][0][0] + (layout.phone ? 15 : 9), lanes[0][0][1] - (layout.phone ? 12 : 9)), { style: 'site-tag intake' });
  label(t('intakeB'), project.at(lanes[1][0][0] + (layout.phone ? 15 : 8), lanes[1][0][1] + (layout.phone ? 1 : 9)), { style: 'site-tag intake' });
  label(t('outlet'), project.at(layout.phone ? 80 : 88, lanes[0].at(-1)[1] + (layout.phone ? 9 : -13)), { style: 'site-tag outlet' });

  for (const [site, [x, y]] of config.sites.entries()) {
    const [kind, level] = S.stations[site];
    const id = 'upgrade-' + site;
    const point = project.at(x, y);
    if (legal.has(id)) {
      const { n, label: name } = buttonName(config, S, id, t);
      const el = button(id, '↑ ' + n, { x: point.x + 12, y: point.y + 16 },
        { style: 'tile upgrade kind-' + kind, label: name });
      placementHint(el, site, kind, 1);
    } else if (level) {
      label('↑', { x: point.x + 12, y: point.y + 16 },
        { style: 'tuned', attrs: { 'aria-label': t('readyLabel') } });
    }
    const choices = [0, 1].filter((kind) => legal.has('place-' + site + '-' + kind));
    for (const [index, kind] of choices.entries()) {
      const id = 'place-' + site + '-' + kind;
      const { n, name, label: description } = buttonName(config, S, id, t);
      const first = S.turn === 0 && site === 0 && kind === 0;
      const where = { x: point.x + (choices.length > 1 ? (index - 0.5) * 45 : 0), y: point.y };
      const el = button(id, first ? t('buildLabel', { name, n }) : glyphs[kind] + ' ' + n, where,
        { hot: first, style: first ? 'install' : 'tile kind-' + kind, label: description });
      placementHint(el, site, kind, 0);
    }
  }
  if (legal.has('launch')) button('launch', t('launch'), action, { hot: true, style: 'lever lever-start' });
  if (legal.has('wait')) button('wait', t('bypass'), project.at(25, 94), { style: 'bypass' });
  if (legal.has('next')) button('next', t(S.round === config.rounds - 1 ? 'finish' : 'nextWave'), action,
    { hot: true, style: 'lever lever-next' });
}

function cover(ctx, project, route, x, y, range, color, alpha) {
  ctx.save();
  ctx.lineWidth = Math.max(4, project.scale * .28);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.globalAlpha = alpha;
  for (let i = 0; i < route.length - 1; i++) {
    if ((x - route[i][0]) ** 2 + (y - route[i][1]) ** 2 > range ** 2) continue;
    const a = project.at(...route[i]);
    const b = project.at(...route[i + 1]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function interpolate(route, tick) {
  const lo = Math.max(0, Math.min(route.length - 1, Math.floor(tick)));
  const hi = Math.min(route.length - 1, lo + 1);
  const part = Math.max(0, tick - lo);
  return route[lo].map((from, i) => from + (route[hi][i] - from) * part);
}

function render(ctx, data, project, routes, tick) {
  const { S, config, p, time, motion, layout, status, effect, age } = data;
  const { stations, playback, wave } = S;
  const reacted = Boolean(effect && age >= 0 && (!motion || age < 950));
  const gesture = reacted ? motion ? Math.max(.2, 1 - age / 950) : .65 : 0;
  const actor = drawYard(ctx, project, { p, settings, layout, lanes: config.layouts[S.layoutId],
    sites: config.sites, stations, time, gesture, running: !!playback && tick < playback.end,
    initial: S.turn === 0, finished: status !== 'playing', won: status === 'won' });
  painted = {
    subject: { ...actor, id: 'shift-lead', kind: 'actor', layer },
    life: { id: 'shift-lead', role: 'player', x: actor.face.x + actor.face.width / 2,
      y: actor.face.y, height: actor.height, revision: S.turn,
      state: reacted ? 'work' : 'idle', action: reacted ? effect.id : null },
    depth: { mode: 'top-down', origin: project.at(53, 86), across: project.at(57, 86),
      away: project.at(53, 90), raised: { x: actor.root.x, y: actor.root.y - actor.height } },
  };

  if (!S.review && status === 'playing') {
    for (let site = 0; site < stations.length; site++) {
      const [kind, level] = stations[site];
      if (kind < 0) continue;
      const [x, y] = config.sites[site];
      const tool = config.tools[kind];
      for (const route of routes) cover(ctx, project, route, x, y, tool.range + (level ? tool.boost : 0),
        kind ? p.accent : p.success, .56);
    }
    const hint = preview ?? (S.turn === 0 ? { site: 0, kind: 0, level: 0 } : null);
    if (hint) {
      const [x, y] = config.sites[hint.site];
      const tool = config.tools[hint.kind];
      for (const route of routes) cover(ctx, project, route, x, y,
        tool.range + (hint.level ? tool.boost : 0), p['on-accent'], .94);
    }
  }

  if (S.turn === 0 && motion) {
    const position = project.at(...interpolate(routes[0], .2 + (time % 2) * .48));
    drawCargo(ctx, position, 0, p, project, settings.look);
  }

  const changedSite = effect && /^(place|upgrade)-(\d+)/.exec(effect.id);
  if (changedSite && motion && age >= 0 && age < 1200) {
    const { x, y } = project.at(...config.sites[Number(changedSite[2])]);
    const fraction = age / 1200;
    const spin = fraction * 2;
    const radius = project.scale * (1.8 + fraction * 3.8);
    ctx.save();
    ctx.globalAlpha = .92 * (1 - fraction);
    ctx.strokeStyle = p['on-accent'];
    ctx.lineWidth = project.scale * .30;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + spin;
      ctx.beginPath();
      ctx.ellipse(x, y, radius, radius * .71, 0, a, a + .62);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (!playback) return;
  const results = new Map(playback.events.map((event) => [event[1], event]));
  for (const [id, [start, lane, kind]] of wave.entries()) {
    const event = results.get(id);
    if (tick < start || !event) continue;
    const [intercept, , site] = event;
    const position = project.at(...interpolate(routes[lane], Math.min(tick, intercept) - start));
    if (tick < intercept) {
      drawCargo(ctx, position, kind, p, project, settings.look);
      continue;
    }
    const age = tick - intercept;
    if (site === -1 && (age < 1.6 || tick >= playback.end)) {
      const spread = project.scale * .64;
      const crossX = position.x + (id % 4 - 1.5) * spread;
      const crossY = position.y + (lane ? 1 : -1) * spread * 1.5;
      ctx.strokeStyle = p.danger;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(crossX - 4, crossY - 4);
      ctx.lineTo(crossX + 4, crossY + 4);
      ctx.moveTo(crossX + 4, crossY - 4);
      ctx.lineTo(crossX - 4, crossY + 4);
      ctx.stroke();
    }
    if (site >= 0 && age < 1.3) {
      const tower = project.at(...config.sites[site]);
      const fraction = Math.min(1, age / 1.3);
      const x = position.x + (tower.x - position.x) * fraction;
      const y = position.y + (tower.y - position.y) * fraction;
      ctx.save();
      ctx.globalAlpha = 1 - fraction;
      ctx.strokeStyle = p['on-accent'];
      ctx.lineWidth = settings.look === 'quarry' ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(position.x, position.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tower.x, tower.y, (7 + fraction * 13) * project.scale / 9, 0, Math.PI * 2);
      ctx.stroke();
      drawCargo(ctx, { x, y }, kind, p, project, settings.look);
      ctx.restore();
    }
  }
}

export function paint(ctx, data) {
  const { layout, S, config, age, fast, motion, status } = data;
  const project = makeProjector(layout);
  if (lastLayers?.id !== S.layoutId) {
    lastLayers = { id: S.layoutId, routes: config.layouts[S.layoutId].map((route) => sampleRoute(route, config.travel)) };
  }
  const { playback } = S;
  const tick = !playback ? -1 : fast || !motion || status !== 'playing'
    ? playback.end : Math.min(playback.end, Math.max(0, age) / config.tickMs);
  const isRunning = !!playback && tick < playback.end;
  const playbackState = isRunning ? 'running' : '';
  if (shownPlayback !== playbackState) {
    shownPlayback = playbackState;
    stage.dataset.playback = playbackState;
  }
  if (settings.look !== 'parcel') {
    render(ctx, data, project, lastLayers.routes, tick);
  } else {
    const fixed = 3;
    const width = Math.ceil(layout.w / fixed);
    const height = Math.ceil(layout.h / fixed);
    if (unique.width !== width || unique.height !== height) {
      unique.width = width;
      unique.height = height;
    }
    const low = unique.getContext('2d', { alpha: false });
    low.setTransform(width / layout.w, 0, 0, height / layout.h, 0, 0);
    render(low, data, project, lastLayers.routes, tick);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(unique, 0, 0, layout.w, layout.h);
  }
}
