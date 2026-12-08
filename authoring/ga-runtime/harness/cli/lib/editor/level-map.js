import { t } from './copy.js';

const $ = (id) => document.getElementById(id);
const actions = { add: 'map-add', move: 'map-move', connect: 'map-connect' };
const buttons = Object.fromEntries(Object.entries(actions).map(([mode, id]) => [mode, $(id)]));

export function levelMap({ columns, rows, edit }) {
  const grid = $('squares');
  const canvas = $('paths');
  const ctx = canvas.getContext('2d');
  const cellSize = 100;
  canvas.width = columns * cellSize;
  canvas.height = rows * cellSize;
  grid.style.setProperty('--columns', columns);
  grid.style.setProperty('--rows', rows);
  let level, nodes, links, selected, mode;

  const at = (x, y) => nodes.find((node) => node.x === x && node.y === y);
  const buttonsByCell = Array.from({ length: columns * rows }, (_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    const x = i % columns, y = Math.floor(i / columns);
    button.addEventListener('click', () => pick(x, y));
    button.addEventListener('keydown', (event) => {
      const shift = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!shift) return;
      event.preventDefault();
      const [nextX, nextY] = [x + shift[0], y + shift[1]];
      if (nextX >= 0 && nextX < columns && nextY >= 0 && nextY < rows) {
        focusSquare(buttonsByCell[nextY * columns + nextX].button);
      }
    });
    button.addEventListener('focus', () => focusSquare(button, false));
    grid.append(button);
    return { button, x, y };
  });
  function focusSquare(button, move = true) {
    const previous = grid.querySelector('[tabindex="0"]');
    if (previous) previous.tabIndex = -1;
    button.tabIndex = 0;
    if (move) button.focus();
  }
  for (const { button } of buttonsByCell) button.tabIndex = -1;
  focusSquare(buttonsByCell[0].button, false);

  function pick(x, y) {
    const node = at(x, y);
    if (mode === 'add' && !node) {
      let number = 1;
      while (nodes.some(({ id }) => id === 'point-' + number)) number++;
      selected = 'point-' + number;
      mode = null;
      edit({ nodes: [...level.nodes, { id: selected, x, y }] });
    } else if (mode === 'move' && !node) {
      mode = null;
      edit({ nodes: level.nodes.map((point) => point?.id === selected ? { ...point, x, y } : point) });
    } else if (mode === 'connect' && node && node.id !== selected) {
      mode = null;
      if (links.some(({ from, to }) => from === selected && to === node.id)) draw();
      else edit({ links: [...level.links, { from: selected, to: node.id }] });
    } else if (!mode && node) {
      selected = node.id;
      draw();
    }
  }

  function drawLinks() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const drawnLinks = new Map();
    for (const { from, to } of links) {
      if (!drawnLinks.has(from)) drawnLinks.set(from, new Set());
      drawnLinks.get(from).add(to);
    }
    for (const { from, to } of links) {
      const a = byId.get(from), b = byId.get(to);
      if (!a || !b) continue;
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const shift = drawnLinks.get(to)?.has(from) ? 8 : 0;
      const xOffset = Math.sin(angle) * shift, yOffset = -Math.cos(angle) * shift;
      const origin = [(a.x + 0.5) * cellSize + xOffset, (a.y + 0.5) * cellSize + yOffset];
      const x = (b.x + 0.5) * cellSize + xOffset - 39 * Math.cos(angle);
      const y = (b.y + 0.5) * cellSize + yOffset - 39 * Math.sin(angle);
      ctx.strokeStyle = ctx.fillStyle = from === selected ? '#9f4b31' : '#4e6c5a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(...origin);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 13 * Math.cos(angle - 0.5), y - 13 * Math.sin(angle - 0.5));
      ctx.lineTo(x - 13 * Math.cos(angle + 0.5), y - 13 * Math.sin(angle + 0.5));
      ctx.fill();
    }
  }
  function draw() {
    if (!level) return;
    const current = nodes.find((node) => node.id === selected);
    if (!current) selected = null;
    for (const { button, x, y } of buttonsByCell) {
      const node = at(x, y);
      const point = !node ? null : node.id === level.start ? 'start' : node.id === level.goal ? 'finish' : null;
      const label = t('square', { x: x + 1, y: y + 1 });
      button.setAttribute('aria-label', node ? [point && t(point), node.id, label].filter(Boolean).join(', ') : label);
      button.setAttribute('aria-pressed', String(Boolean(node && node.id === selected)));
      button.dataset.point = point ?? (node ? 'point' : '');
      button.replaceChildren();
      if (node) {
        const marker = document.createElement('span');
        marker.className = 'map-pin';
        marker.textContent = point ? t(point) : node.id;
        button.append(marker);
      }
    }
    for (const [name, button] of Object.entries(buttons)) {
      button.setAttribute('aria-pressed', String(mode === name));
      button.disabled = name === 'add' ? nodes.length >= columns * rows : !current;
    }
    $('map-cancel').hidden = !mode;
    $('map-help').textContent = mode === 'add' ? t('clickEmpty') : mode === 'move' ? t('moveTo', { id: selected })
      : mode === 'connect' ? t('connectTo', { id: selected }) : current ? t('pointSelected', { id: selected })
      : t(nodes.length ? 'mapHint' : 'mapEmpty');
    $('map-route').textContent = level.start && level.goal ? t('route', level) : t('missingRoute');
    $('point-actions').hidden = !current;
    $('map-start').disabled = !current || selected === level.start;
    $('map-goal').disabled = !current || selected === level.goal;
    const outgoing = links.filter(({ from }) => from === selected);
    $('map-links').replaceChildren(...outgoing.map((link) => {
      const button = document.createElement('button');
      button.type = 'button';
      const path = t('path', link);
      button.textContent = path + ' ×';
      button.setAttribute('aria-label', t('deletePath', { path }));
      button.addEventListener('click', () => edit({ links: level.links.filter((item) => item?.from !== link.from || item?.to !== link.to) }));
      return button;
    }));
    drawLinks();
  }

  for (const [name, button] of Object.entries(buttons)) button.addEventListener('click', () => {
    mode = mode === name ? null : name;
    draw();
  });
  $('map-cancel').addEventListener('click', () => { mode = null; draw(); });
  $('map-start').addEventListener('click', () => edit({ start: selected }));
  $('map-goal').addEventListener('click', () => edit({ goal: selected }));
  $('map-remove').addEventListener('click', () => {
    const removed = selected;
    mode = null;
    selected = null;
    edit({
      nodes: level.nodes.filter((node) => node?.id !== removed),
      links: level.links.filter((link) => link?.from !== removed && link?.to !== removed),
      ...(level.start === removed && { start: '' }),
      ...(level.goal === removed && { goal: '' }),
    });
  });
  return {
    select() { selected = null; mode = null; },
    render(next) {
      level = next;
      $('level-map').hidden = !level;
      if (!level) return;
      nodes = level.nodes.filter((node) => typeof node?.id === 'string' && Number.isInteger(node.x) && node.x >= 0 && node.x < columns
        && Number.isInteger(node.y) && node.y >= 0 && node.y < rows);
      links = level.links.filter((link) => typeof link?.from === 'string' && typeof link.to === 'string');
      draw();
    },
  };
}
