import { readFileSync } from 'node:fs';
import { genres } from './generate.mjs';

const readSchema = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const common = readSchema('common.schema.json');
const schemas = new Map(genres.map((genre) => [genre, readSchema(genre + '.schema.json')]));
const matches = {
  array: Array.isArray,
  boolean: (value) => typeof value === 'boolean',
  integer: Number.isInteger,
  null: (value) => value === null,
  number: Number.isFinite,
  object: (value) => value !== null && typeof value === 'object' && !Array.isArray(value),
  string: (value) => typeof value === 'string',
};

function schemaFor(genre) {
  const schema = schemas.get(genre);
  if (!schema) throw new RangeError('Unknown content genre: ' + genre);
  return schema;
}

export function contentKinds(genre) {
  return Object.entries(schemaFor(genre).properties)
    .filter(([, schema]) => schema.type === 'array')
    .map(([key]) => key);
}

// The shipped Draft 2020-12 schemas use this subset. Resolve only their local
// definitions and the bundled common document, independent of any schema on the input.
const keywords = new Set([
  '$schema', '$defs', '$ref', 'title', 'description', 'type', 'const', 'enum',
  'properties', 'required', 'additionalProperties', 'items', 'minItems', 'uniqueItems',
  'pattern', 'minimum', 'maximum', 'exclusiveMinimum',
]);

function checkShape(value, schema, root, where, problems) {
  for (const keyword of Object.keys(schema)) {
    if (!keywords.has(keyword)) throw new Error('Unsupported content schema keyword: ' + keyword);
  }
  if (schema.$ref) {
    const [file, pointer] = schema.$ref.split('#/$defs/');
    const document = file === 'common.schema.json' ? common : file === '' ? root : undefined;
    const def = document?.$defs[pointer];
    if (!def) throw new Error('Unknown content schema reference: ' + schema.$ref);
    checkShape(value, def, document, where, problems);
    return;
  }
  if (Object.hasOwn(schema, 'const') && value !== schema.const) {
    problems.push(where + ' must equal ' + JSON.stringify(schema.const));
  }
  if (schema.enum && !schema.enum.includes(value)) problems.push(where + ' must be one of ' + schema.enum.join(', '));

  const types = [schema.type].flat().filter(Boolean);
  if (types.length && !types.some((type) => matches[type](value))) {
    problems.push(where + ' must be ' + types.join(' or '));
    return;
  }
  if (schema.properties) {
    for (const key of schema.required) {
      if (!Object.hasOwn(value, key)) problems.push(where + '.' + key + ' is required');
    }
    for (const [key, member] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties, key)) checkShape(member, schema.properties[key], root, where + '.' + key, problems);
      else if (schema.additionalProperties === false) problems.push(where + '.' + key + ' is not a declared field');
    }
  }
  if (schema.items) {
    if (value.length < (schema.minItems ?? 0)) problems.push(where + ' needs at least ' + schema.minItems + ' entries');
    if (schema.uniqueItems && new Set(value).size !== value.length) problems.push(where + ' has duplicate entries');
    for (const [index, item] of value.entries()) checkShape(item, schema.items, root, where + '[' + index + ']', problems);
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) {
    problems.push(where + ' must match ' + schema.pattern);
  }
  if (schema.minimum !== undefined && value < schema.minimum) problems.push(where + ' must be >= ' + schema.minimum);
  if (schema.maximum !== undefined && value > schema.maximum) problems.push(where + ' must be <= ' + schema.maximum);
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) problems.push(where + ' must be > ' + schema.exclusiveMinimum);
}

export function shapeProblems(genre, content) {
  const schema = schemaFor(genre);
  const problems = [];
  checkShape(content, schema, schema, '$', problems);
  return problems;
}
