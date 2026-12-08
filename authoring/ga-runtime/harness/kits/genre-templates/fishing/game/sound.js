let audio;
export function playCue(kind, wave) {
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
  const notes = { won: [392, 523, 659, 784], good: [523, 659], miss: [294, 196], cast: [262, 196], bite: [440, 660, 880] }[kind];
  for (const [i, hz] of notes.entries()) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const at = audio.currentTime + i * .052;
    osc.type = ['triangle', 'sine', 'square'].includes(wave) ? wave : 'triangle';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(.075, at + .016);
    gain.gain.exponentialRampToValueAtTime(.001, at + .15);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + .16);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
}
