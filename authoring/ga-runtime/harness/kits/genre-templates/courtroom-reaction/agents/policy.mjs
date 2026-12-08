// All comparisons use the public job sheet and only the radio clauses heard so far.
export function contradicts(check, value) {
  switch (check.test) {
    case 'within': return Math.abs(check.expected - value) > check.tolerance;
    case 'minimum': return Number(value) < Number(check.expected);
    case 'maximum': return Number(value) > Number(check.expected);
    default: return value !== check.expected;
  }
}

export function decide({ observation, legal }) {
  const available = new Set(legal.map(({ id }) => id));
  for (const { id, value } of observation.claims) {
    const check = observation.checks.find((row) => row.id === id);
    if (available.has(id) && check && contradicts(check, value)) return id;
  }
  return available.has('pass') ? 'pass' : 'wait';
}
