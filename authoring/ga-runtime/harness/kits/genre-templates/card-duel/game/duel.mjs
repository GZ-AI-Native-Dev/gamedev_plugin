import { createRuntime } from './env-runtime.mjs';
import { chooseAction } from './policy.mjs';

export function createDuel(manifest, identity, kernelFactory, rules) {
  let kernel;
  const env = createRuntime(manifest, identity, (def) => {
    kernel = kernelFactory(def);
    return kernel;
  }, rules);

  // The public arcade API takes one human input at a time. The env envelope still
  // exposes both seats and advances just one move, as required for recorded matches.
  const api = {
    ...env.api,
    env,
    reset: (seed) => { env.reset(seed); },
    step(action) {
      if (rules.env.active(kernel.S) !== 'player' || !env.api.step(action)) return false;
      while (env.api.status() === 'playing' && rules.env.active(kernel.S) === 'rival') {
        const observation = env.observe('rival');
        const legal = env.legal('rival');
        const response = chooseAction(rules.config, { observation, legal }, rules.config.rivalLookahead);
        if (!env.api.step(response)) throw new Error('Rival selected an unavailable card');
      }
      return true;
    },
  };
  return { api, kernel };
}
