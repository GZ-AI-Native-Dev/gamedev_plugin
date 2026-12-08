// Key art job: a prompt built from the game's own pitch and look plus an in-game screenshot, handed to an
// image tool only when the person runs ga pack --keyart. The art must carry no text; the title is set in code.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { RATIOS, readKeyart } from './pack-cover.mjs';
import { UsageError } from './runtime.mjs';

const pct = (v) => `${Math.round(v * 100)}%`;

export function keyartPrompt({ job, titles, manifest, cover, stylePack, boxes }) {
  const look = manifest.look ?? {};
  const lookLines = ['identity', 'style', 'stylisation', 'palette', 'camera', 'conceit', 'dimension']
    .filter((key) => look[key]).map((key) => `- ${key}: ${Array.isArray(look[key]) ? look[key].join(', ') : look[key]}`);
  const pitch = cover.keyart?.pitch ?? manifest.tagline ?? manifest.knowledgeGoal ?? manifest.learningGoal;
  const scene = cover.keyart?.scene;
  const band = (ratio) => {
    const [, , , y1] = boxes[ratio];
    return `keep the top ${pct(y1)} calm and low-detail (the title is set there later in code)`;
  };
  return `Make store key art for an original browser game called "${titles.en}" (${titles['zh-CN']}).
${pitch ? `What the player does: ${pitch}\n` : ''}${manifest.genre ? `Genre: ${manifest.genre}\n` : ''}${lookLines.length ? `The game's look:\n${lookLines.join('\n')}\n` : ''}${stylePack ? `Style pack: ${stylePack.name.en} — ${stylePack.description.en}\n` : ''}
The attached screenshot is the in-game look. The key art must look like the SAME game, but as polished, dramatic
store art at gallery-thumbnail quality: full depth, cohesive lighting, the core action caught mid-moment.
${scene ? `Scene: ${scene}\n` : 'Scene: the single most exciting moment of play, with the player character acting and the world reacting.\n'}
Rules:
- NO text, letters, digits, logos, signs, watermarks or interface anywhere in the image. The title is added later in code.
- Original characters and props only; no famous characters, brands or real logos.
- 16:9: ${band('16x9')}; keep faces out of the bottom 12%.
- 3:4: compose for the tall canvas (do not crop the 16:9 one); ${band('3x4')}; keep faces out of the bottom 12%.

Produce two images:
1. 16:9 landscape, at least ${RATIOS['16x9'].min.join('×')} → save as ${path.join(job, 'keyart-16x9.png')}
2. 3:4 portrait, at least ${RATIOS['3x4'].min.join('×')} → save as ${path.join(job, 'keyart-3x4.png')}
Then write ${path.join(job, 'provenance.json')} with the exact prompts, the tool name, output paths, pixel sizes and the
sha256 of each file. Reply with the two paths, or "STOP: <reason>" if image generation is not available.
`;
}

const HEADER = 'You are only an image generator. Use your built-in image generation tool. Do not edit any file except the outputs named below and provenance.json.';

export async function writeKeyartJob({ store, prompt, reference }) {
  const job = path.join(store, 'keyart-job');
  await mkdir(job, { recursive: true });
  const full = `${HEADER}\n\n${prompt}`;
  await writeFile(path.join(job, 'prompt.md'), full);
  await writeFile(path.join(job, 'ref-ingame.png'), reference);
  return { job, prompt: full };
}

function hostCommand(job, prompt) {
  const own = process.env.GA_IMAGE_COMMAND?.trim();
  if (own) return { bin: '/bin/sh', args: ['-c', `${own} "$1"`, 'ga-image', prompt], host: 'command' };
  const extra = process.env.GA_CODEX_ARGS?.trim() ? process.env.GA_CODEX_ARGS.trim().split(/\s+/) : [];
  return { bin: 'codex', host: 'codex',
    args: ['exec', '-C', job, '--skip-git-repo-check', '-i', path.join(job, 'ref-ingame.png'), '-o', path.join(job, 'last.md'), ...extra, '--', prompt] };
}

/** Run the image job, then validate and copy the two key art files into store/. */
export async function runKeyartJob({ store, job, prompt, progress }) {
  const { bin, args, host } = hostCommand(job, prompt);
  progress?.(`pack: drawing key art with ${host} (this can take several minutes)`);
  const log = [];
  const code = await new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: job, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GA_IMAGE_JOB: job } });
    child.stdout.on('data', (d) => log.push(d));
    child.stderr.on('data', (d) => log.push(d));
    child.on('error', (error) => reject(error.code === 'ENOENT' ? new UsageError(`${bin} is not installed; set GA_IMAGE_COMMAND to your image tool`) : error));
    child.on('close', resolve);
  });
  await writeFile(path.join(job, 'gen.log'), Buffer.concat(log));
  if (code !== 0) throw new UsageError(`the image tool exited with ${code}; see ${path.join(job, 'gen.log')}`);
  const made = {};
  for (const ratio of Object.keys(RATIOS)) {
    const from = path.join(job, `keyart-${ratio}.png`);
    const art = await readKeyart(from, ratio).catch((error) => {
      throw new UsageError(`the image tool did not leave a usable keyart-${ratio}.png: ${error.message}`);
    });
    await copyFile(from, path.join(store, `keyart-${ratio}.png`));
    made[ratio] = { file: `store/keyart-${ratio}.png`, width: art.width, height: art.height, sha256: art.sha256 };
  }
  return { host, prompt: 'store/keyart-job/prompt.md', promptSha256: createHash('sha256').update(prompt).digest('hex'),
    provenance: await readFile(path.join(job, 'provenance.json'), 'utf8').then(() => 'store/keyart-job/provenance.json', () => null), images: made };
}
