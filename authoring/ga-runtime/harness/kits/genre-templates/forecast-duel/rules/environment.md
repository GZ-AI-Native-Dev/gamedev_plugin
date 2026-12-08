Read the trace and three observations at the dispatch desk. First call the movement, then publish
one outcome. The other forecaster always publishes the last known outcome. Exact calls are counted
for both players. The commission is renewed when you reach the closing trust target.

| Contract | Values |
| --- | --- |
| Tasks | Four difficulties, with 3 as the default. Runs last 6, 8, 16 and 16 calls. Difficulty raises the trust target, makes signals less reliable and puts more commissions at double stakes. |
| Train | 100000–199999 |
| Held out | 400000–499999 |
| Showcase | 700000–709999 |
| Public signals | Current outcome and load, a seven-point trace and its inferred direction, three apparatus codes (the last is -1 when absent), tomorrow’s commission and public stakes, chosen movement, day, trust and standings. |
| Actions | `temp-warmer`, `temp-cooler`, and `wait` (steady), then `fly-sun`, `fly-cloud`, `fly-rain`, `fly-storm`, `fly-fog`, and `wait` (persistence). These wire IDs retain their slots across domains. |
| Settlement | Outcome and movement points come from separate matrices. Double stakes multiply both. Clamp trust first and then halve on a wrong risk class outside practice. |
| Reward | Sum the two awarded point values and divide by six. Add one on a win or subtract one on a loss. The movement action earns zero. |
| Terminal verifier | Finishing with enough trust wins. Reaching zero trust ends the run immediately. The verifier returns final trust, exact outcome hits, days played and the rival's hits (`grandpaHits` in the retained wire format). |

The informed agent weighs the three public signals with the current outcome and the authored
transition and error tables in `game/data/rules.json`. It chooses the outcome that preserves
expected trust. The harness random baseline samples legal actions uniformly. The lead-only baseline
uses one outcome signal and always calls a steady trend. The agent receives neither the private
timeline nor the episode RNG.

```sh
node harness/cli/ga.mjs env <package>
node harness/cli/ga.mjs arena <package> --split heldout --difficulty 3 --n 8 --policies informed,random
```
