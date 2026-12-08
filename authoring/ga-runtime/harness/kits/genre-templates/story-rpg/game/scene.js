import art from './art-settings.js';
import { depth } from './cast.js';
import { line, oval, poly, rect } from './draw.js';
import { drawChamber, positions } from './chamber.js';

export const clock = false;
export const quotaKey = 'quotaStory';
export const roundKey = 'storyRound';
export const winKey = 'storyWin';
export const lossKey = 'storyLoss';
export const opening = () => '';

let witness;
let stage;
let lastSeal;
const canvas = document.querySelector('#stage > canvas');
const seal = document.querySelector('#result-mark');

export function view({ S, config, layout, status, t, locale, button, label, legal }) {
  if (status !== 'playing') return;
  const { w, h, phone } = layout;
  const { x, table, face, heading, control } = positions(layout);
  const box = (body, center, y, style, width, attrs) =>
    label(body, { x: center, y, w: width }, { style, attrs });
  const action = (id, body, center, y, width, style, hot = false, symbol, sub) => {
    if (legal.has(id)) button(id, body, { x: center, y, w: width }, { style, hot, symbol, sub });
  };
  const waiting = S.mode === 'vote' && S.present < S.quorum;
  const mode = S.mode;
  const release = config.ballots[S.round];
  box(locale.chapter[S.round], x, heading, 'scene-marker');
  if (mode === 'read') {
    box(locale.props[0], x, h * .418, 'artifact-tag');
    action('read', locale.choices[0], x, table + face * .33, Math.min(w * .58, 263), 'artifact', true, '◇');
  }
  if (mode === 'pledge') {
    const gap = phone ? w * .249 : Math.min(191, w * .24);
    for (const [i, id] of ['witness', 'escort'].entries()) {
      const ax = x + gap * (i ? 1 : -1);
      const width = Math.min(w * .435, 292);
      action(id, locale.choices[i + 1], ax, table + face * .47, width, 'pledge-' + i, i === 0, i === 0 ? '◇' : '↗', t(i === 0 ? 'pledgeEvidence' : 'pledgeEscort'));
      box(locale.people[i], ax, table - face * .52, 'name-tag', width);
    }
  }
  if (mode === 'debate') {
    const body = '“' + locale.lines[S.intent][(S.rebuttal + S.round) % 3] + '”';
    const cx = phone ? x : x + Math.min(w * .146, 187);
    const speaker = S.rebuttal % 2 ? 4 : 3;
    box(body, cx, h * (phone ? .338 : .348), 'speaker speech-card', undefined,
      { 'data-speaker-index': speaker });
    const concern = locale.concerns[S.intent];
    const count = t('answerSlot', { n: S.rebuttal + 1, total: config.beats });
    box(concern + ' · ' + count, cx, h * (phone ? .405 : .418), 'concern-tag');
    const width = phone ? w / 3 - 13 : Math.min(w * .207, 227);
    for (const [i, id] of ['evidence', 'assure', 'bargain'].entries()) {
      const [, , reply] = locale.roles[i];
      const ax = phone ? ((i + .5) * w / 3) : w * (.225 + i * .222);
      action(id, reply, ax, control + (phone ? 14 : 0), width, 'role role-' + i, false, ['▤', '◈', '⇄'][i],
        locale.roles[i][0] + ' · ' + locale.roles[i][1]);
    }
    if (!phone) box(t('turnPrompt'), x, h * .739, 'turn-tag');
  }
  if (mode === 'vote') {
    const ruleKey = release.basis === 'present' ? 'majorityPresent' :
      release.strict ? 'majorityCast' : 'twoThirdsCast';
    const base = release.basis === 'present' ? S.present : S.yes + S.no;
    const fraction = base * release.numerator / release.denominator;
    const needed = Math.max(1, release.strict ? Math.floor(fraction) + 1 : Math.ceil(fraction));
    box(waiting ? t('recallPrompt') : t('waitingPrompt'), x, h * (phone ? .331 : .352), 'speaker speech-card');
    box(t(ruleKey) + ' · ' + t('ballotNeeded', { needed }), x, h * (phone ? .417 : .423), 'concern-tag voting-rule');
    const gap = Math.min(w * .235, 162);
    const width = Math.min(w * .438, 247);
    action('recall', locale.choices[4], x - gap, control, width, 'recall', true, '↶');
    action('vote', locale.choices[3], waiting ? x + gap : x, control, width, 'ballot', !waiting, '✦');
  }
  if (mode === 'debate' || mode === 'vote') {
    const statY = mode === 'vote' ? Math.min(h * .686, table + face * 1.17) : table + face * 1.06;
    box(t('roundVote', S), phone ? w * .253 : x - 118, statY, 'tally-chip');
    box(t('seats', S), phone ? w * .715 : x + 114, statY, waiting ? 'tally-chip quorum-danger' : 'tally-chip');
  }

  const idleText = mode === 'pledge' ? t('waitPledge') : mode === 'vote' ? t('waitVote') :
    mode === 'debate' ? t('waitDebate') : locale.choices[5];
  const idleWidth = phone ? 126 : 162;
  action('wait', idleText, w - idleWidth / 2 - (phone ? 12 : 32), h * (phone ? .91 : .916), idleWidth, 'idle');
}

