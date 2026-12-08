const { upkeep, openingReserve = 15, earlyWinSeed } = await fetch('./schedule.json').then((response) => response.json());
const budget = 10;
let season, reserve, deadline;
const status = () => reserve < 0 ? 'lost' : season === deadline ? 'won' : 'playing';
const legalActions = () => status() === 'playing' ? [{ id: 'haul' }, { id: 'pass', idle: true }] : [];
window.__GA__ = {
  version: 1,
  reset(seed) {
    season = 0;
    reserve = openingReserve + seed % 2;
    deadline = seed === earlyWinSeed ? 3 : upkeep.length;
  },
  state: () => ({ season, reserve, deadline, ledger: { upkeepShare: (upkeep[season] ?? 0) / budget } }),
  legalActions,
  step(action) {
    if (!legalActions().some(({ id }) => id === action.id)) return false;
    reserve += (action.id === 'haul' ? 5 : 0) - upkeep[season];
    season++;
    return true;
  },
  status,
  progress: () => Math.max(0, season + reserve / 100) / upkeep.length,
  snapshot: () => ({ season, reserve, deadline }),
  restore(saved) { ({ season, reserve, deadline } = saved); },
  actionTags: () => [],
  phase: () => season < 2 ? 'found' : season < 4 ? 'extend' : 'defend',
};
window.__GA__.reset(1);
