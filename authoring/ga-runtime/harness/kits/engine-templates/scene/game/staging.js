// Timings and accents are presentation only. Outcome and rewards are already resolved.
export const ceremonyFor = {
  commission: { duration: 1120, punch: .16, trauma: .64, particles: 42, notes: [196, 294, 392] },
  won: { duration: 1760, punch: .20, trauma: .76, particles: 76, notes: [196, 294, 392, 523] },
  lost: { duration: 1450, punch: .14, trauma: .86, particles: 55, notes: [196, 139, 98] },
};

export function shake(elapsed, trauma) {
  const strength = 19 * (trauma * Math.max(0, 1 - elapsed / 440)) ** 2;
  return { x: strength * (.6 * Math.sin(elapsed * .088) + .4 * Math.sin(elapsed * .15)),
    y: strength * Math.sin(elapsed * .117) * .58 };
}

export function particles(g, x, y, elapsed, count, color, fault) {
  g.clear();
  const t = elapsed / 1000;
  for (let i = 0; i < count; i++) {
    const life = .34 + ((i * 19) % 61) / 100;
    if (t > life) continue;
    const a = i * 2.39996, speed = 43 + (i * 51) % 196;
    const px = x + Math.cos(a) * speed * t;
    const py = y + (Math.sin(a) * .69 - .47) * speed * t + t * t * 132;
    g.fillStyle(color, 1 - t / life);
    g.fillRect(px, py, fault ? 2.2 : 3.5, 2.7 + i % 4);
  }
}

export function makeSound() {
  let context;
  const unlock = () => {
    if (!window.AudioContext) return;
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => {});
  };
  const play = (notes, duration = .28) => {
    if (context?.state !== 'running') return;
    notes.forEach((pitch, i) => {
      const at = context.currentTime + .10 * i;
      const oscillator = context.createOscillator(), envelope = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = pitch;
      envelope.gain.setValueAtTime(.001, at);
      envelope.gain.exponentialRampToValueAtTime(.042, at + .012);
      envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
      oscillator.connect(envelope).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + duration);
    });
  };
  return { unlock, play };
}
