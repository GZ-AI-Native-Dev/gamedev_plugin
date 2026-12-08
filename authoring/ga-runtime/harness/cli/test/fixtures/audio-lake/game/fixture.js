const variant = document.body.dataset.variant;
const audio = GAAudio.create({
  context: new AudioContext({ sampleRate: 48000 }),
  storageKey: 'ga-audio-lake-fixture',
  volumes: { ui: 0.4, master: variant === 'silence' ? 0 : 0.9 },
  phaseIntensity: { fight: 0.5, landed: 0.2 },
});
audio.bindUnlock();

const buttons = [...document.querySelectorAll('[data-ga-action]')];
const outcome = document.querySelector('#outcome');
const mute = document.querySelector('[data-ga-audio="mute"]');
let phase, seed, revision = 0;
const status = () => phase === 'landed' ? 'won' : 'playing';
function legalActions() {
  if (status() === 'won') return [];
  return [{ id: 'wait', idle: true }, { id: phase === 'shore' ? 'cast' : 'land' }];
}
function draw() {
  const legal = legalActions();
  for (const button of buttons) button.hidden = !legal.some((a) => a.id === button.dataset.gaAction);
  outcome.textContent = phase;
  audio.music.update(window.__GA__.phase(), phase === 'fight' ? 0.6 : 0);
}
function reset(nextSeed) {
  revision++;
  seed = nextSeed;
  phase = 'shore';
  audio.music.resetCeremonies();
  draw();
}
function step(action) {
  if (!legalActions().some((a) => a.id === action)) return;
  if (action === 'cast') phase = 'fight';
  if (action === 'land') phase = 'landed';
}
function restore(snapshot) {
  revision++;
  ({ phase, seed } = snapshot);
  audio.music.resetCeremonies();
  draw();
}
window.__GA__ = { reset, legalActions, step, phase: () => phase, status, state: () => ({ seed, phase }),
  snapshot: () => ({ seed, phase }), ...(variant === 'no-restore' ? {} : { restore }) };
reset(1);

function tone(ctx, hz, peak) {
  // Integer cycles in one second produce an aligned, repeatable loop for PCM measurements.
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = peak * Math.sin(2 * Math.PI * hz * i / ctx.sampleRate);
  return buffer;
}
for (const button of buttons) {
  button.addEventListener('click', () => {
    const ctx = audio.context();
    if (!audio.music.on) {
      audio.music.start({ stems: { pad: tone(ctx, 997, 0.22), pulse: tone(ctx, 503, 0.04) } });
    }
    const action = button.dataset.gaAction;
    audio.play('tick', { vary: false });
    if (variant === 'clipping') {
      // An intentionally broken direct path drives samples above digital full scale.
      const oscillator = ctx.createOscillator();
      const overdrive = ctx.createGain();
      overdrive.gain.value = 1.3;
      oscillator.connect(overdrive).connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.03);
    }
    step(action);
    if (action === 'land') {
      const before = revision;
      const captureAt = performance.now() + 160;
      requestAnimationFrame(function impact(now) {
        if (before !== revision) return;
        if (now < captureAt) return requestAnimationFrame(impact);
        draw();
        // Ordinary SFX and beds still play in the missing-stinger variant.
        audio.play('coin', { vary: false });
        if (variant !== 'missing-stinger') audio.music.ceremony('landed');
      });
    } else draw();
  });
}
mute.addEventListener('click', () => {
  const pressed = variant === 'mute-noop' ? mute.getAttribute('aria-pressed') !== 'true' : audio.toggleMute();
  mute.setAttribute('aria-pressed', String(pressed));
});
