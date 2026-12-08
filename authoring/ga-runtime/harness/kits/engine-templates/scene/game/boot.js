// The rules are usable while the renderer and locale table are still loading.
(() => {
  const query = new URLSearchParams(location.search);
  const seed = Number(query.get('seed') ?? 1);
  const kernel = window.GAKernel(window.GAME_RULES);
  kernel.api.reset(seed);
  window.__GA__ = kernel.api;
  window.GAYard = { kernel, query, seed };
})();
