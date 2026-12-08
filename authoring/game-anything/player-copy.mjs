// Game-Anything, MIT. See LICENSE.
// Source: HKUDS/Game-Anything bcc1649194753340c67efccc98d1c5ddf3e69abd, harness/cli/lib/ux.mjs
export function playerCopy({ scan = true, ids = [] } = {}) {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const text = (value) => value.replace(/\s+/gu, ' ').trim();
  // browser automation’s visibility predicate accepts opacity:0, off-screen and screen-reader-only nodes.
  const visible = (el) => {
    if (getComputedStyle(el).visibility !== 'visible') return false;
    for (let item = el; item; item = item.parentElement) {
      const style = getComputedStyle(item);
      if (item.hidden || Number(style.opacity) <= 0.05 || style.contentVisibility === 'hidden') return false;
    }
    return true;
  };
  const painted = (style) => {
    const color = style.webkitTextFillColor || style.color;
    return parseFloat(style.fontSize) >= 12 && color !== 'transparent' && !/^rgba\(.*[,/]\s*0\s*\)$/u.test(color);
  };
  const inView = (r) => r.width >= 2 && r.height >= 2 && r.x >= -1 && r.y >= -1 &&
    r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const onScreen = (el, r) => {
    if (!inView(r)) return false;
    const root = document.documentElement;
    const rootStyle = getComputedStyle(root);
    for (let item = el; item; item = item.parentElement) {
      const style = getComputedStyle(item);
      if (style.clipPath === 'inset(50%)' || /rect\(0px, 0px, 0px, 0px\)/u.test(style.clip)) return false;
      // Root overflow clips at the viewport. Body overflow also propagates there when
      // root overflow is visible, even if the body only contains absolutely positioned UI.
      if (item === root || (item === document.body && rootStyle.overflow === 'visible')) continue;
      const box = item.getBoundingClientRect();
      if (style.overflowX !== 'visible' && (r.left < box.left - 1 || r.right > box.right + 1)) return false;
      if (style.overflowY !== 'visible' && (r.top < box.top - 1 || r.bottom > box.bottom + 1)) return false;
    }
    return true;
  };
  function fragments(root) {
    const pieces = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const value = text(node.data);
      if (!value || el.closest('script,style,template,noscript,canvas') || !visible(el) || !painted(getComputedStyle(el))) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      if (rects.length && rects.every((r) => onScreen(el, r))) pieces.push({ el, value });
    }
    return pieces;
  }
  const copy = scan ? fragments(document.body) : [];
  const within = (el) => (scan ? copy.filter((piece) => el.contains(piece.el)) : fragments(el))
    .map(({ value }) => value).join(' ');
  function pseudoLabel(el) {
    if (!inView(el.getBoundingClientRect())) return '';
    for (const pseudo of ['::before', '::after']) {
      const style = getComputedStyle(el, pseudo);
      if (style.visibility === 'visible' && Number(style.opacity) > 0.05 && painted(style) &&
        /^["'].*["']$/u.test(style.content)) {
        const value = text(style.content.slice(1, -1));
        if (/\p{L}/u.test(value)) return value;
      }
    }
    return '';
  }
  function point(el) {
    if (!visible(el) || el.matches(':disabled, [aria-disabled="true"]')) return null;
    const r = el.getBoundingClientRect();
    for (const fy of [0.5, 0.25, 0.75]) {
      for (const fx of [0.5, 0.25, 0.75]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (document.elementFromPoint(x, y)?.closest('[data-ga-action]') === el) return { x, y };
      }
    }
    return null;
  }
  const actionIds = scan ? new Set(window.__GA__.legalActions().filter((a) => !a.idle).map(({ id }) => id)) : new Set(ids);
  const labels = new Map(all('[data-ga-label-for]').map((el) => [el.dataset.gaLabelFor, within(el)]).filter(([, label]) => label));
  const actions = all('[data-ga-action]').flatMap((el) => {
    const id = el.dataset.gaAction;
    const hit = actionIds.has(id) && point(el);
    if (!hit) return [];
    const label = [within(el), pseudoLabel(el), labels.get(id)].find((s) => /\p{L}/u.test(s || '')) || '';
    return [{ id, label, point: hit }];
  });
  if (!scan) return { actions };
  const tagged = (selector, key) => all(selector).flatMap((el) => {
    const value = within(el);
    if (!/\p{L}/u.test(value)) return [];
    const target = el.dataset[key];
    if (key !== 'gaPrompt') return [{ key: target, text: value }];
    const bounds = el.getBoundingClientRect();
    const nearAction = actions.some(({ id, point: { x, y } }) => id === target && Math.hypot(
      Math.max(bounds.left - x, x - bounds.right, 0), Math.max(bounds.top - y, y - bounds.bottom, 0)) <= 96);
    return [{ key: target, text: value, nearAction }];
  });
  const rows = new Map();
  for (const { el, value } of copy) {
    const line = el.closest('p,li,h1,h2,h3,button,label,[data-ga-goal],[data-ga-prompt],[data-ga-confirmed]') || el;
    rows.set(line, [rows.get(line), value].filter(Boolean).join(' '));
  }
  return {
    lang: document.documentElement.lang,
    actions,
    goals: tagged('[data-ga-goal]', 'gaGoal'),
    prompts: tagged('[data-ga-prompt]', 'gaPrompt'),
    confirmations: tagged('[data-ga-confirmed]', 'gaConfirmed'),
    introductions: tagged('[data-ga-world-object][data-ga-introduces]', 'gaIntroduces'),
    titles: tagged('[data-ga-copy="title"],[data-ga-copy="subtitle"]', 'gaCopy'),
    lines: [...new Set([...rows.values(), ...actions.map(({ label }) => label)])].filter((line) => /\p{L}/u.test(line)),
  };
}

