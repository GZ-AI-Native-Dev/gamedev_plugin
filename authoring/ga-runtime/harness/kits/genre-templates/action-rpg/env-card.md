# Action RPG environment

Train spatial leverage, guard reading and loadout choice over four short bouts against mechanical drives. The active room exposes the player grid position, installed bar, stamina, supplies, latch axis, remaining latch count, torque threshold, warning footprint and each visible beat counter. The bench reveals the next fixture's threshold and open window. Later rooms and RNG stay private. A counterfactual changes both while the public view remains the same.

## Interface

Use the version 1 Game API and single-seat headless environment. The opening offers strike, lateral movement and wait. Progress unlocks four-way movement, dodge when ready, straight strikes and cross-cuts after recovery and patch when wounded with a wrap left. Each fitting bench offers two bars. Wait is available in every nonterminal state.

The shaped reward is −0.015 per action, +0.18 per released latch, +0.55 per cleared drive, −0.06 per stamina lost, +1 for a complete shift and −1 for a failed shift. The verifier reports success when all four drives are released. Otherwise running out of stamina or beats ends the episode with the verified drive count.

## Tasks and baselines

Seed 1 is the scripted opening. Replaying a seed and ordered actions recreates the whole state. Defaults use browser tier 2. Generated tasks use train 100000–199999, held-out 400000–499999 and showcase 700000–709999. Held-out tasks reserve a vertical-axis final drive and use a separate seed bank. Three tiers change latches, health, thresholds, time and guard windows.

The legal-random baseline samples the current action list. The informed baseline uses observed warning cells and reachable torque to navigate and strike. It chooses long for the stiffer bays and short for the quick fixture. Use the latter as the baseline for a learned policy.

```sh
node harness/cli/ga.mjs env <package>
node harness/cli/ga.mjs arena <package> --n 8
node harness/cli/ga.mjs arena <package> --split heldout --difficulty 2 --n 8
```