function drawSeal({ S, p, layout, status }) {
  if (status === 'playing') {
    lastSeal = undefined;
    return;
  }
  const width = seal.clientWidth, height = seal.clientHeight;
  const signature = [width, height, layout.dpr, status, S.turn, S.seed, S.yes, S.present, S.no].join(':');
  if (signature === lastSeal || !width || !height) return;
  lastSeal = signature;
  seal.width = width * layout.dpr;
  seal.height = height * layout.dpr;
  const c = seal.getContext('2d');
  c.scale(layout.dpr, layout.dpr);
  rect(c, 0, 0, width, height, p.ink, 4);
  const cx = width / 2, cy = height / 2, r = height * .33;
  const voice = status === 'won' ? p.success : p.danger;
  oval(c, cx, cy, r * 1.37, r * 1.37, p.ground);
  oval(c, cx, cy, r * 1.23, r * 1.23, voice);
  poly(c, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], null, p.surface, 1.4);
  if (status === 'won') line(c, [[cx - r * .41, cy], [cx - r * .09, cy + r * .31],
    [cx + r * .48, cy - r * .43]], p.surface, 3);
  else line(c, [[cx - r * .39, cy], [cx + r * .39, cy]], p.surface, 3);
  const values = [...Array(S.yes).fill(p.success), ...Array(S.no).fill(p.danger),
    ...Array(S.present - S.yes - S.no).fill(p.surface), ...Array(S.seatCount - S.present).fill(p.mid)];
  const columns = Math.ceil(values.length / 4);
  const pitch = Math.min(14, (cx - 1.7 * r) / (columns + 2));
  values.forEach((color, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2) % 2 === 0 ? -1 : 1;
    const x = cx + side * (1.8 * r + Math.floor(i / 4) * pitch);
    oval(c, x, cy + row * pitch * .55, pitch * .31, pitch * .31, color);
  });
}

export function paint(ctx, frame) {
  const actors = drawChamber(ctx, frame, art.slots.scene);
  const { S, layout, status } = frame;
  const pos = positions(layout);
  drawSeal(frame);
  witness = {
    depth: depth(pos.x, pos.floor),
    actors: actors.map(({ id, player, x, y, height, pose, action }) => ({
      id, role: player ? 'player' : 'npc', x, y, height, state: pose, revision: S.turn, action,
    })),
    status,
  };
  stage = {
    scene: art.slots.scene + '-' + S.round,
    subjects: actors.map(({ id, x, y, height, root, contact }) => ({
      id, kind: 'actor', layer: canvas, height, root, contact,
      bounds: { x: x - height * .23, y, width: height * .55, height },
      face: { x: x - height * .14, y, width: height * .29, height: height * .215 },
    })),
  };
}

window.__GA_LIFE__ = () => witness;
window.__GA_ART_STAGE__ = () => stage;
