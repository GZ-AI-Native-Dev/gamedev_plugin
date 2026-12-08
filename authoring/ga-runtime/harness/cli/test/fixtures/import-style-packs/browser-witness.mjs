import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

export function edit(file, search, replacement) {
  const code = readFileSync(file, 'utf8');
  assert.ok(code.includes(search), search);
  writeFileSync(file, code.replace(search, replacement));
}

export function installSkaterClips(pkg) {
  const scene = pkg.path('game', 'scene.mjs');
  edit(pkg.path('_shared', 'sample.mjs'), '      elapsed +=',
    '      if (!window.importActionProbe?.holdTime) elapsed +=');
  edit(scene, 'const { box, ellipse, group, mesh, sphere } = w;', `const { box, ellipse, group, mesh, sphere } = w;
    const { gltf } = window.importedModels['rider.glb'];
    const mixer = new THREE.AnimationMixer(gltf.scene);
    const roll = mixer.clipAction(gltf.animations.find((clip) => clip.name === 'roll')).play();
    const jumpPose = mixer.clipAction(gltf.animations.find((clip) => clip.name === 'grab-board')).setLoop(THREE.LoopOnce, 1);
    jumpPose.clampWhenFinished = true;`);
  edit(scene, 'let chain = 0;', `let chain = 0;
    window.importActionProbe = {
      prop: board, THREE, holdTime: false,
      get canAct() {
        const phase = (api.time - start) % 2.8;
        return api.time - jumped >= .64 && phase >= 1.05 && phase <= 1.5;
      },
    };`);
  edit(scene, 'jumped = api.time;', 'jumped = api.time;\n      roll.stop();\n      jumpPose.reset().play();');
  edit(scene, 'const age = t-jumped;', `const age = t-jumped;
      if (!still) {
        if (age >= .67 && !roll.isRunning()) { jumpPose.stop(); roll.reset().play(); }
        mixer.setTime(age < .67 ? age : phase);
      }`);
}

export function installOrchardProbe(pkg) {
  const scene = pkg.path('game', 'scene.mjs');
  edit(scene, 'let last = -3;', `let last = -3;
    window.importActionProbe = { prop: lantern, THREE, get canAct() { return api.time - last >= .52; } };`);
}

export async function playSamples(browser, root, { spec, pkg, model, sound }) {
  const screenshot = (label) => pkg.path('qa', `${label}.png`);
  for (const [device, viewport] of Object.entries({ desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } })) {
    for (const locale of ['en', 'zh-CN']) {
      const context = await browser.newContext({ viewport });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await Promise.all([
          page.waitForResponse((res) => res.url().endsWith(`/assets/${model.path}`) && res.ok()),
          page.goto(`${root}/${spec.id}/game/${locale}.html`, { waitUntil: 'domcontentloaded' }),
        ]);
        try { await page.waitForSelector('body[data-ready=true]'); } catch (error) {
          throw new Error(`${spec.id} ${locale} ${device} did not render: ${errors.join(' | ') || error.message}`, { cause: error });
        }
        await page.screenshot({ path: screenshot(`start-${device}-${locale}`) });
        assert.equal(await page.locator('html').getAttribute('lang'), locale);
        assert.equal(await page.evaluate(() => window.innerWidth), viewport.width);
        const runtime = await page.evaluate((file) => {
          const { gltf, markers, report } = window.importedModels[file];
          const marker = Object.values(markers).find((node) => node.userData.gaAsset.type === 'attachment');
          const point = gltf.scene.position.clone();
          const probe = window.importActionProbe;
          const attached = probe?.prop.clone() ?? marker.clone(false);
          attached.position.set(0, 0, 0);
          attached.quaternion.identity();
          attached.scale.setScalar(1);
          marker.add(attached);
          const contact = attached.getWorldPosition(point).distanceTo(marker.getWorldPosition(point.clone()));
          const attachedMesh = probe && !new probe.THREE.Box3().setFromObject(attached).isEmpty();
          attached.removeFromParent();
          const collider = Object.values(markers).find((node) => node.userData.gaAsset.type === 'collider');
          const animated = gltf.animations.some(({ name }) => name === 'roll');
          let textured = false;
          gltf.scene.traverse((node) => { if (node.material?.map?.image?.width > 0) textured = true; });
          return { contact, attachedMesh, animated, textured, clips: gltf.animations.length, joints: report.skins.length,
            collider: collider.userData.gaAsset.shape,
            markers: Object.keys(markers).sort(), pivot: Object.keys(markers).some((key) => key.startsWith('pivot/')) };
        }, spec.model);
        assert.equal(runtime.contact, 0);
        assert.equal(runtime.animated, Boolean(spec.clips));
        assert.equal(runtime.textured, true);
        assert.equal(runtime.pivot, true);
        assert.equal(runtime.markers.length, 3);
        assert.equal(runtime.collider, spec.clips ? 'capsule' : 'box');
        assert.equal(runtime.attachedMesh, true);
        if (spec.clips) {
          assert.ok(runtime.clips > 10);
          assert.ok(runtime.joints > 0);
        }
        if (device === 'desktop' && locale === 'en') {
          if (sound) {
            const audio = page.waitForResponse((res) => res.url().endsWith(`/assets/${sound.path}`) && res.ok());
            await page.locator('#sound').click();
            await audio;
          }
          const target = page.locator('#field button');
          for (let i = 1; i <= 3; i++) {
            const button = spec.clips ? target : target.nth(i - 1);
            // Hold the skate clock in the observed window until trusted input arrives.
            // The orchard cooldown has no upper bound.
            await page.waitForFunction((timed) => {
              const probe = window.importActionProbe;
              if (!probe.canAct) return false;
              if (timed) probe.holdTime = true;
              return true;
            }, Boolean(spec.clips));
            try {
              await button.click({ force: true });
            } finally {
              if (spec.clips) await page.evaluate(() => { window.importActionProbe.holdTime = false; });
            }
            assert.match(await page.locator('#score').innerText(), new RegExp(`^${i} /`));
            if (i === 1) await page.screenshot({ path: screenshot('mid-play') });
          }
          await page.waitForSelector('body[data-complete=true]');
          await page.screenshot({ path: screenshot('result') });
          assert.equal(await page.locator('#score').innerText(), '3 / 3');
          await page.locator('#restart').click();
          await page.waitForSelector('body[data-ready=true]');
          assert.equal(await page.locator('#score').innerText(), '0 / 3');
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  }
}

