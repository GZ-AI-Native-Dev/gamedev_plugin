export function act({ observation: { move, moveAge, held, cue, blanks } }) {
  if (move === 'strike' && !held && moveAge >= 3) return 'echo';
  if (!move && cue === 'lit' && blanks > 0) return 'strike';
  return 'wait';
}
