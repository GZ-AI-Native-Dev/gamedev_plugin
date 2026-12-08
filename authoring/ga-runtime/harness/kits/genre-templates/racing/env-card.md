# Racing — environment card

Pick a line and pedal for each of twenty sectors over two laps. Narrower lines save distance and cost grip. Braking before the apex can recharge boost. The posted time includes every slide penalty.

- **Capability.** Local route selection under a speed budget, with battery carryover and a changing wet forecast.
- **Actions.** `brake-inside`, `brake-wide`, `drive-inside`, `drive-wide`, `boost-inside`, `boost-wide` and `coast` (idle). Boost is legal with at least one cell. All other driving inputs stay legal even when they risk a slide.
- **Observation.** Current and next sector lengths, line radii, grip and wet flag, plus speed, charge, timing, gate index and elapsed penalties. All speeds are m/s and times are ms. The later wet forecast and RNG are private.
- **Reward.** Reference sector pace minus actual sector time in seconds, plus 3 for finishing under the target or minus 3 for finishing over it.
- **Outcome.** After twenty ordered gates, the verifier compares elapsed milliseconds, including penalty time, with the posted target. Score is the signed margin in milliseconds. A run in progress cannot verify as a win.
- **Tasks.** Solo time trials. Tiers 0–2 tighten the time budget and lower late-sector grip. Train seeds run from 100000–199999, held-out seeds 400000–499999, and showcase seeds 700000–709999. The browser seed-1 opening fixes the first bend and straight for the tutorial.
- **Policies.** The informed policy compares predicted splits for the two visible sectors, accounting for carryover speed and stored boost. The random baseline selects uniform legal actions. Neither policy sees the unrevealed forecast.

From the harness root:

```sh
node harness/cli/ga.mjs env harness/kits/genre-templates/racing
node harness/cli/ga.mjs arena harness/kits/genre-templates/racing --split heldout --n 8
node harness/cli/ga.mjs arena harness/kits/genre-templates/racing --seeds 7,11,23,42,99,101,119,157
```

Use `?seed=1&lang=en` or `?seed=1&lang=zh-CN` for the browser opening. The 1–7 keys follow the same actions as the cockpit controls. Choosing a move advances the clock by a full sector. Pausing, changing locale and waiting for an animation leave the simulation unchanged.
