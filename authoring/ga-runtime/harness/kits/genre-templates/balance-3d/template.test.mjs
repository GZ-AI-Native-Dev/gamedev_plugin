import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { materializeTemplate, templates } from '../build.mjs';
import { loadEnv } from '../../../cli/lib/env.mjs';

async function scratch(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'ga-action-template-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('each template emits a first-look key for every shipped locale', async (t) => {
  const root = await scratch(t);
  for (const family of templates) {
    const dir = materializeTemplate(family, path.join(root, family));
    const manifest = JSON.parse(await readFile(path.join(dir, 'ga.json'), 'utf8'));
    for (const lang of manifest.i18n.locales) {
      for (const field of ['about', 'goal', 'firstAction', 'confirmed', 'nextAction']) {
        const list = manifest.firstlook?.[lang]?.[field];
        assert(list?.length >= 1 && list.length <= 8 && list.every((line) => line.trim().length >= 2),
          family + '/' + lang + '/' + field);
      }
    }
  }
});

test('balance variants share browser code and select sockets by moment', async (t) => {
  const root = await scratch(t);
  const built = ['default', 'theater'].map((theme) =>
    materializeTemplate('balance-3d', path.join(root, theme), { theme }));
  for (const file of ['runtime.js', 'scene.js', 'ga-kernel.js']) {
    const [base, variant] = await Promise.all(built.map((dir) => readFile(path.join(dir, 'game', file))));
    assert.deepEqual(base, variant, file);
  }
  for (const dir of built) {
    const env = await loadEnv(dir);
    try {
      const opening = { seed: 400111, split: 'heldout', difficulty: 2 };
      env.reset(opening);
      assert(env.leakCheck().pass);
      assert.equal(env.step({ action: 'socket-1' }).observation.good, 1);
      assert.equal(env.step({ action: 'socket-2' }).observation.good, 2);
      env.reset(opening);
      assert.equal(env.step({ action: 'socket-2' }).observation.good, 0);
    } finally {
      env.close();
    }
  }
});

test('each sorter includes its lower size boundaries and resolves late switches with the active gate', async (t) => {
  const root = await scratch(t);
  for (const theme of ['default', 'cider', 'mail', 'airport']) {
    const dir = materializeTemplate('conveyor-action', path.join(root, theme), { theme });
    const { cuts, settle } = JSON.parse(await readFile(path.join(dir, 'game/data/rules.json'), 'utf8'));
    const env = await loadEnv(dir);
    try {
      for (const [index, cut] of cuts.entries()) {
        let atBoundary;
        for (let seed = 400001; seed < 400101 && !atBoundary; seed++) {
          env.reset({ seed, split: 'heldout', difficulty: 2 });
          env.step({ action: 'bin-1' });
          if (env.step({ action: 'bin-2' }).observation.size === cut) atBoundary = env.snapshot();
        }
        assert(atBoundary);
        const bin = 'bin-' + (index + 2);
        env.restore(atBoundary);
        const ready = env.observe();
        assert(ready.warmup > 1);
        assert.equal(env.step({ action: 'wait' }).observation.remaining, ready.remaining);
        let view = env.step({ action: bin });
        assert.equal(view.observation.warmup, 0);
        while (view.observation.round === 2) view = env.step({ action: 'wait' });
        assert.equal(view.observation.good, 3);
        if (index === 1) {
          let onTime = env.restore(atBoundary);
          while (onTime.observation.remaining > settle) onTime = env.step({ action: 'wait' });
          onTime = env.step({ action: bin });
          while (onTime.observation.round === 2) onTime = env.step({ action: 'wait' });
          assert.equal(onTime.observation.good, 3, 'request on the last usable tick must arrive');

          env.restore(atBoundary);
          let slow = env.step({ action: 'wait' });
          while (slow.observation.remaining > 1) slow = env.step({ action: 'wait' });
          const command = slow.observation.command;
          const late = env.step({ action: bin }).observation;
          assert.equal(late.bad, 1);
          assert.equal(late.command, command, 'the previous apple cannot queue a command for the next one');
          assert.equal(late.settle, 0);
        }
      }
    } finally {
      env.close();
    }
  }
});

test('every theme shares one scene and ships its own recorded art', async (t) => {
  const root = await scratch(t);
  for (const [family, themes] of [['conveyor-action', ['default', 'cider', 'mail', 'airport']], ['balance-3d', ['default', 'theater']]]) {
    const built = themes.map((theme) => materializeTemplate(family, path.join(root, family + '-' + theme), { theme }));
    const scenes = await Promise.all(built.map((dir) => readFile(path.join(dir, 'game/scene.js'))));
    assert(scenes.every((scene) => scene.equals(scenes[0])), family + ' themes share scene.js');
    const domains = new Set();
    for (const dir of built) {
      const manifest = JSON.parse(await readFile(path.join(dir, 'ga.json'), 'utf8'));
      const ledger = JSON.parse(await readFile(path.join(dir, 'game/assets/manifest.json'), 'utf8'));
      const art = ledger.assets.filter((entry) => entry.path.startsWith('art/'));
      assert(art.some((entry) => entry.path === 'art/cast.webp' && entry.kind === 'sprite'), dir + ' cast');
      assert(art.every((entry) => entry.source.kind === 'generated' && entry.source.prompt && (entry.anchor || entry.derivedFrom)));
      assert.equal(manifest.art.line, 'gen');
      domains.add(manifest.domain);
    }
    assert.equal(domains.size, themes.length, family + ' themes cover distinct domains');
  }
});
