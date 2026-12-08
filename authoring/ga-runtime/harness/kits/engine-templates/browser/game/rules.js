// Pure rules. No DOM, no Math.random, no Date: only S and the tools the kernel passes in.
// Starting scenario: tend three plots before the frost. Replace with the design's rules.
// Every non-idle action names the world object it acts on (`at`), so the view can put its
// hotspot on that object. The idle action has no `at` and lives in the bottom band.
(() => {
  const seasonDays = 10;

  window.GAME_RULES = {
    init(seed, t) {
      return {
        day: 1, days: seasonDays, target: 2, score: 0, rationed: false, used: 0, events: [],
        plots: [0, 1, 2].map((i) => ({ id: `plot-${i}`, x: 420 + i * 380, y: 560, growth: t.int(0, 1) })),
        keeper: { id: 'keeper', x: 230, y: 600, line: 'keeper.start' },
        water: Array.from({ length: seasonDays }, () => t.int(2, 3)),
      };
    },
    actions(S) {
      return [
        ...(!S.rationed || waterLeft(S) ? S.plots.map((p) => ({ id: `tend-${p.id}`, at: p.id })) : []),
        { id: 'wait', idle: true },
      ];
    },
    apply(S, a) {
      S.events = [];
      if (a.at) {
        if (S.rationed) S.used += 1;
        const p = S.plots.find((x) => x.id === a.at);
        p.growth += 1;
        if (p.growth >= 3) { S.score += 1; p.growth = 0; S.events.push({ kind: 'harvest', at: p.id }); }
        S.keeper.line = p.growth ? 'keeper.growing' : 'keeper.harvest';
      } else {
        S.day += 1;
        S.used = 0;
        S.keeper.line = 'keeper.newDay';
      }
    },
    status(S) {
      if (S.day > S.days) return S.score >= S.target ? 'won' : 'lost';
      return 'playing';
    },
    progress(S) { return S.score / S.target; },
    tags() { return []; },
    env: {
      observe(S) {
        return {
          day: S.day, days: S.days, target: S.target, harvests: S.score,
          growth: S.plots.map((plot) => plot.growth),
          ...(S.rationed ? { waterLeft: waterLeft(S) } : {}),
        };
      },
      task({ difficulty }) {
        return { days: [7, 8, 9][difficulty - 1], target: [4, 6, 7][difficulty - 1] };
      },
      setup(S, { spec }) {
        S.days = spec.days;
        S.target = spec.target;
        S.rationed = true;
      },
      verify(S) {
        const outcome = window.GAME_RULES.status(S);
        return { success: outcome === 'won', outcome, score: S.score };
      },
      counterfactual(S) {
        const variants = [{ ...S, seed: (S.seed ^ 1) >>> 0 }, { ...S, _rng: (S._rng ^ 1) >>> 0 }];
        if (S.day < S.days) variants.push({
          ...S, water: S.water.map((amount, index) => index < S.day ? amount : 5 - amount),
        });
        return variants;
      },
    },
  };
  function waterLeft(S) { return S.day > S.days ? 0 : S.water[S.day - 1] - S.used; }
})();
