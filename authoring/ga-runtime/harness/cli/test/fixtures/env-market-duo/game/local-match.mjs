import { act } from './informed.mjs';
import { marketView, seats, worldEvents } from './market-view.mjs';

// Standalone browser session used by ga serve and the synchronous v1 game API.
export function localMatch(initialSeed, render) {
  const rules = window.GAME_RULES;
  const kernel = window.GAKernel(rules);
  const api = kernel.api;
  let history = [];
  let events = [];

  function resetMatch(seed) {
    api.reset(seed);
    // First seededRandom draw, matching the environment task generator.
    let mixed = ((seed >>> 0) + 0x6d2b79f5) >>> 0;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    const random = () => ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    const spec = rules.env.task({ difficulty: 3, scenario: 'rival' }, random);
    rules.env.setup(kernel.S, { spec });
    history = [];
    events = [];
  }
  function apply(seat, action) {
    const before = api.snapshot();
    if (!api.step(action)) return false;
    events = worldEvents(before, kernel.S, seat);
    history.push(...events);
    return true;
  }
  function rival() {
    const observation = rules.env.observe(kernel.S, 'rival');
    const legal = api.legalActions().map(({ id, idle }) => idle ? { id, idle } : { id });
    return apply('rival', act({ observation, legal }));
  }
  function view() {
    const outcomes = api.status() === 'playing' ? null
      : Object.fromEntries(seats.filter((seat) => kernel.S.shops[seat]).map((seat) => [seat, rules.env.verify(kernel.S, seat)]));
    return marketView(kernel.S, api.legalActions(), events, outcomes, history);
  }
  window.__GA__ = {
    ...api,
    reset(seed) {
      api.reset(seed);
      history = [];
      events = [];
      render();
    },
    step(action) {
      const changed = apply(kernel.S.active, action);
      if (changed) render();
      return changed;
    },
    restore(snapshot) {
      api.restore(snapshot);
      history = [];
      events = [];
      render();
    },
  };
  resetMatch(initialSeed);
  return { view, rival, resetMatch, human: (action) => apply('player', action) };
}
