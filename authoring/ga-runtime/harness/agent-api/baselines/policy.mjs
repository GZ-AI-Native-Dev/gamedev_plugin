import { seededRandom } from '../../cli/lib/env.mjs';

function parameterValue(schema, fraction) {
  if (schema.enum) return schema.enum[Math.min(schema.enum.length - 1, Math.floor(fraction() * schema.enum.length))];
  if (schema.type === 'object') {
    const required = schema.required ?? Object.keys(schema.properties ?? {});
    return Object.fromEntries(required.map((field) => [field, parameterValue(schema.properties[field], fraction)]));
  }
  if (schema.type === 'array') {
    const min = schema.minItems ?? 0;
    const limit = schema.maxItems ?? min + 3;
    const length = Math.min(limit, Math.floor(min + fraction() * (limit - min + 1)));
    return Array.from({ length }, () => parameterValue(schema.items, fraction));
  }
  if (schema.type === 'boolean') return fraction() >= 0.5;
  if (schema.type === 'string') {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const min = schema.minLength ?? 0;
    const max = schema.maxLength ?? min + 12;
    const length = Math.min(max, Math.floor(min + fraction() * (max - min + 1)));
    return Array.from({ length }, () => alphabet[Math.min(alphabet.length - 1,
      Math.floor(fraction() * alphabet.length))]).join('');
  }
  const lower = schema.minimum ?? Math.min(-1, (schema.maximum ?? 0) - 1);
  const upper = schema.maximum ?? Math.max(1, (schema.minimum ?? 0) + 1);
  const t = fraction();
  if (schema.type === 'integer') {
    const min = Math.max(Number.MIN_SAFE_INTEGER, Math.ceil(lower));
    const max = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(upper));
    return Math.min(max, Math.max(min, Math.round(min * (1 - t) + max * t)));
  }
  // Interpolation without subtracting endpoints also works across very large opposite bounds.
  return Math.min(upper, Math.max(lower, lower * (1 - t) + upper * t));
}

export function randomMove(legal, random) {
  const action = legal[Math.floor(random() * legal.length)];
  return action.params ? { id: action.id, params: parameterValue(action.params, random) } : action.id;
}

export function candidates(legal) {
  return legal.flatMap(({ id, params }) => {
    if (!params) return [{ id, slot: 0, move: id }];
    const seen = new Set();
    const probes = [() => 0, () => 0.5, () => 1];
    const dimensions = params.type === 'object'
      ? (params.required ?? Object.keys(params.properties ?? {})).length : 1;
    if (dimensions > 1 || ['array', 'string'].includes(params.type)
      || Object.values(params.properties ?? {}).some(({ type }) => type === 'array' || type === 'string')) {
      for (let index = 0; index < 8; index++) probes.push(seededRandom(0xaafe0 + 59 * index));
    }
    return probes.flatMap((fraction, slot) => {
      const value = parameterValue(params, fraction);
      const key = JSON.stringify(value);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ id, slot, move: { id, params: value } }];
    });
  });
}

export function stateKey(observation, features) {
  return JSON.stringify(features.map(({ field, width }) => {
    const value = observation && typeof observation === 'object' && !Array.isArray(observation)
      && Object.hasOwn(observation, field) ? observation[field] : null;
    const bucket = typeof value === 'number' && Math.floor(value / width);
    return Number.isSafeInteger(bucket) ? bucket : null;
  }));
}

export function valueKey({ id, slot }) {
  return slot + ':' + id;
}

export function selectCandidate(choices, getValue, random) {
  let bestValue = -Infinity;
  let best = [];
  for (const candidate of choices) {
    const value = getValue(candidate);
    if (value > bestValue) {
      bestValue = value;
      best = [candidate];
    } else if (value === bestValue) {
      best.push(candidate);
    }
  }
  return best[Math.floor(random() * best.length)];
}
