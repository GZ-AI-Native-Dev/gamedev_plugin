import { drawWorld, kartWitness, layoutFor } from './world.js';
import presentation from './presentation.js';

const rules = window.GAME_RULES;
const controls = [
  ['brake', '◆'],
  ['drive', '▰'],
  ['boost', 'ϟ'],
];
const actionKeys = Object.fromEntries(Object.entries(presentation.keys).map(([key, id]) => [id, key]));

export function view({ S, config, layout, status, t, tutorial, button, label, stat, legal }) {
  const V = layoutFor(layout);
  const sectors = config.track.length;
  const lap = Math.min(config.laps, Math.floor(S.round / sectors) + 1);
  const sector = S.round === sectors * config.laps ? sectors : S.round % sectors + 1;
  stat(t('lap', { lap, laps: config.laps }) + ' · ' + t('split', { sector, total: sectors }), { style: 'round' });
  stat(t('timer', S), { style: 'time' });
  stat(t('speed', S), { style: 'revs' });
  stat(t('battery', { charge: S.charge, max: rules.maxCharge }), { style: 'charge' });
  if (status !== 'playing') return;

  const wide = S.sector.radius !== 0;
  const road = S.sector.wet ? t('surfaceWet') : t('surfaceDry');
  const y = V.base - (V.phone ? V.compact ? 84 : 97 : 103);
  const limits = wide
    ? t('insideLimit', { limit: Math.floor(rules.speedLimit(S.sector, 0)) }) + ' · ' +
      t('wideLimit', { limit: Math.floor(rules.speedLimit(S.sector, 1)) })
    : t('straight');
  const next = S.next ? t('nextUp', { shape: t(S.next.radius ? 'bend' : 'straight') }) : '';
  label(road, { x: V.w * (V.phone ? .25 : .24), y }, { style: 'road-chip ' + (S.sector.wet ? 'wet' : '') });
  if (next) label(next, { x: V.w * .76, y }, { style: 'road-chip forecast' });
  label(limits, { x: V.w / 2, y: y - (V.phone ? V.compact ? 25 : 31 : 0) }, { style: 'grip-readout' });

  const taught = tutorial ? presentation.tutorial.steps[S.turn].action : '';
  for (const [row, route] of ['inside', 'wide'].entries()) {
    label(t(route), { x: V.labelX, y: V.base + V.pitch * row }, { style: 'lane-label ' + route });
    for (const [col, [pedal, symbol]] of controls.entries()) {
      const id = pedal + '-' + route;
      if (!legal.has(id)) continue;
      button(id, t(pedal), V.control(col, row), {
        symbol, style: 'pedal ' + pedal, hot: id === taught,
        label: t('lineAction', { line: t(route), pedal: t(pedal) }), key: actionKeys[id],
      });
    }
  }
  button('coast', t('coast'), V.coast, { symbol: '○', style: 'coast', key: actionKeys.coast });
}

let priorLayout, projection;
export function paint(c, frame) {
  if (priorLayout !== frame.layout) {
    projection = layoutFor(frame.layout);
    priorLayout = frame.layout;
  }
  drawWorld(c, projection, frame.S, frame.p, frame);
}

window.__GA_ART_STAGE__ = () => ({ scene: 'circuit', subjects: [kartWitness()].filter(Boolean) });
window.__GA_LIFE__ = () => {
  const kart = kartWitness();
  if (!kart) return { actors: [] };
  const { id, role, state, x, y, height, revision, action } = kart;
  return { actors: [{ id, role, state, x, y, height, revision, action }],
    depth: { mode: 'planar', origin: { x: 0, y: 0 }, across: { x: 1, y: 0 },
      away: { x: 0, y: -1 }, raised: { x: 0, y: -1 } } };
};
