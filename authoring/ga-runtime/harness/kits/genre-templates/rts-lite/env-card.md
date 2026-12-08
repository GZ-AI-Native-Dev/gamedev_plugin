# Concurrent dispatch under load

The environment trains allocation of one hauler, stock on hand and two pumps with unequal travel times. Commit to a build or move an active pump while another job runs. Each tick advances every outstanding job before checking a due surge.

## Public interface

Action IDs are `gather-0/1` (near/far), `build-0/1` (west/east), `send-<unit>-<crossing>` (scout/rig and west/east), and the single idle action `wait`. Costs are charged when a job is assigned. Pumps contribute only on arrival. A live reroute leaves the original crossing immediately and adds one transfer tick.

The observation gives the current forecast, remaining ticks, stocks, visible equipment, built culverts, capacity and past crest reports. It excludes the next forecast until it becomes active, the seed and the task RNG. Map constants are the published authored rules. The verifier counts dry crossings, flooded crossings and total excess flow. The reward is zero until the final crest, when it is +1 for a win or −1 for a loss.

## Evaluation

Train 100000–199999, held-out 400000–499999, showcase 700000–709999. Relief and the number of dry crossings required change across three difficulties. The held-out seeds vary the middle and last forecast. Use `ga env` to step or `ga arena --n 8` for paired random and informed policies. The informed policy only inspects the public view and current legal mask.
