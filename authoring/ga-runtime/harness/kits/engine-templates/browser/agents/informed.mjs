// Spend water on the closest harvest first, then advance to the next day.
export function act({ observation, legal }) {
  const plots = observation.growth.map((growth, index) => ({ growth, id: `tend-plot-${index}` }))
    .filter(({ id }) => legal.some((action) => action.id === id));
  if (observation.harvests >= observation.target || !plots.length) return 'wait';
  return plots.sort((a, b) => b.growth - a.growth)[0].id;
}
