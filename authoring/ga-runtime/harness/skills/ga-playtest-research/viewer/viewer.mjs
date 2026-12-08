import { LIMITS, SIGNALS, parseSession, summarizeSession } from '../../../cli/lib/telemetry.mjs';

const copy = {
  en: {
    title: 'First-play review', language: 'Review language', files: 'Session files',
    privacy: 'Open a local JSON file. Add game screenshots for the heatmap.',
    sessionFile: 'Open session JSON', imageFiles: 'Add screenshots', screen: 'Game screen',
    frame: 'Screenshot marker', overlay: 'Heatmap layer', clicks: 'Clicks and taps', hovers: 'Pointer dwell',
    off: 'Screenshot only', timeline: 'Session timeline', moments: 'Stuck moments',
    signals: 'Review these moments alongside what the player said and saw.',
    funnel: 'Steps reached', step: 'Step', firstSeen: 'First seen', visits: 'Visits',
    accepted: 'Accepted', failed: 'Failed', rejected: 'Rejected', noSteps: 'This session has no named steps.',
    check: 'Check 2 · A newcomer knows what to do', humanReview: 'Pending human review. Ask the player in their own words.',
    goal: 'What were you trying to do?', action: 'What did you try first? What did you expect?',
    result: 'What happened? Why did you finish or stop?',
    firstAction: 'First game action', foreground: 'Visible play time', sessionEnd: 'Session end',
    never: 'None recorded', badSession: 'Could not open this session. Choose a valid Game-Anything playtest JSON.',
    noImage: (name) => 'Add a screenshot named ' + name + '.png, .jpg or .webp.',
    badImage: 'Could not read this screenshot.', noFrame: 'There is no screenshot marker at this time.',
    chooseFrame: 'Choose a marker', mismatch: 'Screenshot ratio differs from the recorded viewport. Heatmap hidden.',
    points: (n, layer) => n + (layer === 'clicks' ? ' clicks and taps' : ' pointer samples at 0.5 s intervals'),
    noSignals: 'No stuck moments flagged.', partial: 'Event limit reached. Counts cover the recorded portion.',
    human: 'Human session', scripted: 'Scripted session', idle: 'No game input',
    'repeated-failure': 'Repeated failed action', 'rapid-clicks': 'Rapid clicks or taps',
    quit: 'Player quit', 'page-left': 'Page left', stopped: 'Session stopped', completed: 'Completed',
    'time-limit': 'Five-minute limit', open: 'Open draft', marker: 'Screenshot marker', notStarted: 'Session starts',
    events: 'Session events', review: 'Session review',
  },
  'zh-CN': {
    title: '首次试玩回看', language: '回看语言', files: '试玩文件',
    privacy: '打开本地 JSON 文件。可以添加游戏截图查看热力图。',
    sessionFile: '打开试玩 JSON', imageFiles: '添加截图', screen: '游戏画面',
    frame: '截图标记', overlay: '热力图图层', clicks: '点击和触碰', hovers: '鼠标停留',
    off: '仅看截图', timeline: '试玩时间线', moments: '可能卡住的时刻',
    signals: '结合玩家当时看到的画面和说的话核对这些时刻。',
    funnel: '到达的步骤', step: '步骤', firstSeen: '首次到达', visits: '到达次数',
    accepted: '已执行', failed: '失败', rejected: '未执行', noSteps: '这次试玩没有标记步骤。',
    check: '第 2 项 · 新手知道怎么玩', humanReview: '等待真人试玩评审。请让玩家用自己的话回答。',
    goal: '当时你想做什么？', action: '你先试了什么？你以为会发生什么？',
    result: '发生了什么？你为什么完成或停下？',
    firstAction: '首次游戏操作', foreground: '前台时长', sessionEnd: '试玩结束方式',
    never: '没有记录', badSession: '打不开这次试玩。请选择有效的 Game-Anything 试玩 JSON。',
    noImage: (name) => '请添加名为 ' + name + ' 的 PNG、JPG 或 WebP 截图。',
    badImage: '打不开这张截图。', noFrame: '这个时刻还没有截图标记。',
    chooseFrame: '选择截图标记', mismatch: '截图和记录的画面比例不同，已隐藏热力图。',
    points: (n, layer) => n + (layer === 'clicks' ? ' 次点击或触碰' : ' 个鼠标停留采样（每 0.5 秒一次）'),
    noSignals: '没有标记可能卡住的时刻。', partial: '达到事件上限。数字仅涵盖已记录部分。',
    human: '真人试玩', scripted: '脚本试玩', idle: '一段时间没有操作',
    'repeated-failure': '多次尝试同一操作失败', 'rapid-clicks': '连续快速点击或触碰',
    quit: '玩家退出', 'page-left': '离开页面', stopped: '结束记录', completed: '完成',
    'time-limit': '达到五分钟上限', open: '恢复的草稿', marker: '截图标记', notStarted: '试玩开始',
    events: '试玩事件', review: '试玩回看',
  },
};
const $ = (id) => document.getElementById(id);
let locale = new URLSearchParams(location.search).get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
let summary;
let currentMs = 0;
let selectedFrame;
let message;
let candidates = new Map();
let imageURL;
let imageFile;
const t = (key) => copy[locale][key];
const seconds = (ms) => (ms / 1000).toFixed(1) + ' s';
function clock(ms) {
  const ticks = Math.round(ms / 100);
  return Math.floor(ticks / 600) + ':' + ((ticks % 600) / 10).toFixed(1).padStart(4, '0');
}
const put = (id, value) => { $(id).textContent = value; };
function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function updateLanguage() {
  document.documentElement.lang = locale;
  document.title = t('title');
  $('language').value = locale;
  $('review').setAttribute('aria-label', t('review'));
  $('time-events').setAttribute('aria-label', t('events'));
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t(node.dataset.copy);
  render();
}
function loadMessage(key) {
  message = key;
  $('message').hidden = !message;
  put('message', message ? t(message) : '');
}
function eventLabel(event) {
  if (event.type === 'end') return t(event.reason);
  if (event.type === 'action') return event.name + ' · ' + t(event.result);
  return t(event.type === 'frame' ? 'marker' : 'step') + ' · ' + event.name;
}
function momentDetail(moment) {
  const detail = [moment.step, moment.name].filter(Boolean);
  if (moment.kind === 'idle') detail.push(seconds(moment.durationMs));
  if (moment.kind === 'rapid-clicks') detail.push(t('points')(SIGNALS.rapidClickCount, 'clicks'));
  return detail.join(' · ');
}
function jump(time, frame) {
  currentMs = time;
  selectedFrame = frame ?? summary.frames.findLast((item) => item.t <= time && time < item.untilMs)?.name;
  $('frame').value = selectedFrame ?? '';
  paintTime();
  showScreen();
}
function row(list, item, label, detail, frame) {
  const li = element('li');
  const button = element('button');
  button.type = 'button';
  button.dataset.time = item.t;
  button.append(element('span', clock(item.t), 'mark-time'));
  const description = element('span', label, 'mark-label');
  if (detail) description.append(element('span', detail, 'mark-detail'));
  button.append(description);
  button.addEventListener('click', () => jump(item.t, frame));
  li.append(button);
  list.append(li);
}

