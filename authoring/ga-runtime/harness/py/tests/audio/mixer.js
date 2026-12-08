async () => {
  const rate = 48000;
  const context = new OfflineAudioContext(2, 4 * rate, rate);
  const audio = GAAudio.create({ context, persist: false });
  const oscillator = context.createOscillator();
  oscillator.frequency.value = 180;
  const gain = context.createGain();
  gain.gain.value = .04;
  oscillator.connect(gain).connect(audio.music.input());
  oscillator.start();
  function tone(frequency, duration) {
    const buffer = context.createBuffer(1, Math.round(rate * duration), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = .012 * Math.sin(2 * Math.PI * frequency * i / rate) * Math.min(1, i / 300, (data.length - i) / 300);
    }
    return buffer;
  }
  audio.play('voice-check', { bus: 'voice', buffer: tone(430, 1), caption: '[voice check]', at: 1.4 });
  audio.music.ceremony('overlap-check', { cue: 'check', buffer: tone(920, .75), at: 1.85 });
  return Array.from((await context.startRendering()).getChannelData(0));
}
