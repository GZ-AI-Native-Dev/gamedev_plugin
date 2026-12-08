(() => {
  if (window.parent === window) return;
  let paused = false;
  let previous = 0;
  let since = performance.now();
  let gaps = [];
  window.addEventListener('message', event => {
    if (event.source === window.parent && event.data?.type === 'dsh-runner-pause') {
      paused = event.data.paused === true;
      previous = 0;
      gaps = [];
      since = performance.now();
    }
  });
  function sample(now) {
    if (!paused && !document.hidden) {
      if (previous) gaps.push(now - previous);
      previous = now;
      if (now - since >= 1200 && gaps.length) {
        const nav = performance.getEntriesByType('navigation')[0];
        gaps.sort((a, b) => a - b);
        window.parent.postMessage({ type: 'dsh-runner-stats',
          load: Math.round(nav?.loadEventEnd || nav?.domContentLoadedEventEnd || 0),
          p95: Math.round(gaps[Math.ceil(gaps.length * 0.95) - 1]),
        }, '*');
        gaps = [];
        since = now;
      }
    } else {
      previous = 0;
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
})();
