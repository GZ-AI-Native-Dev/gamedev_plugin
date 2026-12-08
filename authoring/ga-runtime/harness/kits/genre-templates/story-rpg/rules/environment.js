  const cap = (value, limit) => Math.max(0, Math.min(limit, value));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const initial = (seed, tier) => ({ seed, tier, good: 0, bad: 0, events: [], notice: '' });

  function result(S, id, notice, passed) {
    Object.assign(S, { last: id, notice, ok: passed, events: [notice] });
  }

  function register(game) {
    window.GAME_RULES = {
      ...game, config,
      init(seed, tools) { return game.start(initial(seed, config.browserTier), tools.rand); },
      env: {
        observe: game.observe, verify: game.verify, reward: game.reward, counterfactual: game.counterfactual,
        task({ difficulty }, random) {
          return { tier: difficulty, offset: 1 + Math.floor(random() * 31) };
        },
        setup(S, task) {
          let word = (S.seed ^ Math.imul(task.spec.offset, 2654435761)) >>> 0;
          const random = () => {
            word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
            return word / 4294967296;
          };
          Object.assign(S, game.start(initial(S.seed, task.spec.tier), random));
        },
      },
    };
  }
