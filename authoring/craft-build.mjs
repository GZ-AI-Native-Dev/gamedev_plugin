import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { cli, selectedBackend } from './craft-provider.mjs';
import { promisify } from 'node:util';
import { publicUrl } from './public-url.mjs';

const command = promisify(execFile);
const productionGuide = readFileSync(new URL('./game-production.md', import.meta.url), 'utf8');
const active = new Map();
const idPattern = /^craft-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function projectPath(workspace, id) {
  if (!idPattern.test(id)) throw Error('Use the Craft Anything task ID returned in this chat.');
  return join(workspace, id);
}

async function projectInfo(project, signal) {
  if (!await stat(join(project, 'craft.json')).catch(() => null)) return null;
  const { stdout } = await command(cli, ['project-show', '--project', project, '--limit', '8'],
    { windowsHide: true, timeout: 8000, signal, maxBuffer: 1024 * 1024 });
  const data = JSON.parse(stdout);
  if (!data.result) throw Error(data.error?.message || 'Craft Anything did not return project status.');
  return data.result;
}

async function launch(project, args) {
  const backend = await selectedBackend();
  if (active.get(project)?.child) throw Error('This Craft Anything task is already running.');
  const child = spawn(cli, ['rebuild', ...args, ...backend, '--clean-room', '--json'], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const run = { child, pending: null, promptTail: '', errorTail: '' };
  active.set(project, run);
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8').on('data', chunk => {
    run.promptTail = (run.promptTail + chunk).slice(-9000);
    const match = /\n\? ([^\n]+)\n([\s\S]*?)(Your answer \(number or text\): |Allow\? \[y\]es \/ \[a\]lways for this project \/ \[n\]o: )\s*$/.exec(run.promptTail);
    if (match) {
      run.pending = { id: randomUUID(), title: match[1], detail: match[2].trim(),
        kind: match[3].startsWith('Allow?') ? 'approval' : 'question' };
      run.promptTail = '';
    }
  });
  child.stderr.setEncoding('utf8').on('data', chunk => {
    run.errorTail = (run.errorTail + chunk).slice(-1500);
  });
  child.once('close', code => {
    run.child = null;
    run.pending = null;
    run.exitCode = code;
    // Retain diagnostics briefly for a failure before Craft creates its project.
    const expiry = setTimeout(() => {
      if (active.get(project) === run) active.delete(project);
    }, 15 * 60 * 1000);
    expiry.unref();
  });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
}

export async function startBuild({ url, request }, workspace, signal) {
  const target = await publicUrl(url);
  signal?.throwIfAborted();
  const id = 'craft-' + randomUUID();
  const brief = [
    'Build an original playable browser game using only public behavior as reference.',
    'Use original visuals, levels, audio and code. Put index.html, style.css and game.js directly in the app working directory Craft Anything provides. Do not create a nested app directory.',
    'Use local dependencies only and classic JavaScript without module imports. Support start, pause and restart.',
    'Use relative local URLs such as ./game.js, ./style.css and ./assets/..., never root-relative URLs. The Workbench serves the game from a nested URL.',
    'Workbench acceptance uses real browser clicks. Mark the visible start, core input and restart controls with data-dsh-action="start", "primary" and "restart". Use one visible game root with data-dsh-game-state="ready" before play and "playing" in play. Restart must go back to ready so the game can be started again. On the root use data-dsh-progress for per-round input progress: reset to 0 on each round and change it only when the real core input is accepted (not on a timer). Keep the marked controls usable in the states tested.',
    productionGuide,
    'For requested 3D, mark the game root with data-dsh-renderer-required=webgl so the publisher measures WebGL drawing.',
    'User request: ' + request.slice(0, 3500),
  ].join('\n');
  await launch(projectPath(workspace, id), [target.href, brief, '--project-folder',
    projectPath(workspace, id), '--build-with', 'Plain HTML and CSS', '--rounds', '1']);
  return buildStatus(id, workspace, signal);
}

async function gameFolder(project) {
  const app = join(project, 'app');
  for (const folder of [app, join(app, 'app'), join(app, 'dist')]) {
    const files = await Promise.all(['index.html', 'style.css', 'game.js']
      .map(file => stat(join(folder, file)).catch(() => null)));
    if (files.every(file => file?.isFile())) return folder;
  }
}

function reportedQuestion(data, pending) {
  if (!pending) return null;
  const recorded = data?.questions?.find(question => question.title === pending.title);
  return recorded ? { ...pending, choices: recorded.choices } : pending;
}

export async function buildStatus(id, workspace, signal) {
  const project = projectPath(workspace, id);
  const run = active.get(project);
  const data = await projectInfo(project, signal);
  if (!data && !run) throw Error('Craft Anything task not found in this workspace.');
  const failed = run && !run.child && run.exitCode !== 0;
  const candidate = !run?.child && data ? await gameFolder(project) : undefined;
  const note = data?.note?.split(/<html/i)[0].trim().slice(0, 1000) ?? null;
  // DSH rejects nested undefined in tool results, so optional fields fall back to null.
  return {
    id, running: Boolean(run?.child), status: failed ? 'failed' : (data?.status || 'starting'),
    stage: data?.status_label ?? null, note, trajectory: data?.conversation?.items ?? [],
    checks: data?.checks ?? null, message: data?.last_reply ?? null,
    question: reportedQuestion(data, run?.pending),
    appFolder: (!failed && data?.status === 'ready' ? candidate : null) ?? null,
    draftFolder: (failed || data?.status === 'needs_you' ? candidate : null) ?? null,
    missingFiles: (data?.status === 'ready' && !candidate ? ['index.html', 'style.css', 'game.js'] : null) ?? null,
    failure: failed ? (note || run.errorTail) : null,
  };
}

export async function answerBuild({ id, questionId, answer }, workspace, signal) {
  const project = projectPath(workspace, id);
  const run = active.get(project);
  if (!run?.child || run.pending?.id !== questionId) throw Error('That question is no longer pending.');
  const line = answer.trim();
  if (!line || /[\r\n]/.test(line)) throw Error('Send a single line in reply to the current question.');
  if (run.pending.kind === 'approval' && !/^[yn]$/i.test(line)) {
    throw Error('For an approval use y or n after the user decides for this action.');
  }
  run.pending = null;
  await new Promise((resolve, reject) => {
    run.child.stdin.write(line + '\n', error => error ? reject(error) : resolve());
  });
  await delay(500, undefined, { signal });
  return buildStatus(id, workspace, signal);
}

export async function continueBuild({ id, message }, workspace, signal) {
  const project = projectPath(workspace, id);
  if (active.get(project)?.child) throw Error('The task is still running. Use status or answer its current question.');
  if (!await projectInfo(project, signal)) throw Error('Craft Anything task not found.');
  const instruction = 'User follow-up for this original browser game: ' + message.slice(0, 3500) + '\n' + productionGuide;
  await launch(project, ['-', instruction, '--continue-in', project, '--rounds', '1']);
  return buildStatus(id, workspace, signal);
}
export async function startProviderCheck(workspace) {
  if (!(await selectedBackend()).length) throw Error('请先保存构建后端。');
  const id = 'craft-' + randomUUID();
  const brief = 'Build a playable offline one-button timing game. Write index.html, style.css and game.js directly into the provided app directory. No dependencies. Keep it tiny.';
  await launch(projectPath(workspace, id), ['https://example.com', brief, '--project-folder', projectPath(workspace, id),
    '--build-with', 'Plain HTML and CSS', '--rounds', '0', '--unattended']);
  return buildStatus(id, workspace);
}
