// Expose the pure game before the locale, 3D renderer and shaders finish loading.
(() => {
  const query = new URLSearchParams(location.search);
  const seed = Number(query.get('seed')) || 1;
  const kernel = window.GAKernel(window.GAME_RULES);
  kernel.api.reset(seed);
  window.__GA__ = kernel.api;
  window.GARange = { query, seed, kernel };
})();
