import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const check = (condition, message) => { if (!condition) throw new Error(message); };
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const within = (value, min, max) => finite(value) && value >= min && value <= max;
const slug = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export function validateRules(config) {
  const { instrument: I, dynamics: D, guidance: G, crisis, tiers, incidents, phases } = config;
  check(config.version === 1 && slug(config.domain) && integer(config.defaultTier, 0, 3), 'Rules need version 1, a domain slug and a default tier');
  check(I && [I.min, I.max, I.start, I.neutral].every((n) => finite(n) && Number.isSafeInteger(n * 4)) &&
    within(I.neutral, I.min, I.max) && within(I.start, I.min + 0.5, I.max - 0.5) &&
    integer(I.openingTurns, 0, 4) && integer(I.openingTier, 0, 4), 'Instrument bounds and opening restrictions are invalid');
  check(D && ['target', 'strainTarget'].every((key) => finite(D[key])) &&
    ['activityPersistence', 'corePersistence', 'pulsePersistence'].every((key) => within(D[key], 0, 0.99)) &&
    ['expectationResponse', 'expectationOffset', 'pulseLoadPenalty', 'startCore', 'startActivity', 'startExpectations']
      .every((key) => within(D[key], 0, 1)) &&
    ['strainSlope', 'instrumentSensitivity', 'activityToCore'].every((key) => within(D[key], 0.01, 2)), 'Dynamics coefficients are invalid');
  check(Array.isArray(D.lag) && D.lag.length > 0 &&
    D.lag.every((slot, i) => integer(slot.turns, 1, 6) && within(slot.weight, 0.001, 1) &&
      (!i || D.lag[i - 1].turns < slot.turns)) &&
    Math.abs(D.lag.reduce((sum, { weight }) => sum + weight, 0) - 1) < 1e-9 &&
    integer(D.reviewTurns, D.lag.at(-1).turns, 8), 'Lag turns must be unique, their weights must sum to one and their last stage must fit the review horizon');
  check(G && within(G.startTrust, 1, 100) &&
    ['activityResponse', 'tighten', 'steady', 'ease', 'nearReading', 'farReading', 'farExpectation', 'mismatchReading', 'mismatchSetting']
      .every((key) => finite(G[key]) && G[key] > 0) && G.nearReading < G.farReading &&
    ['farTrust', 'expectationTrust', 'mismatchTrust'].every((key) => within(G[key], -100, 0)) &&
    within(G.nearTrust, 0, 100) && within(G.promiseTrust?.kept, 0, 100) &&
    ['broken', 'surprise'].every((key) => within(G.promiseTrust?.[key], -100, -0.01)),
  'Guidance, thresholds and trust adjustments are invalid');
  check(crisis && ['highReading', 'highStrain'].every((key) => finite(crisis[key]) && crisis[key] > 0), 'Crisis limits must be positive');
  check(Array.isArray(tiers) && tiers.length === 4 && tiers.every((tier, index) =>
    integer(tier.periods, 6, 24) && finite(tier.intensity) && tier.intensity > 0 &&
    (index === 0 || tier.intensity > tiers[index - 1].intensity) &&
    within(tier.tolerance, 0.01, crisis.highReading) && within(tier.strainAllowance, 0.01, crisis.highStrain) &&
    within(tier.trustFloor, 1, 100) && within(tier.startPressure, 0.01, 5)), 'Rules need four difficulty tiers with increasing shock intensity');
  check(Array.isArray(phases) && phases.length === 4 && phases.every(slug) && new Set(phases).size === 4, 'Rules need four distinct phase slugs');
  check(incidents && ['load', 'pulse'].every((key) => within(incidents.background?.[key], 0, 2)) &&
    Array.isArray(incidents.events) && incidents.events.length &&
    incidents.events.every((event, index) => slug(event.id) && ['load', 'pulse'].includes(event.channel) &&
      within(event.at, 0.01, 1) && (!index || incidents.events[index - 1].at < event.at) &&
      integer(event.jitter, 0, 4) && finite(event.base) && finite(event.spread) &&
      (event.difficulties === undefined || (Array.isArray(event.difficulties) && event.difficulties.length > 0 &&
        event.difficulties.every((difficulty) => integer(difficulty, 0, 3)) &&
        new Set(event.difficulties).size === event.difficulties.length)) &&
      (!event.tail || (slug(event.tail.id) && within(event.tail.factor, 0, 1)))),
  'Incidents need ordered slots, signed strengths and valid optional tails');
  const news = ['open', 'quiet', ...incidents.events.flatMap((event) => event.tail ? [event.id, event.tail.id] : [event.id])];
  const fit = tiers.every(({ periods }, difficulty) => incidents.events
    .filter(({ difficulties }) => !difficulties || difficulties.includes(difficulty))
    .reduce((sum, { tail }) => sum + (tail ? 2 : 1), 0) <= periods - 1);
  check(new Set(news).size === news.length && fit, 'Incident IDs must be unique and every tier needs room for its incidents');
  return config;
}

export function compileRules(config, domain) {
  validateRules(config);
  return `// Generated by build-rules.mjs from authored rule inputs.\n(() => {\n  const config = ${JSON.stringify(config)};\n${domain}})();\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const output = new URL('./game/rules.js', import.meta.url);
  const rules = compileRules(JSON.parse(read('./game/data/rules.json')), read('./game/data/domain.source.txt'));
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== rules) {
      console.error('game/rules.js differs from the authored data and source');
      process.exitCode = 1;
    }
  } else writeFileSync(output, rules);
}
