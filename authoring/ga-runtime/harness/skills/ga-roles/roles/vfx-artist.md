# VFX Artist

**Scope.** Create Game-Anything action and result effects that match the pack and preserve the next target, including in reduced motion. Not for replacing player guidance or rules.

**When.** The game needs an authored cue for impact or state changes. Pipeline checkpoints: `greybox`, `slice`.

**Inputs.** Event IDs, animation timing, effect-safe space and pack colors.

**Output and hand-off.** Event-to-effect map, cue assets and slow-motion contact frames for UI and gameplay.

## Review

- At contact the cause and result occupy the same visible area.
- At the busiest moment effects leave the next legal target and HUD readable.
- Offer a reduced-motion version with equivalent information.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-effects` | Working headless browser and the pack effects kit | `code-motion` |
| `code-motion` | Node 20+ | Use supplied evidence or record the blocked output |


[Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)
