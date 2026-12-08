# {title}

Allocate cycle time and per-gate green shares. Time the downstream gate so an arriving group catches green. A queue that overgrows its bay warns, and any second consecutive overflow ends the shift. The terminal delay limit is in the paired rules table.

| Input | Effect |
| --- | --- |
| `run` | Resolve a window and replenish the edits. This is the sole idle action. |
| `cycle-up`, `cycle-down` | Change the common cycle by one step. Increases unlock during the shift. |
| `main-0..2`, `cross-0..2` | Transfer a share of usable green to the named route. |
| `early-1..2`, `late-1..2` | Move a downstream gate’s offset around the shared cycle. |

The observation contains the last counts and forecasts for both directions of both routes, current queues, peak queues, storage and timings. Counts and forecasts for closed gates are masked. Future noise, rush shifts, demand bias and RNG state are private. The policy reads the public observation, legal mask and physical calibration values in `agents/timing.mjs`. Those values hold no demand schedules.

The common Game API v1 kernel runs the same compiled rules in the browser and headless runner. A legal step returns reward zero during play, +1 on a completed shift within the delay limit or −1 on a loss. Terminal score is the rounded value of 100 minus average delay. The verifier reports outcome, score, average delay, windows completed and a six-band delay grade. The grade and the configured win threshold are separate.

Four difficulty rungs scale the demand. Train seeds are 100000–199999, held-out seeds 400000–499999 and showcase seeds 700000–709999. For a quick evaluation from a source checkout:

```sh
node harness/cli/ga.mjs env PATH_TO_PACKAGE
node harness/cli/ga.mjs arena PATH_TO_PACKAGE --split heldout --n 8 --policies informed,random
```

For headless resets use `{"op":"reset","params":{"seed":100008,"split":"train","difficulty":2}}` or `{"op":"reset","params":{"seed":400008,"split":"heldout","difficulty":3}}`. An opening sequence is `main-0`, `run`. The seeded model uses aggregate releases and a short scripted view of movement.
