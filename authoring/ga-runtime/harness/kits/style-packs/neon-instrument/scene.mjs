export const capacity = 2;

export function nextPort(state) {
  if (state.sent) return null;
  if (!state.connected) return 'intake';
  return state.stored < capacity ? 'store' : 'vent';
}

export function operateRelay(state, port) {
  const next = nextPort(state);
  if (!next) return { state };
  if (port === next) {
    if (port === 'intake') return { state: { ...state, connected: true }, signal: port };
    if (port === 'store') return { state: { ...state, stored: state.stored + 1 }, signal: port };
    return { state: { ...state, stored: 0, sent: true }, signal: port };
  }
  if (!state.connected) return { state, warning: 'disconnected' };
  if (port === 'intake') return { state, warning: 'alreadyOpen' };
  if (port === 'store') return { state, warning: 'full' };
  if (port !== 'vent') return { state };
  if (state.stored > 0) {
    return { state: { ...state, stored: 0 }, signal: port, warning: 'spill' };
  }
  return { state, warning: 'empty' };
}

const words = {
  en: {
    title: 'Night Relay',
    group: 'Relay ports',
    ports: { intake: 'Intake', store: 'Store', vent: 'Vent' },
    hint: 'Light the beacon. Open Intake.',
    cues: {
      store: 'Feed the dial until both cells are full.',
      vent: 'Both cells are full. Vent to the beacon.',
    },
    warnings: {
      disconnected: 'Open Intake first.',
      alreadyOpen: 'Intake is already open.',
      full: 'Both cells are full.',
      empty: 'The cells are empty.',
      spill: 'Vented too soon. Fill both cells again.',
    },
    win: 'Beacon lit',
    counter: (count, goal) => count === goal ? 'Sent' : `Stored ${Math.max(0, count - 1)} / ${capacity}`,
  },
  'zh-CN': {
    title: '夜间中继',
    group: '中继端子',
    ports: { intake: '接入', store: '蓄能', vent: '泄放' },
    hint: '点亮信标。先打开接入端。',
    cues: {
      store: '向仪表蓄能，填满两格。',
      vent: '两格已满，泄放并点亮信标。',
    },
    warnings: {
      disconnected: '先打开接入端。',
      alreadyOpen: '已经接入。',
      full: '两格已经蓄满。',
      empty: '储能格是空的。',
      spill: '泄放过早。重新蓄满两格。',
    },
    win: '信标已点亮',
    counter: (count, goal) => count === goal ? '已发送' : `蓄能 ${Math.max(0, count - 1)} / ${capacity}`,
  },
};

const ports = [
  { id: 'intake', x: 222, y: 174, trace: [[222, 174], [320, 174], [371, 225]] },
  { id: 'store', x: 480, y: 438, trace: [[480, 438], [480, 370]] },
  { id: 'vent', x: 738, y: 174, trace: [[589, 225], [640, 174], [738, 174]] },
];

const cx = 480;
const cy = 254;
const beacon = [738, 338];
const outputTrace = [[738, 174], [792, 228], [792, 284], beacon];

function chamfer(x, y, w, h, corner) {
  return [
    [x + corner, y], [x + w - corner, y], [x + w, y + corner], [x + w, y + h - corner],
    [x + w - corner, y + h], [x + corner, y + h], [x, y + h - corner], [x, y + corner],
  ];
}

function tracePoint(points, progress) {
  const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const segments = points.slice(1).map((end, i) => length(points[i], end));
  let remaining = progress * segments.reduce((sum, segment) => sum + segment, 0);
  for (const [i, segment] of segments.entries()) {
    if (remaining <= segment) {
      const t = remaining / segment;
      const [x, y] = points[i];
      const [ex, ey] = points[i + 1];
      return [x + (ex - x) * t, y + (ey - y) * t];
    }
    remaining -= segment;
  }
  return points.at(-1);
}

