import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { publicUrl } from './public-url.mjs';

const cli = process.env.DSH_GAME_CRAFT_CLI || fileURLToPath(
  new URL('./craft-runtime/craft-anything-cli.exe', import.meta.url));

export async function studyGame(input, workspace, signal) {
  const url = await publicUrl(input);
  const output_directory = join(workspace, '.game-study-' + randomUUID());
  const client = new Client({ name: 'dsh-game-workbench', version: '1' });
  const transport = new StdioClientTransport({
    command: cli,
    cwd: workspace,
    args: ['mcp', '--all-tools', '--restricted', '--allow-web', '--allow-capture',
      '--clean-room', '--allow-run'],
    stderr: 'ignore',
  });
  const invoke = async (name, args, closing = false) => {
    const response = await client.callTool({ name, arguments: args }, undefined,
      { timeout: closing ? 3000 : 27000, signal: closing ? undefined : signal });
    const payload = response.structuredContent ?? JSON.parse(response.content[0].text);
    if (response.isError || payload.error) {
      throw new Error(payload.error?.message ?? 'Craft Anything ' + name + ' failed.');
    }
    return payload;
  };

  let connected = false;
  let captured = false;
  try {
    await client.connect(transport, { timeout: 6000, signal });
    connected = true;
    const opened = await invoke('web_site_open', {
      url: url.href, width: 1280, height: 800, settle_ms: 4000, timeout_secs: 20,
    });
    const finalUrl = await publicUrl(opened.result.url);
    const evidence = await invoke('web_site_capture', {
      output_directory, include_html: false, widths: [1280], max_height: 2500,
      timeout_secs: 20,
    });
    const capture = JSON.parse(await readFile(join(output_directory, 'capture.json'), 'utf8'));
    const screenshot = join(output_directory, 'screenshot-1280.png');
    captured = true;
    return {
      backend: 'Craft Anything', finalUrl: finalUrl.href, title: capture.title,
      evidenceId: evidence.id, screenshot,
      visibleText: typeof capture.text === 'string' ? capture.text.slice(0, 7500) : '',
      scope: 'One visible page state. No keyboard, click, or controller input was tested.',
      limitations: evidence.limitations?.map(item => item.message) ?? [],
    };
  } finally {
    if (connected) await invoke('web_site_close', {}, true).catch(() => {});
    await client.close().catch(() => {});
    if (!captured) await rm(output_directory, { recursive: true, force: true }).catch(() => {});
  }
}
