import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const cli = process.env.DSH_GAME_CRAFT_CLI || fileURLToPath(
  new URL('./craft-runtime/craft-anything-cli.exe', import.meta.url));
const name = 'DSH Game Workbench';
let saving = false;

function ai(args, key) {
  return new Promise((resolve, reject) => {
    const child = spawn(cli, ['ai', ...args], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const timeout = setTimeout(() => child.kill(), 25000);
    let output = '';
    child.stdout.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      if (output.length > 128000) child.kill();
    });
    child.stdin.on('error', () => {});
    child.stdin.end(key ? key + '\n' : undefined);
    child.on('error', reject);
    child.on('close', code => {
      clearTimeout(timeout);
      let data;
      try { data = JSON.parse(output); } catch {}
      if (code || !data || data.error) {
        const status = /\b(400|401|403|404|429|500|502|503)\b/.exec(output)?.[1];
        reject(Error(status ? 'Craft Anything 请求失败（HTTP ' + status + '）。'
          : 'Craft Anything 未完成此操作，请检查接口地址、模型名称和凭据。'));
      } else resolve(data);
    });
  });
}

export async function providerSettings() {
  const backends = await ai(['list']);
  const backend = backends.find(item => item.name === name && item.enabled);
  return backend ? {
    configured: true, baseUrl: backend.base_url, model: backend.model, hasKey: backend.key_stored,
  } : { configured: false };
}

export async function selectedBackend() {
  return (await providerSettings()).configured ? ['--backend', name] : [];
}

export async function saveProvider({ baseUrl, model, key = '' }) {
  if (saving) throw Error('配置正在保存，请稍后再试。');
  saving = true;
  try {
    if ([baseUrl, model, key].some(value => typeof value !== 'string' || /[\r\n]/.test(value))) {
      throw Error('请填写有效的接口地址、模型名称和 API Key。');
    }
    key = key.trim();
    let url;
    try { url = new URL(baseUrl.trim()); } catch { throw Error('请输入完整的接口地址。'); }
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
      || url.username || url.password || url.search || url.hash) {
      throw Error('请填写 HTTPS 接口地址。仅本机接口支持 HTTP。');
    }
    const endpoint = url.href.replace(/\/$/, '');
    const modelName = model.trim();
    if (!modelName || modelName.length > 150 || key.length > 4096) throw Error('请输入有效的模型名称或 API Key。');
    const before = await providerSettings();
    if (!key && !local && !(before.hasKey && before.baseUrl === endpoint)) {
      throw Error('请为此接口填写 API Key。');
    }
    if (!key && local && before.hasKey && before.baseUrl !== endpoint) {
      await ai(['key', name, '--forget']);
    }
    const args = ['add', '--kind', 'openai_compatible', '--base-url', endpoint, '--model', modelName];
    if (key) args.push('--key-stdin');
    await ai([...args, name], key);
    return providerSettings();
  } finally {
    saving = false;
  }
}

export async function testProvider() {
  if (!(await providerSettings()).configured) throw Error('请先保存后端配置。');
  const data = await ai(['test', name]);
  return { model: data.model, latencyMs: data.latency_ms };
}
