import { execFile } from 'node:child_process';
import { statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { engineInventory } from './doctor-engines.mjs';

const run = promisify(execFile);
const gib = 1024 ** 3;
const assetSources = {
  kenney: 'https://kenney.nl/assets',
  'poly-haven': 'https://polyhaven.com/license',
  opentextures: 'https://ambientcg.com/',
};
const mediaKeys = {
  image: ['OPENAI_API_KEY', 'REPLICATE_API_TOKEN', 'FAL_KEY'],
  video: ['RUNWAYML_API_SECRET', 'OPENAI_API_KEY', 'REPLICATE_API_TOKEN', 'FAL_KEY'],
  mesh: ['MESHY_API_KEY', 'TRIPO_API_KEY', 'REPLICATE_API_TOKEN', 'FAL_KEY'],
};

async function command(bin, args, { cwd, env, timeout = 4000 }) {
  try {
    const { stdout, stderr } = await run(bin, args, {
      cwd, env, timeout, maxBuffer: 1024 * 1024, windowsHide: true,
    });
    return stdout + stderr;
  } catch {
    return '';
  }
}

async function versionedTool(candidates, args, pattern, options) {
  for (const candidate of new Set(candidates.filter(Boolean))) {
    const version = (await command(candidate, args, options)).match(pattern)?.[1];
    if (version) return { available: true, version, command: candidate };
  }
  return { available: false, version: null };
}

async function browserProbe(env) {
  let browser;
  try {
    const { chromium } = await import('playwright');
    const channel = env.GA_CHROMIUM_CHANNEL;
    browser = await chromium.launch({ headless: true, timeout: 8000, ...(channel && { channel }) });
    const page = await browser.newPage();
    await page.setContent('<canvas width="16" height="16"></canvas>');
    const gl = await page.evaluate(() => {
      const context = document.querySelector('canvas').getContext('webgl2');
      if (!context) return { webgl2: false, renderer: null };
      const ext = context.getExtension('WEBGL_debug_renderer_info');
      return {
        webgl2: true,
        renderer: ext ? context.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      };
    });
    const h264Mp4 = await page.evaluate(() => globalThis.MediaRecorder?.isTypeSupported('video/mp4;codecs=avc1') === true);
    await page.screenshot({ timeout: 6000 });
    return { available: true, version: browser.version(), h264Mp4, ...gl };
  } catch {
    return { available: false, version: null, webgl2: false, renderer: null };
  } finally {
    await browser?.close().catch(() => {});
  }
}

async function sourceAccess(check) {
  return Object.fromEntries(await Promise.all(Object.entries(assetSources).map(async ([name, url]) => {
    try {
      const response = await check(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(4500) });
      return [name, response.ok];
    } catch {
      return [name, false];
    }
  })));
}

async function hostGPU(platform, options) {
  if (platform === 'darwin') {
    const raw = await command('system_profiler', ['SPDisplaysDataType', '-json'], options);
    if (!raw) return [];
    try {
      return JSON.parse(raw).SPDisplaysDataType.map(({ sppci_model: model }) => model).filter(Boolean);
    } catch {
      return [];
    }
  }
  const nvidia = await command('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], options);
  if (nvidia.trim()) return nvidia.trim().split(/\r?\n/);
  if (platform === 'linux') {
    const pci = await command('lspci', [], options);
    return pci.split('\n').filter((line) => /VGA compatible controller|3D controller|Display controller/i.test(line));
  }
  if (platform === 'win32') {
    const cards = await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '(Get-CimInstance Win32_VideoController).Name'], options);
    return cards.trim().split(/\r?\n/).filter(Boolean);
  }
  return [];
}

function generationCapability(kind, env, verified, localTool) {
  const keyConfigured = mediaKeys[kind].some((key) => !!env[key]?.trim());
  // Presence is diagnostic. Only an explicit host-verified adapter can plan a paid path.
  return {
    available: verified === true,
    keyConfigured,
    status: verified === true ? 'host verified' : keyConfigured || localTool
      ? 'local tool or credential present; provider unverified' : 'no verified provider',
    localTool,
  };
}

