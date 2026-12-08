import { language, t } from './copy.js';

export function worldPreview({ frame, play, place, reload, status, selection, apply, cancel, onChange }) {
  let url, origin, supported = [], mode = null, request = 0, probe;
  let connected = false, supportsDraft = false, draftState, draftTimer;
  function send(message) {
    if (url) frame.contentWindow.postMessage({ version: 1, ...message }, origin);
  }
  function update() {
    const target = selection();
    if (mode && mode !== target?.kind) {
      mode = null;
      request++;
    }
    place.disabled = !supported.includes(target?.kind);
    play.setAttribute('aria-pressed', String(!mode));
    place.setAttribute('aria-pressed', String(Boolean(mode)));
    status.textContent = t(mode ? 'pickGame' : draftState?.status ?? (!connected ? 'connecting'
      : !supported.length ? 'noPick' : place.disabled ? 'selectPlaceable' : 'choosePlace'));
    send({ type: 'ga-editor:mode', pick: mode, request, record: mode ? target.preview : null });
    onChange();
  }
  function disconnect() {
    clearTimeout(draftTimer);
    draftState = undefined;
    connected = supportsDraft = false;
  }
  function startGame() {
    clearInterval(probe);
    disconnect();
    mode = null;
    supported = [];
    request++;
    const localized = new URL(url);
    localized.searchParams.set('lang', language);
    frame.src = localized;
    update();
    status.textContent = t('gameLoading');
  }
  frame.addEventListener('load', () => {
    if (!url) return;
    clearInterval(probe);
    disconnect();
    supported = [];
    mode = null;
    request++;
    let tries = 0;
    status.textContent = t('connecting');
    const hello = () => {
      if (++tries > 12) {
        clearInterval(probe);
        connected = true;
        update();
        return;
      }
      send({ type: 'ga-editor:hello' });
    };
    probe = setInterval(hello, 250);
    hello();
  });
  reload.addEventListener('click', startGame);
  play.addEventListener('click', () => {
    mode = null;
    request++;
    update();
  });
  place.addEventListener('click', () => {
    mode = selection()?.kind;
    request++;
    update();
  });
  window.addEventListener('message', (event) => {
    if (event.source !== frame.contentWindow || event.origin !== origin || event.data?.version !== 1) return;
    const { type, picks, drafts, point, request: reply } = event.data;
    if (type === 'ga-editor:ready') {
      clearInterval(probe);
      connected = true;
      supported = Array.isArray(picks) ? picks : [];
      supportsDraft = Array.isArray(drafts) && drafts.includes('level-catalog');
      update();
    }
    if (type === 'ga-editor:test-ready' && draftState?.status === 'draftWait' && reply === draftState.request) {
      clearTimeout(draftTimer);
      draftState.status = 'draftReady';
      update();
    }
    if (type === 'ga-editor:pick' && mode && reply === request && apply(mode, point)) update();
    if (type === 'ga-editor:cancel' && mode && reply === request) {
      mode = null;
      request++;
      update();
      cancel();
    }
  });
  return {
    load(next) {
      url = next;
      origin = new URL(next).origin;
      startGame();
    },
    restart: startGame,
    canTest: () => supportsDraft && draftState?.status !== 'draftWait',
    draftSupported: () => connected ? supportsDraft : null,
    test({ catalog, level, id, text }) {
      mode = null;
      draftState = { id, text, status: 'draftWait', request: ++request };
      draftTimer = setTimeout(() => {
        draftState.status = 'draftTimeout';
        update();
      }, 4000);
      send({ type: 'ga-editor:test', request, catalog, level, path: id });
      update();
    },
    noteEdit(id, text) {
      if (draftState?.id === id && draftState.text !== text) {
        clearTimeout(draftTimer);
        draftState.status = 'staleDraft';
      }
    },
    select() {
      request++;
      mode = null;
      update();
    },
    update,
  };
}

export function authoredMap(panel, canvas, move) {
  let bounds;
  canvas.addEventListener('click', (event) => {
    if (!bounds) return;
    const rect = canvas.getBoundingClientRect();
    move('tile', {
      x: bounds.x + Math.floor((event.clientX - rect.left) / bounds.unit),
      y: bounds.y + Math.floor((event.clientY - rect.top) / bounds.unit),
    });
  });
  return (tiles, selected) => {
    bounds = null;
    const cells = (Array.isArray(tiles) ? tiles : []).filter((row) => Number.isSafeInteger(row?.x) && Number.isSafeInteger(row?.y));
    panel.hidden = !selected || !cells.length;
    if (panel.hidden) return;
    const edge = cells.reduce(({ left, right, top, bottom }, { x, y }) => ({
      left: Math.min(left, x), right: Math.max(right, x), top: Math.min(top, y), bottom: Math.max(bottom, y),
    }), { left: cells[0].x, right: cells[0].x, top: cells[0].y, bottom: cells[0].y });
    const columns = edge.right - edge.left + 3;
    const rows = edge.bottom - edge.top + 3;
    const unit = Math.min(25, Math.floor(1800 / columns), Math.floor(800 / rows));
    if (unit < 4 || !Number.isSafeInteger(edge.left - 1) || !Number.isSafeInteger(edge.top - 1)) {
      panel.hidden = true;
      return;
    }
    bounds = { x: edge.left - 1, y: edge.top - 1, unit };
    canvas.width = columns * unit;
    canvas.height = rows * unit;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e8e6d9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#c2c2af';
    ctx.beginPath();
    for (let x = 0; x <= canvas.width; x += unit) { ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); }
    for (let y = 0; y <= canvas.height; y += unit) { ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); }
    ctx.stroke();
    for (const tile of cells) {
      ctx.fillStyle = tile === selected ? '#a3432c' : tile.buildable ? '#60785e' : '#a28b5f';
      ctx.fillRect((tile.x - bounds.x) * unit + 1, (tile.y - bounds.y) * unit + 1, unit - 2, unit - 2);
    }
  };
}