async function mountRelay() {
  const [{ sample, W, H }, draw, { default: tokens }] = await Promise.all([
    import('../_shared/sample.mjs'),
    import('../_shared/draw.mjs'),
    import('./style-pack/tokens.mjs'),
  ]);
  const { palette: p, motion } = tokens;
  const { clamp, easeOut, layer, line, oval, rect, shape } = draw;
  const studySpill = new URLSearchParams(location.search).get('study') === 'spill';
  const goal = 2 + capacity;

  await sample({
    words,
    goal,
    hitFile: 'assets/style-neon-instrument/contact.ogg',
    images: { tower: 'tower.png' },
    setup(api) {
      const g = api.canvas.getContext('2d');
      const hint = document.querySelector('#hint');
      const result = document.querySelector('#result');
      hint.setAttribute('aria-live', 'polite');
      api.field.setAttribute('role', 'group');
      api.field.setAttribute('aria-label', api.labels.group);

      const chassis = chamfer(30, 24, 900, 512, 38);
      const face = chamfer(48, 42, 864, 476, 28);
      const backdrop = layer(W, H, (c) => {
        rect(c, 0, 0, W, H, p.sky);
        shape(c, chassis, p.night, p.ground, 2);
        shape(c, face, p.surface, p.ground, 2);
        c.save();
        c.clip();
        c.globalAlpha = .18;
        for (let y = 66; y < 510; y += 16) line(c, [[48, y], [912, y]], p.mid);
        c.restore();

        for (const x of [100, 860]) {
          line(c, [[x, 94], [x, 466]], p.ground, 2);
          for (let y = 110; y <= 450; y += 20) {
            line(c, [[x - 5, y], [x + 5, y]], p.ground, 2);
          }
          for (const y of [77, 483]) {
            oval(c, x, y, 7, 7, p.night, p.ground, 2);
            line(c, [[x - 3, y + 2], [x + 3, y - 2]], p.mid);
          }
        }
        for (const y of [77, 483]) {
          line(c, [[120, y], [334, y], [358, y + (y < cy ? 24 : -24)]], p.ground, 2);
          line(c, [[840, y], [626, y], [602, y + (y < cy ? 24 : -24)]], p.ground, 2);
        }
      });

      const tower = layer(40, 40, (c) => {
        c.drawImage(api.sprites.tower, 0, 0, 40, 40);
        c.globalCompositeOperation = 'source-in';
        rect(c, 0, 0, 40, 40, p.ink);
      });

      let state = { connected: false, stored: 0, sent: false };
      let pulse;
      let rejected;
      const buttons = ports.map((port) => api.button(api.labels.ports[port.id], port.x, port.y, () => {
        const event = operateRelay(state, port.id);
        state = event.state;
        if (event.signal) pulse = { port, start: api.time, spilled: event.warning === 'spill' };
        if (event.warning) {
          rejected = { port, start: api.time };
          api.miss(api.labels.warnings[event.warning]);
        } else {
          rejected = undefined;
          result.hidden = true;
        }
        const next = nextPort(state);
        for (const [i, button] of buttons.entries()) {
          if (ports[i].id === next) button.setAttribute('aria-current', 'step');
          else button.removeAttribute('aria-current');
          if (state.sent) button.setAttribute('aria-disabled', 'true');
        }
        if (next) api.hint(api.labels.cues[next] ?? api.labels.hint);
        else hint.hidden = true;
        api.progress(state.sent ? goal : Number(state.connected) + state.stored);
      }, { width: 78, height: 72 }));
      buttons[0].setAttribute('aria-current', 'step');

      const duration = () => api.demo?.preset.settle ?? motion.actionMs;
      const colorOf = (id) => id === 'vent' ? p.danger : p.accent;
      const polar = (radius, angle) => [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
      const arc = (x, y, radius, start, end, color, width) => {
        g.beginPath();
        g.arc(x, y, radius, start, end);
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke();
      };

      function glow(x, y, radius, color, alpha) {
        const gradient = g.createRadialGradient(x, y, 5, x, y, radius);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, color + '00');
        g.save();
        g.globalAlpha = alpha;
        rect(g, x - radius, y - radius, radius * 2, radius * 2, gradient);
        g.restore();
      }

      function scan(t, still) {
        const y = still ? 284 : 100 + (t * 1000 / motion.idleMs % 1) * 360;
        g.save();
        g.globalAlpha = .28;
        line(g, [[74, y], [153, y]], p.mid, 2);
        line(g, [[807, y], [886, y]], p.mid, 2);
        g.restore();
      }

      function drawDial() {
        oval(g, cx, cy, 119, 119, p.night, p.mid, 2);
        oval(g, cx, cy, 106, 106, p.surface, p.ground, 2);
        oval(g, cx, cy, 93, 93, p.night, p.ground, 2);
        for (let i = 0; i <= 12; i++) {
          const angle = (200 + 140 * i / 12) * Math.PI / 180;
          const major = i % 3 === 0;
          line(g, [polar(90, angle), polar(major ? 73 : 82, angle)], major ? p.mid : p.ground, 2);
        }
        const angle = (200 + 140 * (state.sent ? 0 : state.stored) / capacity) * Math.PI / 180;
        line(g, [[cx, cy], polar(67, angle)], state.connected ? p.ink : p.mid, 4);
        oval(g, cx, cy, 10, 10, p.night, state.connected ? p.ink : p.mid, 2);
        for (let i = 0; i < capacity; i++) {
          const filled = i < state.stored;
          shape(g, chamfer(432 + i * 53, 286, 43, 25, 4),
            filled ? p.accent : p.night, filled ? p.ink : p.mid, 2);
          if (filled) line(g, [[444 + i * 53, 299], [463 + i * 53, 299]], p.on-accent, 3);
        }
        if (state.sent) line(g, [[464, 334], [475, 345], [495, 326]], p.success, 4);
      }

      function drawPort({ id, x, y }, active, complete) {
        const outline = active ? p.ink : complete ? p.accent : p.mid;
        shape(g, chamfer(x - 34, y - 30, 68, 60, 10), p.night, outline, active ? 3 : 2);
        if (id === 'intake') {
          shape(g, [[x - 11, y - 9], [x + 11, y - 9], [x + 11, y + 9], [x - 11, y + 9]], null, outline, 3);
          line(g, [[x - 17, y - 5], [x - 11, y - 5]], outline, 3);
          line(g, [[x - 17, y + 5], [x - 11, y + 5]], outline, 3);
        } else if (id === 'store') {
          for (const height of [8, 17, 26]) rect(g, x - 14 + (height - 8), y + 13 - height, 5, height, outline);
        } else {
          shape(g, [[x - 10, y - 13], [x + 14, y], [x - 10, y + 13]], null, outline, 3);
        }
        if (active) {
          for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            line(g, [[x + dx * 43, y + dy * 26], [x + dx * 43, y + dy * 38],
              [x + dx * 31, y + dy * 38]], p.ink, 4);
          }
        }
      }

      function drawBeacon() {
        const [x, y] = beacon;
        const tone = state.sent ? p.success : p.mid;
        shape(g, chamfer(x - 37, y - 32, 74, 64, 9), p.night, tone, 2);
        g.save();
        g.globalAlpha = state.sent ? .86 : .36;
        g.drawImage(tower, x - 20, y - 14);
        g.restore();
        const waves = state.sent ? [13, 22, 31] : [13];
        for (const radius of waves) arc(x, y, radius, Math.PI * 1.22, Math.PI * 1.78, tone, 2.5);
      }

      function drawPulse(t, still) {
        if (!pulse || still) return;
        const age = (t - pulse.start) * 1000;
        if (age >= duration()) return;
        const fraction = easeOut(age / duration());
        const path = pulse.port.id === 'vent' && !pulse.spilled
          ? [...pulse.port.trace, ...outputTrace.slice(1)] : pulse.port.trace;
        const [x, y] = tracePoint(path, fraction);
        g.save();
        g.globalAlpha = 1 - clamp((age - motion.fastMs) / Math.max(1, duration() - motion.fastMs));
        shape(g, [[x - 8, y], [x, y - 6], [x + 8, y], [x, y + 6]], p.ink);
        g.restore();
      }

      function drawSpillStudy(t, still) {
        const y = still ? 284 : 95 + (t * 1000 / motion.idleMs % 1) * 370;
        for (const port of ports) glow(port.x, port.y, 150, colorOf(port.id), .55);
        g.save();
        g.globalAlpha = .36;
        for (const port of ports) line(g, port.trace, colorOf(port.id), 25);
        line(g, [[145, y], [815, y]], p.ink, 10);
        g.restore();
      }

      return (t, still) => {
        const next = nextPort(state);
        const active = ports.find(({ id }) => id === next);
        g.drawImage(backdrop, 0, 0);
        g.lineJoin = 'round';
        scan(t, still);
        if (active) {
          const wake = still ? .1 : .1 + .02 * Math.sin(2 * Math.PI * t * 1000 / motion.idleMs);
          glow(active.x, active.y, 76, colorOf(active.id), wake);
        }
        if (state.sent) glow(...beacon, 82, p.success, .13);

        const completed = { intake: state.connected, store: state.stored === capacity || state.sent, vent: state.sent };
        for (const { id, trace } of ports) {
          const live = id === next || (id === 'vent' && state.sent);
          g.setLineDash(live || completed[id] ? [] : [6, 8]);
          line(g, trace, live ? colorOf(id) : p.mid, live ? 4 : 2.5);
        }
        g.setLineDash(state.sent ? [] : [6, 8]);
        line(g, outputTrace, state.sent ? p.success : p.ground, state.sent ? 4 : 2.5);
        g.setLineDash([]);

        drawDial();
        for (const port of ports) drawPort(port, port.id === next, completed[port.id]);
        drawBeacon();
        drawPulse(t, still);
        if (rejected && (t - rejected.start) * 1000 < 1050) {
          const { x, y } = rejected.port;
          oval(g, x + 31, y - 26, 11, 11, p.night, p.danger, 2);
          line(g, [[x + 27, y - 30], [x + 35, y - 22]], p.danger, 2);
          line(g, [[x + 27, y - 22], [x + 35, y - 30]], p.danger, 2);
        }
        if (studySpill) drawSpillStudy(t, still);
      };
    },
  });
}

if (typeof document !== 'undefined') await mountRelay();
