import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import { workerBrowser } from './worker-browser.mjs';

const getBrowser = workerBrowser(() => chromium.launch({ headless: true }));

const kit = fileURLToPath(new URL('../../skills/ga-audio/kit/ga-audio.js', import.meta.url));

test('a trusted click gets a frame before the first AudioContext and still plays its cue', async (t) => {
  const browser = await getBrowser();
  const page = await browser.newPage();
  t.after(() => page.close());
  const code = await readFile(kit, 'utf8');
  await page.route('http://ga-audio.test/', (route) => route.fulfill({ contentType: 'text/html', body: `
    <!doctype html>
    <meta charset="utf-8">
    <button>Change language</button>
    <script>${code}</script>
    <script>
      const trace = [];
      const button = document.querySelector('button');
      window.AudioContext = class extends AudioContext {
        constructor(options) {
          trace.push('construct');
          const end = performance.now() + 80;
          while (performance.now() < end) {}
          super(options);
        }
      };
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        trace.push('sound');
        return start.apply(this, args);
      };
      const audio = GAAudio.create({ persist: false });
      let ready = false;
      audio.bindUnlock(document, () => { ready = true; });
      window.readAudioResult = () => ({
        trace, state: audio.context()?.state, text: button.textContent, cues: audio.log.map(({ name }) => name), ready,
      });
      button.addEventListener('click', (event) => {
        if (!event.isTrusted) return;
        trace.push(audio.context() ? 'click with context' : 'click without context');
        button.textContent = '中文';
        requestAnimationFrame(() => trace.push('frame'));
        audio.play('hover', { vary: false });
      });
      button.click();
    </script>` }));
  await page.goto('http://ga-audio.test/');
  // Script evaluation before the click can grant activation through the browser automation channel.
  await page.mouse.click(30, 20);
  await page.waitForFunction(() => {
    const { state, trace } = window.readAudioResult();
    return state === 'running' && trace.includes('frame') && trace.includes('sound');
  });
  assert.deepEqual(await page.evaluate(() => window.readAudioResult()), {
    trace: ['click without context', 'frame', 'construct', 'sound'],
    state: 'running', text: '中文', cues: ['hover'], ready: true,
  });
});

test('phase and tension blend aligned stems on the audio clock', { timeout: 20000 }, async (t) => {
  const browser = await getBrowser();
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.addScriptTag({ path: kit });
  const result = await page.evaluate(async () => {
    const sr = 48000;
    const ctx = new OfflineAudioContext(1, sr * 10, sr);
    const audio = GAAudio.create({ context: ctx, phaseIntensity: { fight: 0.5 } });
    function tone(hz, length = sr) {
      const buffer = ctx.createBuffer(1, length, sr);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = 0.04 * Math.sin(2 * Math.PI * hz * i / sr);
      return buffer;
    }
    const stems = { pad: tone(241), bass: tone(373), pulse: tone(509), lead: tone(733) };
    let rejected = false;
    try { audio.music.start({ stems: { pad: stems.pad, bass: tone(373, sr - 1) } }); }
    catch (error) { rejected = /matching decoded frame counts/.test(error.message); }
    audio.music.update('shore', 0);
    audio.music.start({ stems });
    const toFight = ctx.suspend(2.5).then(() => {
      audio.music.update('fight', 0);
      return ctx.resume();
    });
    const toPeak = ctx.suspend(5).then(() => {
      audio.music.update('fight', 1);
      return ctx.resume();
    });
    const stop = ctx.suspend(8).then(() => {
      audio.music.stop();
      return ctx.resume();
    });
    const [render] = await Promise.all([ctx.startRendering(), toFight, toPeak, stop]);
    const samples = render.getChannelData(0);
    function amplitudes(sec) {
      return [241, 373, 509, 733].map((hz) => {
        let sin = 0, cos = 0;
        for (let i = 0; i < sr / 4; i++) {
          const theta = 2 * Math.PI * hz * i / sr;
          const sample = samples[Math.round(sec * sr) + i];
          sin += sample * Math.sin(theta);
          cos += sample * Math.cos(theta);
        }
        return 8 * Math.hypot(sin, cos) / sr;
      });
    }
    return { rejected, calm: amplitudes(2), fight: amplitudes(4.5), peak: amplitudes(7.5), stopped: amplitudes(9) };
  });
  assert.ok(result.rejected);
  const [calmPad, calmBass, calmPulse, calmLead] = result.calm;
  const [fightPad, fightBass, fightPulse, fightLead] = result.fight;
  assert.ok(calmPad > 0.01 && Math.max(calmBass, calmPulse, calmLead) < calmPad / 15, JSON.stringify(result));
  assert.ok(fightPad > 0.01 && fightBass > 0.01 && fightPulse > 0.01 && fightLead < fightPad / 15, JSON.stringify(result));
  assert.ok(Math.min(...result.peak) > 0.01, JSON.stringify(result));
  assert.ok(Math.max(...result.stopped) < 0.000001, JSON.stringify(result));
});
