// Optional browser recorder and shared first-play diagnostics. No dependencies or transport.
export const LIMITS = Object.freeze({ durationMs: 300_000, events: 2400, jsonBytes: 512 * 1024, grid: 32 });
export const SIGNALS = Object.freeze({ idleMs: 10_000, failureCount: 3, failureWindowMs: 5000,
  rapidClickCount: 4, rapidClickWindowMs: 1200, hoverSampleMs: 500 });
const DRAFT_PREFIX = 'ga.playtest.v1.';
const SOURCES = ['human', 'scripted'];
const RESULTS = ['accepted', 'failed', 'rejected'];
const ENDINGS = ['open', 'completed', 'quit', 'stopped', 'page-left', 'time-limit'];
const MANUAL_ENDINGS = ['completed', 'quit', 'stopped'];
const id = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value);
const between = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const viewport = (w, h) => between(w, 1, 32768) && between(h, 1, 32768);
const cell = (n) => between(n, 0, LIMITS.grid - 1);
const ids = (values, max) => Array.isArray(values) && values.length <= max &&
  values.every(id) && new Set(values).size === values.length;

const sessionFields = 'version game build locale source steps durationMs end truncated events'.split(' ');
const eventFields = {
  view: ['w', 'h'], visible: ['value'], step: ['name'], frame: ['name'],
  action: ['name', 'result'], click: ['x', 'y'], hover: ['x', 'y'],
};
const knownFields = (record, fields) => record && Object.keys(record).every((key) => fields.includes(key));

function validateSession(session) {
  const { version, game, build, locale, source, steps, durationMs, end, truncated, events } = session ?? {};
  if (!knownFields(session, sessionFields) || version !== 1 || !id(game) || !id(build) || !id(locale) || !SOURCES.includes(source) ||
      !ids(steps, 32) || !between(durationMs, 0, LIMITS.durationMs) || !ENDINGS.includes(end) ||
      typeof truncated !== 'boolean' || !Array.isArray(events) || events.length < 2 ||
      events.length > LIMITS.events || events[0]?.type !== 'view' || events[1]?.type !== 'visible' ||
      events[0].t !== 0 || events[1].t !== 0) throw new Error('Invalid playtest session header');

  const frameIds = new Set();
  let last = 0;
  for (const event of events) {
    const { type, t, w, h, value, x, y, name, result } = event ?? {};
    if (!Object.hasOwn(eventFields, type) || !knownFields(event, ['type', 't', ...eventFields[type]])) {
      throw new Error('Invalid playtest event fields');
    }
    if (!between(t, last, durationMs)) throw new Error('Invalid playtest event time');
    last = t;
    switch (type) {
      case 'view': if (viewport(w, h)) continue; break;
      case 'visible': if (typeof value === 'boolean') continue; break;
      case 'step': if (steps.includes(name)) continue; break;
      case 'frame':
        if (id(name) && !frameIds.has(name)) {
          frameIds.add(name);
          continue;
        }
        break;
      case 'action': if (id(name) && RESULTS.includes(result)) continue; break;
      case 'click':
      case 'hover': if (cell(x) && cell(y)) continue; break;
    }
    throw new Error('Invalid playtest event');
  }
  return session;
}

export function parseSession(json) {
  if (typeof json !== 'string' || new TextEncoder().encode(json).byteLength > LIMITS.jsonBytes) throw new Error('Playtest JSON is too large');
  return validateSession(JSON.parse(json));
}

export function localSessions(win = window) {
  const sessions = [];
  try {
    const storage = win.localStorage;
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(DRAFT_PREFIX)) continue;
      try {
        sessions.push({ key, session: parseSession(storage.getItem(key)) });
      } catch {
        // A stale or incomplete entry must not hide the other sessions.
      }
    }
  } catch {
    // Browser storage can be disabled. Explicit download still works.
  }
  return sessions;
}

