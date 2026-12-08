# Timing arcade

Land a contact in a moving phase window. The first two cues wait for the player. After that, the
instrument runs in real time. The final section moves faster and narrows the band. Each in-range
contact meets one unit of the quota. Centered contacts and consecutive hits add to the replay score.

| Theme slug | Game | Instrument | Style |
| --- | --- | --- | --- |
| `default` | Lantern Swing | A rightward impulse at the center of a pendulum's rightward pass | Flat Vector |
| `exposure` | Silver Exposure | Low-motion exposure at the marked pendulum turnaround | Monochrome Dither |
| `zero-cross` | Zero Shift | Clean switching near the marked voltage zero crossing | Bold Comic |

Tap the in-world action or press Space. Escape pauses or resumes. The top bar switches language
and sound. Retry uses the same seed. Add `?seed=17&lang=en` for a different seeded run or
`?fast=1` for a manual clock. Every manual or automatic wait advances one tick.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/timing-arcade
node harness/kits/genre-templates/timing-arcade/materialize.mjs exposure .ga-tmp/silver-exposure
node harness/kits/genre-templates/timing-arcade/materialize.mjs zero-cross .ga-tmp/zero-shift
node --test harness/kits/genre-templates/timing-arcade/timing.test.mjs
node harness/kits/genre-templates/timing-arcade/materialize.mjs --check-default
```

Make a sibling theme by pairing `themes/<name>/theme.json` with `rules/<name>.json`. Choose a 2D
treatment from Flat Vector, Monochrome Dither or Bold Comic. The instrument slot accepts
`lantern`, `camera` or `relay`. Assign phase anchors in quarter turns where zero is the rising
center crossing. Each difficulty tier lists three periods, three inclusive half-windows in ticks
and a list of seeded lead-in gaps. Shorter periods speed up the motion. Smaller half-windows
require more accurate contact. Keep the first two prompts consistent with the authored anchors.

Edit `rules/domain.js`, `game/shell.js`, `game/scene.js`, `game/scene.css` and their data inputs.
Run `node harness/kits/genre-templates/timing-arcade/materialize.mjs --sync-default` to build the default under workspace scratch after changing authored data. See the environment card (`env-card.md` in the built package) for the headless contract.
