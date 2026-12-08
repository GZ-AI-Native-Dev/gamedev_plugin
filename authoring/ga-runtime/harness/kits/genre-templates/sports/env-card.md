# Last Rock Social

Train placement and recovery under a finite sweeping budget. The policy sees centimetre positions from the button, stone ownership, current ice, last-stone order, released shot and remaining energy. Fresh opponent shot dispersion and later layouts stay private. The three difficulty tiers improve rival draw placement and takeout frequency, and rivals tighten within a match.

Six delivery actions select draw or takeout weight down one of three lines. The first throw offers draw weight. In the brush window, wait coasts, sweep spends one energy and sweep-hard spends two. Wait passes a delivery when aiming and advances from the end measure. Legal masks remove unavailable sweep levels. Each end refreshes the brush budget.

The terminal verifier totals the measured house layouts using nearest-rock scoring. The score is the point differential. The host gives +1 for a win, −1 for a loss and 0 for a draw or nonterminal step. Train seeds run from 100000 through 199999, held-out seeds from 400000 through 499999, showcase seeds from 700000 through 709999. Browser seed 1 teaches the first draw. The headless task generator samples future fixtures and private rival dispersion from a separate seed stream.

The random baseline samples legal actions. The informed baseline projects the available shots from the same public positions and ice, checks opposing rocks and conserves sweep energy.

```sh
node build-rules.mjs --check
ga env .
ga arena . --split heldout --n 8
```
