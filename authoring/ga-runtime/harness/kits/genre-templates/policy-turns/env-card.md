# Lagged stabilisation

Play an operator through a noisy handover. Issue an instrument order, then tell the crew
what to expect next. A strong order can arrive just as the original disturbance fades.

- **Actions** · `cut-50`, `cut-25`, `hold` (idle), `hike-25`, `hike-50` change the instrument
  within its bounds. `say-tighten`, `say-steady`, `say-ease`, and `no-comment` (idle) send guidance
  and settle the shift. The first two shifts at tiers 2 and 3 admit only quarter-steps and hold.
- **Observation** · Shift number and stage, instrument, core and current readings, strain, activity,
  crew expectations and trust, promised direction, the current bulletin key, recent moves, goals
  and a no-new-disturbance outlook. Future incident data and RNG state are private.
- **Reward and verifier** · Orders return zero. Settlement pays the drop in squared distance from
  the reading and strain targets divided by 10, plus +1 on a win or −1 on a loss.
  The verifier checks the reading band and strain limit now and at the outlook horizon, as
  well as current trust. Crisis thresholds can terminate earlier. Score is 100 minus summed
  loss. The verifier returns success, outcome, score and reading, strain, trust and broken-signal metrics.
- **Difficulty** · Four tiers (0–3) change duration, startup pressure, disturbance intensity and
  handover targets. The data table supplies the values. The sample sites default to tier 2.
- **Seeds** · Train 100000–199999. Held out 400000–499999. Showcase 700000–709999.
  A numeric reset uses the default tier. A split reset uses its declared difficulty.

The random arena policy samples the legal action mask. The informed policy estimates a
core correction from the public board and previous orders, and avoids reversing its previous
direction signal. Package inputs are tested for deterministic continuation, including snapshot
restore.

```sh
node harness/cli/ga.mjs env <package>
node harness/cli/ga.mjs arena <package> --n 8 --split heldout --policies informed,random
```
