import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const catalog = fileURLToPath(new URL('../neon-runner/created/', import.meta.url));
const cli = process.env.DSH_GAME_GA_CLI || fileURLToPath(new URL('./ga-runtime/harness/cli/ga.mjs', import.meta.url));
const node = process.env.DSH_GAME_NODE || (process.platform === 'win32'
  ? join(process.env.ProgramFiles || 'C:\Program Files', 'nodejs', 'node.exe') : 'node');
const storage = join(tmpdir(), 'dsh-game-anything-audits');
const jobs = new Map();
let busy = false;

export async function verificationGames() {
  return JSON.parse(await readFile(join(catalog, 'games.json'), 'utf8'));
}

async function catalogEntry(id) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(id)) throw Error('请选择已上架的游戏。');
  const item = (await verificationGames()).find(entry => entry.id === id);
  if (!item) throw Error('这个游戏不在工作台目录中。');
  return item;
}

export async function startVerification(id, { workspace, sourceDir } = {}) {
  if (busy) throw Error('已有一项完整验收正在运行。');
  busy = true;
  try {
    const entry = await catalogEntry(id);
    await mkdir(storage, { recursive: true });
    const root = await mkdtemp(join(storage, 'run-'));
    let pkg = join(root, 'package');
    const evidence = join(root, 'evidence');
    if (sourceDir) {
      const base = await realpath(workspace);
      pkg = await realpath(resolve(base, sourceDir));
      const child = relative(base, pkg);
      if (child === '..' || child.startsWith('..' + sep) || isAbsolute(child)) {
        throw Error('Game-Anything 工程必须位于当前 DSH 工作区内。');
      }
      const manifest = JSON.parse(await readFile(join(pkg, 'ga.json'), 'utf8'));
      if (manifest.id !== id) throw Error('工程 ga.json 的游戏 ID 和上架目录不一致。');
    } else {
      await mkdir(pkg);
      const game = join(pkg, 'game');
      await cp(join(catalog, id), game, { recursive: true, filter: path => !path.endsWith('.lock') });
      const html = await readFile(join(game, 'index.html'), 'utf8');
      const manifest = {
        id, title: entry.title, version: '1.0.0', entry: 'game/index.html',
        genre: id === 'neon-rush' ? 'three-lane runner' : 'browser game',
        knowledgeGoal: id === 'neon-rush'
          ? 'Read each rail obstacle and choose a lane change, jump, or slide to keep running.'
          : 'Read the on-screen objective and use the game controls to play a round.',
        style: { source: 'project' },
        platforms: ['desktop', 'phone'],
        orientation: 'any',
        ...(id === 'neon-rush' ? {
          notext: { endings: 'single' },
          inputWitness: {
            version: 2,
            cases: [{
              id: 'keyboard-lane-change',
              seed: 7,
              events: [
                { kind: 'click', target: '#playBtn' },
                { kind: 'key', key: 'ArrowLeft', when: { source: 'state', path: ['phase'], equals: 'playing' } },
              ],
              expect: { source: 'state', path: ['player', 'lane'], equals: 0 },
            }],
          },
        } : {}),
        ...(html.includes('data-dsh-renderer-required="webgl"')
          ? { engine: 'webgl', look: { dimension: '3d' } } : {}),
      };
      // Audit metadata describes the existing game. It does not add a simulated Game API or fabricate QA evidence.
      await writeFile(join(pkg, 'ga.json'), JSON.stringify(manifest, null, 2));
    }
    const reportFile = join(evidence, 'qa', 'verification.json');
    const log = join(root, 'run.log');
    const job = { id, title: entry.title, reportFile, log, running: true, stage: '启动验收', tail: '' };
    jobs.set(id, job);
    const child = spawn(node, [cli, 'verify', pkg, '--details', '--evidence-dir', evidence], {
      cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) =>
        /^(path|systemroot|windir|programfiles(?:\(x86\))?|userprofile|localappdata|appdata|tmp|temp|home|playwright_browsers_path)$/i.test(key))),
        GA_TRUST_STORE: join(root, 'policy-trust.json'),
        GA_CHROMIUM_CHANNEL: process.env.GA_CHROMIUM_CHANNEL || 'chrome' },
    });
    let stdout = '';
    const collect = chunk => {
      job.tail = (job.tail + chunk).slice(-7000);
      const stages = [...job.tail.matchAll(/^\[ga\] (.+)$/gm)];
      if (stages.length) job.stage = stages.at(-1)[1];
      stdout = (stdout + chunk).slice(-64000);
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);
    child.once('error', error => { job.error = error.message; });
    child.once('close', code => {
      job.exitCode = code;
      job.running = false;
      busy = false;
      void writeFile(log, stdout).catch(() => {});
      void readFile(reportFile).then(() => writeFile(join(storage, id + '.latest'), basename(root))).catch(() => {});
    });
    return { id, running: true, stage: job.stage };
  } catch (error) {
    busy = false;
    throw error;
  }
}

async function latestReportFile(id) {
  const job = jobs.get(id);
  if (job) return job.running ? null : job.reportFile;
  const previous = await readFile(join(storage, id + '.latest'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return /^run-[A-Za-z0-9]+$/.test(previous) ? join(storage, previous, 'evidence', 'qa', 'verification.json') : null;
}

export async function rawVerification(id) {
  await catalogEntry(id);
  const file = await latestReportFile(id);
  return file && readFile(file, 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

export async function verificationStatus(id) {
  await catalogEntry(id);
  const job = jobs.get(id);
  if (job?.running) return { id, running: true, stage: job.stage };
  const report = await rawVerification(id);
  if (!report) {
    if (!job) return { id, running: false, status: 'idle' };
    return { id, running: false, status: 'ERROR', error: job.error || job.tail.trim().slice(-1300) };
  }
  return {
    id, running: false, status: report.status, scope: report.scope, reportFile: await latestReportFile(id),
    suites: Object.entries(report.suites ?? {}).map(([name, result]) => ({
      name, status: result.status, summary: result.summary,
    })),
    infrastructureError: report.infrastructureError,
  };
}