function paintTime() {
  const time = $('time');
  time.value = currentMs;
  time.setAttribute('aria-valuetext', clock(currentMs));
  put('time-readout', clock(currentMs) + ' / ' + clock(summary.durationMs));
  const latest = summary.timeline.findLast((event) => event.t <= currentMs);
  put('time-event', latest ? eventLabel(latest) : t('notStarted'));
  for (const button of document.querySelectorAll('button[data-time]')) {
    button.toggleAttribute('aria-current', Number(button.dataset.time) === currentMs);
    if (button.hasAttribute('aria-current')) button.setAttribute('aria-current', 'time');
  }
  const canvas = $('time-track');
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const x = (ms) => 6 + ms / Math.max(1, summary.durationMs) * (w - 12);
  ctx.clearRect(0, 0, w, canvas.height);
  ctx.fillStyle = '#c7cdbf';
  ctx.fillRect(6, 21, w - 12, 2);
  for (const event of summary.timeline) {
    ctx.fillStyle = event.type === 'frame' ? '#285c52' : '#748a79';
    ctx.fillRect(x(event.t), event.type === 'frame' ? 14 : 18, 2, 9);
  }
  ctx.fillStyle = '#a63824';
  for (const moment of summary.moments) {
    if (moment.endMs) ctx.fillRect(x(moment.t), 5, Math.max(4, x(moment.endMs) - x(moment.t)), 4);
    ctx.fillRect(x(moment.t), 3, 4, 12);
  }
  ctx.fillStyle = '#202e2c';
  ctx.fillRect(x(currentMs), 1, 2, 32);
}
function screenNote(text) {
  put('screen-note', text);
  $('screen-note').hidden = !text;
  $('stack').hidden = Boolean(text);
}
function showScreen() {
  const frame = summary?.frames.find((entry) => entry.name === selectedFrame);
  put('screen-caption', '');
  const file = frame && candidates.get(frame.name);
  if (file !== imageFile) {
    if (imageURL) URL.revokeObjectURL(imageURL);
    imageURL = undefined;
    imageFile = file;
    $('screenshot').removeAttribute('src');
    if (file) {
      imageURL = URL.createObjectURL(file);
      $('screenshot').src = imageURL;
    }
  }
  if (!frame) return screenNote(t('noFrame'));
  if (!file) return screenNote(t('noImage')(frame.name));
  if (!$('screenshot').complete) return screenNote('');
  if (!$('screenshot').naturalWidth) return screenNote(t('badImage'));
  screenNote('');
  $('screenshot').alt = t('marker') + ' ' + frame.name + ' · ' + clock(frame.t);
  const canvas = $('heat');
  const layer = $('overlay').value;
  const img = $('screenshot');
  const ratioError = Math.abs((img.naturalWidth * frame.h) / (img.naturalHeight * frame.w) - 1);
  const ctx = canvas.getContext('2d');
  canvas.width = frame.w > 1280 ? 1280 : frame.w;
  canvas.height = frame.h > 1000 ? 1000 : frame.h;
  const base = clock(frame.t) + ' · ' + frame.name + ' · ' + frame.w + ' × ' + frame.h;
  if (ratioError > 0.015) return put('screen-caption', base + ' · ' + t('mismatch'));
  if (layer === 'off') return put('screen-caption', base);

  const highest = Math.max(1, ...frame.cells.map((cell) => cell[layer]));
  let total = 0;
  const radius = 1.5 / LIMITS.grid;
  ctx.scale(canvas.width, canvas.height);
  for (const cell of frame.cells) {
    if (!cell[layer]) continue;
    total += cell[layer];
    const x = (cell.x + .5) / LIMITS.grid;
    const y = (cell.y + .5) / LIMITS.grid;
    const intensity = .38 + .55 * Math.sqrt(cell[layer] / highest);
    const colors = layer === 'clicks' ? ['255,72,30', '247,179,38'] : ['25,221,181', '207,255,202'];
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, 'rgba(' + colors[0] + ',' + intensity + ')');
    glow.addColorStop(.52, 'rgba(' + colors[1] + ',' + intensity * .64 + ')');
    glow.addColorStop(1, 'rgba(' + colors[1] + ',0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  put('screen-caption', base + ' · ' + t('points')(total, layer));
}
function render() {
  loadMessage(message);
  $('review').hidden = !summary;
  if (!summary) return;
  put('session-name', summary.game);
  put('session-meta', [t(summary.source), summary.build, summary.locale, summary.truncated && t('partial')]
    .filter(Boolean).join(' · '));
  $('stats').replaceChildren();
  const first = summary.firstAction ? seconds(summary.firstAction.visibleMs) : t('never');
  for (const [label, value] of [['firstAction', first], ['foreground', seconds(summary.visibleMs)], ['sessionEnd', t(summary.end)]]) {
    const block = element('div');
    block.append(element('dt', t(label)), element('dd', value));
    $('stats').append(block);
  }
  const chooser = $('frame');
  chooser.replaceChildren(new Option(t('chooseFrame'), ''));
  chooser.options[0].disabled = true;
  for (const { name, t: at } of summary.frames) chooser.add(new Option(clock(at) + ' · ' + name, name));
  chooser.disabled = !summary.frames.length;
  $('time').max = summary.durationMs;
  $('time').step = 1;
  $('time-events').replaceChildren();
  $('moments').replaceChildren();
  for (const moment of summary.moments) row($('moments'), moment, t(moment.kind), momentDetail(moment), moment.frame);
  if (!summary.moments.length) $('moments').append(element('li', t('noSignals'), 'note'));
  for (const event of summary.timeline) row($('time-events'), event, eventLabel(event), '', event.frame);
  $('funnel').replaceChildren();
  for (const step of summary.funnel) {
    const tr = element('tr');
    const heading = element('th', step.name);
    heading.scope = 'row';
    tr.append(heading);
    for (const value of [step.firstMs === null ? t('never') : clock(step.firstMs), step.visits, step.accepted,
      step.failed, step.rejected]) tr.append(element('td', String(value)));
    $('funnel').append(tr);
  }
  $('no-steps').hidden = summary.funnel.length > 0;
  const frame = $('frame');
  frame.value = selectedFrame ?? '';
  paintTime();
  showScreen();
}

$('session').addEventListener('change', async ({ currentTarget }) => {
  const file = currentTarget.files[0];
  currentTarget.value = '';
  if (!file) return;
  try {
    if (file.size > LIMITS.jsonBytes) throw new Error('File is too large');
    const next = summarizeSession(parseSession(await file.text()));
    if (summary) {
      // The same marker name on a different session may describe a different shot.
      candidates = new Map();
      $('images').value = '';
    }
    summary = next;
    currentMs = summary.frames[0]?.t ?? 0;
    selectedFrame = summary.frames[0]?.name;
    loadMessage(undefined);
    render();
  } catch {
    loadMessage('badSession');
  }
});
$('images').addEventListener('change', ({ currentTarget }) => {
  for (const file of currentTarget.files) {
    if (!/\.(png|jpe?g|webp)$/i.test(file.name) || file.size > 20 * 1024 * 1024) continue;
    candidates.set(file.name.replace(/\.[^.]+$/, ''), file);
  }
  currentTarget.value = '';
  showScreen();
});
$('screenshot').addEventListener('load', showScreen);
$('screenshot').addEventListener('error', showScreen);
$('frame').addEventListener('change', ({ currentTarget }) => {
  const chosen = summary.frames.find((frame) => frame.name === currentTarget.value);
  if (chosen) jump(chosen.t, chosen.name);
});
$('overlay').addEventListener('change', showScreen);
$('time').addEventListener('input', ({ currentTarget }) => jump(Number(currentTarget.value)));
$('time').addEventListener('keydown', (event) => {
  const steps = { ArrowRight: 500, ArrowUp: 500, ArrowLeft: -500, ArrowDown: -500 };
  if (!(event.key in steps)) return;
  event.preventDefault();
  jump(Math.min(summary.durationMs, Math.max(0, currentMs + steps[event.key])));
});
$('language').addEventListener('change', ({ currentTarget }) => {
  locale = currentTarget.value;
  const url = new URL(location.href);
  url.searchParams.set('lang', locale);
  history.replaceState(null, '', url);
  updateLanguage();
});
updateLanguage();
