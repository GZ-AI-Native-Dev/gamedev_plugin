const form = document.querySelector('#settings');
const message = document.querySelector('#message');
const progress = document.querySelector('#progress');
const connection = document.querySelector('#connection-result');
const backendStatus = document.querySelector('#backend-status');
const actions = Array.from(form.querySelectorAll('button'));
let pending = false;
let polling = false;

async function request(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, { method,
    headers: { 'X-DSH-Game-Settings': '1', 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

function showSettings(result) {
  backendStatus.dataset.configured = String(result.configured);
  backendStatus.textContent = result.configured ? result.model : '未配置自定义后端';
  form.elements.baseUrl.value = result.baseUrl ?? '';
  form.elements.model.value = result.model ?? '';
  form.elements.key.value = '';
  document.querySelector('#key-hint').textContent = result.hasKey
    ? '已保存凭据。使用同一接口地址时可留空。' : '本机无鉴权接口可留空。';
}

async function action(output, label, run) {
  if (pending) return;
  pending = true;
  actions.forEach(button => { button.disabled = true; });
  output.dataset.tone = '';
  output.textContent = label;
  try {
    await run();
    output.dataset.tone = 'success';
  } catch (error) {
    output.textContent = error.message;
    output.dataset.tone = 'error';
  }
  finally {
    pending = false;
    actions.forEach(button => { button.disabled = false; });
  }
}

async function watchBuild(result) {
  if (polling) return;
  polling = true;
  progress.dataset.tone = '';
  try {
    while (result.running) {
      progress.textContent = '构建测试进行中' + (result.stage ? ' · ' + result.stage : '');
      await new Promise(resolve => setTimeout(resolve, 3000));
      result = await request('build');
    }
    if (result.status !== 'idle') {
      progress.dataset.tone = result.validGame ? 'success' : 'error';
      progress.textContent = result.validGame ? '构建测试通过，已生成最小游戏。'
        : (result.generatedDraft ? '已生成游戏文件，后续校验未通过。' : '构建测试未通过。')
          + (result.note || '没有收到可发布的游戏文件。');
    }
  } catch (error) {
    progress.dataset.tone = 'error';
    progress.textContent = error.message;
  } finally {
    polling = false;
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  void action(message, '正在保存…', async () => {
    showSettings(await request('save', 'POST', Object.fromEntries(new FormData(form))));
    message.textContent = '已保存。新任务将使用此构建后端。';
  });
});
document.querySelector('#connection').addEventListener('click', () => {
  void action(connection, '正在测试已保存的配置…', async () => {
    const result = await request('test', 'POST');
    connection.textContent = '连接成功 · ' + result.model + ' · ' + result.latencyMs + ' ms';
  });
});
document.querySelector('#build').addEventListener('click', () => {
  void action(progress, '正在用已保存的后端启动测试…', async () => {
    const result = await request('build', 'POST');
    progress.textContent = '测试构建已提交。';
    void watchBuild(result);
  });
});
void action(message, '正在读取设置…', async () => {
  showSettings(await request('settings'));
  message.textContent = '';
  void watchBuild(await request('build'));
});
