/**
 * Follow the visible dispatch sheet. Retain a backup slot, then buy audience
 * with the budget left after attribution and delivery.
 */
export function chooseAction({ observation: S, legal }) {
  const { index, room, reserved, volunteer, commercial, restriction, reach, target } = S;
  const planned = {
    0: 'open', 1: 'read', 2: 'left', 3: 'right', 4: 'left', 5: 'left', 6: 'left',
    7: restriction === 'ND' ? 'left' : 'right',
    8: 'left', 9: 'left', 10: restriction === 'NC' ? 'left' : 'right', 11: 'left',
    12: room === 'side-room' ? 'right' : 'left',
    13: (restriction === 'ND' && S.edited && !S.permission) ||
      (restriction === 'NC' && commercial && !S.permission) ||
      (restriction === 'SA' && S.edited && !S.open && !S.permission) ? 'left' : 'right',
    14: 'left', 15: reserved || volunteer ? 'right' : 'left',
    16: S.credit ? 'right' : 'left', 17: reserved && reach >= target - 2 ? 'left' : 'right',
    18: 'left',
    19: reserved || volunteer ? 'right' : 'left', 20: 'left',
  }[index];
  return legal.some(({ id }) => id === planned) ? planned : legal[0].id;
}
