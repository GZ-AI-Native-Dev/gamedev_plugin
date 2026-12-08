const POSES = new Set(['idle', 'walk', 'work', 'react', 'celebrate', 'fail']);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Floor-space coordinates and presentation time only. Rules state is never retained or mutated.
export class Cast {
  constructor(members, { route = (_from, want) => [want] } = {}) {
    this.route = route;
    this.actors = new Map(members.map(({ id, role = 'npc', at, speed = 4 }) =>
      [id, { id, role, home: [...at], at: [...at], speed, revision: 0 }]));
    this.reset();
  }

  get(id) {
    const actor = this.actors.get(id);
    if (!actor) throw new Error(`Unknown cast member: ${id}`);
    return actor;
  }

  reset() {
    for (const a of this.actors.values()) {
      Object.assign(a, { at: [...a.home], path: [], goal: null, facing: [0, 1],
        state: 'idle', age: 0, clip: null });
      a.revision++;
    }
  }

  lookAt(id, target) {
    const a = this.get(id);
    const b = typeof target === 'string' ? this.get(target).at : target;
    const length = distance(a.at, b);
    if (length > 1e-6) a.facing = [(b[0] - a.at[0]) / length, (b[1] - a.at[1]) / length];
  }

  place(id, at) {
    this.get(id).at = [...at];
  }

  send(id, at, { object, arrive = 'idle', instant = false, lane } = {}) {
    const a = this.get(id);
    if (!instant && a.goal && a.goal.object === object && a.goal.arrive === arrive
      && distance(a.goal.at, at) < 1e-6) return;
    a.goal = { object, at: [...at], arrive };
    a.path = instant ? [] : this.route(a.at, at, lane).map((p) => [...p]);
    if (instant) this.place(id, at);
    else if (a.path.length) this.lookAt(id, a.path.find((p) => distance(a.at, p) > 1e-6) ?? at);
    this.updatePose(a);
  }

  cue(id, state, { duration = 520, action = null, look } = {}) {
    if (!POSES.has(state)) throw new Error(`Unknown cast pose: ${state}`);
    const a = this.get(id);
    if (look !== undefined) this.lookAt(id, look);
    a.clip = { state, duration, action, look };
    this.updatePose(a, true);
  }

  updatePose(a, restart = false) {
    const next = a.clip?.state ?? (a.path.length ? 'walk' : a.goal?.arrive ?? 'idle');
    if (a.state === next && !restart) return;
    a.state = next;
    a.age = 0;
    a.revision++;
  }

  advance(delta) {
    for (const a of this.actors.values()) {
      a.age += delta;
      let budget = a.speed * delta / 1000;
      while (a.path.length && budget > 0) {
        const next = a.path[0];
        const length = distance(a.at, next);
        this.lookAt(a.id, next);
        if (length <= budget) {
          a.at = a.path.shift();
          budget -= length;
        } else {
          a.at = [a.at[0] + a.facing[0] * budget, a.at[1] + a.facing[1] * budget];
          break;
        }
      }
      if (a.clip && a.age >= a.clip.duration) a.clip = null;
      if (a.clip?.look !== undefined) this.lookAt(a.id, a.clip.look);
      this.updatePose(a);
    }
  }
}