export function eraseLocalSession(key, win = window) {
  if (typeof key !== 'string' || !key.startsWith(DRAFT_PREFIX)) return false;
  try {
    win.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function downloadSession(session, win = window) {
  validateSession(session);
  const blob = new win.Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
  const url = win.URL.createObjectURL(blob);
  const link = win.document.createElement('a');
  link.href = url;
  link.download = session.game + '-playtest.json';
  win.document.body.append(link);
  link.click();
  link.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
}

export function createRecorder({
  game, build, locale, source, steps, actions, root, win = window,
}) {
  if (!id(game) || !id(build) || !id(locale) || !SOURCES.includes(source) ||
      !ids(steps, 32) || !ids(actions, 512) || !root?.addEventListener) {
    throw new Error('Use authored IDs and a game interaction root for playtest telemetry');
  }
  const metadata = { version: 1, game, build, locale, source, steps: [...steps] };
  const actionIds = new Set(actions);
  const frames = new Set();
  const document = win.document;
  const listeners = [];
  let session;
  let key;
  let recoveryFailed = false;
  let started;
  let timer;
  let lastSave = 0;
  let pointer;
  let stepName;
  let active = false;
  const time = () => Math.min(LIMITS.durationMs, Math.max(0, Math.round(win.performance.now() - started)));
  const visible = () => !document.hidden;
  const snapshot = () => session && JSON.parse(JSON.stringify({
    ...session, durationMs: active ? time() : session.durationMs,
  }));

  function event(type, data, t = time()) {
    if (!active) return;
    if (session.events.length === LIMITS.events) session.truncated = true;
    else session.events.push({ type, t, ...data });
  }
  function listen(target, type, callback, capture = false) {
    target.addEventListener(type, callback, capture);
    listeners.push(() => target.removeEventListener(type, callback, capture));
  }
  function saveDraft() {
    if (!key || recoveryFailed) return;
    try {
      win.localStorage.setItem(key, JSON.stringify({ ...session, durationMs: active ? time() : session.durationMs }));
    } catch {
      recoveryFailed = true;
    }
  }
  function stop(reason, keepDraft = true) {
    if (!active) return snapshot();
    session.durationMs = time();
    session.end = reason;
    active = false;
    pointer = undefined;
    win.clearInterval(timer);
    for (const remove of listeners.splice(0)) remove();
    if (keepDraft) saveDraft();
    return snapshot();
  }
  function inPlay() {
    if (active && time() >= LIMITS.durationMs) stop('time-limit');
    return active && visible();
  }
  function point(input) {
    if (!input.isTrusted || input.target?.closest?.('input,textarea,select,[contenteditable]') ||
        !Number.isFinite(input.clientX) || !Number.isFinite(input.clientY) ||
        input.clientX < 0 || input.clientX >= win.innerWidth ||
        input.clientY < 0 || input.clientY >= win.innerHeight) return undefined;
    return {
      x: Math.floor(input.clientX * LIMITS.grid / win.innerWidth),
      y: Math.floor(input.clientY * LIMITS.grid / win.innerHeight),
    };
  }

  return {
    start({ consent, recover = false } = {}) {
      if (consent !== true || session || key || !viewport(win.innerWidth, win.innerHeight)) return false;
      started = win.performance.now();
      lastSave = 0;
      stepName = undefined;
      frames.clear();
      recoveryFailed = false;
      session = { ...metadata, durationMs: 0, end: 'open', truncated: false, events: [] };
      active = true;
      if (recover === true) {
        try {
          const token = Array.from(win.crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0'));
          key = DRAFT_PREFIX + token.join('');
        } catch {
          recoveryFailed = true;
        }
      }
      event('view', { w: win.innerWidth, h: win.innerHeight }, 0);
      event('visible', { value: visible() }, 0);
      listen(root, 'pointermove', (input) => {
        pointer = inPlay() && input.pointerType !== 'touch' && input.buttons === 0 ? point(input) : undefined;
      }, true);
      listen(root, 'pointerout', (input) => {
        if (!root.contains(input.relatedTarget) || input.relatedTarget?.closest?.('input,textarea,select,[contenteditable]')) {
          pointer = undefined;
        }
      }, true);
      listen(root, 'pointerdown', () => { pointer = undefined; }, true);
      listen(root, 'pointercancel', () => { pointer = undefined; }, true);
      listen(win, 'blur', () => { pointer = undefined; });
      listen(root, 'click', (input) => {
        if (!inPlay() || input.detail === 0) return;
        const at = point(input);
        if (at) event('click', at);
      }, true);
      listen(win, 'resize', () => {
        pointer = undefined;
        if (viewport(win.innerWidth, win.innerHeight)) event('view', { w: win.innerWidth, h: win.innerHeight });
      });
      listen(win, 'scroll', () => {
        pointer = undefined;
        // Scrolling changes the screenshot alignment without changing the viewport size.
        if (viewport(win.innerWidth, win.innerHeight)) event('view', { w: win.innerWidth, h: win.innerHeight });
      }, true);
      listen(document, 'visibilitychange', () => {
        pointer = undefined;
        event('visible', { value: visible() });
        saveDraft();
      });
      listen(win, 'pagehide', () => stop(time() >= LIMITS.durationMs ? 'time-limit' : 'page-left'));
      timer = win.setInterval(() => {
        if (inPlay() && pointer) event('hover', pointer);
        if (active && key && time() - lastSave >= 2000) {
          lastSave = time();
          saveDraft();
        }
      }, SIGNALS.hoverSampleMs);
      saveDraft();
      return true;
    },
    step(name) {
      if (!inPlay() || !metadata.steps.includes(name) || stepName === name) return;
      pointer = undefined;
      stepName = name;
      event('step', { name });
    },
    frame(name) {
      if (!inPlay() || !id(name) || frames.has(name)) return;
      frames.add(name);
      pointer = undefined;
      event('frame', { name });
    },
    action(name, result) {
      if (inPlay() && actionIds.has(name) && RESULTS.includes(result)) event('action', { name, result });
    },
    finish(reason = 'stopped') {
      if (!MANUAL_ENDINGS.includes(reason)) throw new Error('Unknown playtest ending');
      return stop(active && time() >= LIMITS.durationMs ? 'time-limit' : reason);
    },
    read: snapshot,
    recoveryStatus: () => recoveryFailed ? 'unavailable' : key ? 'local' : 'off',
    discard() {
      stop('stopped', false);
      session = undefined;
      if (key && !eraseLocalSession(key, win)) return false;
      key = undefined;
      recoveryFailed = false;
      return true;
    },
  };
}

export function summarizeSession(input) {
  const session = validateSession(input);
  const moments = [];
  const frames = [];
  const timeline = [];
  const funnel = session.steps.map((name) => ({ name, firstMs: null, visits: 0, accepted: 0, failed: 0, rejected: 0 }));
  const namedSteps = new Map(funnel.map((row) => [row.name, row]));
  let firstAction = null;
  let visibleSince = null;
  let visibleMs = 0;
  let idle;
  let step;
  let view;
  let frame;
  let clicks = [];
  let failures = [];

  const location = () => ({ step: step?.name ?? null, frame: frame?.name ?? null });
  function closeIdle(t) {
    if (idle && t - idle.t >= SIGNALS.idleMs) {
      moments.push({ kind: 'idle', ...idle, endMs: t, durationMs: t - idle.t });
    }
  }
  function nextIdle(t) {
    closeIdle(t);
    idle = { t, ...location() };
  }
  function split(t) {
    if (idle) nextIdle(t);
    clicks = [];
    failures = [];
  }
  function closeFrame(t) {
    if (frame) frame.untilMs = t;
    frame = undefined;
  }
  function noteCell(event) {
    if (frame) {
      const field = event.type === 'click' ? 'clicks' : 'hovers';
      const key = event.y * LIMITS.grid + event.x;
      const row = frame.cells.get(key) ?? { x: event.x, y: event.y, clicks: 0, hovers: 0 };
      row[field]++;
      frame.cells.set(key, row);
    }
  }

  for (const event of session.events) {
    const { type, t, name, result } = event;
    if (type === 'visible') {
      if (!event.value && visibleSince !== null) {
        visibleMs += t - visibleSince;
        visibleSince = null;
        closeIdle(t);
        idle = undefined;
        clicks = [];
        failures = [];
      } else if (event.value && visibleSince === null) {
        visibleSince = t;
        idle = { t, ...location() };
      }
    } else if (type === 'view') {
      view = { w: event.w, h: event.h };
      closeFrame(t);
      split(t);
    } else if (type === 'step') {
      closeFrame(t);
      step = namedSteps.get(name);
      step.firstMs ??= t;
      step.visits++;
      timeline.push({ ...event, ...location() });
      split(t);
    } else if (type === 'frame') {
      closeFrame(t);
      frame = { name, t, ...view, step: step?.name ?? null, cells: new Map() };
      frames.push(frame);
      timeline.push({ ...event, ...location() });
      clicks = [];
      if (idle && idle.frame === null) idle.frame = name;
    } else if (visibleSince !== null) {
      if (type === 'action') {
        firstAction ??= { t, visibleMs: visibleMs + t - visibleSince, name, result };
        if (step) step[result]++;
        timeline.push({ ...event, ...location() });
        nextIdle(t);
        if (result === 'accepted') {
          failures = [];
        } else {
          if (failures.at(-1)?.name !== name) failures = [];
          failures = failures.filter((item) => t - item.t <= SIGNALS.failureWindowMs);
          failures.push({ t, name, ...location() });
          if (failures.length === SIGNALS.failureCount) {
            moments.push({ kind: 'repeated-failure', ...failures[0], endMs: t });
          }
        }
      } else {
        noteCell(event);
        if (type !== 'click') continue;
        nextIdle(t);
        clicks = clicks.filter((item) => t - item.t <= SIGNALS.rapidClickWindowMs);
        const anchor = clicks[0];
        if (anchor && (Math.abs(anchor.x - event.x) > 1 || Math.abs(anchor.y - event.y) > 1)) clicks = [];
        clicks.push(event);
        if (clicks.length === SIGNALS.rapidClickCount) {
          moments.push({ kind: 'rapid-clicks', t: clicks[0].t, endMs: t, x: event.x, y: event.y, ...location() });
        }
      }
    }
  }
  const observedThroughMs = session.truncated ? session.events.at(-1).t : session.durationMs;
  closeIdle(observedThroughMs);
  if (visibleSince !== null) visibleMs += observedThroughMs - visibleSince;
  if (session.end === 'quit' || session.end === 'page-left') {
    moments.push({ kind: session.end, t: session.durationMs, ...location() });
  }
  timeline.push({ type: 'end', t: session.durationMs, reason: session.end, ...location() });
  closeFrame(observedThroughMs);
  return {
    game: session.game, build: session.build, locale: session.locale, source: session.source,
    durationMs: session.durationMs, visibleMs, end: session.end, truncated: session.truncated,
    firstAction, funnel, timeline, moments: moments.sort((a, b) => a.t - b.t),
    frames: frames.map((item) => ({ ...item, cells: [...item.cells.values()] })),
    check2: { name: 'A newcomer knows what to do', status: 'needs-human-review',
      needs: ['goal in the player’s words', 'first meaningful action and expected result',
        'player’s explanation of the outcome or reason for stopping'] },
  };
}
