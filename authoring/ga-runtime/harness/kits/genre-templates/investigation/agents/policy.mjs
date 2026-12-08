export function chooseAction({ observation: o, legal }) {
  const can = new Set(legal.map(({ id }) => id));
  if (o.review) return 'next';
  if (can.has('inspect-0')) return 'inspect-0';

  const primary = o.sources.indexOf(1) + 1;
  if (primary === 0) {
    return ['inspect-1', 'inspect-2'].find((id) => can.has(id)) ?? 'wait';
  }
  if (can.has('inspect-3')) return 'inspect-3';

  if (can.has('link-' + primary)) return 'link-' + primary;
  if (o.pinned === primary) {
    for (const [i, stamp] of o.stamps[primary - 1].entries()) {
      const delta = o.event - (stamp - o.offset);
      const id = 'accuse-' + i;
      if (delta >= o.lower && delta <= o.upper && can.has(id)) return id;
    }
  }
  return 'wait';
}
