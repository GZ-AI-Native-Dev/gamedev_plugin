import { BROWSER_READY_MS } from './runtime.mjs';
import { setTimeout as wait } from 'node:timers/promises';

export function witnessObservation({ source, path, target }) {
  if (source === 'pointerLock') return Boolean(document.pointerLockElement?.matches(target));
  const state = window.__GA__.state();
  return path.reduce((value, key) => value != null && Object.hasOwn(value, key) ? value[key] : undefined, state);
}

export function witnessMatches({ check, previous, requireChange }) {
  const next = check.source === 'pointerLock'
    ? Boolean(document.pointerLockElement?.matches(check.target))
    : check.path.reduce((value, key) => value != null && Object.hasOwn(value, key) ? value[key] : undefined,
      window.__GA__.state());
  if (requireChange && JSON.stringify(next) === JSON.stringify(previous)) return false;
  if (Object.hasOwn(check, 'equals')) return next !== undefined && JSON.stringify(next) === JSON.stringify(check.equals);
  if (Object.hasOwn(check, 'atLeast')) return typeof next === 'number' && next >= check.atLeast;
  return next !== undefined && JSON.stringify(next) !== JSON.stringify(previous);
}

function validObservation(check, readiness = false) {
  if (!check || !['state', 'pointerLock'].includes(check.source)) return false;
  const source = check.source === 'state'
    ? Array.isArray(check.path) && check.path.length && check.path.every((key) => typeof key === 'string')
    : typeof check.target === 'string' && check.target.trim();
  return source && (Object.hasOwn(check, 'equals') || Number.isFinite(check.atLeast) || (!readiness && check.changes === true));
}

function validGesture(event) {
  if (!event || (event.seat !== undefined && (typeof event.seat !== 'string' || !event.seat.trim()))) return false;
  const target = typeof event.target === 'string' && event.target.trim();
  const key = typeof event.key === 'string' && event.key.trim();
  const pair = (x, y) => Number.isFinite(x) && Number.isFinite(y);
  if (event.kind === 'click') return target && ((event.x === undefined && event.y === undefined) || pair(event.x, event.y));
  if (event.kind === 'pointer') return pair(event.x, event.y);
  if (event.kind === 'axis') return pair(event.x, event.y) && pair(event.toX, event.toY);
  if (event.kind === 'key') return key && [undefined, 'press', 'down', 'up'].includes(event.phase);
  if (event.kind === 'submit') return target && typeof event.text === 'string' && (event.button === undefined || typeof event.button === 'string');
  return false;
}

export function validWitnessCase(item) {
  const events = item?.events;
  return typeof item?.id === 'string' && item.id.trim()
    && Array.isArray(events) && events.length && validObservation(item.expect)
    && events.every((event, index) => event
      && (event.atMs === undefined || Number.isFinite(event.atMs) && event.atMs >= 0 && event.atMs <= BROWSER_READY_MS)
      && (index === 0 || (events[index - 1].atMs ?? 0) <= (event.atMs ?? 0))
      && (!event.when || validObservation(event.when, true))
      && (event.kind === 'joint' ? Array.isArray(event.inputs) && event.inputs.length >= 2
        && new Set(event.inputs.map((input) => input?.seat)).size === event.inputs.length
        && event.inputs.every((input) => input?.seat && validGesture(input))
        : validGesture(event)));
}

export async function driveWitness(page, events, { arm, record } = {}) {
  const start = performance.now();
  for (const [index, event] of events.entries()) {
    if (event.when) await page.waitForFunction(witnessMatches, { check: event.when }, { timeout: BROWSER_READY_MS });
    const delay = (event.atMs ?? 0) - (performance.now() - start);
    if (delay > 0) await wait(delay);
    const observedAtMs = Math.round(performance.now() - start);
    const inputs = event.kind === 'joint' ? event.inputs : [event];
    for (const [i, input] of inputs.entries()) {
      const last = index === events.length - 1 && i === inputs.length - 1;
      await driveGesture(page, input, last ? arm : undefined);
    }
    record?.({ ...event, observedAtMs });
  }
}

async function driveGesture(page, event, arm) {
  switch (event.kind) {
    case 'click':
      await arm?.(event);
      await page.locator(event.target).first().click({ timeout: BROWSER_READY_MS,
        ...(event.x !== undefined && { position: { x: event.x, y: event.y } }) });
      break;
    case 'key':
      if (event.target) await page.locator(event.target).first().focus({ timeout: BROWSER_READY_MS });
      await arm?.(event);
      await page.keyboard[event.phase ?? 'press'](event.key);
      break;
    case 'pointer':
      await arm?.(event);
      await page.mouse.move(event.x, event.y);
      break;
    case 'axis':
      await page.mouse.move(event.x, event.y);
      await arm?.(event);
      await page.mouse.down();
      try { await page.mouse.move(event.toX, event.toY, { steps: 4 }); }
      finally { await page.mouse.up(); }
      break;
    case 'submit': {
      const field = page.locator(event.target).first();
      await field.click({ timeout: BROWSER_READY_MS });
      await field.fill('', { timeout: BROWSER_READY_MS });
      await page.keyboard.type(event.text);
      await arm?.(event);
      if (event.button) await page.locator(event.button).first().click({ timeout: BROWSER_READY_MS });
      else await field.press('Enter', { timeout: BROWSER_READY_MS });
      break;
    }
  }
}
