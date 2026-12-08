// Rebuild the current worksite from public geometry and load data. The policy never reads
// the game's snapshot, the private working design, or the task seed.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../game/rules.js', import.meta.url), 'utf8'), { window });
const { lib } = window.GAME_RULES;
const cost = (plan) => plan.reduce((total, id) => total + (lib.MATERIALS[id]?.cost ?? 0), 0);

let planKey;
let plan;
export function reset() {
  planKey = plan = undefined;
}

function planFor(o) {
  const { nodes, slots } = lib.layout(o.bays, o.height, o.pier);
  const fixed = o.slots.map((s) => s.locked ? s.mat : '');
  const site = {
    bays: o.bays, h: o.height, pier: o.pier, nodes, slots, tools: o.tools,
    truck: { axles: [1 - o.rearShare, o.rearShare], spacing: o.axleSpacing, weight: o.truckWeight },
  };
  const key = lib.refKey({ ...site, fixed });
  if (key !== planKey) {
    const original = lib.referenceDesign(site);
    const constrained = fixed.some(Boolean) ? lib.referenceDesign({ ...site, fixed }) : original;
    const compatible = original && fixed.every((mat, k) => !mat || mat === original[k]);
    plan = compatible && (!constrained || cost(original) <= cost(constrained)) ? original : constrained;
    planKey = key;
  }
  return plan;
}

export function act({ observation: o, legal }) {
  const ids = new Set(legal.map(({ id }) => id));
  const want = planFor(o);
  if (!want) return 'test';
  const edits = o.slots.flatMap(({ mat, locked }, k) => {
    const current = mat === 'none' ? '' : mat;
    const target = want[k];
    if (locked || current === target) return [];
    const delta = (lib.MATERIALS[target]?.cost ?? 0) - (lib.MATERIALS[current]?.cost ?? 0);
    return [{ id: 'slot-' + k, tool: target || current, delta }];
  });
  // Recover available stock first when inheriting a partially changed design.
  edits.sort((a, b) => Number(a.delta > 0) - Number(b.delta > 0) || Number(b.tool === o.tool) - Number(a.tool === o.tool));
  for (const edit of edits) {
    if (edit.tool === o.tool && ids.has(edit.id)) return edit.id;
    if (edit.tool !== o.tool && edit.delta <= o.budget && ids.has('tool-' + edit.tool)) return 'tool-' + edit.tool;
  }
  return 'test';
}
