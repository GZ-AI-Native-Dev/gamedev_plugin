export class Particles {
  constructor(capacity = 96) {
    this.pool = Array.from({ length: capacity }, () => ({}));
    this.count = 0;
  }

  clear() { this.count = 0; }

  // Times are seconds, coordinates and velocities use the caller's render space.
  emit(x, y, { count, speed, life, size, colors, spread = 2 * Math.PI, angle = 0,
    gravity = 0, rng = Math.random }) {
    const end = Math.min(this.pool.length, this.count + count);
    for (; this.count < end; this.count++) {
      const particle = this.pool[this.count];
      const direction = angle + (rng() - 0.5) * spread;
      const velocity = speed * (0.55 + rng() * 0.45);
      Object.assign(particle, { x, y, vx: Math.cos(direction) * velocity, vy: Math.sin(direction) * velocity,
        age: 0, life: life * (0.65 + rng() * 0.35), size, gravity,
        color: colors[Math.floor(rng() * colors.length)] });
    }
  }

  advance(seconds) {
    for (let i = this.count - 1; i >= 0; i--) {
      const p = this.pool[i];
      p.age += seconds;
      if (p.age >= p.life) {
        this.count--;
        [this.pool[i], this.pool[this.count]] = [this.pool[this.count], p];
        continue;
      }
      p.x += p.vx * seconds;
      p.y += (p.vy + p.gravity * seconds / 2) * seconds;
      p.vy += p.gravity * seconds;
    }
  }

  draw(ctx) {
    ctx.save();
    const alpha = ctx.globalAlpha;
    for (let i = 0; i < this.count; i++) {
      const p = this.pool[i];
      ctx.globalAlpha = alpha * (1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }
}

// Presets for scene-local particles. Adjust the caller's palette, density and scale.
export const bursts = {
  impact: { count: 8, speed: 145, life: .26, size: 3, colors: ['#efc16a', '#fee9b3'], gravity: 180 },
  water: { count: 10, speed: 120, life: .28, size: 3, colors: ['#83c6bb', '#d7ede1'],
    angle: -Math.PI / 2, spread: 1.7, gravity: 330 },
  fire: { count: 4, speed: 34, life: .52, size: 3, colors: ['#ed8747', '#ffcb72'],
    angle: -Math.PI / 2, spread: .7, gravity: -30 },
  magic: { count: 14, speed: 80, life: .48, size: 3, colors: ['#9ac5ff', '#e9cbff'] },
  trail: { count: 1, speed: 10, life: .16, size: 3, colors: ['#c5e4dc'] },
};
