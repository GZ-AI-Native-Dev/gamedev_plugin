import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../_shared/build-rules.mjs';

export const grounds = ['leading', 'hearsay', 'relevance', 'speculation', 'character', 'expert', 'authentication'];
export const phases = ['opening', 'rush', 'closing'];
const exact = (test) => test === 'exact';
const has = (list, id) => list?.includes(id);
const fail = (reason) => { throw new Error('Courtroom reaction data: ' + reason); };

function validateField(field) {
  const { test, values, tolerance = 0, offsets, deviation } = field || {};
  if (!['exact', 'within', 'maximum', 'minimum'].includes(test) || !Array.isArray(values)
      || new Set(values).size < 2 || values.some((value) => typeof value !== (exact(test) ? 'string' : 'number'))) {
    fail('each check needs an operator and at least two distinct record values');
  }
  if (exact(test)) return;
  if (!Number.isSafeInteger(tolerance) || tolerance < 0 || (test !== 'within' && tolerance !== 0)
      || !values.every((value) => Number.isSafeInteger(value) && value > tolerance && value < 1_000_000)
      || !Number.isSafeInteger(deviation) || deviation === 0 || values.some((value) => value + deviation <= 0)
      || !Array.isArray(offsets) || !offsets.length || !offsets.every((n) => Number.isSafeInteger(n)
        && values.every((value) => value + n > 0)
        && (test === 'within' ? Math.abs(n) <= tolerance : test === 'minimum' ? n >= 0 : n <= 0))) {
    fail('numeric checks need valid offsets for compliant claims');
  }
}

export function validateRules(config) {
  if (config.version !== 1 || config.browserTier !== 1 || !Array.isArray(config.scenarios) || config.scenarios.length < 2 ||
      new Set(config.scenarios.map(({ id }) => id)).size !== config.scenarios.length) fail('need version 1, standard opening and two distinct scenarios');
  if (Object.keys(config.fields ?? {}).join() !== grounds.join()) fail('define all seven checks in action order');
  for (const id of grounds) {
    if (!config.fields[id].label?.trim()) fail('missing English observation label for ' + id);
    validateField(config.fields[id]);
  }
  for (const scenario of config.scenarios) {
    const { id, thresholds, practiceLead, acts, overrides = {} } = scenario;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || !Number.isInteger(thresholds?.acquit) ||
        !Number.isInteger(thresholds?.hung) || thresholds.hung <= 0 || thresholds.acquit <= thresholds.hung ||
        !Number.isInteger(practiceLead) || practiceLead < 0 || acts?.map(({ id }) => id).join() !== phases.join()) {
      fail('invalid scenario thresholds or acts for ' + id);
    }
    for (const [key, override] of Object.entries(overrides)) {
      if (!grounds.includes(key) || Object.keys(override).some((name) => !['tolerance', 'offsets', 'deviation'].includes(name))) fail('unsupported field override');
      validateField({ ...config.fields[key], ...override });
    }
    for (const act of acts) {
      const { grounds: available, turns } = act;
      if (!['direct', 'cross', 'none'].includes(act.examination) || !Array.isArray(available) || !available.length ||
          new Set(available).size !== available.length || !available.every((key) => grounds.includes(key)) ||
          !Array.isArray(turns) || turns.length < 4 || new Set(turns.map(({ id }) => id)).size !== turns.length) fail('invalid act ' + act.id);
      if (turns[0].fixed || turns[1].fixed || turns.slice(2).some((turn, index, pool) => turn.fixed && pool.slice(index).some((item) => !item.fixed))) {
        fail('reserve fixed rows for a contiguous closing sequence');
      }
      for (const turn of turns) {
        if (!turn.id || !Array.isArray(turn.fields) || turn.fields.length < 2 || turn.fields.length > 3 ||
            new Set(turn.fields).size !== turn.fields.length || !turn.fields.every((key) => grounds.includes(key) && available.includes(key)) ||
            (turn.alter && (!has(turn.fields, turn.alter) || turn.good || turn.readRecord))) fail('invalid claims for turn ' + turn.id);
      }
    }
    const start = acts[0];
    const practice = start.turns.filter(({ practice }) => practice);
    if (start.turns[0].alter || start.turns[1].alter !== grounds[0] ||
        start.practiceGrounds?.join() !== grounds.slice(0, 2).join() || practice.length !== 2 ||
        practice.some((row) => row.fixed || !row.fields.every((key) => has(start.practiceGrounds, key)))) fail('opening must model a clean call, the first ground, and both practice rows');
    const last = acts.at(-1).turns;
    if (!last.at(-2)?.record || !last.at(-2).alter || !last.at(-1).readRecord || !last.slice(-2).every((row) => row.fixed)) {
      fail('closing needs a fixed archive call followed by a clean record review');
    }
  }
}

export function buildRules(config, domain) {
  validateRules(config);
  return compileRules(config, '', domain);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const expected = buildRules(JSON.parse(read('./game/data/rules.json')), read('./game/data/domain.source.txt'));
  const target = new URL('./game/rules.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== expected) {
      console.error('game/rules.js differs from the authored data and source');
      process.exitCode = 1;
    }
  } else writeFileSync(target, expected);
}
