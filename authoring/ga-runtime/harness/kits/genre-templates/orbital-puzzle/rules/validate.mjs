const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const positive = (value) => Number.isFinite(value) && value > 0;
const whole = (value) => Number.isSafeInteger(value) && value > 0;
const range = (pair, accept = Number.isSafeInteger) =>
  Array.isArray(pair) && pair.length === 2 && pair.every(accept) && pair[0] <= pair[1];

export function validateRules(rules) {
  const { physics: p, campaign, tasks, version, family } = rules;
  if (version !== 1 || family !== 'orbital-puzzle' || !p || !campaign || !tasks ||
      !['mu', 'coreRadius', 'hazardRadius', 'maxRadius', 'captureRadius', 'closingPerKm',
        'exhaustVelocity', 'dryMass', 'fuelCapacity', 'circularEccentricity'].every((key) => positive(p[key])) ||
      !whole(p.tick) || !whole(p.warp) || p.warp < 2 || p.circularEccentricity >= 1 ||
      !(p.coreRadius < p.hazardRadius && p.hazardRadius < p.maxRadius)) {
    throw new Error('Rules need a valid version, field, tick and radial envelope');
  }
  const { stations, legs, turnCap } = campaign;
  const inField = (radius) => positive(radius) && p.hazardRadius < radius && radius < p.maxRadius;
  const prior = new Set();
  if (!whole(turnCap) || !Array.isArray(stations) || stations.length < 4 ||
      stations.some(({ id, radius, phase }) => {
        const valid = slug.test(id ?? '') && !prior.has(id) && inField(radius) && phase &&
          (!phase.from || (prior.has(phase.from) && (phase.transfer === true || range(phase.aheadDegrees))));
        prior.add(id);
        return !valid;
      })) throw new Error('Campaign needs four or more named stations with valid radii and phase anchors');
  if (!Array.isArray(legs) || legs.length < 3 || new Set(legs.map(({ id }) => id)).size !== legs.length ||
      legs.some(({ id, from, to, cargo, margin, slack, lock }, i) =>
        !slug.test(id ?? '') || !prior.has(from) || !prior.has(to) || from === to ||
        !range(cargo, whole) || !positive(margin) || !Number.isSafeInteger(slack) || slack < 0 ||
        (i === 0 ? lock !== 'pro' : lock !== undefined || from !== legs[i - 1].to))) {
    throw new Error('Campaign needs a linked list of contracts and a pro-only opening');
  }
  const findStation = (id) => stations.find((station) => station.id === id);
  const [firstFrom, firstTo] = [legs[0].from, legs[0].to].map(findStation);
  const secondTo = findStation(legs[1].to);
  if (secondTo.id === firstFrom.id || secondTo.radius !== firstTo.radius) {
    throw new Error('The second contract needs a distinct receiver on the same ring');
  }
  if (!(firstTo.radius - firstFrom.radius > p.captureRadius) ||
      firstTo.phase.from !== firstFrom.id || firstTo.phase.transfer !== true) {
    throw new Error('Opening target must start on an outer ring at the transfer lead');
  }
  if (!whole(tasks.turnCap) || !Array.isArray(tasks.tiers) || tasks.tiers.length !== 4 ||
      tasks.tiers.some((tier, i) => !range(tier.radius, inField) ||
        !range(tier.offset, whole) || !range(tier.cargo, whole) ||
        !inField(tier.radius[1] + tier.offset[1]) ||
        (i === 0 ? !inField(tier.radius[0] - tier.offset[1]) || !range(tier.along) ||
          !whole(tier.budget) || !range(tier.deadlineTicks, whole)
          : !positive(tier.margin) || !whole(tier.slack) || tier.offset[0] <= p.captureRadius ||
            (i >= 2 && (!range(tier.aheadDegrees) || !range(tier.catchCargo, whole) || !whole(tier.catchSlack))) ||
            (i === 3 && !range(tier.returnCargo, whole))))) throw new Error('Rules need close-pass, transfer, phasing and return task tiers');
  return rules;
}
