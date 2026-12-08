const select = document.querySelector('#game');
const start = document.querySelector('#start');
const status = document.querySelector('#status');
const suites = document.querySelector('#suites');
const details = document.querySelector('#report');
let timer;
let refreshSequence = 0;
const statuses = {
  PASS: '通过', FAIL: '失败', NOT_RUN: '未运行', NOT_APPLICABLE: '不适用',
  PENDING: '待验收', ERROR: '运行错误',
};

async function request(url, method = 'GET') {
  const response = await fetch('/api/' + url, { method, headers: { 'X-DSH-Game-Settings':'1' } });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

function show(result) {
  start.disabled = result.running;
  status.textContent = result.running ? '验收中 · ' + result.stage
    : result.status === 'idle' ? '尚未验收' : '验收结果 · ' + (statuses[result.status] || result.status);
  if (result.error || result.infrastructureError) status.textContent += ' · ' + (result.error || result.infrastructureError);
  suites.replaceChildren(...(result.suites || []).map(suite => {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    const state = document.createElement('span');
    const summary = document.createElement('span');
    name.textContent = suite.name;
    state.textContent = statuses[suite.status] || suite.status;
    state.className = suite.status === 'PASS' ? 'pass' : suite.status === 'FAIL' ? 'fail' : 'pending';
    summary.textContent = suite.summary;
    item.append(name, state, summary);
    return item;
  }));
  details.hidden = !result.reportFile;
  details.open = false;
  details.querySelector('pre').textContent = '';
}

async function refresh(begin = false) {
  const sequence = ++refreshSequence;
  clearTimeout(timer);
  const id = select.value;
  if (!id) return;
  start.disabled = true;
  try {
    const result = await request('verify/' + id, begin ? 'POST' : 'GET');
    if (sequence !== refreshSequence) return;
    show(result);
    if (result.running) timer = setTimeout(() => void refresh(), 2500);
  } catch (error) {
    if (sequence !== refreshSequence) return;
    start.disabled = false;
    status.textContent = error.message;
  }
}

details.addEventListener('toggle', async () => {
  if (!details.open) return;
  const id = select.value;
  const output = details.querySelector('pre');
  output.textContent = '正在读取报告…';
  try {
    const data = await request('verify/' + id + '/report');
    if (id === select.value) output.textContent = JSON.stringify(data, null, 2);
  } catch (error) {
    if (id === select.value) output.textContent = error.message;
  }
});
select.addEventListener('change', () => {
  show({ status: 'idle', running: false });
  status.textContent = '正在读取验收状态…';
  void refresh();
});
start.addEventListener('click', () => void refresh(true));
request('verify-games').then(games => {
  select.replaceChildren(...games.map(game => new Option(game.title, game.id)));
  if (games.some(game => game.id === 'neon-rush')) select.value = 'neon-rush';
  select.disabled = games.length === 0;
  if (games.length) void refresh();
  else status.textContent = '工作台还没有已上架作品。';
}).catch(error => { status.textContent = error.message; });
