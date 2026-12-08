import { readFileSync } from 'node:fs';
import { tighten } from '../runtime.mjs';

const schema = JSON.parse(readFileSync(new URL('../../../kits/schemas/levels.schema.json', import.meta.url), 'utf8'));
const keywords = new Set(['$schema', 'title', 'description', 'type', 'required', 'not', 'properties',
  'const', 'enum', 'items', 'minItems', 'minLength', 'minimum', 'maximum']);

// Evaluate the keywords used by the repository's level schema.
function shape(value, rule, at, errors) {
  for (const key of Object.keys(rule)) {
    if (!keywords.has(key)) throw new Error('Unsupported levels.schema.json keyword: ' + key);
  }
  const validType = {
    object: value !== null && typeof value === 'object' && !Array.isArray(value),
    array: Array.isArray(value), integer: Number.isInteger(value), number: Number.isFinite(value),
    string: typeof value === 'string',
  };
  if (rule.type && !validType[rule.type]) {
    errors.push(at + ' must be ' + rule.type);
    return;
  }
  if (Object.hasOwn(rule, 'const') && value !== rule.const) errors.push(at + ' must equal ' + rule.const);
  if (rule.enum && !rule.enum.includes(value)) errors.push(at + ' must be one of ' + rule.enum.join(', '));
  if (rule.minimum !== undefined && value < rule.minimum) errors.push(at + ' must be ≥ ' + rule.minimum);
  if (rule.maximum !== undefined && value > rule.maximum) errors.push(at + ' must be ≤ ' + rule.maximum);
  if (rule.minLength !== undefined && value.length < rule.minLength) errors.push(at + ' needs at least ' + rule.minLength + ' characters');
  if (rule.minItems !== undefined && value.length < rule.minItems) errors.push(at + ' needs at least ' + rule.minItems + ' entries');
  if (rule.items) value.forEach((item, i) => shape(item, rule.items, at + '[' + i + ']', errors));
  for (const key of rule.required ?? []) {
    if (!Object.hasOwn(value, key)) errors.push(at + '.' + key + ' is required');
  }
  for (const [key, child] of Object.entries(rule.properties ?? {})) {
    if (Object.hasOwn(value, key)) shape(value[key], child, at + '.' + key, errors);
  }
  if (rule.not) {
    const nested = [];
    shape(value, rule.not, at, nested);
    if (!nested.length) errors.push(at + ' cannot combine ' + rule.not.required.join(' and '));
  }
}

export function validateLevels(levels, pkg) {
  const problems = [];
  shape(levels, schema, '$', problems);
  if (problems.length) return problems;
  const { beats, turnPressure, mortalityCohorts } = levels;
  const known = pkg.knowledge?.rules;
  const rules = new Set(known?.map(({ id }) => id));
  const beatsById = new Set();
  const firstSeen = new Map();
  for (const [index, beat] of beats.entries()) {
    if (!beat.id.trim()) problems.push('Beat ' + (index + 1) + ' needs an ID');
    if (beatsById.has(beat.id)) problems.push('Duplicate beat ID ' + beat.id);
    beatsById.add(beat.id);
    if (beat.newConcepts.length > 2) problems.push(beat.id + ' introduces more than two concepts');
    for (const id of beat.rules) {
      if (known && !rules.has(id)) problems.push(beat.id + ' references unknown rule ' + id);
      if (!firstSeen.has(id)) firstSeen.set(id, { index, kind: beat.kind });
    }
  }
  if (beats[0].kind !== 'teach' || beats[0].intendedDifficulty > 2) {
    problems.push('The opening beat must be teach with difficulty 1 or 2');
  }
  for (const rule of known ?? []) {
    const first = firstSeen.get(rule.id);
    if (!first) {
      if (rule.kind === 'skill') problems.push('Skill rule ' + rule.id + ' appears in no beat');
      continue;
    }
    if (['test', 'twist', 'climax'].includes(first.kind)) {
      problems.push(rule.id + ' is first met in a ' + first.kind + ' beat');
    }
    for (const dependency of rule.dependsOn ?? []) {
      if (firstSeen.get(dependency)?.index > first.index) {
        problems.push(rule.id + ' appears before its dependency ' + dependency);
      }
    }
  }
  if (turnPressure) {
    const { checkpoints } = turnPressure;
    if (checkpoints[0].turn !== 0 || checkpoints.slice(1).some((point, i) => point.turn <= checkpoints[i].turn)) {
      problems.push('Campaign checkpoints must start at turn 0 and increase strictly');
    }
    if (checkpoints.at(-1).intendedDifficulty - checkpoints[0].intendedDifficulty < 2) {
      problems.push('Final campaign checkpoint must be at least two difficulty bands above the opening');
    }
  }
  if (mortalityCohorts) {
    const declared = new Set();
    const { minEntries: min } = tighten({ minEntries: 10 }, pkg.manifest.difficulty);
    for (const { beat, routes } of mortalityCohorts) {
      if (!beatsById.has(beat) || beat === beats[0].id || declared.has(beat)) {
        problems.push('Mortality cohort needs a unique non-opening beat: ' + beat);
      }
      declared.add(beat);
      if (routes.length < min || new Set(routes.map(({ seed }) => seed)).size !== routes.length) {
        problems.push(beat + ' mortality cohort needs at least ' + min + ' routes on distinct seeds');
      }
      if (routes.some(({ actions }) => actions.length >= pkg.playtest.maxSteps)) {
        problems.push(beat + ' mortality route must leave steps for play after entry');
      }
    }
  }
  return problems;
}
