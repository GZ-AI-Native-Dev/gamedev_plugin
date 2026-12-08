// Oblique/isometric floor projection. Elevation is expressed in rendered pixels.
export function diorama({ center = [0, 0], tile = [52, 27] } = {}) {
  const [cx, cy] = center;
  const [w, h] = tile;
  return {
    point(u, v, z = 0) {
      const x = u - cx;
      const y = v - cy;
      return { x: (x - y) * w, y: (x + y) * h - z };
    },
    depth(u, v) { return (u - cx + v - cy) * h; },
  };
}

export function depthBasis(mode, project, [x, y, z]) {
  return {
    mode,
    origin: project(x, y, z),
    across: project(x + 1, y, z),
    away: project(x, y + 1, z),
    raised: project(x, y, z + 1),
  };
}

export function actorFrame(actor, anchor, height, { visible = true } = {}) {
  if (!anchor || !visible || height < 8) return null;
  return { id: actor.id, role: actor.role, state: actor.state, revision: actor.revision,
    action: actor.clip?.action ?? null, x: anchor.x, y: anchor.y, height };
}

// Call after drawing. The gate reads the latest painted frame, across independent rAF ticks.
export function lifeWitness() {
  let frame = null;
  return {
    publish(actors, depth) { frame = { actors: actors.filter(Boolean), depth }; },
    read() { return frame; },
  };
}

export class Dialogue {
  constructor() {
    this.serial = 0;
    this.clear();
  }

  clear() {
    this.active = null;
    this.lines = [];
    this.remaining = 0;
  }

  say(lines, { replace = false } = {}) {
    if (!lines.length || (this.active && !replace)) return false;
    this.lines = [...lines];
    this.exchange = ++this.serial;
    this.kind = lines.length === 1 ? 'bark' : 'exchange';
    this.next();
    return true;
  }

  next() {
    const line = this.lines.shift();
    this.active = line ? { ...line, id: ++this.serial, exchange: this.exchange, kind: this.kind } : null;
    this.remaining = line?.duration ?? 1800;
  }

  advance(delta) {
    if (!this.active) return;
    this.remaining -= delta;
    if (this.remaining <= 0) this.next();
  }
}

// The host supplies the illustrated portrait renderer and styles the markup in its art direction.
export function makeBubble(element, { t, portrait }) {
  const face = element.querySelector('canvas');
  const text = element.querySelector('[data-ga-life-line]');
  const skip = element.querySelector('button');
  skip.setAttribute('aria-label', t('life.skip'));
  let last = null;
  let lastWidth = 0;
  let half = 0;

  return {
    bind(dialogue) {
      skip.addEventListener('click', () => {
        dialogue.clear();
        element.hidden = true;
      });
    },
    draw(line, anchor, { width, height, top = 50, bottom = 55 }) {
      const outside = !anchor || anchor.x < 15 || anchor.x > width - 15
        || anchor.y < top || anchor.y > height - bottom;
      element.hidden = !line || outside;
      if (element.hidden) return;
      if (line.id !== last) {
        text.textContent = t(line.key, line.vars);
        portrait(face, line.speaker);
        element.dataset.gaLifeSpeech = line.id;
        element.dataset.speaker = line.speaker;
        element.dataset.recipient = line.to ?? '';
        element.dataset.kind = line.kind;
        element.dataset.exchange = line.exchange;
      }
      if (line.id !== last || width !== lastWidth) {
        half = element.offsetWidth / 2 + 8;
        last = line.id;
        lastWidth = width;
      }
      const x = Math.max(half, Math.min(width - half, anchor.x));
      element.style.left = `${x}px`;
      element.style.top = `${anchor.y}px`;
      element.style.setProperty('--tail', `${anchor.x - x}px`);
    },
  };
}
