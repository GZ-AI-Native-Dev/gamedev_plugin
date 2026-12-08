# Service fixture specification v1

## Drive cycles

A drive stands on a fixed pivot, with its latch arm aligned across one of two visible floor axes. The worker stands on marked floor cells around the pivot. The first maintenance bay has a short T-shaped approach. The bar pushes toward the pivot at its rated force. Turning effect is the floor of force times radial arm length times the perpendicular component of the unit direction. The latch accepts either sign. A cross-cut turns the direction by 90 degrees with 92% of the rated force. An open latch releases if the calculated torque is at least its threshold and the worker is within the bar's Euclidean reach.

The first drive sheds its stiffer safety catch on the first release. Its remaining latch has a lower threshold. A drive alternates between a bounded open window and warning. A warning locks its attack footprint. A jab strikes a single cell. A lane sweep hits the marked row or column. A burst hits at Manhattan distance two or less. The final drive combines a lane and the adjacent cross. A hit costs the authored stamina damage. A dodge moves one cell and avoids damage for that beat. It then has two recovery beats. Walking out of the marked area also avoids damage. The guard covers the latch during a warning.

## Fittings and scoring

A short bar has 18 units of rated torque, a reach of 1.5 cells and immediate recovery. A long bar has 27 rated units, a reach of 2.25 cells and one beat of recovery. One wrap restores up to four stamina. A fitting bench restores up to two stamina and pauses the live beat clock. A scripted wait at the bench spends one of twelve safe beats. The bench shows both fittings and the next room's latch requirement and open-window length.

Release all latches to open the bench or finish the shift. An accepted action consumes one beat. The live browser submits the same wait action after the configured idle interval in active bays. The game ends if the bay clock expires or stamina reaches zero. The opening lesson holds the idle clock through its first contact and dodge. The verification pressure metric is sweep damage divided by the telegraph-plus-open cycle length.

The difficulty tiers change the number of latches, stamina, time, release thresholds and guard timing. Authored thresholds and windows differ between glasshouse vents, kiln dampers and bell drives. These are fictional cases that apply a real mechanical relationship.
