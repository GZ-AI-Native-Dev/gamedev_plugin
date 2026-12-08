# Coordinated sightlines

Choose positions for two rovers under visible optical, movement and turn-order constraints. The agent sees the public terrain, current rovers, marker, screen's forecast, current turn phase, rule parameters and tally of prior sites. Future sites and RNG are private. The counterfactual probe changes both while preserving the current observation and action mask.

Four directional controls move the active rover when the destination is free. The unique idle action `wait` holds that rover, or skips the site at the commit phase. At commit, `record` tests both lines against terrain and the screen destination, then checks bearing separation. The transition rewards a valid fix with +1. A terminal episode adds +1 for a completed quota or −1 for a shortfall. The terminal verifier inspects the recorded total against the quota and reports completed sites, successful sites and misses.

Difficulty changes both the minimum angle and the quota. Three pools increase the share of starting placements that cannot produce a valid fix. The first board is shared so the opening transfers between agents and players. The random policy samples legal controls. The informed policy enumerates feasible arrangements from the current public board and prefers a wide bearing separation.

| Split | Seeds |
| --- | --- |
| Train | 100000–199999 |
| Held out | 400000–499999 |
| Showcase | 700000–709999 |

From a Game-Anything checkout:

```sh
node harness/kits/genre-templates/grid-tactics/build-rules.mjs --check
node harness/cli/ga.mjs env harness/kits/genre-templates/grid-tactics
node harness/cli/ga.mjs arena harness/kits/genre-templates/grid-tactics --split heldout --n 8 --policies informed,random
```

This sandbox evaluates coordinated positioning. It contains no evidence that playing it improves field survey performance.
