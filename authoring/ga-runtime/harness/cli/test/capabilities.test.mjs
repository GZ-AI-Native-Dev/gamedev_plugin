import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectCapabilities } from '../lib/capabilities.mjs';

const gib = 1024 ** 3;
const found = { available: true, version: '5.2.4', command: 'blender' };
const missing = { available: false, version: null };
const browser = { available: true, version: '159', webgl2: true, renderer: 'SwiftShader' };
const probes = {
  async tool(candidates) {
    if (candidates.includes('blender')) return found;
    if (candidates.some((candidate) => candidate.endsWith('my-image-tool'))) return { available: true, version: '1.0', command: candidates[0] };
    return missing;
  },
  async browser() { return browser; },
  async fetch(url) {
    if (url.includes('ambientcg')) throw new Error('offline');
    return { ok: url.includes('kenney') };
  },
  async statfs() { return { bsize: 4096, bavail: 10 * gib / 4096 }; },
  async gpu() { return ['example GPU']; },
  engines() {
    return { godot: { supported: true, templates: true, version: '4.7.2' },
      unity: { editor: { supported: true, webgl: true, version: '6000.1.0f1' }, license: 'cached named user license' } };
  },
};

test('capability report keeps credentials private and distinguishes detected tools from verified export', async () => {
  const env = { OPENAI_API_KEY: 'avoid-exposing-test-key', GA_IMAGE_GEN: '/local/my-image-tool' };
  const report = await detectCapabilities({ platform: 'darwin', env, probes });
  assert.deepEqual(report.tools.blender, found);
  assert.equal(report.tools.ffmpeg.available, false);
  assert.equal(report.tools.godot.available, true);
  assert.equal(report.tools.unity.available, false);
  assert.match(report.tools.unity.activation, /unverified/);
  assert.equal(report.tools.image.keyConfigured, true);
  assert.deepEqual(report.tools.image.localTool, { version:'1.0', command:'/local/my-image-tool' });
  assert.equal(report.tools.image.available, false);
  assert.ok(!JSON.stringify(report).includes(env.OPENAI_API_KEY));
  assert.equal(report.host.gpuClass, 'software');
  assert.equal(report.host.diskGiB, 10);
  assert.deepEqual(report.assets, { kenney: true, 'poly-haven': false, opentextures: false });
});

test('trusted host verification enables only the specific provider and export it covers', async () => {
  const report = await detectCapabilities({ env: {}, verified: { image: true, unityWebExport: true }, probes });
  assert.equal(report.tools.image.available, true);
  assert.equal(report.tools.video.available, false);
  assert.equal(report.tools.mesh.available, false);
  assert.equal(report.tools.unity.available, true);
});