/**
 * Inspect local tools without activating licences or calling generation APIs.
 * A trusted host may attest a recent working provider or the component-editor engine WebGL export.
 */
export async function detectCapabilities({
  cwd = process.cwd(), env = process.env, home = os.homedir(), platform = process.platform,
  verified = {}, probes = {},
} = {}) {
  const options = { cwd, env };
  const configured = (name) => env[name]?.trim() ? path.resolve(cwd, env[name].trim()) : null;
  const blenderApp = (dir) => path.join(dir, 'Blender.app', 'Contents', 'MacOS', 'Blender');
  const blenderCandidates = [configured('GA_BLENDER'), 'blender',
    ...(platform === 'darwin' ? [blenderApp(path.join(home, 'Applications')), blenderApp('/Applications')] : [])].filter(Boolean);
  const engines = (probes.engines ?? engineInventory)({ ...options, home, platform });
  const tool = probes.tool ?? versionedTool;
  const [blender, ffmpeg, browser, assets, disk, graphics, localMedia] = await Promise.all([
    tool(blenderCandidates, ['--version'], /\bBlender\s+(\d+\.\d+(?:\.\d+)?)/, options),
    tool([configured('GA_ASSET_FFMPEG'), configured('GA_FFMPEG'), 'ffmpeg'].filter(Boolean),
      ['-version'], /\bffmpeg version\s+(\S+)/, options),
    (probes.browser ?? browserProbe)(env),
    sourceAccess(probes.fetch ?? globalThis.fetch),
    (probes.statfs ?? statfs)(cwd).catch(() => null),
    (probes.gpu ?? hostGPU)(platform, options),
    Promise.all(Object.keys(mediaKeys).map(async (kind) => {
      const command = configured(`GA_${kind.toUpperCase()}_GEN`);
      const candidates = command ? [command] : kind === 'image' ? ['comfy'] : [];
      const report = await tool(candidates, ['--version'], /\b(\d+(?:\.\d+){1,3})\b/, options);
      return [kind, report.available ? { version: report.version, command: report.command } : null];
    })).then(Object.fromEntries),
  ]);
  const cpu = os.availableParallelism();
  const ramGiB = Math.round(os.totalmem() / gib * 10) / 10;
  const diskGiB = disk ? Math.floor(Number(disk.bavail) * Number(disk.bsize) / gib) : null;
  const gpuClass = browser.renderer && /llvmpipe|swiftshader|software/i.test(browser.renderer)
    ? 'software' : browser.renderer ? 'hardware' : 'unknown';
  const unity = engines.unity.editor;
  return {
    measuredAt: new Date().toISOString(),
    host: { platform, arch: os.arch(), cpu, cpuClass: cpu >= 8 ? '8+ threads' : cpu >= 4 ? '4–7 threads' : '1–3 threads',
      ramGiB, diskGiB, gpuClass, graphics },
    tools: {
      node: { available: Number(process.versions.node.split('.')[0]) >= 20, version: process.versions.node },
      blender, ffmpeg, browser,
      godot: { available: !!(engines.godot?.supported && engines.godot.templates),
        version: engines.godot?.version ?? null, webTemplates: !!engines.godot?.templates, license: 'MIT, no activation required' },
      unity: { available: !!(unity?.supported && unity.webgl && verified.unityWebExport === true),
        version: unity?.version ?? null, webgl: unity?.webgl ?? false, license: engines.unity.license,
        activation: verified.unityWebExport === true ? 'working WebGL export attested by host' : 'active entitlement unverified' },
      image: generationCapability('image', env, verified.image, localMedia.image),
      video: generationCapability('video', env, verified.video, localMedia.video),
      mesh: generationCapability('mesh', env, verified.mesh, localMedia.mesh),
    },
    assets,
  };
}
