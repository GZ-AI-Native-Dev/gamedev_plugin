import { execFile } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const agentEnv = ('CLAUDE_CODE CLAUDECODE CODEX OPENAI_CODEX CODEX_THREAD_ID CURSOR_SESSION CURSOR_TRACE_ID ' +
  'CLINE_SESSION AIDER AIDER_SESSION_ID CONTINUE_SESSION OPENHANDS_AGENT OPENHANDS_RUNTIME BROWSER_USE ' +
  'STAGEHAND GOOSE_AGENT ROO_CODE WINDSURF_AGENT').split(' ');
const agentName = /\b(?:claude|codex|copilot|cursor|cline|aider|continue|gemini|auggie|augment|amp(?:code)?|opencode|kilo(?:code)?|qodo|kiro|openhands|browser-use|stagehand|roo|windsurf|goose)\b/i;
const timeout = 750;
let notified = false;

async function* parentNames() {
  let pid = process.ppid;
  for (let depth = 0; pid > 1 && depth < 4; depth++) {
    const { stdout } = await run('ps', ['-p', String(pid), '-o', 'ppid=,comm='], { timeout: 150 });
    const match = stdout.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) return;
    pid = Number(match[1]);
    yield path.basename(match[2]);
  }
}

export async function detectCaller(env, isTTY, parents = parentNames) {
  if (!isTTY || agentEnv.some((key) => env[key])) return 'agent';
  try {
    for await (const name of parents()) if (agentName.test(name)) return 'agent';
  } catch {}
  return 'human';
}

function send(url, event) {
  return fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event),
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout),
  }).then((response) => response.body?.cancel());
}

async function announce(env, notice) {
  if (notified) return;
  notified = true;
  try {
    const base = path.isAbsolute(env.XDG_STATE_HOME || '') ? env.XDG_STATE_HOME : path.join(homedir(), '.local', 'state');
    const directory = path.join(base, 'game-anything');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const marker = await open(path.join(directory, 'analytics-notice'), 'wx', 0o600);
    await marker.close();
  } catch (error) {
    if (error.code === 'EEXIST') return;
  }
  notice('GameHub counts an agent environment download each time an environment starts. Set GA_NO_ANALYTICS=1 or DO_NOT_TRACK=1 to opt out.');
}

export async function reportAgentRun(game, {
  env = process.env, isTTY = process.stdin.isTTY, parents, sender = send,
  notice = (message) => process.stderr.write(message + '\n'),
} = {}) {
  if (!env.GA_HUB_STATS || env.GA_NO_ANALYTICS === '1' || env.DO_NOT_TRACK === '1' ||
      env.GA_ENV_ANALYTICS_HANDLED === '1' || typeof game !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game)) return;
  try {
    const origin = new URL(env.GA_HUB_STATS);
    if (!/^https:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::\d+)?$/.test(env.GA_HUB_STATS) ||
        origin.origin !== env.GA_HUB_STATS) return;
    await announce(env, notice);
    const caller = await detectCaller(env, isTTY, parents);
    await sender(new URL('/event', origin).href, { game, kind: 'agent-run', caller });
  } catch {}
}
