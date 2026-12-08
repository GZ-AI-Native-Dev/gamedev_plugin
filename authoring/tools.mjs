import { publishGame } from './publish-game.mjs';
import { workbenchBase } from './verify-published-game.mjs';
import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';

const localThree = new URL('./three-runtime/', import.meta.url);

function register(ctx, name, description, fields, execute, timeoutMs, optional = []) {
  ctx.tools.register({
    name, description, timeoutMs,
    parameters: {
      type: 'object', additionalProperties: false, required: Object.keys(fields).filter(key => !optional.includes(key)),
      properties: Object.fromEntries(Object.entries(fields).map(([field, help]) =>
        [field, { type: 'string', description: help }])),
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    },
    execute,
  });
}

export function registerAuthoringTools(ctx) {
  const legacy = () => import('./craft-build.mjs');
  register(ctx, 'game_workbench_prepare',
    'Create a game folder in the current chat workspace, with a local Three.js runtime for WebGL if requested.',
    { rendering: 'Use webgl for true 3D or 2d for a flat game.' },
    async ({ rendering }, exec) => {
      if (!exec.agent) throw Error('Open a DSH chat with a workspace first.');
      const workspace = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
      const sourceDir = await mkdtemp(join(workspace, 'game-'));
      if (rendering === 'webgl') {
        const assets = join(sourceDir, 'assets');
        await mkdir(assets);
        for (const file of ['three.min.js', 'three-license.txt']) {
          await cp(new URL(file, localThree), join(assets, file));
        }
      }
      return { sourceDir, ...(rendering === 'webgl' ? { runtime: './assets/three.min.js' } : {}) };
    }, 10000);
  register(ctx, 'game_workbench_observe',
    'Capture a public reference page and return its screenshot path, visible text and observation limits. Uses no language model.',
    { url: 'User-provided public reference URL.' },
    async ({ url }, exec) => {
      if (!exec.agent) throw Error('Open a DSH chat with a workspace first.');
      const workspace = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
      const { studyGame } = await import('./craft-bridge.mjs');
      return studyGame(url, workspace, exec.signal);
    }, 65000);
  const buildTool = (name, description, fields, run, optional = []) => register(ctx, name, description, fields,
    async (args, exec) => {
      if (!exec.agent) throw Error('Open a DSH chat with a workspace first.');
      const workspace = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
      return run(args, workspace, exec.signal);
    }, 20000, optional);

  buildTool('game_workbench_build',
    'Start the optional fixed MiniMax-M4 and xcoder split, only when the user explicitly requests that exact combination. For ordinary /make-game use the current chat model and game_workbench_observe instead.',
    { url: 'User-provided public reference URL.', request: 'User requirements for an original game.',
      title: 'Display title specified by the user, or a short original title.',
      rendering: 'Use webgl for a true 3D game, or 2d for a 2D game.',
      publication: 'Default is publish after verification. Use preview only if the user explicitly requests a draft.' },
    async (args, workspace) => (await import('./split-build.mjs')).startSplit(args, workspace),
    ['title', 'rendering', 'publication']);
  buildTool('game_workbench_status', 'Read the build stage, failure reason or the verified publication result.',
    { id: 'Task ID.' },
    async (args, workspace, signal) => args.id.startsWith('split-')
      ? (await import('./split-build.mjs')).splitStatus(args.id, workspace)
      : (await legacy()).buildStatus(args.id, workspace, signal));
  buildTool('game_workbench_answer', 'Forward the user’s explicit reply to a waiting legacy Craft Anything task.',
    { id: 'Task ID.', questionId: 'Current question ID.', answer: 'User’s one-line reply.' },
    async (args, workspace, signal) => (await legacy()).answerBuild(args, workspace, signal));
  buildTool('game_workbench_continue', 'Start a revision of this task. Updated builds pass the same browser verification before replacing the existing work.',
    { id: 'Task ID.', message: 'User’s requested change.' },
    async (args, workspace, signal) => args.id.startsWith('split-')
      ? (await import('./split-build.mjs')).continueSplit(args, workspace)
      : (await legacy()).continueBuild(args, workspace, signal));

  register(ctx, 'game_workbench_verify',
    'Start upstream Game-Anything ga verify on a published game. This is an independent audit and can take several minutes.',
    { id: 'Published game ID listed in the Workbench.',
      sourceDir: 'Optional Game-Anything package in this chat workspace, with the same ga.json ID. Omit to audit the published copy.' },
    async ({ id, sourceDir }, exec) => {
      const verifier = await import('./full-verification.mjs');
      if (!sourceDir) return verifier.startVerification(id);
      if (!exec.agent) throw Error('Open a DSH chat with a workspace first.');
      const workspace = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
      return verifier.startVerification(id, { workspace, sourceDir });
    }, 30000, ['sourceDir']);
  register(ctx, 'game_workbench_verify_status',
    'Read the full Game-Anything audit stage or its PASS, FAIL, NOT_RUN and NOT_APPLICABLE results.',
    { id: 'Published game ID.' },
    async ({ id }) => (await import('./full-verification.mjs')).verificationStatus(id), 10000);

  register(ctx, 'game_workbench_publish',
    'Play-test the final Workbench URL and publish an original HTML/CSS/JavaScript game from the current session workspace. Publish for /make-game unless the user explicitly requests preview only.',
    { id: 'A unique lowercase game ID.', title: 'The display title.',
      sourceDir: 'The game folder in the current workspace, containing index.html, style.css and game.js.',
      rendering: 'Pass webgl when the user specifically requested true 3D.' },
    async ({ id, title, sourceDir, rendering }, exec) => {
      if (!exec.agent) throw Error('Publish from a DSH chat with a workspace.');
      const workspace = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
      const result = await publishGame({ id, title, sourceDir, workspace, signal: exec.signal, requireWebGL: rendering === 'webgl' });
      const { url } = result;
      const signal = AbortSignal.timeout(3000);
      try {
        const [catalog, game] = await Promise.all([
          fetch(new URL('games.json', workbenchBase), { signal }), fetch(url, { method: 'HEAD', signal }),
        ]);
        const entries = catalog.ok ? await catalog.json() : [];
        return { ...result, url, available: game.ok && entries.some(entry => entry.id === id) };
      } catch {
        return { ...result, url, available: false };
      }
    }, 65000, ['rendering']);
}
